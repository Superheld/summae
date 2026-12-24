<?php

declare(strict_types=1);

namespace Summae\Laravel;

use Illuminate\Database\ConnectionInterface;
use Summae\Core\Composition\AccountMemo;
use Summae\Core\Composition\RuleBundle;
use Summae\Core\Composition\TenantConfigStore;
use Summae\Core\Composition\TenantRecord;
use Summae\Core\Ledger\AuditWriter;
use Summae\Core\Ledger\FiscalCalendar;
use Summae\Core\Ledger\Ledger;
use Summae\Core\Partner\PartnerService;
use Summae\Core\Policies\Constraint\AccountCombinationRegistry;
use Summae\Core\Policies\Constraint\DimensionRegistry;
use Summae\Core\Policies\Expansion\Assets\AssetService;
use Summae\Core\Policies\Expansion\Costing\CostingService;
use Summae\Core\Policies\Expansion\Deferrals\DeferralService;
use Summae\Core\Policies\Expansion\Inventory\InventoryService;
use Summae\Core\Policies\Expansion\Provisions\ProvisionService;
use Summae\Core\Policies\Expansion\Receivables\ReceivablesService;
use Summae\Core\Policies\Expansion\ResultAppropriationService;
use Summae\Core\Policies\Expansion\Tax\InputTaxAdjustmentService;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Policies\Expansion\Tax\TaxProfile;
use Summae\Core\Policies\Expansion\Tax\TaxService;
use Summae\Core\Policies\Projection\EntityProfileService;
use Summae\Core\Policies\Projection\LegalFormRegistry;
use Summae\Core\Policies\Projection\Mapping\Mapping;
use Summae\Core\Policies\Projection\Mapping\MappingRegistry;
use Summae\Core\Substrate\Clock;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Substrate\SystemClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Substrate\UuidV7IdGenerator;
use Summae\Core\Tenant;
use Summae\Laravel\Repository\DatabaseAccountRepository;
use Summae\Laravel\Repository\DatabaseAssetRepository;
use Summae\Laravel\Repository\DatabaseAuditTrail;
use Summae\Laravel\Repository\DatabaseCostingRunRepository;
use Summae\Laravel\Repository\DatabaseDeferralRepository;
use Summae\Laravel\Repository\DatabaseFiscalYearRepository;
use Summae\Laravel\Repository\DatabaseInventoryValuationRepository;
use Summae\Laravel\Repository\DatabaseJournalRepository;
use Summae\Laravel\Repository\DatabaseOpenItemRepository;
use Summae\Laravel\Repository\DatabasePartnerRepository;
use Summae\Laravel\Repository\DatabaseProvisionRepository;
use Summae\Laravel\Repository\DatabaseReceivablesValuationRepository;
use Summae\Laravel\Repository\DatabaseTenantRecordRepository;
use Summae\Laravel\Repository\DatabaseVoucherRepository;

/**
 * Builds a tenant with database persistence — same services as
 * Tenant::inMemory, only the ports point at the database. The core
 * stays untouched (hexagonal, RUNTIME-LEITFADEN).
 *
 * Pack data (tax codes, profiles, mappings, dimensions) are
 * versioned data of the app layer and are passed per instance,
 * not managed in the adapter database.
 */
final readonly class DatabaseTenantFactory
{
    public function __construct(
        private ConnectionInterface $connection,
    ) {
    }

    /**
     * @param array{id: string, version: string}|null        $packIdentity
     * @param array{declared: bool, method: string|null}|null $actorAuthentication
     * @param array<string, mixed>|null                       $ruleModules
     */
    public function build(
        ?string $name = null,
        ?Currency $baseCurrency = null,
        ?Clock $clock = null,
        ?IdGenerator $ids = null,
        ?DimensionRegistry $dimensions = null,
        ?TaxCodeRegistry $taxCodes = null,
        ?TaxProfile $taxProfile = null,
        ?MappingRegistry $mappings = null,
        ?Uuid $tenantId = null,
        // The in-memory tenant takes this from the pack's policy; here it was not even accepted, so
        // a pack asking for per-line rounding got per-voucher rounding as soon as it ran against a
        // database — the two setups would have computed different tax from the same input, which is
        // the one thing this project promises never happens. Default unchanged, so nothing moves for
        // a caller who does not pass it.
        ?string $taxRoundingGranularity = null,
        ?array $packIdentity = null,
        /** The embedding's declaration about `actor` (SPEC-020) — passed on every open, never stored. */
        ?array $actorAuthentication = null,
        /**
         * The constraint socket's second and third predicates — which accounts must or must not
         * meet in one entry, and which this tenant may not post at all (F-CORE-042/047). Pack data
         * like $taxCodes: supplied on every open, never stored.
         *
         * **It was missing here for three minor versions, and the shape of that is the point.** The
         * socket was built in 0.16.0, the German pack shipped three rules for it in 0.18.0, and
         * this factory did not accept them — so every rule the pack declared was in force on an
         * in-memory tenant and inert wherever a database was involved, while tenantConfiguration
         * reported two empty lists to an embedding that could see the rules resolve. Reported from
         * an application that compared the two (app finding F-34).
         *
         * Third time in this one file, and the two notes above say the other two out loud: the
         * OPTIONAL AuditWriter that three services took and this factory left off, and
         * $taxRoundingGranularity, which "was not even accepted". Same mechanism every time — an
         * optional trailing parameter makes "not wired" and "deliberately empty" the same
         * expression, and nothing fails to compile.
         */
        ?AccountCombinationRegistry $combinations = null,
        /**
         * The resolved bundle (`PackResolver::ruleModulesFromResolved(PackResolver::resolve(…))`),
         * and the way to pass a pack: every argument above that is not given is taken from it, and
         * the services that read pack data get it. Passing the parts one by one still works and
         * means wiring each of them (IMPL-064).
         */
        ?array $ruleModules = null,
    ): Tenant {
        $clock ??= new SystemClock();
        $ids ??= new UuidV7IdGenerator($clock);
        $rules = $ruleModules === null ? null : new RuleBundle($ruleModules);
        $packIdentity ??= $rules?->packIdentity();
        $dimensions ??= $rules?->dimensions() ?? DimensionRegistry::empty();
        $taxCodes ??= $rules?->taxCodes() ?? TaxCodeRegistry::empty();
        $taxProfile ??= TaxProfile::default();
        $mappings ??= $rules?->mappings() ?? MappingRegistry::empty();
        $combinations ??= $rules?->combinations() ?? AccountCombinationRegistry::empty();
        $taxRoundingGranularity ??= $rules?->taxRoundingGranularity() ?? 'perVoucher';

        $tenantId ??= $ids->next();

        // Seed values (name, currency, profile, dimension master data) are written on the FIRST open
        // of a tenant and ignored afterwards, because from then on the stored record is the truth
        // (SPEC-015). Pack data — tax codes, dimension rules, pack mappings, rounding granularity —
        // is passed on every open and never stored: a pack is versioned product data the embedding
        // pins, and a copy of it beside the books would make two answers out of one.
        $dimensionSeed = $dimensions->toData();
        $records = new DatabaseTenantRecordRepository($this->connection, $tenantId);
        $seed = new TenantRecord(
            $tenantId->value,
            $name ?? 'Tenant',
            ($baseCurrency ?? Currency::of('EUR'))->code,
            $packIdentity,
            [
                'taxProfile' => $taxProfile->jsonSerialize(),
                'dimensionTypes' => $dimensionSeed['types'],
                'dimensionValues' => $dimensionSeed['values'],
                'allocationScheme' => null,
                'reconciliationRules' => [],
                'mappings' => [],
                'entityProfile' => null,
            ],
        );
        $unitOfWork = new DatabaseUnitOfWork($this->connection, $tenantId);
        // In a unit of work because the first open writes: two processes opening a new tenant at the
        // same moment would otherwise both find nothing and both seed it. An existing tenant is only
        // read, and opening one must not queue behind whoever is posting.
        $configStore = $records->load() === null
            ? $unitOfWork->run(static fn (): TenantConfigStore => TenantConfigStore::open($records, $seed))
            : TenantConfigStore::open($records, $seed);

        $audit = new DatabaseAuditTrail($this->connection, $tenantId);
        if ($packIdentity !== null && !$configStore->isOnPack($packIdentity)) {
            $auditWriter = new AuditWriter($audit, $clock, $ids);
            $unitOfWork->run(static fn () => $configStore->adoptPack($packIdentity, $auditWriter, $tenantId));
        }

        $record = $configStore->record();
        $config = $record->config;

        // The pack's rules, the tenant's master data — see DimensionRegistry::withMasterData.
        $dimensions = $dimensions->withMasterData($config['dimensionTypes'], $config['dimensionValues']);

        // Pack mappings first, then the imported ones on top: an import that replaced a pack mapping
        // has to keep winning after a restart, or the report changes shape when the process does.
        foreach ($config['mappings'] as $mappingData) {
            $mappings->add(Mapping::fromData($mappingData));
        }

        // `restore`, not `fromData`: these values were validated when they arrived, and re-checking
        // them on the way out of our own store would stop a tenant opening after its pack drops a
        // filing window — a rule change reaching backwards into books kept correctly (SPEC-016).
        $taxProfile = $config['taxProfile'] === null ? TaxProfile::default() : TaxProfile::restore($config['taxProfile']);
        $name = $record->name;
        $baseCurrency = $baseCurrency === null && $rules !== null
            ? $rules->currency($record->baseCurrency)
            : Currency::of($record->baseCurrency, $baseCurrency?->scale);

        $accounts = new AccountMemo(new DatabaseAccountRepository($this->connection, $tenantId));
        $fiscalYears = new DatabaseFiscalYearRepository($this->connection, $tenantId);
        $vouchers = new DatabaseVoucherRepository($this->connection, $tenantId);
        $journal = new DatabaseJournalRepository($this->connection, $tenantId, $baseCurrency);
        $journal->assertScaleOfTheBooks();
        $openItems = new DatabaseOpenItemRepository($this->connection, $tenantId, $baseCurrency);
        $partners = new DatabasePartnerRepository($this->connection, $tenantId);
        $costingRuns = new DatabaseCostingRunRepository($this->connection, $tenantId, $baseCurrency);
        $inventoryValuations = new DatabaseInventoryValuationRepository($this->connection, $tenantId, $baseCurrency);
        $receivablesValuations = new DatabaseReceivablesValuationRepository($this->connection, $tenantId, $baseCurrency);
        $provisions = new DatabaseProvisionRepository($this->connection, $tenantId, $baseCurrency);
        $deferrals = new DatabaseDeferralRepository($this->connection, $tenantId, $baseCurrency);
        $assets = new DatabaseAssetRepository($this->connection, $tenantId, $baseCurrency);

        // Built here rather than further down, where it used to be, because the Ledger needs it:
        // an accountCombinationRule may be conditioned on the tenant's legal form (`appliesWhen`,
        // F-CORE-047), and a condition whose fact is missing makes the rule permanently DORMANT —
        // the same silent failure as not passing the rules at all.
        $legalForms = new LegalFormRegistry();
        $legalForms->restore($config['entityProfile']);

        $ledger = new Ledger(
            $baseCurrency,
            $accounts,
            $fiscalYears,
            $vouchers,
            $journal,
            $openItems,
            $audit,
            $dimensions,
            $clock,
            $ids,
            $taxCodes,
            $tenantId,
            $configStore,
            $combinations,
            $legalForms,
            $taxProfile,
        );

        // The same writer the ledger uses. Three services take it as an OPTIONAL argument, and this
        // factory used to leave all three off — so with real persistence the tax profile, the asset
        // events and the costing runs wrote no audit record at all, while the in-memory tenant wrote
        // them and every in-memory test stayed green. Optional arguments made it silent: nothing
        // failed to compile, nothing warned, and the trail was simply thinner in the one setup that
        // matters. Adding a service here means passing these through.
        $auditWriter = new AuditWriter($audit, $clock, $ids);

        $tax = new TaxService(
            $baseCurrency,
            $taxCodes,
            $taxProfile,
            $journal,
            $taxRoundingGranularity,
            $tenantId,
            $auditWriter,
            $configStore,
        );
        $partnerService = new PartnerService($partners, $audit, $clock, $ids, $accounts, $vouchers, $openItems);
        $assetService = new AssetService($baseCurrency, $assets, $fiscalYears, $vouchers, $accounts, $ledger, $ids, [], $tenantId, $auditWriter);
        $resultAppropriation = new ResultAppropriationService($baseCurrency, $accounts, $journal, $ledger, $auditWriter);
        $costing = new CostingService(
            $baseCurrency,
            $accounts,
            $journal,
            $fiscalYears,
            $costingRuns,
            $ids,
            $tenantId,
            $auditWriter,
            $configStore,
        );

        $inventory = new InventoryService(
            $baseCurrency,
            $accounts,
            $journal,
            $vouchers,
            $costingRuns,
            $inventoryValuations,
            $ledger,
            $ids,
            [],
            $tenantId,
            $auditWriter,
        );

        $receivables = new ReceivablesService(
            $baseCurrency,
            $accounts,
            $journal,
            $openItems,
            $vouchers,
            $receivablesValuations,
            new FiscalCalendar($fiscalYears),
            $ledger,
            $ids,
            $auditWriter,
        );

        $provisionService = new ProvisionService(
            $baseCurrency,
            $accounts,
            $vouchers,
            $provisions,
            $ledger,
            $ids,
            [],
            $auditWriter,
        );

        $deferralService = new DeferralService(
            $baseCurrency,
            $accounts,
            $fiscalYears,
            $vouchers,
            $deferrals,
            $ledger,
            $ids,
            [],
            $tenantId,
            $auditWriter,
        );

        $inputTaxAdjustment = new InputTaxAdjustmentService(
            $baseCurrency,
            $accounts,
            $vouchers,
            $ledger,
            $ids,
            [],
            $auditWriter,
        );

        // Replayed, not re-set: `restore…` runs the same validation without auditing a change nobody
        // made and without writing back what it just read.
        if ($config['allocationScheme'] !== null) {
            $costing->restoreAllocationScheme($config['allocationScheme']);
        }
        $costing->restoreReconciliationRules($config['reconciliationRules']);
        // Same idea, and lenient on purpose (F-CORE-039): the catalogue itself arrives with the pack
        // on every open, so what the record holds is only WHICH form was declared. A pack that has
        // since dropped that form makes the rule stop applying, never the tenant stop opening.
        $entityProfile = new EntityProfileService($legalForms, $auditWriter, $tenantId, $configStore);

        $tenant = new Tenant(
            $tenantId,
            $name,
            $baseCurrency,
            $accounts,
            $fiscalYears,
            $vouchers,
            $journal,
            $openItems,
            $partners,
            $assets,
            $costingRuns,
            $audit,
            $unitOfWork,
            $ledger,
            $tax,
            $partnerService,
            $assetService,
            $resultAppropriation,
            $costing,
            $mappings,
            $clock,
            $ids,
            $record->packIdentity,
            $configStore,
            $actorAuthentication,
            $legalForms,
            $entityProfile,
            $inventoryValuations,
            $inventory,
            $provisions,
            $provisionService,
            $deferrals,
            $deferralService,
            $inputTaxAdjustment,
            $receivablesValuations,
            $receivables,
        );
        $rules?->applyTo($tenant);

        return $tenant;
    }
}
