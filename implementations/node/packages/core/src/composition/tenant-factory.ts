import { DomainError } from '../domain-error.js';
import { Account } from '../substrate/account.js';
import { FiscalYear } from '../substrate/fiscal-year.js';
import { isAccountType } from '../substrate/types.js';
import type { MappingRegistry } from '../policies/projection/mapping/mapping-registry.js';
import { AccountNumber } from '../substrate/account-number.js';
import { CalendarDate } from '../substrate/calendar-date.js';
import type { Clock } from '../substrate/clock.js';
import type { Currency } from '../substrate/currency.js';
import type { IdGenerator } from '../substrate/id-generator.js';
import { TaxCodeRegistry } from '../policies/expansion/tax/tax-code-registry.js';
import type { TaxProfile } from '../policies/expansion/tax/tax-profile.js';
import type { AccountCombinationRegistry } from '../policies/constraint/account-combination-registry.js';
import type { DimensionRegistry } from '../policies/constraint/dimension-registry.js';
import { RuleBundle } from './rule-bundle.js';
import { Tenant } from './tenant.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * `createTenant` (SF-01): create a tenant from a profile — immediately postable. Profiles
 * are versioned rule-module data; the tenant pins the version.
 */
/**
 * How a tenant is actually constructed. The signature is `Tenant.inMemory`'s, positionally — see
 * `TenantPortSet` on why this is a parameter at all.
 */
export type TenantPortSet = (
  name: string,
  baseCurrency: Currency,
  clock: Clock,
  ids: IdGenerator,
  dimensions: DimensionRegistry,
  taxCodes: TaxCodeRegistry,
  taxProfile: TaxProfile,
  mappings: MappingRegistry,
  taxRoundingGranularity?: string,
  packIdentity?: { id: string; version: string } | null,
  actorAuthentication?: { declared: boolean; method: string | null } | null,
  combinations?: AccountCombinationRegistry,
) => Tenant;

export class TenantFactory {
  /**
   * **The port set is injected (IMPL-051).** This class used to call `Tenant.inMemory` directly,
   * which made a composition root that could compose exactly one thing — and the cost was not
   * theoretical: the conformance runner's `--subject=database` swaps the port set through a builder,
   * that builder was consulted on the `setup` path and *not* here, so **every pack fixture ran in
   * memory in both subjects**. The entire pack layer — resolver, modules, all three policy kinds —
   * had never been executed against real persistence, and two fixtures that pin exactly the
   * behaviour a reported defect broke stayed green throughout.
   *
   * Defaulted to `Tenant.inMemory`, so no existing caller moves; an embedding that wants a
   * database-backed tenant from a pack now has the seam it needs, which is the point of a factory.
   */
  constructor(
    private readonly ruleModules: Record<string, unknown>,
    private readonly clock: Clock,
    private readonly ids: IdGenerator,
    private readonly buildTenant: TenantPortSet = Tenant.inMemory.bind(Tenant),
  ) {}

  create(input: Record<string, unknown>): { tenant: Tenant; result: Record<string, unknown> } {
    const profileId = asString(input.profile) ?? '';
    const profile = this.findById('profiles', profileId);
    if (profile === null) {
      throw new DomainError('E_PROFILE_UNKNOWN', `Profile "${profileId}" does not exist`);
    }

    const coaId = asString(profile.chartOfAccounts) ?? '';
    const coa = this.findById('chartsOfAccounts', coaId);
    if (coa === null) {
      throw new DomainError('E_PROFILE_UNKNOWN', `Chart of accounts "${coaId}" of the profile is missing`);
    }

    const wantedCodes = Array.isArray(profile.taxCodes) ? profile.taxCodes : [];
    const allTaxCodes = Array.isArray(this.ruleModules.taxCodes) ? this.ruleModules.taxCodes : [];
    const taxCodeData = allTaxCodes.filter(
      (code): code is Record<string, unknown> => isRecord(code) && wantedCodes.includes(code.code),
    );

    const rules = new RuleBundle(this.ruleModules);
    const taxProfile = rules.taxProfile(isRecord(profile.defaults) ? profile.defaults : {});

    const tenant = this.buildTenant(
      asString(input.name) ?? 'Tenant',
      rules.currency(asString(input.baseCurrency) ?? 'EUR'),
      this.clock,
      this.ids,
      rules.dimensions(),
      TaxCodeRegistry.fromData(taxCodeData),
      taxProfile,
      rules.mappings(),
      rules.taxRoundingGranularity(),
      rules.packIdentity(),
      null,
      rules.combinations(),
    );

    let accountCount = 0;
    for (const accountData of Array.isArray(coa.accounts) ? coa.accounts : []) {
      if (!isRecord(accountData)) continue;
      const type = accountData.type;
      if (!isAccountType(type)) continue;
      tenant.accounts.add(
        new Account(
          tenant.ids.next(),
          AccountNumber.of(asString(accountData.number) ?? ''),
          asString(accountData.name) ?? '',
          type,
          asString(accountData.subtype),
          'active',
        ),
      );
      accountCount++;
    }

    const year = typeof input.firstFiscalYear === 'number' ? input.firstFiscalYear : 0;
    if (year > 0) {
      const y = String(year).padStart(4, '0');
      tenant.fiscalYears.add(
        FiscalYear.create(tenant.ids.next(), year, CalendarDate.of(`${y}-01-01`), CalendarDate.of(`${y}-12-31`)),
      );
    }

    rules.applyTo(tenant);

    return {
      tenant,
      result: {
        id: tenant.id.value,
        name: tenant.name,
        profile: { id: profileId, version: asString(profile.version) ?? '' },
        accountCount,
        taxationMethod: taxProfile.taxationMethod(),
      },
    };
  }

  private findById(module: string, id: string): Record<string, unknown> | null {
    const list = Array.isArray(this.ruleModules[module]) ? (this.ruleModules[module] as unknown[]) : [];
    for (const candidate of list) {
      if (isRecord(candidate) && candidate.id === id) return candidate;
    }
    return null;
  }
}
