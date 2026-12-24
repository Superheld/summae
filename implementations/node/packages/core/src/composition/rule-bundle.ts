import { AccountCombinationRegistry, type AccountCombinationRuleData, type AccountUsageRuleData } from '../policies/constraint/account-combination-registry.js';
import { DimensionRegistry, type DimensionRuleData, type DimensionTypeData, type DimensionValueData } from '../policies/constraint/dimension-registry.js';
import { TaxCodeRegistry } from '../policies/expansion/tax/tax-code-registry.js';
import { TaxProfile } from '../policies/expansion/tax/tax-profile.js';
import { MappingRegistry } from '../policies/projection/mapping/mapping-registry.js';
import { Currency } from '../substrate/currency.js';
import type { Tenant } from './tenant.js';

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
export class RuleBundle {
  private readonly policy: Record<string, unknown>;

  constructor(private readonly modules: Record<string, unknown>) {
    this.policy = isRecord(modules.packPolicy) ? modules.packPolicy : {};
  }

  /**
   * The pack the bundle was resolved from. An inline bundle has no manifest, so there is nothing to
   * name and the answer says so rather than guessing.
   */
  packIdentity(): { id: string; version: string } | null {
    const pack = isRecord(this.modules.pack) ? this.modules.pack : {};
    return typeof pack.id === 'string' && typeof pack.version === 'string' ? { id: pack.id, version: pack.version } : null;
  }

  /** How many decimals money has is the pack's to say; what it does not say, the currency does. */
  currency(code: string): Currency {
    return Currency.of(code, typeof this.policy.currencyScale === 'number' ? this.policy.currencyScale : undefined);
  }

  taxRoundingGranularity(): string | undefined {
    return typeof this.policy.taxRoundingGranularity === 'string' ? this.policy.taxRoundingGranularity : undefined;
  }

  /**
   * Which filing windows exist is the pack's answer, not the substrate's (SPEC-016). A pack that
   * says nothing gets the substrate's default; one that says something replaces it.
   */
  taxProfile(data: Record<string, unknown>): TaxProfile {
    const periods = this.policy.vatPeriods;
    return TaxProfile.fromData(
      data,
      Array.isArray(periods) ? periods.filter((period): period is string => typeof period === 'string') : null,
    );
  }

  taxCodes(): TaxCodeRegistry {
    return TaxCodeRegistry.fromData(this.records('taxCodes'));
  }

  mappings(): MappingRegistry {
    return MappingRegistry.fromRuleModules(Array.isArray(this.modules.mappings) ? this.modules.mappings : []);
  }

  /**
   * Types and values are the tenant's own master data — a jurisdiction has no opinion about what a
   * company calls its cost centres. Which accounts may not be posted without one is the pack's.
   */
  dimensions(types: DimensionTypeData[] = [], values: DimensionValueData[] = []): DimensionRegistry {
    return DimensionRegistry.fromData(types, values, this.records('dimensionRules') as unknown as DimensionRuleData[]);
  }

  /** Which accounts must or must not meet in one entry, and which may not be used at all. */
  combinations(): AccountCombinationRegistry {
    return AccountCombinationRegistry.fromData(
      this.records('accountCombinationRules') as unknown as AccountCombinationRuleData[],
      this.records('accountUsageRules') as unknown as AccountUsageRuleData[],
    );
  }

  /** The part that is not construction: each service reads its own plug out of the bundle. */
  applyTo(tenant: Tenant): void {
    tenant.assetService.setRuleModule(this.modules);
    tenant.costing.setRuleModule(this.modules);
    tenant.resultAppropriation.setRuleModule(this.modules);
    tenant.legalForms.setRuleModule(this.modules);
    tenant.inventory.setRuleModule(this.modules);
    tenant.receivables.setRuleModule(this.modules);
    tenant.provisionService.setRuleModule(this.modules);
    tenant.deferralService.setRuleModule(this.modules);
    tenant.inputTaxAdjustment.setRuleModule(this.modules);
  }

  private records(key: string): Record<string, unknown>[] {
    const list = this.modules[key];
    return Array.isArray(list) ? list.filter(isRecord) : [];
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
