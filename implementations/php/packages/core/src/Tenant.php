<?php

declare(strict_types=1);

namespace Summae\Core;

use Summae\Core\Composition\AccountMemo;
use Summae\Core\Composition\StateCheckpoint;
use Summae\Core\Composition\TenantConfigStore;
use Summae\Core\Composition\TenantRecord;
use Summae\Core\InMemory\InMemoryAccountRepository;
use Summae\Core\InMemory\InMemoryAssetRepository;
use Summae\Core\InMemory\InMemoryAuditTrail;
use Summae\Core\InMemory\InMemoryCostingRunRepository;
use Summae\Core\InMemory\InMemoryDeferralRepository;
use Summae\Core\InMemory\InMemoryFiscalYearRepository;
use Summae\Core\InMemory\InMemoryInventoryValuationRepository;
use Summae\Core\InMemory\InMemoryJournalRepository;
use Summae\Core\InMemory\InMemoryOpenItemRepository;
use Summae\Core\InMemory\InMemoryPartnerRepository;
use Summae\Core\InMemory\InMemoryProvisionRepository;
use Summae\Core\InMemory\InMemoryReceivablesValuationRepository;
use Summae\Core\InMemory\InMemoryTenantRecordRepository;
use Summae\Core\InMemory\InMemoryUnitOfWork;
use Summae\Core\InMemory\InMemoryVoucherRepository;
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
use Summae\Core\Policies\Projection\Mapping\MappingRegistry;
use Summae\Core\Port\AssetRepository;
use Summae\Core\Port\AuditTrail;
use Summae\Core\Port\CostingRunRepository;
use Summae\Core\Port\DeferralRepository;
use Summae\Core\Port\FiscalYearRepository;
use Summae\Core\Port\InventoryValuationRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Port\PartnerRepository;
use Summae\Core\Port\ProvisionRepository;
use Summae\Core\Port\ReceivablesValuationRepository;
use Summae\Core\Port\UnitOfWork;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\Clock;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Substrate\SystemClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Substrate\UuidV7IdGenerator;

/**
 * Tenant: bookkeeping unit, top-most data boundary (glossary `tenant`).
 * Bundles ports + services of one instance. The Laravel adapter replaces
 * the in-memory ports with the database ports — the rest stays the same.
 */
final readonly class Tenant
{
    public function __construct(
        public Uuid $id,
        public string $name,
        public Currency $baseCurrency,
        public AccountMemo $accounts,
        public FiscalYearRepository $fiscalYears,
        public VoucherRepository $vouchers,
        public JournalRepository $journal,
        public OpenItemRepository $openItems,
        public PartnerRepository $partners,
        public AssetRepository $assets,
        /** Reachable from the tenant like every other repository, so `costingRuns` can read it. */
        public CostingRunRepository $costingRuns,
        public AuditTrail $audit,
        /**
         * Required, and that is the point (IMPL-049): every optional collaborator this constructor
         * ever took was at some time left off by a factory, silently. Forgetting this one would mean
         * books that keep half an operation.
         */
        private UnitOfWork $unitOfWork,
        public Ledger $ledger,
        public TaxService $tax,
        public PartnerService $partnerService,
        public AssetService $assetService,
        public ResultAppropriationService $resultAppropriation,
        public CostingService $costing,
        public MappingRegistry $mappings,
        public Clock $clock,
        public IdGenerator $ids,
        /**
         * Which pack this tenant was composed from — null for an inline rule bundle, where
         * there is no manifest to name. Provenance, not rules: it exists so the system
         * description can say what the books were kept under (F-IO-007).
         *
         * @var array{id: string, version: string}|null
         */
        public ?array $packIdentity = null,
        /** Where configuration changes are kept; null when this tenant has no record (SPEC-015). */
        public ?TenantConfigStore $configStore = null,
        /**
         * What the embedding declares about the identity behind `actor` (SPEC-020). Null = it has
         * not said, which `systemDescription` reports as null rather than as "no". Not stored: it
         * describes the running installation, not the books.
         *
         * @var array{declared: bool, method: string|null}|null
         */
        public ?array $actorAuthentication = null,
        /**
         * Which legal forms the pack knows and which one this tenant is (F-CORE-039). Unlike
         * `actorAuthentication` this one IS stored — it describes the entity whose books these are,
         * not the installation running them, and changing it is an audited event with a date.
         */
        public LegalFormRegistry $legalForms = new LegalFormRegistry(),
        public ?EntityProfileService $entityProfile = null,
        /**
         * Stock (F-CORE-050). Appended for the reason $combinations was — a positional parameter
         * moved to sit beside its relatives edits every call site to say what it already said — and
         * nullable for the reason $entityProfile is: both factories always pass it, so `null`
         * means somebody built a tenant by hand without stock, and the dispatcher says so instead
         * of dereferencing nothing.
         */
        public ?InventoryValuationRepository $inventoryValuations = null,
        public ?InventoryService $inventory = null,
        /** Provisions (F-CORE-051) — appended for the same reason as the two above. */
        public ?ProvisionRepository $provisions = null,
        public ?ProvisionService $provisionService = null,
        /** Prepaid and deferred items (F-CORE-053) — appended for the same reason as the rest. */
        public ?DeferralRepository $deferrals = null,
        public ?DeferralService $deferralService = null,
        /**
         * The input-tax adjustment (F-CORE-056). No repository: the register of what is under
         * observation is the embedding application's, because its trigger — a change of use — is
         * never posted. Only the arithmetic and the posting live here.
         */
        public ?InputTaxAdjustmentService $inputTaxAdjustment = null,
        /** Receivables (F-CORE-059), appended for the same reason as the rest. */
        public ?ReceivablesValuationRepository $receivablesValuations = null,
        public ?ReceivablesService $receivables = null,
    ) {
    }

    /**
     * Runs `$work` as one unit: all of its writes, or none (IMPL-049).
     *
     * `TenantOperations::execute` puts every operation in here, so a caller needs this only to
     * bundle several — "create the voucher, then post against it" as one act. Reaching past the
     * dispatcher to `$tenant->ledger` directly is outside it unless wrapped here.
     *
     * The ports answer for what they store. What this process keeps beside them — the tax profile,
     * dimensions, mappings, the legal form, the allocation scheme — is put back here, because a
     * refused change that stays effective until the next restart is the worse half of a rollback.
     *
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function atomically(\Closure $work): mixed
    {
        $held = StateCheckpoint::of(
            $this->tax->profile(),
            $this->ledger->dimensionRegistry(),
            $this->mappings,
            $this->legalForms,
            $this->costing,
            $this->configStore?->record(),
        );

        try {
            return $this->unitOfWork->run($work);
        } catch (\Throwable $error) {
            $held->restore();
            throw $error;
        }
    }

    /**
     * What would `$work` do? Runs it for real and takes everything back, so the answer, or the refusal,
     * is the one the real thing would give. Ids and sequence numbers in it belong to nothing.
     *
     * @template T
     *
     * @param \Closure(): T $work
     *
     * @return T
     */
    public function dryRun(\Closure $work): mixed
    {
        $takeBack = new class ('dry run') extends \RuntimeException {
            public mixed $result = null;
        };

        try {
            $this->atomically(static function () use ($work, $takeBack): never {
                $takeBack->result = $work();

                throw $takeBack;
            });
        } catch (\RuntimeException $error) {
            if ($error !== $takeBack) {
                throw $error;
            }
        }

        return $takeBack->result;
    }

    /**
     * @param array{id: string, version: string}|null            $packIdentity
     * @param array{declared: bool, method: string|null}|null     $actorAuthentication
     */
    public static function inMemory(
        string $name,
        Currency $baseCurrency,
        ?Clock $clock = null,
        ?IdGenerator $ids = null,
        ?DimensionRegistry $dimensions = null,
        ?TaxCodeRegistry $taxCodes = null,
        ?TaxProfile $taxProfile = null,
        ?MappingRegistry $mappings = null,
        string $taxRoundingGranularity = 'perVoucher',
        ?array $packIdentity = null,
        ?array $actorAuthentication = null,
        /**
         * The constraint socket's second plug (F-CORE-042). Appended rather than slotted next to
         * $dimensions, where it belongs by subject: the call sites take the defaults, and moving a
         * positional parameter to keep two related arguments adjacent would have edited all of them
         * to say what they already say.
         */
        ?AccountCombinationRegistry $combinations = null,
    ): self {
        $clock ??= new SystemClock();
        $ids ??= new UuidV7IdGenerator($clock);
        $dimensions ??= DimensionRegistry::empty();
        $combinations ??= AccountCombinationRegistry::empty();
        $taxCodes ??= TaxCodeRegistry::empty();
        $taxProfile ??= TaxProfile::default();
        $mappings ??= MappingRegistry::empty();

        $work = new InMemoryUnitOfWork();
        $accounts = new AccountMemo(new InMemoryAccountRepository($work));
        $fiscalYears = new InMemoryFiscalYearRepository($work);
        $vouchers = new InMemoryVoucherRepository($work);
        $journal = new InMemoryJournalRepository($work);
        $openItems = new InMemoryOpenItemRepository($work);
        $partners = new InMemoryPartnerRepository($work);
        $costingRuns = new InMemoryCostingRunRepository($work);
        $inventoryValuations = new InMemoryInventoryValuationRepository($work);
        $receivablesValuations = new InMemoryReceivablesValuationRepository($work);
        $provisions = new InMemoryProvisionRepository($work);
        $deferrals = new InMemoryDeferralRepository($work);
        $assets2 = new InMemoryAssetRepository($work);
        $audit = new InMemoryAuditTrail($work);

        // Drawn here rather than inline below so the services that log tenant-level
        // configuration can name it. Same position in the id sequence: nothing between
        // this line and the old call site draws an id.
        $tenantId = $ids->next();
        $auditWriter = new AuditWriter($audit, $clock, $ids);

        // An in-memory tenant gets a record too, so the four configuration operations behave the
        // same way here as they do behind a database. It buys nothing within one process — which is
        // exactly why the defect could hide from every fixture — but one code path is worth more
        // than the saving, and a core test can now prove the round trip without an adapter.
        $configStore = TenantConfigStore::open(
            new InMemoryTenantRecordRepository($work),
            new TenantRecord($tenantId->value, $name, $baseCurrency->code, $packIdentity, TenantRecord::emptyConfig()),
        );

        // Built before the ledger, not with the other services below: the ledger reads the declared
        // legal form on every posting to evaluate conditional constraint rules (F-CORE-047), and it
        // must hold the same object `setEntityProfile` later writes to.
        $legalForms = new LegalFormRegistry();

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
        $entityProfile = new EntityProfileService($legalForms, $auditWriter, $tenantId, $configStore);
        $assetService = new AssetService($baseCurrency, $assets2, $fiscalYears, $vouchers, $accounts, $ledger, $ids, [], $tenantId, $auditWriter);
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

        return new self(
            $tenantId,
            $name,
            $baseCurrency,
            $accounts,
            $fiscalYears,
            $vouchers,
            $journal,
            $openItems,
            $partners,
            $assets2,
            $costingRuns,
            $audit,
            $work,
            $ledger,
            $tax,
            $partnerService,
            $assetService,
            $resultAppropriation,
            $costing,
            $mappings,
            $clock,
            $ids,
            $packIdentity,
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
    }
}
