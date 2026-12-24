<?php

declare(strict_types=1);

namespace Summae\Core\Composition;

use Summae\Core\Policies\Constraint\AccountCombinationRegistry;
use Summae\Core\Policies\Constraint\DimensionRegistry;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Policies\Expansion\Tax\TaxProfile;
use Summae\Core\Policies\Projection\Mapping\MappingRegistry;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\JsonNumber;
use Summae\Core\Tenant;

/**
 * A resolved rule bundle (`ruleModules`) and everything a tenant takes from it (IMPL-064).
 *
 * The bundle feeds a tenant in two ways: some of it becomes registries the tenant is built with, the
 * rest is handed to eight services afterwards. Every composition root used to do both by hand, and
 * each of them at some point left something out: the database adapter dropped the combination rules
 * for three versions, and the CLI dropped them, the rounding granularity and the money scale until
 * 0.19.0. Nothing failed in either case. A rule that is not wired looks exactly like a rule the pack
 * does not have.
 *
 * So there is one place that knows what is in a bundle. A new plug is added here, and every
 * composition root has it.
 */
final readonly class RuleBundle
{
    /** @var array<mixed> */
    private array $policy;

    /** @param array<string, mixed> $modules */
    public function __construct(
        private array $modules,
    ) {
        $this->policy = is_array($modules['packPolicy'] ?? null) ? $modules['packPolicy'] : [];
    }

    /**
     * The pack the bundle was resolved from. An inline bundle has no manifest, so there is nothing
     * to name and the answer says so rather than guessing.
     *
     * @return array{id: string, version: string}|null
     */
    public function packIdentity(): ?array
    {
        $pack = is_array($this->modules['pack'] ?? null) ? $this->modules['pack'] : [];
        $id = $pack['id'] ?? null;
        $version = $pack['version'] ?? null;

        return is_string($id) && is_string($version) ? ['id' => $id, 'version' => $version] : null;
    }

    /** How many decimals money has is the pack's to say; what it does not say, the currency does. */
    public function currency(string $code): Currency
    {
        return Currency::of($code, JsonNumber::asInteger($this->policy['currencyScale'] ?? null));
    }

    public function taxRoundingGranularity(): ?string
    {
        $granularity = $this->policy['taxRoundingGranularity'] ?? null;

        return is_string($granularity) ? $granularity : null;
    }

    /**
     * Which filing windows exist is the pack's answer, not the substrate's (SPEC-016). A pack that
     * says nothing gets the substrate's default; one that says something replaces it.
     *
     * @param array<mixed> $data
     */
    public function taxProfile(array $data): TaxProfile
    {
        $periods = $this->policy['vatPeriods'] ?? null;

        return TaxProfile::fromData(
            $data,
            is_array($periods) ? array_values(array_filter($periods, is_string(...))) : null,
        );
    }

    public function taxCodes(): TaxCodeRegistry
    {
        return TaxCodeRegistry::fromData($this->records('taxCodes'));
    }

    public function mappings(): MappingRegistry
    {
        $mappings = $this->modules['mappings'] ?? null;

        return MappingRegistry::fromRuleModules(is_array($mappings) ? array_values($mappings) : []);
    }

    /**
     * Types and values are the tenant's own master data — a jurisdiction has no opinion about what
     * a company calls its cost centres. Which accounts may not be posted without one is the pack's.
     *
     * @param list<array{code: string}>                   $types
     * @param list<array{typeCode: string, code: string}> $values
     */
    public function dimensions(array $types = [], array $values = []): DimensionRegistry
    {
        /** @var list<array{accountRange: array{from: string, to: string}, requiredDimension: string}> $rules */
        $rules = $this->records('dimensionRules');

        return DimensionRegistry::fromData($types, $values, $rules);
    }

    /** Which accounts must or must not meet in one entry, and which may not be used at all. */
    public function combinations(): AccountCombinationRegistry
    {
        return AccountCombinationRegistry::fromData(
            $this->records('accountCombinationRules'),
            $this->records('accountUsageRules'),
        );
    }

    /** The part that is not construction: each service reads its own plug out of the bundle. */
    public function applyTo(Tenant $tenant): void
    {
        $tenant->assetService->setRuleModule($this->modules);
        $tenant->costing->setRuleModule($this->modules);
        $tenant->resultAppropriation->setRuleModule($this->modules);
        $tenant->legalForms->setRuleModule($this->modules);
        $tenant->inventory?->setRuleModule($this->modules);
        $tenant->receivables?->setRuleModule($this->modules);
        $tenant->provisionService?->setRuleModule($this->modules);
        $tenant->deferralService?->setRuleModule($this->modules);
        $tenant->inputTaxAdjustment?->setRuleModule($this->modules);
    }

    /** @return list<array<string, mixed>> */
    private function records(string $key): array
    {
        $list = $this->modules[$key] ?? null;
        /** @var list<array<string, mixed>> $records */
        $records = is_array($list) ? array_values(array_filter($list, is_array(...))) : [];

        return $records;
    }
}
