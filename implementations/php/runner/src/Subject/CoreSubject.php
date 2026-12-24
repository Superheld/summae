<?php

declare(strict_types=1);

namespace Summae\Runner\Subject;

use Summae\Core\Composition\PackResolver;
use Summae\Core\Composition\TenantFactory;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;
use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\AccountStatus;
use Summae\Core\Substrate\AccountType;
use Summae\Core\Policies\Constraint\AccountCombinationRegistry;
use Summae\Core\Policies\Constraint\DimensionRegistry;
use Summae\Core\Substrate\FiscalYear;
use Summae\Core\Records\Voucher;
use Summae\Core\Policies\Projection\Mapping\MappingRegistry;
use Summae\Core\Substrate\JsonNumber;
use Summae\Runner\PackLibrary;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Policies\Expansion\Tax\TaxProfile;
use Summae\Core\Substrate\DeterministicIdGenerator;
use Summae\Core\Tenant;

/**
 * Subject over summae-core with in-memory ports.
 *
 * Fixed clock: recordedAt timestamps are thus identical across both suite
 * runs — the double-run determinism check compares traces after UUID
 * normalization, timestamps must be stable themselves.
 *
 * As of JOB-003: ledger operations. Tax/assets/costing/projections
 * follow with their jobs and report E_NOT_IMPLEMENTED until then.
 */
final class CoreSubject implements Subject
{
    private const string FIXED_NOW = '2026-06-07T12:00:00+02:00';

    /** @var \Closure(string, mixed...): Tenant|null adapter hook: builds the tenant (default: in-memory) */
    private readonly ?\Closure $tenantBuilder;

    /** @var array{modules: list<array<mixed>>, manifests: list<array<mixed>>} shipped pack library */
    private readonly array $library;

    /**
     * @param array{modules: list<array<mixed>>, manifests: list<array<mixed>>}|null $library
     */
    public function __construct(?\Closure $tenantBuilder = null, ?array $library = null)
    {
        $this->tenantBuilder = $tenantBuilder;
        // Shipped pack library as an additional module/manifest source.
        // Inline setup takes precedence; if absent, the loader applies (createTenant(pack:"default")).
        $this->library = $library ?? PackLibrary::load();
    }

    private ?Tenant $tenant = null;

    /** @var array<string, Tenant> tenants created via createTenant */
    private array $tenants = [];

    /** @var array<string, mixed> rule-module data for createTenant */
    private array $ruleModules = [];

    /** @var list<array<mixed>> module stock for the pack resolver */
    private array $packModules = [];

    /** @var list<array<mixed>> manifests for the pack resolver (inline + library) */
    private array $packManifests = [];

    /** @var list<array<mixed>> manifests the fixture brought itself, without the library */
    private array $inlineManifests = [];

    public function setup(array $setup): void
    {
        $tenantData = is_array($setup['tenant'] ?? null) ? $setup['tenant'] : [];
        $name = is_string($tenantData['name'] ?? null) ? $tenantData['name'] : 'Fixture';
        $currency = Currency::of(
            is_string($tenantData['baseCurrency'] ?? null) ? $tenantData['baseCurrency'] : 'EUR',
        );

        $clock = FixedClock::at(self::FIXED_NOW);

        /** @var array<string, mixed> $ruleModules */
        $ruleModules = is_array($setup['ruleModules'] ?? null) ? $setup['ruleModules'] : [];
        // Some fixtures use the singular key `ruleModule`.
        if (is_array($setup['ruleModule'] ?? null)) {
            /** @var array<string, mixed> $ruleModules */
            $ruleModules = [...$ruleModules, ...$setup['ruleModule']];
        }
        $this->ruleModules = $ruleModules;

        // Pack source (resolver): modules under setup.modules | setup.moduleSource | setup.pack.modules;
        // manifests under setup.manifests + setup.pack.manifest.
        $pack = is_array($setup['pack'] ?? null) ? $setup['pack'] : null;
        $moduleSource = $setup['moduleSource'] ?? null;
        if (is_array($setup['modules'] ?? null) && $setup['modules'] !== []) {
            $moduleList = $setup['modules'];
        } elseif (is_array($moduleSource) && is_array($moduleSource['modules'] ?? null)) {
            $moduleList = $moduleSource['modules'];
        } elseif (is_array($moduleSource)) {
            $moduleList = $moduleSource;
        } elseif ($pack !== null && is_array($pack['modules'] ?? null)) {
            $moduleList = $pack['modules'];
        } else {
            $moduleList = [];
        }
        // Inline modules/manifests first (precedence in findManifest), then the library.
        $this->packModules = [
            ...array_values(array_filter($moduleList, is_array(...))),
            ...$this->library['modules'],
        ];

        $manifests = is_array($setup['manifests'] ?? null) ? array_values($setup['manifests']) : [];
        if ($pack !== null && is_array($pack['manifest'] ?? null)) {
            $manifests[] = $pack['manifest'];
        }
        $this->inlineManifests = array_values(array_filter($manifests, is_array(...)));
        $this->packManifests = [
            ...$this->inlineManifests,
            ...$this->library['manifests'],
        ];

        if (!is_array($setup['tenant'] ?? null)) {
            // No setup tenant (createTenant fixtures): only keep rule
            // modules; tenants arise via the operation.
            $this->tenant = null;

            return;
        }

        // taxCodes: top-level or as a rule module; taxProfile: top-level or on the tenant
        /** @var list<array<mixed>> $taxCodeData */
        $taxCodeData = array_values(array_filter(
            is_array($setup['taxCodes'] ?? null)
                ? $setup['taxCodes']
                : (is_array($ruleModules['taxCodes'] ?? null) ? $ruleModules['taxCodes'] : []),
            is_array(...),
        ));

        $taxProfileData = is_array($setup['taxProfile'] ?? null)
            ? $setup['taxProfile']
            : (is_array($tenantData['taxProfile'] ?? null) ? $tenantData['taxProfile'] : []);

        /** @var list<array{code: string}> $dimensionTypes */
        $dimensionTypes = is_array($setup['dimensionTypes'] ?? null) ? array_values($setup['dimensionTypes']) : [];
        /** @var list<array{typeCode: string, code: string}> $dimensionValues */
        $dimensionValues = is_array($setup['dimensionValues'] ?? null) ? array_values($setup['dimensionValues']) : [];
        /** @var list<array{accountRange: array{from: string, to: string}, requiredDimension: string}> $dimensionRules */
        $dimensionRules = is_array($ruleModules['dimensionRules'] ?? null) ? array_values($ruleModules['dimensionRules']) : [];

        // The constraint socket's other two plugs (IMPL-051, second half). No fixture reaches this
        // path with them today — they all arrive through a pack — but "nothing in either runner ever
        // constructs an AccountCombinationRegistry" was true of both paths, and a fixture that
        // declared the rules inline would have had them silently dropped.
        /** @var list<array<string, mixed>> $accountCombinationRules */
        $accountCombinationRules = is_array($ruleModules['accountCombinationRules'] ?? null)
            ? array_values($ruleModules['accountCombinationRules'])
            : [];
        /** @var list<array<string, mixed>> $accountUsageRules */
        $accountUsageRules = is_array($ruleModules['accountUsageRules'] ?? null)
            ? array_values($ruleModules['accountUsageRules'])
            : [];

        $builder = $this->tenantBuilder ?? static function (string $n, mixed ...$args): Tenant {
            /** @phpstan-ignore-next-line builder contract: arguments correspond to Tenant::inMemory */
            return Tenant::inMemory($n, ...$args);
        };
        /** @var Tenant $tenant */
        $tenant = $builder(
            $name,
            $currency,
            $clock,
            new DeterministicIdGenerator($clock),
            DimensionRegistry::fromData($dimensionTypes, $dimensionValues, $dimensionRules),
            TaxCodeRegistry::fromData($taxCodeData),
            TaxProfile::fromData($taxProfileData),
            MappingRegistry::fromRuleModules(
                is_array($ruleModules['mappings'] ?? null) ? array_values($ruleModules['mappings']) : [],
            ),
            'perVoucher',
            null,
            null,
            AccountCombinationRegistry::fromData($accountCombinationRules, $accountUsageRules),
        );

        foreach (is_array($setup['accounts'] ?? null) ? $setup['accounts'] : [] as $accountData) {
            if (!is_array($accountData)) {
                continue;
            }

            $tenant->accounts->add($this->buildAccount($tenant, $accountData));
        }

        foreach (is_array($setup['fiscalYears'] ?? null) ? $setup['fiscalYears'] : [] as $fiscalYearData) {
            if (!is_array($fiscalYearData)) {
                continue;
            }

            $tenant->fiscalYears->add($this->buildFiscalYear($tenant, $fiscalYearData));
        }

        foreach (is_array($setup['vouchers'] ?? null) ? $setup['vouchers'] : [] as $voucherData) {
            if (!is_array($voucherData)) {
                continue;
            }

            $tenant->vouchers->add($this->buildVoucher($voucherData));
        }

        $tenant->assetService->setRuleModule($ruleModules);
        $tenant->costing->setRuleModule($ruleModules);
        $tenant->resultAppropriation->setRuleModule($ruleModules);
        $tenant->legalForms->setRuleModule($ruleModules);
        $tenant->inventory?->setRuleModule($ruleModules);
        $tenant->provisionService?->setRuleModule($ruleModules);
        $tenant->deferralService?->setRuleModule($ruleModules);
        $tenant->inputTaxAdjustment?->setRuleModule($ruleModules);

        $this->tenant = $tenant;
    }

    public function execute(string $op, array $input): array
    {
        // createTenant needs no existing tenant.
        if ($op === 'createTenant') {
            try {
                return $this->createTenant($input);
            } catch (DomainError $e) {
                throw new SubjectError($e->errorCode, $e->getMessage());
            }
        }

        if ($op === 'resolvePack') {
            try {
                return $this->resolvePackOp($input);
            } catch (DomainError $e) {
                throw new SubjectError($e->errorCode, $e->getMessage());
            }
        }

        $tenant = $this->resolveTenant($input);
        unset($input['tenant']);

        try {
            return (new TenantOperations($tenant))->execute($op, $input);
        } catch (DomainError $e) {
            throw new SubjectError($e->errorCode, $e->getMessage());
        }
    }

    public function project(string $name, array $params): array
    {
        $tenant = $this->resolveTenant($params);
        unset($params['tenant']);

        try {
            return (new TenantOperations($tenant))->project($name, $params);
        } catch (DomainError $e) {
            throw new SubjectError($e->errorCode, $e->getMessage());
        }
    }

    /**
     * Tenant routing: explicit tenant reference (createTenant fixtures)
     * or the setup tenant; if none exists, the last one created.
     *
     * @param array<string, mixed> $input
     */
    private function resolveTenant(array $input): Tenant
    {
        $ref = $input['tenant'] ?? null;

        if (is_string($ref) && isset($this->tenants[$ref])) {
            return $this->tenants[$ref];
        }

        if ($this->tenant !== null) {
            return $this->tenant;
        }

        $last = end($this->tenants);

        return $last !== false ? $last : throw new \LogicException('No tenant present');
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    private function createTenant(array $input): array
    {
        $clock = FixedClock::at(self::FIXED_NOW);

        // Pack path: resolve manifest -> ruleModules -> unchanged factory; in the result
        // `profile` is swapped for `pack` (tenant pins the manifest, api.additions A.1).
        $packRef = $input['pack'] ?? null;
        if (is_string($packRef) || is_array($packRef)) {
            $manifest = $this->findManifest(['manifest' => $packRef]);
            $resolved = PackResolver::resolve($manifest, $this->packModules);
            // The injected port set reaches the pack path too (IMPL-051). Without this argument the
            // factory built an in-memory tenant no matter what --subject asked for, so the pack
            // layer was never once executed against persistence.
            $factory = new TenantFactory(
                PackResolver::ruleModulesFromResolved($resolved),
                $clock,
                new DeterministicIdGenerator($clock),
                $this->tenantBuilder,
            );
            $profile = is_array($resolved['profile'] ?? null) ? $resolved['profile'] : [];
            $profileId = is_string($profile['id'] ?? null) ? $profile['id'] : '';
            $created = $factory->create([...$input, 'profile' => $profileId]);
            $this->tenants[$created['tenant']->id->value] = $created['tenant'];
            $result = $created['result'];
            unset($result['profile']);
            $result['pack'] = [
                'id' => $resolved['id'],
                'version' => $resolved['version'],
                'contentDigest' => $resolved['contentDigest'],
            ];

            return $result;
        }

        $factory = new TenantFactory($this->ruleModules, $clock, new DeterministicIdGenerator($clock), $this->tenantBuilder);
        $created = $factory->create($input);

        $this->tenants[$created['tenant']->id->value] = $created['tenant'];

        return $created['result'];
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    private function resolvePackOp(array $input): array
    {
        $manifest = $this->findManifest($input);
        $resolved = PackResolver::resolve($manifest, $this->packModules);

        $coa = is_array($resolved['chartOfAccounts'] ?? null) ? $resolved['chartOfAccounts'] : [];
        $accounts = is_array($coa['accounts'] ?? null) ? $coa['accounts'] : [];

        $result = [
            'id' => $resolved['id'],
            'version' => $resolved['version'],
            'contentDigest' => $resolved['contentDigest'],
            'accountCount' => count($accounts),
            'chartOfAccounts' => $resolved['chartOfAccounts'],
            'taxCodes' => $resolved['taxCodes'],
            'mappings' => $resolved['mappings'],
        ];
        if (($resolved['assetAccounts'] ?? null) !== null) {
            $result['assetAccounts'] = $resolved['assetAccounts'];
        }
        if (($resolved['depreciation'] ?? null) !== null) {
            $result['depreciation'] = $resolved['depreciation'];
        }
        $result['packPolicy'] = $resolved['packPolicy'];

        return $result;
    }

    /**
     * Resolve manifest reference: `manifest` as string id (+ `version`) or as `{id, version}`.
     *
     * @param array<string, mixed> $ref
     *
     * @return array<mixed>
     */
    private function findManifest(array $ref): array
    {
        $raw = $ref['manifest'] ?? null;
        if (is_array($raw)) {
            $id = is_string($raw['id'] ?? null) ? $raw['id'] : null;
            $version = is_string($raw['version'] ?? null) ? $raw['version'] : null;
        } else {
            $id = is_string($raw) ? $raw : null;
            $version = is_string($ref['version'] ?? null) ? $ref['version'] : null;
        }

        // Inline before library, and the whole id at once: a fixture that brings its own manifest
        // must stay unreachable for the shipped library, or a pack release could decide what a
        // fixture resolves. Which of several versions wins is the core's rule, not a second copy
        // of it here — the CLI asks the same question and must get the same answer.
        $inline = array_values(array_filter(
            $this->inlineManifests,
            static fn (array $manifest): bool => ($manifest['id'] ?? null) === $id,
        ));

        return PackResolver::findManifest($inline !== [] ? $inline : $this->packManifests, $id, $version);
    }

    /**
     * @param array<mixed> $data
     */
    private function buildAccount(Tenant $tenant, array $data): Account
    {
        $number = is_string($data['number'] ?? null) ? $data['number'] : '';
        $name = is_string($data['name'] ?? null) ? $data['name'] : '';
        $type = AccountType::from(is_string($data['type'] ?? null) ? $data['type'] : '');
        $subtype = is_string($data['subtype'] ?? null) ? $data['subtype'] : null;
        $status = ($data['status'] ?? null) === 'locked' ? AccountStatus::Locked : AccountStatus::Active;
        $validFrom = is_string($data['validFrom'] ?? null) ? CalendarDate::of($data['validFrom']) : null;
        $validTo = is_string($data['validTo'] ?? null) ? CalendarDate::of($data['validTo']) : null;

        return new Account(
            $tenant->ids->next(),
            AccountNumber::of($number),
            $name,
            $type,
            $subtype,
            $status,
            $validFrom,
            $validTo,
        );
    }

    /**
     * @param array<mixed> $data
     */
    private function buildFiscalYear(Tenant $tenant, array $data): FiscalYear
    {
        $year = JsonNumber::integerOr($data['year'] ?? null, 0);
        $start = CalendarDate::of(is_string($data['start'] ?? null) ? $data['start'] : '');
        $end = CalendarDate::of(is_string($data['end'] ?? null) ? $data['end'] : '');

        $explicitPeriods = null;
        if (is_array($data['periods'] ?? null)) {
            $explicitPeriods = [];
            foreach (array_values($data['periods']) as $periodData) {
                if (!is_array($periodData)) {
                    continue;
                }

                $explicitPeriods[] = [
                    'period' => JsonNumber::integerOr($periodData['period'] ?? null, 0),
                    'start' => CalendarDate::of(is_string($periodData['start'] ?? null) ? $periodData['start'] : ''),
                    'end' => CalendarDate::of(is_string($periodData['end'] ?? null) ? $periodData['end'] : ''),
                ];
            }
        }

        return FiscalYear::create($tenant->ids->next(), $year, $start, $end, $explicitPeriods);
    }

    /**
     * @param array<mixed> $data
     */
    private function buildVoucher(array $data): Voucher
    {
        // The runner has already replaced placeholder IDs with UUIDs.
        $id = Uuid::fromString(is_string($data['id'] ?? null) ? $data['id'] : Uuid::v7()->value);

        $servicePeriod = is_array($data['servicePeriod'] ?? null) ? $data['servicePeriod'] : [];

        return new Voucher(
            $id,
            is_string($data['voucherNumber'] ?? null) ? $data['voucherNumber'] : '',
            CalendarDate::of(is_string($data['voucherDate'] ?? null) ? $data['voucherDate'] : ''),
            is_string($data['due'] ?? null) ? CalendarDate::of($data['due']) : null,
            (bool) ($data['recurring'] ?? false),
            JsonNumber::asInteger($data['economicYear'] ?? null),
            is_string($data['supplierTaxationMethod'] ?? null) ? $data['supplierTaxationMethod'] : null,
            is_string($data['serviceDate'] ?? null) ? CalendarDate::of($data['serviceDate']) : null,
            is_string($servicePeriod['from'] ?? null) ? CalendarDate::of($servicePeriod['from']) : null,
            is_string($servicePeriod['to'] ?? null) ? CalendarDate::of($servicePeriod['to']) : null,
            is_string($data['kind'] ?? null) ? $data['kind'] : null,
            is_string($data['partnerId'] ?? null) ? Uuid::fromString($data['partnerId']) : null,
            is_string($data['issuer'] ?? null) ? $data['issuer'] : null,
        );
    }


}
