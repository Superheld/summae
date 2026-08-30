import {
  AccountCombinationRegistry,
  type Clock,
  Currency,
  DeterministicIdGenerator,
  FixedClock,
  type Tenant,
  TenantOperations,
} from '@superheld/summae-core';
import { describe, expect, it } from 'vitest';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { installSchema } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/**
 * The constraint socket's second and third predicates, run against **real persistence**
 * (F-CORE-042/047).
 *
 * **Why this exists, and it is the same reason the persisted audit contract does.** The socket was
 * built in 0.16.0 and the German pack shipped three rules for it in 0.18.0 — § 17 UStG, § 19, and
 * no private withdrawal on a capital company's `2400`. None of them was in force behind a database
 * and none of them could be: `Tenant.fromPorts` grew a thirteenth parameter for the registry and
 * this factory called twelve. Nothing failed to compile. Every fixture that exercises those rules
 * runs the pack path, which builds `Tenant.inMemory`, so the entire gate stayed green while the one
 * setup a product actually ships in refused nothing.
 *
 * It was found from outside, by an application that read `tenantConfiguration` back and compared it
 * against the rules the pack declares (app finding F-34). That comparison is what this test is: the
 * registry goes in, and the tenant must both REPORT it and ENFORCE it.
 *
 * Third instance of one mechanism in this factory — the optional AuditWriter left off for three
 * services, `taxRoundingGranularity` not accepted at all, and now this — so the test is written
 * against the mechanism rather than against the bug: pack data that goes in has to come out.
 *
 * PHP twin: `packages/laravel/tests/ConstraintRulesPersistedTest.php`.
 */
function persistedTenant(clock: Clock, combinations?: AccountCombinationRegistry): Tenant {
  const db = new SyncDb(':memory:');
  installSchema(db);

  return DatabaseTenantFactory.build(db, clock, new DeterministicIdGenerator(clock), {
    name: 'Constraint GmbH',
    baseCurrency: Currency.of('EUR'),
    // Spread rather than `combinations` outright: `exactOptionalPropertyTypes` treats a present
    // key holding `undefined` as a different thing from an absent one, and the second test is
    // precisely about the absent case.
    ...(combinations === undefined ? {} : { combinations }),
  });
}

/** The shipped `de-entgeltminderung` rule, verbatim: a granted discount must carry its VAT correction. */
const REDUCTION_RULE = {
  whenAccountIn: { from: '4020', to: '4020' },
  requireAccountIn: { from: '3100', to: '3110' },
};

/** The shipped `de-kapitalgesellschaft` shape: an account this tenant may not post at all. */
const USAGE_RULE = { forbidAccountIn: { from: '2400', to: '2400' } };

describe('a database tenant carries the pack’s constraint rules', () => {
  it('reports them through tenantConfiguration', () => {
    const tenant = persistedTenant(
      FixedClock.at('2026-01-01T00:00:00Z'),
      AccountCombinationRegistry.fromData([REDUCTION_RULE], [USAGE_RULE]),
    );

    const config = new TenantOperations(tenant).project('tenantConfiguration', {}) as {
      accountCombinationRules: unknown[];
      accountUsageRules: unknown[];
    };

    expect(config.accountCombinationRules).toStrictEqual([REDUCTION_RULE]);
    expect(config.accountUsageRules).toStrictEqual([USAGE_RULE]);
  });

  it('reports empty lists when the pack declares none, so an empty answer still means something', () => {
    const tenant = persistedTenant(FixedClock.at('2026-01-01T00:00:00Z'));

    const config = new TenantOperations(tenant).project('tenantConfiguration', {}) as {
      accountCombinationRules: unknown[];
      accountUsageRules: unknown[];
    };

    expect(config.accountCombinationRules).toStrictEqual([]);
    expect(config.accountUsageRules).toStrictEqual([]);
  });
});
