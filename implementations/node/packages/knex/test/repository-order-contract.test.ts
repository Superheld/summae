import {
  type Account,
  type Asset,
  type CostingRun,
  Currency,
  type Deferral,
  FixedClock,
  type FiscalYear,
  type InventoryValuation,
  type ReceivablesValuation,
  type JournalEntry,
  type OpenItem,
  type Partner,
  type Provision,
  type Tenant,
  TenantOperations,
  Uuid,
  UuidV7IdGenerator,
  type Voucher,
} from '@superheld/summae-core';
import { beforeEach, describe, expect, it } from 'vitest';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { installSchema, TABLE_PREFIX } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/**
 * IMPL-048: the order of a repository read is a contract, not a property of SQLite.
 *
 * The two adapters used to agree by coincidence. This side ordered nine reads by `ORDER BY rowid`,
 * a column no other engine has; the PHP side ordered three of the same reads by nothing at all and
 * got scan order back. `journalExport` emits its `vouchers` and `partners` streams in repository
 * order and sorts nothing itself, so byte identity of the normative export rested on two adapters
 * having independently picked the same sort — which they had, because UUIDv7 is time-ordered and id
 * order therefore equalled insertion order.
 *
 * The contract is on the ports (`packages/core/src/port.ts` carries the block). This test is the
 * part a document cannot do: it makes the store adversarial. Every `summae_*` table is emptied and
 * re-inserted **backwards**, so SQLite's scan order is the exact opposite of the documented one, and
 * then every read has to come back exactly as it did before. A repository that lets its order come
 * out of the query fails here and only here — `--subject=database` and the cross-test would both
 * stay green, because neither ever asks the store to answer in a different order than it happens to.
 *
 * The ids make it sharp by accident of the setup, and it is worth naming: the tenant runs on a
 * `FixedClock`, so every UUIDv7 in these books shares a timestamp and differs only in its random
 * tail. Insertion order and id order genuinely diverge here, which is the one place in the suite
 * where they do.
 *
 * PHP twin: `packages/laravel/tests/RepositoryOrderContractTest.php`.
 */
const TENANT = '0195f000-0000-7000-8000-0000000048aa';

let db: SyncDb;

beforeEach(() => {
  db = new SyncDb(':memory:');
  installSchema(db);
});

function tenant(): Tenant {
  const clock = FixedClock.at('2026-06-07T12:00:00+02:00');
  return DatabaseTenantFactory.build(db, clock, new UuidV7IdGenerator(clock), {
    tenantId: Uuid.fromString(TENANT),
    name: 'Adapter GmbH',
    baseCurrency: Currency.of('EUR'),
  });
}

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

/**
 * The sort key of every multi-record read, per repository — strings throughout, so one comparison
 * decides them all. Integers are zero-padded for exactly that reason; the padding is the test's,
 * never the contract's.
 */
function readEverything(t: Tenant): Record<string, string[]> {
  return {
    accounts: t.accounts.all().map((account: Account) => account.number.value),
    fiscalYears: t.fiscalYears.all().map((year: FiscalYear) => pad(year.year, 4)),
    journal: Array.from(
      t.journal.all(),
      (entry: JournalEntry) => `${pad(entry.periodRef.fiscalYear, 4)}-${pad(entry.sequenceNumber, 6)}`,
    ),
    'journal.forFiscalYear': Array.from(t.journal.forFiscalYear(2026), (entry: JournalEntry) =>
      pad(entry.sequenceNumber, 6),
    ),
    vouchers: [...t.vouchers.all()].map((voucher: Voucher) => voucher.id.value),
    openItems: t.openItems.all().map((item: OpenItem) => item.id.value),
    partners: t.partners.all().map((partner: Partner) => `${partner.name()} ${partner.id.value}`),
    assets: t.assets.all().map((asset: Asset) => asset.id.value),
    provisions: t.provisions.all().map((provision: Provision) => provision.id.value),
    deferrals: t.deferrals.all().map((deferral: Deferral) => deferral.id.value),
    costingRuns: t.costingRuns
      .all()
      .map(
        (run: CostingRun) =>
          `${pad(run.period.fiscalYear, 4)}-${pad(run.period.period, 2)}-${pad(run.version, 3)}`,
      ),
    inventoryValuations: t.inventoryValuations
      .all()
      .map(
        (valuation: InventoryValuation) =>
          `${pad(valuation.period.fiscalYear, 4)}-${pad(valuation.period.period, 2)}-${pad(valuation.version, 3)}`,
      ),
    receivablesValuations: t.receivablesValuations
      .all()
      .map((valuation: ReceivablesValuation) => `${valuation.valuationDate.iso}-${pad(valuation.version, 3)}`),
    // The one read that is not an `all()`: the open items of a single posting, whose order is the
    // line index the receivables arose from. Taken from the posting that produced the most of them,
    // so the assertion has something to compare.
    'openItems.byOriginEntry': t.openItems
      .byOriginEntry(busiestOrigin(t))
      .map((item: OpenItem) => pad(item.originLineIndex, 4)),
  };
}

/** The posting that opened the most items — the only one whose `byOriginEntry` can be out of order. */
function busiestOrigin(t: Tenant): Uuid {
  const counts = new Map<string, { id: Uuid; n: number }>();
  for (const item of t.openItems.all()) {
    const seen = counts.get(item.originEntryId.value);
    counts.set(item.originEntryId.value, { id: item.originEntryId, n: (seen?.n ?? 0) + 1 });
  }
  const busiest = [...counts.values()].sort((a, b) => b.n - a.n)[0];
  if (busiest === undefined) throw new Error('the books opened no items at all');
  return busiest.id;
}

/**
 * Empty every `summae_*` table and put the rows back in reverse — so the physical order SQLite scans
 * is the opposite of the documented one. Column values are preserved verbatim, which matters for
 * `audit_log`: its `seq` is the order the trail is defined by, and rewriting it would be changing
 * the answer rather than the question.
 */
function reversePhysicalRowOrder(): void {
  const tables = db
    .all(db.table('sqlite_master').where('type', 'table').where('name', 'like', `${TABLE_PREFIX}%`))
    .map((row) => String(row.name));

  expect(tables.length).toBeGreaterThanOrEqual(13);

  for (const table of tables) {
    const stored = db.all(db.table(table));
    if (stored.length === 0) continue;

    db.run(db.table(table).delete());
    for (const row of [...stored].reverse()) {
      db.run(db.table(table).insert(row));
    }
  }
}

function voucherId(ops: TenantOperations, number: string, date: string): string {
  return (
    ops.execute('createVoucher', { voucher: { voucherNumber: number, voucherDate: date } }) as {
      id: string;
    }
  ).id;
}

/**
 * Books that reach every repository — two of everything, because a single record is in order
 * whatever the adapter does.
 */
function writeBooks(t: Tenant): void {
  const ops = new TenantOperations(t);

  ops.execute('createFiscalYear', { year: 2026, start: '2026-01-01', end: '2026-12-31' });
  ops.execute('createFiscalYear', { year: 2027, start: '2027-01-01', end: '2027-12-31' });

  for (const account of [
    { number: '1200', name: 'Bank', type: 'asset', subtype: 'bank' },
    { number: '1400', name: 'Forderungen', type: 'asset', subtype: 'ar' },
    { number: '0480', name: 'Anlagen', type: 'asset', subtype: 'fixed_asset' },
    { number: '1120', name: 'Fertige Erzeugnisse', type: 'asset', subtype: 'inventory' },
    { number: '1900', name: 'Aktive RAP', type: 'asset' },
    { number: '3600', name: 'Rückstellungen', type: 'liability', subtype: 'provision' },
    { number: '4100', name: 'Bestandsveränderungen', type: 'revenue' },
    { number: '1480', name: 'Einzelwertberichtigungen', type: 'asset' },
    { number: '1490', name: 'Pauschalwertberichtigung', type: 'asset' },
    { number: '4830', name: 'AfA', type: 'expense' },
    { number: '4855', name: 'GWG', type: 'expense' },
    { number: '4900', name: 'Erträge', type: 'revenue' },
    { number: '6000', name: 'Aufwand', type: 'expense' },
    { number: '6080', name: 'Versicherungen', type: 'expense' },
    { number: '6800', name: 'Zuführung', type: 'expense' },
    { number: '8400', name: 'Erlöse', type: 'revenue' },
  ]) {
    ops.execute('createAccount', account);
  }

  // Created in the order that is NOT the documented one, so the sort has something to do.
  for (const name of ['Zeta Handel GmbH', 'Alpha Bau AG']) {
    ops.execute('createPartner', { name, kind: 'customer' });
  }

  // Two receivables from one posting: `byOriginEntry` is ordered by line index.
  ops.execute('post', {
    entryDate: '2026-03-01',
    voucherId: voucherId(ops, 'AR-1', '2026-03-01'),
    text: 'Ausgangsrechnung, zwei Positionen',
    lines: [
      { account: '1400', side: 'debit', money: { amount: '600.00', currency: 'EUR' } },
      { account: '1400', side: 'debit', money: { amount: '400.00', currency: 'EUR' } },
      { account: '8400', side: 'credit', money: { amount: '1000.00', currency: 'EUR' } },
    ],
  });

  ops.execute('post', {
    entryDate: '2026-04-02',
    voucherId: voucherId(ops, 'AR-2', '2026-04-02'),
    text: 'Zweite Ausgangsrechnung',
    lines: [
      { account: '1400', side: 'debit', money: { amount: '250.00', currency: 'EUR' } },
      { account: '8400', side: 'credit', money: { amount: '250.00', currency: 'EUR' } },
    ],
  });

  // A second fiscal year, so `journal.all()` has something to order across years.
  ops.execute('post', {
    entryDate: '2027-01-05',
    voucherId: voucherId(ops, 'AR-3', '2027-01-05'),
    text: 'Ausgangsrechnung im Folgejahr',
    lines: [
      { account: '1400', side: 'debit', money: { amount: '100.00', currency: 'EUR' } },
      { account: '8400', side: 'credit', money: { amount: '100.00', currency: 'EUR' } },
    ],
  });

  writeAssets(t, ops);
  writeProvisions(t, ops);
  writeDeferrals(t, ops);
  writeCostingAndInventory(t, ops);
}

function writeAssets(t: Tenant, ops: TenantOperations): void {
  t.assetService.setRuleModule({
    gwgThresholds: [
      {
        validFrom: '2018-01-01',
        validTo: null,
        immediateMax: '800.00',
        poolMin: '250.01',
        poolMax: '1000.00',
        poolYears: 5,
      },
    ],
    usefulLife: [{ assetClass: 'it-hardware', months: 36 }],
    assetAccounts: {
      acquisitionCounterAccount: '1200',
      depreciationExpenseAccount: '4830',
      disposalLossAccount: '4855',
      disposalProceedsAccount: '4855',
      gwgExpenseAccount: '4855',
    },
  });

  for (const [name, cost] of [
    ['Laptop', '3000.00'],
    ['Server', '9000.00'],
  ] as const) {
    ops.execute('acquireAsset', {
      name,
      assetClass: 'it-hardware',
      assetAccount: '0480',
      acquisitionCost: { amount: cost, currency: 'EUR' },
      acquiredOn: '2026-04-01',
      voucherId: voucherId(ops, `ER-${name}`, '2026-04-01'),
      gwgChoice: 'auto',
    });
  }
}

function writeProvisions(t: Tenant, ops: TenantOperations): void {
  t.provisionService.setRuleModule({
    provisions: {
      accounts: [{ account: '3600', expenseAccount: '6800', releaseAccount: '4900' }],
      discounting: { fromMonths: 12, basis: 'test' },
    },
  });

  for (const [reason, amount] of [
    ['Prozessrisiko', '5000.00'],
    ['Gewährleistung', '1500.00'],
  ] as const) {
    ops.execute('recognizeProvision', {
      account: '3600',
      reason,
      amount: { amount, currency: 'EUR' },
      recognizedOn: '2026-06-30',
    });
  }
}

function writeDeferrals(t: Tenant, ops: TenantOperations): void {
  t.deferralService.setRuleModule({
    deferrals: { kinds: [{ kind: 'prepaidExpense', account: '1900' }] },
  });

  for (const [reason, amount] of [
    ['Versicherung', '1200.00'],
    ['Wartung', '600.00'],
  ] as const) {
    ops.execute('recognizeDeferral', {
      kind: 'prepaidExpense',
      reason,
      counterAccount: '6080',
      amount: { amount, currency: 'EUR' },
      recognizedOn: '2026-01-01',
      firstFiscalYear: 2026,
      firstPeriod: 1,
      periods: 12,
    });
  }
}

function writeCostingAndInventory(t: Tenant, ops: TenantOperations): void {
  ops.execute('defineDimensionType', { code: 'costCenter' });
  ops.execute('defineDimensionValue', { type: 'costCenter', code: 'K100' });
  ops.execute('setAllocationScheme', { method: 'step_ladder', steps: [] });

  ops.execute('post', {
    entryDate: '2026-01-20',
    voucherId: voucherId(ops, 'ER-K100', '2026-01-20'),
    text: 'Kosten der Stelle K100',
    lines: [
      {
        account: '6000',
        side: 'debit',
        money: { amount: '240.00', currency: 'EUR' },
        dimensions: [{ type: 'costCenter', code: 'K100' }],
      },
      { account: '1200', side: 'credit', money: { amount: '240.00', currency: 'EUR' } },
    ],
  });

  // Two runs of the same period: version 1 and version 2, which is what the order is over.
  ops.execute('runCosting', { fiscalYear: 2026, period: 1 });
  ops.execute('runCosting', { fiscalYear: 2026, period: 1 });

  t.inventory.setRuleModule({
    inventory: { categories: [{ account: '1120', changeAccount: '4100' }] },
  });
  for (const quantity of ['400', '450']) {
    ops.execute('valuateInventory', {
      fiscalYear: 2026,
      period: 12,
      valuationDate: '2026-12-31',
      categories: [{ account: '1120', quantity, unitCost: '12.50' }],
    });
  }

  t.receivables.setRuleModule({
    receivables: {
      specificAllowanceAccount: '1480',
      generalAllowanceAccount: '1490',
      expenseAccount: '6000',
      incomeAccount: '4900',
    },
  });
  // Not in the order of their days, and one day twice.
  for (const valuationDate of ['2026-12-31', '2026-06-30', '2026-12-31']) {
    ops.execute('valuateReceivables', { valuationDate, generalRate: '1' });
  }
}

describe('repository order contract (IMPL-048)', () => {
  it('keeps every order when the store hands rows back backwards', () => {
    writeBooks(tenant());

    const before = readEverything(tenant());
    reversePhysicalRowOrder();
    const after = readEverything(tenant());

    for (const [repository, keys] of Object.entries(before)) {
      expect(
        after[repository],
        `${repository} changed its order when the store returned rows backwards`,
      ).toEqual(keys);
    }
  });

  it('returns every read in its documented order', () => {
    writeBooks(tenant());

    for (const [repository, keys] of Object.entries(readEverything(tenant()))) {
      expect(
        keys.length,
        `${repository} has fewer than two records — the order assertion would be vacuous`,
      ).toBeGreaterThan(1);
      expect(keys, `${repository} is not in its documented order`).toEqual([...keys].sort());
    }
  });

  /**
   * The audit trail's order is its hash chain, which is a stronger statement than "sorted": every
   * record names its predecessor, so a trail read out of order does not merely look wrong, it stops
   * verifying.
   */
  it('reads the audit trail back as a chain after the rows are reversed', () => {
    writeBooks(tenant());
    reversePhysicalRowOrder();

    const records = [...tenant().audit.all()];
    expect(records.length).toBeGreaterThan(1);

    let previous: string | null = null;
    records.forEach((record, index) => {
      expect(
        record.previousRecordHash,
        `audit record ${index} is not linked behind its predecessor`,
      ).toBe(previous);
      previous = record.recordHash;
    });
  });
});
