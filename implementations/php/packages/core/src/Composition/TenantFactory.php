<?php

declare(strict_types=1);

namespace Summae\Core\Composition;

use Summae\Core\DomainError;
use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\AccountStatus;
use Summae\Core\Substrate\AccountType;
use Summae\Core\Substrate\FiscalYear;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Clock;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Substrate\JsonNumber;
use Summae\Core\Tenant;

/**
 * `createTenant` (SF-01): create a tenant from a profile — immediately postable.
 * Profiles are versioned rule-module data; the tenant pins the
 * version, does not copy (datenformat.md).
 */
final readonly class TenantFactory
{
    /**
     * **The port set is injected (IMPL-051).** This class used to call `Tenant::inMemory` directly,
     * which made a composition root that could compose exactly one thing — and the cost was not
     * theoretical: the conformance runner's `--subject=database` swaps the port set through a
     * builder, that builder was consulted on the `setup` path and *not* here, so **every pack
     * fixture ran in memory in both subjects**. The whole pack layer — resolver, modules, all three
     * policy kinds — had never once been executed against real persistence, and two fixtures that
     * pin exactly the behaviour a reported defect broke stayed green throughout.
     *
     * `$buildTenant` takes `Tenant::inMemory`'s arguments positionally and defaults to it, so no
     * existing caller moves; an embedding that wants a database-backed tenant from a pack now has
     * the seam a factory is for.
     *
     * @param array<string, mixed>            $ruleModules profiles, chartsOfAccounts, taxCodes
     * @param (\Closure(string, mixed...): Tenant)|null $buildTenant
     */
    public function __construct(
        private array $ruleModules,
        private Clock $clock,
        private IdGenerator $ids,
        private ?\Closure $buildTenant = null,
    ) {
    }

    /**
     * @param array<string, mixed> $input name, baseCurrency, profile, firstFiscalYear
     *
     * @return array{tenant: Tenant, result: array<string, mixed>}
     */
    public function create(array $input): array
    {
        $profileId = is_string($input['profile'] ?? null) ? $input['profile'] : '';
        $profile = $this->findById('profiles', $profileId)
            ?? throw new DomainError('E_PROFILE_UNKNOWN', sprintf('Profile "%s" does not exist', $profileId));

        $coaId = is_string($profile['chartOfAccounts'] ?? null) ? $profile['chartOfAccounts'] : '';
        $coa = $this->findById('chartsOfAccounts', $coaId)
            ?? throw new DomainError('E_PROFILE_UNKNOWN', sprintf('Chart of accounts "%s" of the profile is missing', $coaId));

        /** @var list<string> $wantedCodes */
        $wantedCodes = is_array($profile['taxCodes'] ?? null) ? array_values($profile['taxCodes']) : [];
        $allTaxCodes = is_array($this->ruleModules['taxCodes'] ?? null) ? $this->ruleModules['taxCodes'] : [];
        /** @var list<array<mixed>> $taxCodeData */
        $taxCodeData = array_values(array_filter(
            $allTaxCodes,
            static fn (mixed $code): bool => is_array($code) && in_array($code['code'] ?? null, $wantedCodes, true),
        ));

        $rules = new RuleBundle($this->ruleModules);
        $taxProfile = $rules->taxProfile(is_array($profile['defaults'] ?? null) ? $profile['defaults'] : []);

        $build = $this->buildTenant ?? static function (string $n, mixed ...$args): Tenant {
            /** @phpstan-ignore-next-line builder contract: arguments correspond to Tenant::inMemory */
            return Tenant::inMemory($n, ...$args);
        };

        /** @var Tenant $tenant */
        $tenant = $build(
            is_string($input['name'] ?? null) ? $input['name'] : 'Tenant',
            $rules->currency(is_string($input['baseCurrency'] ?? null) ? $input['baseCurrency'] : 'EUR'),
            $this->clock,
            $this->ids,
            $rules->dimensions(),
            TaxCodeRegistry::fromData($taxCodeData),
            $taxProfile,
            $rules->mappings(),
            $rules->taxRoundingGranularity() ?? 'perVoucher',
            $rules->packIdentity(),
            null,
            $rules->combinations(),
        );

        $accountCount = 0;
        foreach (is_array($coa['accounts'] ?? null) ? $coa['accounts'] : [] as $accountData) {
            if (!is_array($accountData)) {
                continue;
            }

            $tenant->accounts->add(new Account(
                $tenant->ids->next(),
                AccountNumber::of(is_string($accountData['number'] ?? null) ? $accountData['number'] : ''),
                is_string($accountData['name'] ?? null) ? $accountData['name'] : '',
                AccountType::from(is_string($accountData['type'] ?? null) ? $accountData['type'] : ''),
                is_string($accountData['subtype'] ?? null) ? $accountData['subtype'] : null,
                AccountStatus::Active,
            ));
            $accountCount++;
        }

        $year = JsonNumber::integerOr($input['firstFiscalYear'] ?? null, 0);
        if ($year > 0) {
            $tenant->fiscalYears->add(FiscalYear::create(
                $tenant->ids->next(),
                $year,
                CalendarDate::of(sprintf('%04d-01-01', $year)),
                CalendarDate::of(sprintf('%04d-12-31', $year)),
            ));
        }

        $rules->applyTo($tenant);

        return [
            'tenant' => $tenant,
            'result' => [
                'id' => $tenant->id->value,
                'name' => $tenant->name,
                'profile' => [
                    'id' => $profileId,
                    'version' => is_string($profile['version'] ?? null) ? $profile['version'] : '',
                ],
                'accountCount' => $accountCount,
                'taxationMethod' => $taxProfile->taxationMethod(),
            ],
        ];
    }

    /**
     * @return array<mixed>|null
     */
    private function findById(string $module, string $id): ?array
    {
        foreach (is_array($this->ruleModules[$module] ?? null) ? $this->ruleModules[$module] : [] as $candidate) {
            if (is_array($candidate) && ($candidate['id'] ?? null) === $id) {
                return $candidate;
            }
        }

        return null;
    }
}
