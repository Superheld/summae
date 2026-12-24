import { Currency, DomainError, FixedClock, TenantOperations, Uuid, UuidV7IdGenerator } from '@superheld/summae-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { installSchema } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/**
 * A pack that changes the decimal places of books that exist (`datenformat.md`, `packPolicy.currencyScale`).
 *
 * The amounts in the books cannot follow: they are append-only. Reading them refused already
 * (`E_AMOUNT_SCALE_MISMATCH`, `amount-scale.test.ts`), but only reading did, so a posting at the new scale
 * went into the books first and the trouble came with the next report.
 *
 * PHP twin: PackScaleChangeTest.
 */
let db: SyncDb;

beforeEach(() => {
  db = new SyncDb(':memory:');
  installSchema(db);
});

function open(scale: number, tenant = '0195f000-0000-7000-8000-00000000cccc'): TenantOperations {
  const clock = FixedClock.at('2026-06-07T12:00:00+02:00');
  return new TenantOperations(
    DatabaseTenantFactory.build(db, clock, new UuidV7IdGenerator(clock), {
      tenantId: Uuid.fromString(tenant),
      baseCurrency: Currency.of('EUR', scale),
    }),
  );
}

function setUp(ops: TenantOperations): void {
  ops.execute('createFiscalYear', { year: 2026, start: '2026-01-01', end: '2026-12-31' });
  ops.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset' });
  ops.execute('createAccount', { number: '8400', name: 'Erlöse', type: 'revenue' });
}

function post(ops: TenantOperations, amount: string): void {
  const voucher = ops.execute('createVoucher', { voucher: { voucherNumber: 'B-1', voucherDate: '2026-03-01' } }) as { id: string };
  ops.execute('post', {
    entryDate: '2026-03-01',
    voucherId: voucher.id,
    text: 'Erlös',
    lines: [
      { account: '1200', side: 'debit', money: { amount, currency: 'EUR' } },
      { account: '8400', side: 'credit', money: { amount, currency: 'EUR' } },
    ],
  });
}

describe('a pack that changes the decimal places', () => {
  it('does not open books that have postings at another scale', () => {
    const ops = open(2);
    setUp(ops);
    post(ops, '100.00');

    try {
      open(3);
      expect.unreachable('the next posting would go into the books at another scale');
    } catch (error) {
      expect((error as DomainError).errorCode).toBe('E_POLICY_INVALID');
      expect((error as DomainError).details).toEqual({ stored: 2, currencyScale: 3 });
    }
    expect(() => open(0)).toThrow(DomainError);
    expect(open(2).project('trialBalance', { fiscalYear: 2026 })).toBeDefined();
  });

  it('may change as long as nothing is posted, and only looks at its own books', () => {
    const other = open(2, '0195f000-0000-7000-8000-00000000dddd');
    setUp(other);
    post(other, '100.00');

    setUp(open(2));
    const yen = open(0);
    post(yen, '1234');
    expect(() => open(0)).not.toThrow();
  });
});
