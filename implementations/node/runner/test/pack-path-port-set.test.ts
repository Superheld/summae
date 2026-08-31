import { Tenant } from '@superheld/summae-core';
import { describe, expect, it } from 'vitest';
import { CoreSubject } from '../src/subject/core-subject.js';
import { DatabaseSubjectFactory } from '../src/subject/database-subject-factory.js';

/**
 * IMPL-051: `createTenant` with a pack builds through the **injected** port set, like every other
 * path.
 *
 * **What this guards is a hole that no fixture could see, and it lasted as long as packs have.**
 * `--subject=database` swaps the port set by handing `CoreSubject` a builder. The `setup` path
 * honoured it; the pack path went through `TenantFactory`, which called `Tenant.inMemory` itself —
 * so **every pack fixture ran in memory in both subjects**. The resolver, the modules and all three
 * policy kinds had never once been executed against real persistence, and the two fixtures that pin
 * the behaviour a reported defect broke (`xx-10-constraint-rules-readable`,
 * `de-entgeltminderung-erzwungen-current`) were green throughout, because the run that would have
 * failed never reached them.
 *
 * The acceptance criterion the finding named was exactly this: those fixtures must be *able* to
 * fail under `--subject=database`. A green suite does not show that — a suite that never runs the
 * code is green too — so the test is that the builder is **called**, with the pack's data in it.
 *
 * PHP twin: `runner/tests/PackPathPortSetTest.php`.
 */
describe('the pack path uses the injected port set', () => {
  it('calls the builder rather than constructing an in-memory tenant itself', () => {
    const calls: unknown[][] = [];
    const subject = new CoreSubject((...args) => {
      calls.push(args);
      // Built in memory afterwards: this case is about *who* is asked, not which ports come back.
      return Tenant.inMemory(...args);
    });

    subject.setup({});
    subject.execute('createTenant', { pack: 'de', name: 'Pack GmbH', baseCurrency: 'EUR' });

    expect(calls.length, 'the pack path built a tenant without asking the builder').toBe(1);
  });

  /**
   * The trailing pack arguments matter as much as the call: `taxRoundingGranularity` reached the
   * database adapter *nowhere* once before (0.12.0), and a pack asking for per-line rounding got
   * per-voucher rounding as soon as it ran against a database — two setups, different tax, same
   * input.
   */
  it('hands the builder the pack data, not just a name', () => {
    const calls: unknown[][] = [];
    const subject = new CoreSubject((...args) => {
      calls.push(args);
      return Tenant.inMemory(...args);
    });

    subject.setup({});
    subject.execute('createTenant', { pack: 'de', name: 'Pack GmbH', baseCurrency: 'EUR' });

    const [args] = calls;
    expect(args).toBeDefined();
    // 9th = taxRoundingGranularity, 10th = packIdentity, 12th = the constraint registry.
    expect(typeof args![8]).toBe('string');
    expect(args![9], 'the tenant must pin the pack it was built from').not.toBeNull();
    expect(args![11], 'the pack ships constraint rules and they must reach the tenant').toBeDefined();
  });

  /** End to end: the same call under the database subject really writes to a database. */
  it('produces a database-backed tenant under the database subject', () => {
    const subject = new DatabaseSubjectFactory().create();
    subject.setup({});

    const created = subject.execute('createTenant', { pack: 'de', name: 'Pack GmbH', baseCurrency: 'EUR' });
    const tenantId = String(created.id);
    expect(tenantId).not.toBe('');

    // A pack tenant comes with the pack's chart. Reading it back goes through the repository the
    // builder wired — in memory this passes either way, which is why the two cases above exist.
    const accounts = subject.project('accounts', { tenant: tenantId });
    expect(Array.isArray(accounts.accounts)).toBe(true);
    expect((accounts.accounts as unknown[]).length).toBeGreaterThan(0);
  });
});
