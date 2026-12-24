import {
  Account,
  AccountNumber,
  type AccountRepository,
  type AccountStatus,
  type AccountType,
  Asset,
  type AssetRepository,
  type AssetRoute,
  type AuditChanges,
  AuditRecord,
  type AuditCriteria,
  type AuditTrail,
  CalendarDate,
  compareStrings,
  CostingRun,
  type CostingRunRepository,
  DomainError,
  type Reconciliation,
  InventoryValuation,
  ReceivablesValuation,
  type AllowanceRow,
  type ValuedReceivable,
  type InventoryCategoryRow,
  type InventoryValuationRepository,
  type ReceivablesValuationRepository,
  Provision,
  type ProvisionMovement,
  type ProvisionRepository,
  Deferral,
  type DeferralInstalment,
  type DeferralRelease,
  type DeferralRepository,
  type Currency,
  type EntryStatus,
  FiscalYear,
  type FiscalYearRepository,
  type FiscalYearStatus,
  JournalEntry,
  type JournalRepository,
  OpenItem,
  type OpenItemKind,
  type OpenItemRepository,
  type TenantRecordData,
  type TenantRecordRepository,
  Money,
  type OverheadRate,
  Partner,
  type PartnerRepository,
  Period,
  PeriodRef,
  type ProductionCostResult,
  type RateWarning,
  type PeriodStatus,
  Settlement,
  type SettlementDifferenceKind,
  parseSettlementCause,
  Uuid,
  Voucher,
  type VoucherRepository,
} from '@superheld/summae-core';
import type { Knex } from 'knex';
import * as H from './hydrator.js';
import { TABLE_PREFIX } from './schema-installer.js';
import type { SyncDb } from './sync-db.js';

type Row = Record<string, unknown>;

/** How many rows a read in portions fetches at a time. */
const PORTION = 1000;

/**
 * Reads a result in portions, each starting behind the last key of the one before, so that no query
 * stays open while the caller works on a row.
 *
 * @param query builds the query afresh; everything but the portion is its business
 * @param key a column every engine orders alike (see the order contract in `port.ts`)
 */
function* inPortions(db: SyncDb, query: () => Knex.QueryBuilder, key: string): Generator<Row> {
  // No lower bound at first: a uuid column has no value that sorts before every other one.
  let seen: number | string | null = null;
  for (;;) {
    const portion: Knex.QueryBuilder = seen === null ? query() : query().where(key, '>', seen);
    const rows = db.all(portion.orderBy(key).limit(PORTION));
    yield* rows;
    if (rows.length < PORTION) return;
    seen = (rows[rows.length - 1] as Row)[key] as number | string;
  }
}

function str(row: Row, key: string): string {
  const v = row[key];
  return typeof v === 'string' ? v : '';
}
function strOrNull(row: Row, key: string): string | null {
  const v = row[key];
  return typeof v === 'string' ? v : null;
}
function int(row: Row, key: string): number {
  const v = row[key];
  if (typeof v === 'number') return v;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'string') return Number.parseInt(v, 10);
  return 0;
}

/** Accounts — flat columns (datenformat.md). Unique per tenant via (tenant, number). */
export class DatabaseAccountRepository implements AccountRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  add(account: Account): void {
    this.db.run(
      this.table().insert({
        id: account.id.value,
        tenant_id: this.tenantId.value,
        number: account.number.value,
        name: account.name,
        type: account.type,
        subtype: account.subtype,
        status: account.status(),
        valid_from: account.validFrom?.iso ?? null,
        valid_to: account.validTo?.iso ?? null,
      }),
    );
  }

  save(account: Account): void {
    this.db.run(this.table().where('tenant_id', this.tenantId.value).where('id', account.id.value).update({ name: account.name, status: account.status() }));
  }

  byNumber(number: AccountNumber): Account | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('number', number.value));
    return row === null ? null : this.hydrate(row);
  }

  byId(id: Uuid): Account | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  all(): Account[] {
    return this.rows()
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.number.compareTo(b.number));
  }

  private hydrate(row: Row): Account {
    return new Account(
      Uuid.fromString(str(row, 'id')),
      AccountNumber.of(str(row, 'number')),
      str(row, 'name'),
      str(row, 'type') as AccountType,
      strOrNull(row, 'subtype'),
      str(row, 'status') as AccountStatus,
      H.date(row.valid_from),
      H.date(row.valid_to),
    );
  }

  private rows(): Row[] {
    return this.db.all(this.table().where('tenant_id', this.tenantId.value));
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}accounts`);
  }
}

/** Fiscal years — flat columns + periods as JSON. */
export class DatabaseFiscalYearRepository implements FiscalYearRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  add(fiscalYear: FiscalYear): void {
    this.db.run(
      this.table().insert({
        id: fiscalYear.id.value,
        tenant_id: this.tenantId.value,
        year: fiscalYear.year,
        start: fiscalYear.start.iso,
        end: fiscalYear.end.iso,
        status: fiscalYear.status(),
        periods: this.encodePeriods(fiscalYear),
      }),
    );
  }

  save(fiscalYear: FiscalYear): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', fiscalYear.id.value)
        .update({ status: fiscalYear.status(), periods: this.encodePeriods(fiscalYear) }),
    );
  }

  byYear(year: number): FiscalYear | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('year', year));
    return row === null ? null : this.hydrate(row);
  }

  forDate(date: CalendarDate): FiscalYear | null {
    for (const fiscalYear of this.all()) {
      if (fiscalYear.contains(date)) return fiscalYear;
    }
    return null;
  }

  all(): FiscalYear[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.year - b.year);
  }

  private encodePeriods(fiscalYear: FiscalYear): string {
    return H.encode(
      fiscalYear.periods().map((period) => ({
        period: period.number,
        start: period.start.iso,
        end: period.end.iso,
        status: period.status(),
      })),
    );
  }

  private hydrate(row: Row): FiscalYear {
    const periods = H.decodeList(row.periods).map(
      (p) =>
        new Period(
          int(p, 'period'),
          H.requireDate(p.start, 'period start'),
          H.requireDate(p.end, 'period end'),
          str(p, 'status') as PeriodStatus,
        ),
    );
    return FiscalYear.restore(
      Uuid.fromString(str(row, 'id')),
      int(row, 'year'),
      H.requireDate(row.start, 'start'),
      H.requireDate(row.end, 'end'),
      str(row, 'status') as FiscalYearStatus,
      periods,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}fiscal_years`);
  }
}

/** Journal — append-only; `save` changes only status/text/lines/reversal reference. */
export class DatabaseJournalRepository implements JournalRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  /**
   * Do the books use the decimal places this tenant is opened with? The scale is the pack's and arrives on
   * every open; what is posted cannot follow it. One posting tells, since every other is on the same scale.
   */
  assertScaleOfTheBooks(): void {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value));
    const money = row === null ? undefined : H.decodeList(row.lines)[0]?.money;
    const amount = H.isRecord(money) ? money.amount : undefined;
    if (typeof amount !== 'string') return;
    const stored = amount.includes('.') ? amount.length - amount.indexOf('.') - 1 : 0;
    if (stored !== this.currency.scale) {
      throw new DomainError(
        'E_POLICY_INVALID',
        `The books are kept with ${stored} decimal places and cannot be opened with ${this.currency.scale}`,
        { stored, currencyScale: this.currency.scale },
      );
    }
  }

  append(entry: JournalEntry): void {
    this.db.run(
      this.table().insert({
        id: entry.id.value,
        tenant_id: this.tenantId.value,
        fiscal_year: entry.periodRef.fiscalYear,
        sequence_number: entry.sequenceNumber,
        period: entry.periodRef.period,
        status: entry.status(),
        entry_date: entry.entryDate.iso,
        voucher_date: entry.voucherDate?.iso ?? null,
        recorded_at: entry.recordedAt,
        voucher_id: entry.voucherId.value,
        text: entry.text(),
        lines: this.encodeLines(entry),
        reverses: entry.reverses?.value ?? null,
        reversed_by: entry.reversedBy()?.value ?? null,
        tax_period: entry.taxInOriginalPeriod ? 'original' : null,
      }),
    );
  }

  save(entry: JournalEntry): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', entry.id.value)
        .update({
          status: entry.status(),
          text: entry.text(),
          lines: this.encodeLines(entry),
          reversed_by: entry.reversedBy()?.value ?? null,
        }),
    );
  }

  byId(id: Uuid): JournalEntry | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  nextSequenceNumber(fiscalYear: number): number {
    const rows = this.db.all(
      this.table().where('tenant_id', this.tenantId.value).where('fiscal_year', fiscalYear).max('sequence_number as max'),
    );
    const max = rows[0]?.max;
    return (typeof max === 'number' ? max : typeof max === 'bigint' ? Number(max) : 0) + 1;
  }

  *all(): Generator<JournalEntry> {
    for (const { year, last } of this.years(this.table())) yield* this.upTo(year, last);
  }

  *forFiscalYear(fiscalYear: number): Generator<JournalEntry> {
    for (const { year, last } of this.years(this.table().where('fiscal_year', fiscalYear))) yield* this.upTo(year, last);
  }

  /** Where each year ends right now: what is posted while somebody iterates is not part of the answer. */
  private years(rows: Knex.QueryBuilder): Array<{ year: number; last: number }> {
    return this.db
      .all(
        rows
          .where('tenant_id', this.tenantId.value)
          .select('fiscal_year')
          .max('sequence_number as last')
          .groupBy('fiscal_year')
          .orderBy('fiscal_year'),
      )
      .map((row) => ({ year: int(row, 'fiscal_year'), last: int(row, 'last') }));
  }

  private *upTo(fiscalYear: number, last: number): Generator<JournalEntry> {
    const query = () =>
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('fiscal_year', fiscalYear)
        .where('sequence_number', '<=', last);
    for (const row of inPortions(this.db, query, 'sequence_number')) yield this.hydrate(row);
  }

  private encodeLines(entry: JournalEntry): string {
    return H.encode(entry.lines().map((line) => line.toJSON()));
  }

  private hydrate(row: Row): JournalEntry {
    return new JournalEntry(
      Uuid.fromString(str(row, 'id')),
      int(row, 'sequence_number'),
      H.requireDate(row.entry_date, 'entry_date'),
      H.date(row.voucher_date),
      str(row, 'recorded_at'),
      new PeriodRef(int(row, 'fiscal_year'), int(row, 'period')),
      Uuid.fromString(str(row, 'voucher_id')),
      str(row, 'text'),
      H.entryLines(H.decodeList(row.lines), this.currency),
      strOrNull(row, 'reverses') === null ? null : Uuid.fromString(str(row, 'reverses')),
      strOrNull(row, 'reversed_by') === null ? null : Uuid.fromString(str(row, 'reversed_by')),
      str(row, 'status') as EntryStatus,
      row.tax_period === 'original',
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}journal_entries`);
  }
}

/** Vouchers — payload as JSON. */
export class DatabaseVoucherRepository implements VoucherRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  add(voucher: Voucher): void {
    this.db.run(
      this.table().insert({ id: voucher.id.value, tenant_id: this.tenantId.value, payload: H.encode(voucher.toJSON()) }),
    );
  }

  byId(id: Uuid): Voucher | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  *all(): Generator<Voucher> {
    const query = () => this.table().where('tenant_id', this.tenantId.value);
    for (const row of inPortions(this.db, query, 'id')) yield this.hydrate(row);
  }

  private hydrate(row: Row): Voucher {
    const data = H.decode(row.payload);
    const servicePeriod = H.isRecord(data.servicePeriod) ? data.servicePeriod : {};
    return new Voucher({
      id: Uuid.fromString(str(row, 'id')),
      voucherNumber: str(data, 'voucherNumber'),
      voucherDate: H.requireDate(data.voucherDate, 'voucherDate'),
      due: H.date(data.due),
      recurring: data.recurring === true,
      economicYear: typeof data.economicYear === 'number' ? data.economicYear : null,
      supplierTaxationMethod: strOrNull(data, 'supplierTaxationMethod'),
      serviceDate: H.date(data.serviceDate),
      servicePeriodFrom: H.date(servicePeriod.from),
      servicePeriodTo: H.date(servicePeriod.to),
      kind: strOrNull(data, 'kind'),
      partnerId: typeof data.partnerId === 'string' ? Uuid.fromString(data.partnerId) : null,
      issuer: strOrNull(data, 'issuer'),
    });
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}vouchers`);
  }
}

/** Open items — flat columns + settlements as JSON. */
export class DatabaseOpenItemRepository implements OpenItemRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(item: OpenItem): void {
    this.db.run(
      this.table().insert({
        id: item.id.value,
        tenant_id: this.tenantId.value,
        kind: item.kind,
        origin_entry_id: item.originEntryId.value,
        origin_line_index: item.originLineIndex,
        // The one place an amount is written as a bare string rather than through a Money object,
        // so the one place a writer could reshape it by hand. Everything else is serialised by
        // Money itself, which is canonical by construction (IMPL-040).
        amount: H.assertScale(item.money.amountAsString(), this.currency),
        currency: item.money.currency.code,
        voucher_id: item.voucherId.value,
        opened_at: item.openedAt.iso,
        partner_id: item.partnerId?.value ?? null,
        settlements: this.encodeSettlements(item),
      }),
    );
  }

  save(item: OpenItem): void {
    this.db.run(this.table().where('tenant_id', this.tenantId.value).where('id', item.id.value).update({ settlements: this.encodeSettlements(item) }));
  }

  byId(id: Uuid): OpenItem | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  byOriginEntry(entryId: Uuid): OpenItem[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value).where('origin_entry_id', entryId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) =>
        a.originLineIndex !== b.originLineIndex
          ? a.originLineIndex - b.originLineIndex
          : a.id.compareTo(b.id),
      );
  }

  settledBy(entryId: Uuid): OpenItem[] {
    // The settlements are a JSON document; the store narrows by text, the comparison decides.
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value).where('settlements', 'like', `%${entryId.value}%`))
      .map((row) => this.hydrate(row))
      .filter((item) => item.isSettledBy(entryId))
      .sort((a, b) => a.id.compareTo(b.id));
  }

  all(): OpenItem[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.id.compareTo(b.id));
  }

  private encodeSettlements(item: OpenItem): string {
    return H.encode(item.settlements().map((settlement) => settlement.toJSON()));
  }

  private hydrate(row: Row): OpenItem {
    const settlements = H.decodeList(row.settlements).map((data) => {
      const difference = H.isRecord(data.difference) ? data.difference : null;
      const differenceMoney = difference !== null && H.isRecord(difference.money) ? H.money(difference.money, this.currency) : null;
      const differenceKind =
        difference !== null && typeof difference.kind === 'string'
          ? (difference.kind as SettlementDifferenceKind)
          : null;
      return new Settlement(
        Uuid.fromString(str(data, 'entryId')),
        H.money(H.isRecord(data.money) ? data.money : {}, this.currency),
        H.requireDate(data.settledAt, 'settledAt'),
        differenceMoney,
        differenceKind,
        parseSettlementCause(data.cause),
      );
    });
    return OpenItem.restore(
      Uuid.fromString(str(row, 'id')),
      str(row, 'kind') as OpenItemKind,
      Uuid.fromString(str(row, 'origin_entry_id')),
      int(row, 'origin_line_index'),
      H.money({ amount: str(row, 'amount'), currency: str(row, 'currency') }, this.currency),
      Uuid.fromString(str(row, 'voucher_id')),
      H.requireDate(row.opened_at, 'opened_at'),
      strOrNull(row, 'partner_id') === null ? null : Uuid.fromString(str(row, 'partner_id')),
      settlements,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}open_items`);
  }
}

/**
 * Costing runs — payload as JSON, one row per run (F-KLR-001/004).
 *
 * The table the library did not have. A released run is what the requirements say the BAB and the
 * rates are a projection *of*, and it used to live in a `Map` inside the service: gone with the
 * process, and the version counter restarted with it. Everything the three projections read is in
 * the payload, frozen at release — a released run that answers differently tomorrow is not
 * released.
 */
export class DatabaseCostingRunRepository implements CostingRunRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(run: CostingRun): void {
    this.db.run(
      this.table().insert({
        id: run.id.value,
        tenant_id: this.tenantId.value,
        fiscal_year: run.period.fiscalYear,
        period: run.period.period,
        version: run.version,
        status: run.status(),
        payload: H.encode(run.toJSON()),
      }),
    );
  }

  save(run: CostingRun): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', run.id.value)
        .update({ status: run.status(), payload: H.encode(run.toJSON()) }),
    );
  }

  byId(id: Uuid): CostingRun | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  all(): CostingRun[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => {
        const byYear = a.period.fiscalYear - b.period.fiscalYear;
        if (byYear !== 0) return byYear;
        const byPeriod = a.period.period - b.period.period;
        return byPeriod !== 0 ? byPeriod : a.version - b.version;
      });
  }

  private hydrate(row: Row): CostingRun {
    const data = H.decode(row.payload);
    const totals = (raw: unknown): Map<string, Money> => {
      const out = new Map<string, Money>();
      if (!H.isRecord(raw)) return out;
      for (const [code, value] of Object.entries(raw)) {
        if (H.isRecord(value)) out.set(code, H.money(value, this.currency));
      }
      return out;
    };

    return CostingRun.restore(
      Uuid.fromString(str(row, 'id')),
      new PeriodRef(Number(row.fiscal_year), Number(row.period)),
      Number(row.version),
      str(row, 'status'),
      totals(data.primary),
      totals(data.afterAllocation),
      H.money(H.isRecord(data.grandTotal) ? data.grandTotal : {}, this.currency),
      typeof data.method === 'string' ? data.method : 'step_ladder',
      Array.isArray(data.rates) ? (data.rates as OverheadRate[]) : [],
      Array.isArray(data.rateWarnings) ? (data.rateWarnings as RateWarning[]) : [],
      H.isRecord(data.productionCost) ? (data.productionCost as unknown as ProductionCostResult) : null,
      H.isRecord(data.reconciliation) ? (data.reconciliation as unknown as Reconciliation) : null,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}costing_runs`);
  }
}

/**
 * Inventory valuations — payload as JSON, one row per act (F-CORE-050).
 *
 * Period and version are columns rather than payload fields for the reason the costing runs give:
 * they are what a valuation is *found* by, and the next version of a period comes out of the store.
 * There is no `save` — a valuation is never edited. Repeating one produces the next version, whose
 * posting is the difference against what the books by then already carry.
 */
export class DatabaseInventoryValuationRepository implements InventoryValuationRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(valuation: InventoryValuation): void {
    this.db.run(
      this.table().insert({
        id: valuation.id.value,
        tenant_id: this.tenantId.value,
        fiscal_year: valuation.period.fiscalYear,
        period: valuation.period.period,
        version: valuation.version,
        payload: H.encode(valuation.toJSON()),
      }),
    );
  }

  all(): InventoryValuation[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => {
        const byYear = a.period.fiscalYear - b.period.fiscalYear;
        if (byYear !== 0) return byYear;
        const byPeriod = a.period.period - b.period.period;
        return byPeriod !== 0 ? byPeriod : a.version - b.version;
      });
  }

  private hydrate(row: Row): InventoryValuation {
    const data = H.decode(row.payload);

    return InventoryValuation.restore(
      Uuid.fromString(str(row, 'id')),
      new PeriodRef(Number(row.fiscal_year), Number(row.period)),
      Number(row.version),
      CalendarDate.of(typeof data.valuationDate === 'string' ? data.valuationDate : '1970-01-01'),
      typeof data.runId === 'string' ? Uuid.fromString(data.runId) : null,
      Array.isArray(data.categories) ? (data.categories as InventoryCategoryRow[]) : [],
      H.money(H.isRecord(data.closingTotal) ? data.closingTotal : {}, this.currency),
      H.money(H.isRecord(data.change) ? data.change : {}, this.currency),
      typeof data.entryId === 'string' ? Uuid.fromString(data.entryId) : null,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}inventory_valuations`);
  }
}

/** Valuations of receivables, payload as JSON, one row per act (F-CORE-059). */
export class DatabaseReceivablesValuationRepository implements ReceivablesValuationRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(valuation: ReceivablesValuation): void {
    this.db.run(
      this.table().insert({
        id: valuation.id.value,
        tenant_id: this.tenantId.value,
        valuation_date: valuation.valuationDate.iso,
        version: valuation.version,
        payload: H.encode(valuation.toJSON()),
      }),
    );
  }

  all(): ReceivablesValuation[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.valuationDate.compareTo(b.valuationDate) || a.version - b.version);
  }

  private hydrate(row: Row): ReceivablesValuation {
    const data = H.decode(row.payload);

    return new ReceivablesValuation(
      Uuid.fromString(str(row, 'id')),
      CalendarDate.of(String(data.valuationDate)),
      Number(row.version),
      data.items as ValuedReceivable[],
      String(data.generalRate),
      H.money(H.isRecord(data.generalBase) ? data.generalBase : {}, this.currency),
      data.specific as AllowanceRow,
      data.general as AllowanceRow,
      H.money(H.isRecord(data.change) ? data.change : {}, this.currency),
      typeof data.entryId === 'string' ? Uuid.fromString(data.entryId) : null,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}receivables_valuations`);
  }
}

/**
 * Provisions — payload as JSON, one row per provision (F-CORE-051).
 *
 * `save` rewrites the payload, because a provision changes over years: used, released, re-measured.
 * The movement list travels with it, so the register is the same history after a restart as it was
 * before — which is the whole reason it is a record and not an account balance.
 */
export class DatabaseProvisionRepository implements ProvisionRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(provision: Provision): void {
    this.db.run(
      this.table().insert({
        id: provision.id.value,
        tenant_id: this.tenantId.value,
        account: provision.account.toString(),
        status: provision.status(),
        payload: H.encode(provision.toJSON()),
      }),
    );
  }

  save(provision: Provision): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', provision.id.value)
        .update({ status: provision.status(), payload: H.encode(provision.toJSON()) }),
    );
  }

  byId(id: Uuid): Provision | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  all(): Provision[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.id.compareTo(b.id));
  }

  private hydrate(row: Row): Provision {
    const data = H.decode(row.payload);

    const movements: ProvisionMovement[] = (Array.isArray(data.movements) ? data.movements : []).flatMap(
      (movement: unknown) => {
        if (!H.isRecord(movement)) return [];
        return [
          {
            kind: typeof movement.kind === 'string' ? movement.kind : '',
            date: CalendarDate.of(typeof movement.date === 'string' ? movement.date : '1970-01-01'),
            amount: H.isRecord(movement.amount)
              ? H.money(movement.amount, this.currency)
              : Money.zero(this.currency),
            entryId: typeof movement.entryId === 'string' ? Uuid.fromString(movement.entryId) : null,
            note: typeof movement.note === 'string' ? movement.note : null,
          },
        ];
      },
    );

    return Provision.restore(
      Uuid.fromString(str(row, 'id')),
      typeof data.reason === 'string' ? data.reason : '',
      AccountNumber.of(typeof data.account === 'string' ? data.account : ''),
      AccountNumber.of(typeof data.expenseAccount === 'string' ? data.expenseAccount : ''),
      AccountNumber.of(typeof data.releaseAccount === 'string' ? data.releaseAccount : ''),
      CalendarDate.of(typeof data.recognizedOn === 'string' ? data.recognizedOn : '1970-01-01'),
      typeof data.dueDate === 'string' ? CalendarDate.of(data.dueDate) : null,
      H.money(H.isRecord(data.settlementAmount) ? data.settlementAmount : {}, this.currency),
      H.money(H.isRecord(data.carryingAmount) ? data.carryingAmount : {}, this.currency),
      typeof data.discountRate === 'string' ? data.discountRate : null,
      movements,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}provisions`);
  }
}

/**
 * Prepaid and deferred items — payload as JSON, one row each (F-CORE-053).
 *
 * `save` rewrites the payload because the release run appends to it, month after month. What must
 * survive is not only the plan but *which instalments have already run*: a release run that decided
 * from a balance rather than from a record would book a period twice after a restart, and the whole
 * point of the operation is that nobody has to remember.
 */
export class DatabaseDeferralRepository implements DeferralRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(deferral: Deferral): void {
    this.db.run(
      this.table().insert({
        id: deferral.id.value,
        tenant_id: this.tenantId.value,
        kind: deferral.kind,
        status: deferral.isSettled() ? 'settled' : 'open',
        payload: H.encode(deferral.toJSON()),
      }),
    );
  }

  save(deferral: Deferral): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', deferral.id.value)
        .update({
          status: deferral.isSettled() ? 'settled' : 'open',
          payload: H.encode(deferral.toJSON()),
        }),
    );
  }

  all(): Deferral[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.id.compareTo(b.id));
  }

  private hydrate(row: Row): Deferral {
    const data = H.decode(row.payload);

    const plan: DeferralInstalment[] = (Array.isArray(data.plan) ? data.plan : [])
      .filter(H.isRecord)
      .map((entry) => ({
        fiscalYear: typeof entry.fiscalYear === 'number' ? entry.fiscalYear : 0,
        period: typeof entry.period === 'number' ? entry.period : 0,
        amount: H.money(H.isRecord(entry.amount) ? entry.amount : {}, this.currency),
      }));

    const released: DeferralRelease[] = (Array.isArray(data.released) ? data.released : [])
      .filter(H.isRecord)
      .flatMap((entry) =>
        typeof entry.entryId === 'string'
          ? [
              {
                fiscalYear: typeof entry.fiscalYear === 'number' ? entry.fiscalYear : 0,
                period: typeof entry.period === 'number' ? entry.period : 0,
                amount: H.money(H.isRecord(entry.amount) ? entry.amount : {}, this.currency),
                date: CalendarDate.of(typeof entry.date === 'string' ? entry.date : '1970-01-01'),
                entryId: Uuid.fromString(entry.entryId),
              },
            ]
          : [],
      );

    return Deferral.restore(
      Uuid.fromString(str(row, 'id')),
      typeof data.kind === 'string' ? data.kind : '',
      typeof data.reason === 'string' ? data.reason : '',
      AccountNumber.of(typeof data.account === 'string' ? data.account : ''),
      AccountNumber.of(typeof data.counterAccount === 'string' ? data.counterAccount : ''),
      CalendarDate.of(typeof data.recognizedOn === 'string' ? data.recognizedOn : '1970-01-01'),
      H.money(H.isRecord(data.amount) ? data.amount : {}, this.currency),
      plan,
      released,
      typeof data.recognitionEntryId === 'string' ? Uuid.fromString(data.recognitionEntryId) : null,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}deferrals`);
  }
}

/** Business partners — payload as JSON. */
export class DatabasePartnerRepository implements PartnerRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  add(partner: Partner): void {
    this.db.run(
      this.table().insert({ id: partner.id.value, tenant_id: this.tenantId.value, payload: H.encode(partner.toJSON()) }),
    );
  }

  save(partner: Partner): void {
    this.db.run(this.table().where('tenant_id', this.tenantId.value).where('id', partner.id.value).update({ payload: H.encode(partner.toJSON()) }));
  }

  byId(id: Uuid): Partner | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  /** F-CORE-040 — tenant-scoped like every other statement here, so one tenant cannot erase another's. */
  remove(id: Uuid): void {
    this.db.run(this.table().where('tenant_id', this.tenantId.value).where('id', id.value).delete());
  }

  all(): Partner[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => {
        const byName = compareStrings(a.name(), b.name());
        return byName !== 0 ? byName : compareStrings(a.id.value, b.id.value);
      });
  }

  private hydrate(row: Row): Partner {
    const data = H.decode(row.payload);
    const accountNumbers = (Array.isArray(data.accountNumbers) ? data.accountNumbers : []).filter(
      (n): n is string => typeof n === 'string',
    );
    const address = H.isRecord(data.address) ? data.address : {};
    return new Partner(
      Uuid.fromString(str(row, 'id')),
      str(data, 'name'),
      typeof data.kind === 'string' ? data.kind : 'both',
      strOrNull(data, 'vatId'),
      typeof data.paymentTermsDays === 'number' ? data.paymentTermsDays : null,
      accountNumbers,
      address,
      // A partner written before the status existed rehydrates as active — which is what it was.
      data.status === 'inactive' ? 'inactive' : 'active',
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}partners`);
  }
}

/** Fixed assets — master data (payload) + depreciation life cycle/disposal (state) as JSON. */
export class DatabaseAssetRepository implements AssetRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
    private readonly currency: Currency,
  ) {}

  add(asset: Asset): void {
    this.db.run(
      this.table().insert({
        id: asset.id.value,
        tenant_id: this.tenantId.value,
        payload: H.encode(this.payload(asset)),
        state: H.encode(this.state(asset)),
      }),
    );
  }

  /**
   * The payload is written too, not only the state.
   *
   * It used not to be, and that was safe exactly as long as nothing in the payload could change —
   * master data does not, so `add` wrote it once and `save` only touched the history. An unplanned
   * write-down broke that: it rewrites the depreciation SCHEDULE, which lives in the payload, and a
   * database-backed tenant kept booking the old plan while the in-memory one booked the new. Same
   * input, two different sets of books, and only the run against a real adapter could see it.
   */
  save(asset: Asset): void {
    this.db.run(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .where('id', asset.id.value)
        .update({ payload: H.encode(this.payload(asset)), state: H.encode(this.state(asset)) }),
    );
  }

  byId(id: Uuid): Asset | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).where('id', id.value));
    return row === null ? null : this.hydrate(row);
  }

  all(): Asset[] {
    return this.db
      .all(this.table().where('tenant_id', this.tenantId.value))
      .map((row) => this.hydrate(row))
      .sort((a, b) => a.id.compareTo(b.id));
  }

  private payload(asset: Asset): Record<string, unknown> {
    return {
      ...asset.toJSON(),
      monthlySchedule: asset.monthlySchedule.map((amount) => amount.toJSON()),
      // Kept out of toJSON() on purpose: the plan start is bookkeeping mechanics, not part of the
      // asset register an auditor reads. Losing it here would silently move a pooled asset's plan
      // back to its acquisition month after a restart.
      depreciationStart: asset.depreciationStart?.iso ?? null,
      // Also mechanics, and also silently destructive if lost: after an unplanned write-down the
      // schedule IS the plan, and a restart that forgot this would go back to re-deriving the plan
      // from the acquisition cost — the very figure the write-down said is no longer valid.
      scheduleRevised: asset.scheduleWasRevised(),
      // The shadow plan (F-CORE-052). Mechanics again, and lost silently again: without it a
      // write-up after a restart would take the REBASED plan for the original one and compute a
      // ceiling that is too high, letting an asset be carried above its amortised cost.
      originalSchedule: asset.originalScheduleShares().map((amount) => amount.toJSON()),
      specialDepreciationBudget: asset.specialDepreciationBudget?.toJSON() ?? null,
      specialDepreciationWindowEnd: asset.specialDepreciationWindowEnd,
      totalUnits: asset.totalUnits,
      reportedUnits: asset.reportedUnits(),
    };
  }

  private state(asset: Asset): Record<string, unknown> {
    return {
      disposed: asset.isDisposed(),
      disposedOn: asset.toJSON().disposedOn,
      accumulated: asset.accumulatedDepreciationAt(null).toJSON(),
      depreciations: asset.depreciationsForPersistence(),
      transfers: asset.transfersForPersistence(),
    };
  }

  private hydrate(row: Row): Asset {
    const data = H.decode(row.payload);
    const state = H.decode(row.state);
    const schedule = (Array.isArray(data.monthlySchedule) ? data.monthlySchedule : [])
      .filter(H.isRecord)
      .map((amount) => H.money(amount, this.currency));
    const originalSchedule = Array.isArray(data.originalSchedule)
      ? data.originalSchedule.filter(H.isRecord).map((amount) => H.money(amount, this.currency))
      : null;
    const depreciations = (Array.isArray(state.depreciations) ? state.depreciations : [])
      .filter(H.isRecord)
      .map((booking) => ({
        planMonth: int(booking, 'planMonth'),
        date: H.requireDate(booking.date, 'depreciation date'),
        amount: H.money(H.isRecord(booking.amount) ? booking.amount : {}, this.currency),
        entryId: Uuid.fromString(str(booking, 'entryId')),
        kind: typeof booking.kind === 'string' ? booking.kind : 'planned',
      }));
    return Asset.restore(
      Uuid.fromString(str(row, 'id')),
      str(data, 'name'),
      str(data, 'assetClass'),
      AccountNumber.of(str(data, 'assetAccount')),
      H.money(H.isRecord(data.acquisitionCost) ? data.acquisitionCost : {}, this.currency),
      H.requireDate(data.acquiredOn, 'acquiredOn'),
      str(data, 'route') as AssetRoute,
      typeof data.usefulLifeMonths === 'number' ? data.usefulLifeMonths : null,
      schedule,
      Uuid.fromString(str(data, 'voucherId')),
      depreciations,
      state.disposed === true,
      H.date(state.disposedOn),
      // IMPL-023: the asset's dimensions survive the round trip — every machine entry about it reads
      // them, so losing them here would make depreciation impossible after a restart wherever a
      // dimension is mandatory.
      Array.isArray(data.dimensions)
        ? data.dimensions.flatMap((item: unknown) =>
            item !== null && typeof item === 'object' &&
            typeof (item as { type?: unknown }).type === 'string' &&
            typeof (item as { code?: unknown }).code === 'string'
              ? [{ type: (item as { type: string }).type, code: (item as { code: string }).code }]
              : [],
          )
        : [],
      H.date(data.depreciationStart),
      typeof data.depreciationMethod === 'string' ? data.depreciationMethod : null,
      data.scheduleRevised === true,
      H.isRecord(data.specialDepreciationBudget) ? H.money(data.specialDepreciationBudget, this.currency) : null,
      typeof data.specialDepreciationWindowEnd === 'number' ? data.specialDepreciationWindowEnd : null,
      typeof data.totalUnits === 'number' ? data.totalUnits : null,
      typeof data.reportedUnits === 'number' ? data.reportedUnits : 0,
      originalSchedule,
      // Absent before format 0.11: such an asset is where it was acquired.
      (Array.isArray(state.transfers) ? state.transfers : []).filter(H.isRecord).map((transfer) => ({
        date: H.requireDate(transfer.date, 'transfer date'),
        from: AccountNumber.of(str(transfer, 'from')),
        to: AccountNumber.of(str(transfer, 'to')),
        entryId: typeof transfer.entryId === 'string' ? Uuid.fromString(transfer.entryId) : null,
        depreciationsBefore: int(transfer, 'depreciationsBefore'),
      })),
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}assets`);
  }
}

/** Audit trail — append-only, payload as JSON, order via `seq`. */
export class DatabaseAuditTrail implements AuditTrail {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  /**
   * Appends the record linked behind the trail's current head (format 0.8).
   *
   * The head is read here rather than kept in the process, because the store is the only thing that
   * knows it: a second process appending to the same tenant would otherwise link behind a head that
   * had already moved. That the head does not move *between* this read and the insert is the unit of
   * work's doing (IMPL-049): it holds the write lock from before the operation's first read. Two
   * appends outside one could still fork the chain, and `auditTrailIntegrity` would report the fork
   * as a break.
   */
  append(record: AuditRecord): void {
    const chained = record.chainedTo(this.head());
    this.db.run(
      this.table().insert({ id: chained.id.value, tenant_id: this.tenantId.value, payload: H.encode(chained.toJSON()) }),
    );
  }

  private head(): string | null {
    const row = this.db.first(this.table().where('tenant_id', this.tenantId.value).orderBy('seq', 'desc').limit(1));
    if (row === null) return null;
    const hash = H.decode(row.payload).recordHash;
    return typeof hash === 'string' ? hash : null;
  }

  *all(): Generator<AuditRecord> {
    const mine = () => this.table().where('tenant_id', this.tenantId.value);
    const last = int(this.db.first(mine().max('seq as last')) ?? {}, 'last');
    for (const row of inPortions(this.db, () => mine().where('seq', '<=', last), 'seq')) yield this.record(row);
  }

  /**
   * F-CORE-040 — the only statement in this adapter that removes a row from the trail.
   *
   * `objectType`/`objectId` live inside the JSON payload rather than in columns (see `find` below
   * for why), so the delete extracts them the same way the filter does. Tenant-scoped, like
   * everything else here.
   */
  eraseFor(objectType: string, objectId: Uuid): number {
    // Read first, then written back as shells: the rows have to stay, because each one carries a
    // link of the hash chain. Deleting them would break the chain at the successor for good, and
    // every later verification would report a manipulation that never happened — a warning that is
    // always on is a warning nobody reads.
    const matching = this.hydrate(
      this.table()
        .where('tenant_id', this.tenantId.value)
        .whereRaw("json_extract(payload, '$.objectType') = ?", [objectType])
        .whereRaw("json_extract(payload, '$.objectId') = ?", [objectId.value])
        .orderBy('seq'),
    );

    for (const record of matching) {
      this.db.run(
        this.table()
          .where('tenant_id', this.tenantId.value)
          .where('id', record.id.value)
          .update({ payload: H.encode(record.redactedShell().toJSON()) }),
      );
    }

    return matching.length;
  }

  /**
   * The criteria pushed into SQL (SPEC-018).
   *
   * `objectType`, `action`, `actor`, `objectId` and the recording date live inside the JSON payload
   * rather than in columns, so they are extracted there. **Deliberately not columns:** adding one is
   * easy, filling it for rows that already exist is a data migration, and there is no migration
   * runner — an unfilled column would make the filter miss exactly the history an audit is about,
   * which is worse than no filter. Extraction costs the index and keeps correctness.
   *
   * SQLite syntax only, because this adapter is SQLite only (see `SyncDb`). The PHP twin carries a
   * Postgres branch because its adapter runs both.
   */
  find(criteria: AuditCriteria): { records: AuditRecord[]; count: number } {
    let query = this.table().where('tenant_id', this.tenantId.value);

    const equals: Array<[keyof AuditCriteria, string]> = [
      ['objectType', "json_extract(payload, '$.objectType') = ?"],
      ['action', "json_extract(payload, '$.action') = ?"],
      ['actor', "json_extract(payload, '$.actor') = ?"],
      ['objectId', "json_extract(payload, '$.objectId') = ?"],
    ];
    for (const [key, predicate] of equals) {
      const wanted = criteria[key];
      if (typeof wanted === 'string') query = query.whereRaw(predicate, [wanted]);
    }

    if (Array.isArray(criteria.objectIds)) {
      const values = criteria.objectIds.filter((value): value is string => typeof value === 'string');
      // A group of ORs rather than an IN list over a raw expression: the placeholder list of an IN
      // clause has to be built as a string, and building SQL next to caller-supplied ids is the
      // habit worth not having. An empty set matches nothing — "these entries" with none of them is
      // not "all of them".
      query =
        values.length === 0
          ? query.whereRaw('1 = 0')
          : query.where((group) => {
              for (const value of values) {
                void group.orWhereRaw("json_extract(payload, '$.objectId') = ?", [value]);
              }
            });
    }

    // `at` is a canonical UTC timestamp, so its first ten characters are the calendar date and
    // compare as one.
    if (typeof criteria.from === 'string') {
      query = query.whereRaw("substr(json_extract(payload, '$.at'), 1, 10) >= ?", [criteria.from]);
    }
    if (typeof criteria.to === 'string') {
      query = query.whereRaw("substr(json_extract(payload, '$.at'), 1, 10) <= ?", [criteria.to]);
    }

    const count = this.db.all(query.clone().count({ n: '*' }))[0]?.n ?? 0;

    const offset = Math.max(0, criteria.offset ?? 0);
    const limit = criteria.limit ?? null;
    const ordered = query.orderBy('seq');

    // Paging is pushed down only when there IS a limit: SQLite refuses an OFFSET without one, and
    // without a limit the caller has asked for every remaining row anyway.
    const records =
      limit === null || limit < 0
        ? this.hydrate(ordered).slice(offset)
        : this.hydrate(ordered.limit(limit).offset(offset));

    return { records, count: Number(count) };
  }

  private hydrate(query: Knex.QueryBuilder): AuditRecord[] {
    return this.db.all(query).map((row) => this.record(row));
  }

  private record(row: Row): AuditRecord {
    const data = H.decode(row.payload);
    const changes = H.isRecord(data.changes) ? (data.changes as AuditChanges) : {};
    return new AuditRecord(
      Uuid.fromString(str(data, 'id')),
      str(data, 'at'),
      typeof data.actor === 'string' ? data.actor : 'system',
      str(data, 'objectType'),
      Uuid.fromString(str(data, 'objectId')),
      str(data, 'action'),
      changes,
      // `null` for anything written before format 0.8 — the difference between a record that has
      // no hash and one whose hash does not match is what `auditTrailIntegrity` reports as
      // unchained rather than broken.
      typeof data.previousRecordHash === 'string' ? data.previousRecordHash : null,
      typeof data.recordHash === 'string' ? data.recordHash : null,
    );
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}audit_log`);
  }
}

/**
 * The tenant record (SPEC-015): identity plus the configuration five operations change.
 *
 * Scoped to one tenant like every repository here, so `load` needs no argument — the id it was
 * built with is the one it answers for. A `null` means "no such tenant in this store", which is the
 * distinction that did not exist before: an unknown id used to open an empty ledger that looked
 * exactly like a new one.
 */
export class DatabaseTenantRecordRepository implements TenantRecordRepository {
  constructor(
    private readonly db: SyncDb,
    private readonly tenantId: Uuid,
  ) {}

  load(): TenantRecordData | null {
    const row = this.db.first(this.table().where('id', this.tenantId.value));
    if (row === null) return null;
    const config = H.decode(row.config);
    return {
      id: String(row.id),
      name: typeof row.name === 'string' ? row.name : '',
      baseCurrency: typeof row.base_currency === 'string' ? row.base_currency : '',
      packIdentity:
        typeof row.pack_id === 'string' && typeof row.pack_version === 'string'
          ? { id: row.pack_id, version: row.pack_version }
          : null,
      config: {
        taxProfile: H.isRecord(config.taxProfile) ? config.taxProfile : null,
        dimensionTypes: Array.isArray(config.dimensionTypes)
          ? (config.dimensionTypes.filter(H.isRecord) as Array<{ code: string }>)
          : [],
        dimensionValues: Array.isArray(config.dimensionValues)
          ? (config.dimensionValues.filter(H.isRecord) as Array<{ typeCode: string; code: string }>)
          : [],
        allocationScheme: H.isRecord(config.allocationScheme) ? config.allocationScheme : null,
        reconciliationRules: Array.isArray(config.reconciliationRules) ? config.reconciliationRules : [],
        mappings: Array.isArray(config.mappings) ? config.mappings.filter(H.isRecord) : [],
        // Read leniently on purpose (F-CORE-039): the books outlive a pack version, so a form the
        // current pack no longer declares comes back as it was stored and simply stops resolving to
        // a rule — the alternative is a tenant that cannot be opened.
        entityProfile:
          H.isRecord(config.entityProfile) && typeof config.entityProfile.legalForm === 'string'
            ? {
                legalForm: config.entityProfile.legalForm,
                sizeClass:
                  typeof config.entityProfile.sizeClass === 'string' ? config.entityProfile.sizeClass : null,
              }
            : null,
      },
    };
  }

  save(record: TenantRecordData): void {
    const columns = {
      name: record.name,
      base_currency: record.baseCurrency,
      pack_id: record.packIdentity === null ? null : record.packIdentity.id,
      pack_version: record.packIdentity === null ? null : record.packIdentity.version,
      config: H.encode(record.config),
    };
    const exists = this.db.first(this.table().where('id', record.id)) !== null;
    if (exists) {
      this.db.run(this.table().where('id', record.id).update(columns));
      return;
    }
    this.db.run(this.table().insert({ id: record.id, ...columns }));
  }

  private table() {
    return this.db.table(`${TABLE_PREFIX}tenants`);
  }
}

/**
 * Which tenants a store holds — the question no port answers, because a repository here speaks for
 * one tenant and this one is about the store.
 *
 * It is deliberately not a projection: a projection is computed on a tenant, and this has none to
 * run on. An embedding that manages several tenants needs it all the same, and until now had to
 * keep its own register beside the books and hope the two agreed.
 */
export function listTenants(db: SyncDb): Array<{ id: string; name: string; baseCurrency: string }> {
  return db
    .all(db.table(`${TABLE_PREFIX}tenants`))
    .map((row) => ({
      id: String(row.id),
      name: typeof row.name === 'string' ? row.name : '',
      baseCurrency: typeof row.base_currency === 'string' ? row.base_currency : '',
    }))
    // Sorted here rather than in the query, like every repository read: `name` is a text column, so
    // an `ORDER BY` over it would be the connection's collation talking (see `port.ts`).
    .sort((a, b) => compareStrings(a.name, b.name) || compareStrings(a.id, b.id));
}
