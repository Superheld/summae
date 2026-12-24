import { Currency, FixedClock, type Tenant, TenantOperations, Uuid, UuidV7IdGenerator } from '@superheld/summae-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { installSchema } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/**
 * What a hundred thousand entries need (IMPL-076, NF-7.2): the journal is read in portions, and what a
 * report asks the store does not grow with the number of entries.
 *
 * The second one is counted rather than timed. A slow query is a matter of the machine; a query per
 * posting line is a defect on every machine, and on a fast one nobody sees it.
 *
 * PHP twin: `ReadingInPortionsTest`.
 */
let db: SyncDb;
let tenant: Tenant;
let ops: TenantOperations;

const eur = (amount: string) => ({ amount, currency: 'EUR' });
const line = (account: string, side: string, amount: string) => ({ account, side, money: eur(amount) });

function post(number: string, lines: unknown[]): { entry: { id: string }; openItemsCreated: Array<{ id: string }> } {
  return ops.execute('postVoucher', {
    voucher: { voucherNumber: number, voucherDate: '2026-03-01' },
    entryDate: '2026-03-01',
    text: number,
    lines,
  }) as never;
}
const sale = (number: string) => post(number, [line('1400', 'debit', '10.00'), line('8400', 'credit', '10.00')]);

beforeEach(() => {
  db = new SyncDb();
  installSchema(db);
  const clock = FixedClock.at('2026-03-02T09:00:00Z');
  tenant = DatabaseTenantFactory.build(db, clock, new UuidV7IdGenerator(clock), {
    name: 'Portions GmbH',
    baseCurrency: Currency.of('EUR'),
  });
  ops = new TenantOperations(tenant);
  ops.execute('createFiscalYear', { year: 2026, start: '2026-01-01', end: '2026-12-31' });
  ops.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset', subtype: 'bank' });
  ops.execute('createAccount', { number: '1400', name: 'Receivables', type: 'asset', subtype: 'ar' });
  ops.execute('createAccount', { number: '8400', name: 'Revenue', type: 'revenue' });
});
afterEach(() => db.close());

describe('reading in portions', () => {
  it('answers with every entry once and in order, across the edge of a portion', () => {
    for (let i = 1; i <= 1001; i += 1) sale(`S-${i}`);

    const expected = Array.from({ length: 1001 }, (_, i) => i + 1);
    expect(Array.from(tenant.journal.all(), (entry) => entry.sequenceNumber)).toEqual(expected);
    expect(Array.from(tenant.journal.forFiscalYear(2026), (entry) => entry.sequenceNumber)).toEqual(expected);
    expect(ops.project('auditTrailIntegrity', {})).toMatchObject({ intact: true, breaks: [] });
  });

  it('answers with nothing for a tenant that has nothing yet', () => {
    const clock = FixedClock.at('2026-03-02T09:00:00Z');
    const empty = DatabaseTenantFactory.build(db, clock, new UuidV7IdGenerator(clock), {
      name: 'Empty GmbH',
      baseCurrency: Currency.of('EUR'),
    });

    expect([...empty.journal.all()]).toEqual([]);
    expect([...empty.journal.forFiscalYear(2026)]).toEqual([]);
    expect([...empty.vouchers.all()]).toEqual([]);
    expect([...empty.audit.all()]).toEqual([]);
  });

  it('leaves out what is posted while somebody reads', () => {
    sale('S-1');
    sale('S-2');

    let read = 0;
    for (const _entry of tenant.journal.all()) {
      read += 1;
      sale(`during-${read}`);
    }
    expect(read).toBe(2);
  });

  it('names the items an entry has settled, and only those', () => {
    const [first, second] = [sale('S-1'), sale('S-2')];
    sale('S-3');
    const payment = post('P-1', [line('1200', 'debit', '20.00'), line('1400', 'credit', '20.00')]);
    const items = [first, second].map((invoice) => invoice.openItemsCreated[0]!.id);
    ops.execute('settle', {
      entryId: payment.entry.id,
      allocations: items.map((openItemId) => ({ openItemId, money: eur('10.00') })),
    });

    const settled = (id: string) => tenant.openItems.settledBy(Uuid.fromString(id)).map((item) => item.id.value);
    expect(settled(payment.entry.id)).toEqual([...items].sort());
    expect(settled(first.entry.id)).toEqual([]);
  });

  it.each([
    ['trialBalance', { fiscalYear: 2026 }],
    ['vatReturn', { year: 2026 }],
    ['openItems', {}],
  ])('%s asks the store as often for forty entries as for four', (projection, params) => {
    const queries = (): number => {
      const spy = vi.spyOn(db, 'all');
      ops.project(projection, params);
      const calls = spy.mock.calls.length;
      spy.mockRestore();
      return calls;
    };
    const settledSale = (n: number): void => {
      const invoice = sale(`S-${n}`);
      const payment = post(`P-${n}`, [line('1200', 'debit', '10.00'), line('1400', 'credit', '10.00')]);
      ops.execute('settle', {
        entryId: payment.entry.id,
        allocations: [{ openItemId: invoice.openItemsCreated[0]!.id, money: eur('10.00') }],
      });
    };

    settledSale(1);
    settledSale(2);
    const few = queries();
    for (let n = 3; n <= 20; n += 1) settledSale(n);
    expect(queries()).toBe(few);
  });
});
