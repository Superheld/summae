import { describe, expect, it } from 'vitest';
import {
  type Clock,
  DeterministicIdGenerator,
  type IdGenerator,
  type Tenant,
  TenantOperations,
  type Uuid,
} from '../src/index.js';
import { AUDITED, freshTenant, type TenantBuilder } from './audit-cases.js';

/**
 * Every operation is one act (IMPL-049): all of its writes, or none.
 *
 * The behaviour a fixture can pin — a refused `postVoucher` leaves no voucher — is one instance.
 * This asks the general question, and asks it of every state-changing operation there is: **break
 * it at each point where it draws an id, and compare the books before and after.** Every object an
 * operation creates and every audit record it writes draws one, so the breaks fall between its
 * writes rather than in front of them.
 *
 * The recipes and the list of operations are the audit contract's (`audit-cases.ts`), which is what
 * makes this complete: a new operation has to be added there or the build fails, and once it is
 * there it is broken here too.
 *
 * A library, like `audit-cases.ts`, and bound twice for the same reason: rolling back in memory and
 * rolling back a database are two different mechanisms, and only one of them is what ships.
 *
 * PHP twin: `AtomicityTest`.
 */

class Fault extends Error {}

/** Hands out the same ids as always, until it is told to break at the n-th one from now. */
class BreakableIds implements IdGenerator {
  private remaining: number | null = null;
  private readonly inner: DeterministicIdGenerator;

  constructor(clock: Clock) {
    this.inner = new DeterministicIdGenerator(clock);
  }

  breakAfter(count: number | null): void {
    this.remaining = count;
  }

  next(): Uuid {
    if (this.remaining !== null) {
      if (this.remaining === 0) throw new Fault('injected');
      this.remaining -= 1;
    }
    return this.inner.next();
  }
}

/** The configuration a tenant holds in this process, next to whatever its ports store. */
export function heldState(tenant: Tenant): unknown[] {
  return [
    tenant.tax.profile(),
    tenant.ledger.dimensionRegistry(),
    tenant.mappings,
    tenant.legalForms,
    tenant.costing.allocationScheme(),
    tenant.costing.reconciliationRules(),
    tenant.configStore?.snapshot(),
  ];
}

/** Every field of every object reachable from `value`, private ones included, as text. */
export function dump(value: unknown): string {
  const seen = new Set<object>();
  const plain = (current: unknown): unknown => {
    if (typeof current === 'function') return '[function]';
    if (current === null || typeof current !== 'object') return current;
    if (seen.has(current)) return '[seen]';
    seen.add(current);
    if (current instanceof Map) return [...current].map(([k, v]) => [plain(k), plain(v)]);
    if (current instanceof Set) return [...current].map(plain);
    if (Array.isArray(current)) return current.map(plain);
    return Object.fromEntries(Object.entries(current).map(([k, v]) => [k, plain(v)]));
  };
  return JSON.stringify(plain(value));
}

export function describeAtomicity(
  label: string,
  buildTenant: TenantBuilder,
  /** What the ports of this binding hold — the one thing the two bindings must read differently. */
  storedState: (tenant: Tenant) => unknown,
): void {
  describe(`every operation is all or nothing (${label})`, () => {
    it.each(AUDITED.map((testCase) => [testCase.op, testCase] as const))('%s', (op, testCase) => {
      let ids!: BreakableIds;
      const tenant = freshTenant(buildTenant, (clock) => (ids = new BreakableIds(clock)));
      const books = () => dump([storedState(tenant), heldState(tenant)]);
      let breaks = 0;

      // Everything the recipe needs beforehand runs untouched; the operation under test is broken
      // at its first id, then its second, and so on until it gets through. That it does get through
      // is half the proof: whatever a failed attempt left behind would be in its way.
      class BreakingOperations extends TenantOperations {
        override execute(name: string, input: Record<string, unknown>): Record<string, unknown> {
          if (name !== op) return super.execute(name, input);

          for (let at = 0; ; at += 1) {
            const before = books();
            ids.breakAfter(at);
            try {
              return super.execute(name, input);
            } catch (error) {
              if (!(error instanceof Fault)) throw error;
              breaks += 1;
              expect(books(), `${op}, broken at id ${at + 1}, must leave the books as they were`).toBe(before);
            } finally {
              ids.breakAfter(null);
            }
          }
        }
      }

      testCase.run(new BreakingOperations(tenant));
      // Every one of these writes an audit record, so every one of them can be broken at least once.
      // Zero would mean the fault never fired and the comparison above never ran.
      expect(breaks, `${op} was never interrupted`).toBeGreaterThan(0);
    });

    it('a bundle is one act, and an inner refusal that is handled costs only itself', () => {
      const tenant = freshTenant(buildTenant);
      const ops = new TenantOperations(tenant);
      const books = () => dump([storedState(tenant), heldState(tenant)]);
      const empty = books();

      expect(() =>
        tenant.atomically(() => {
          ops.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset' });
          ops.execute('defineDimensionType', { code: 'costCenter' });
          throw new Fault('the caller changed its mind');
        }),
      ).toThrow(Fault);
      expect(books()).toBe(empty);

      tenant.atomically(() => {
        ops.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset' });
        expect(() => ops.execute('createAccount', { number: '1200', name: 'Again', type: 'asset' })).toThrow();
        ops.execute('createAccount', { number: '1210', name: 'Bank 2', type: 'asset' });
      });
      const accounts = ops.project('accounts', {}).accounts as Array<{ number: string }>;
      expect(accounts.map((account) => account.number)).toEqual(['1200', '1210']);
      expect(ops.project('auditTrailIntegrity', {}).intact).toBe(true);
    });
  });
}
