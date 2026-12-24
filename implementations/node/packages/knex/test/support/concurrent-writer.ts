import { Currency, SystemClock, TenantOperations, Uuid, UuidV7IdGenerator } from '@superheld/summae-core';
import { DatabaseTenantFactory } from '../../src/database-tenant-factory.js';
import { SyncDb } from '../../src/sync-db.js';

/** One process of `concurrent-writers.test.ts`: opens the shared books and posts into them. */
const [file, tenantId, name, count] = process.argv.slice(2) as [string, string, string, string];

const clock = new SystemClock();
const ops = new TenantOperations(
  DatabaseTenantFactory.build(new SyncDb(file, 30_000), clock, new UuidV7IdGenerator(clock), {
    tenantId: Uuid.fromString(tenantId),
    baseCurrency: Currency.of('EUR'),
  }),
);

for (let i = 1; i <= Number(count); i += 1) {
  ops.execute('postVoucher', {
    voucher: { voucherNumber: `${name}-${i}`, voucherDate: '2026-01-02' },
    entryDate: '2026-01-02',
    text: name,
    lines: [
      { account: '1200', side: 'debit', money: { amount: '1.00', currency: 'EUR' } },
      { account: '8400', side: 'credit', money: { amount: '1.00', currency: 'EUR' } },
    ],
  });
}
