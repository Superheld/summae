import type {
  AccountRepository,
  AssetRepository,
  AuditCriteria,
  AuditTrail,
  CostingRunRepository,
  InventoryValuationRepository,
  ReceivablesValuationRepository,
  DeferralRepository,
  ProvisionRepository,
  FiscalYearRepository,
  JournalRepository,
  OpenItemRepository,
  PartnerRepository,
  TenantRecordData,
  TenantRecordRepository,
  UnitOfWork,
  VoucherRepository,
} from './port.js';
import { StateCheckpoint } from './composition/state-checkpoint.js';
import { applyAuditCriteria } from './records/audit-filter.js';
import type { Asset } from './policies/expansion/assets/asset.js';
import type { CostingRun } from './policies/expansion/costing/costing-run.js';
import type { InventoryValuation } from './policies/expansion/inventory/inventory-valuation.js';
import type { ReceivablesValuation } from './policies/expansion/receivables/receivables-valuation.js';
import type { Deferral } from './policies/expansion/deferrals/deferral.js';
import type { Provision } from './policies/expansion/provisions/provision.js';
import type { Partner } from './partner/partner.js';
import type { AccountNumber } from './substrate/account-number.js';
import type { CalendarDate } from './substrate/calendar-date.js';
import type { Uuid } from './substrate/uuid.js';
import type { Account } from './substrate/account.js';
import type { AuditRecord } from './records/audit-record.js';
import type { FiscalYear } from './substrate/fiscal-year.js';
import type { JournalEntry } from './substrate/journal-entry.js';
import type { OpenItem } from './records/open-item.js';
import type { Voucher } from './records/voucher.js';
import { compareStrings } from './substrate/string-order.js';

/**
 * The in-memory unit of work: what the repositories below did since `run` began, and how to undo it.
 *
 * Two things have to be undone and they are recorded differently. An *insertion* is noted as the
 * step that removes it again. A *mutation* cannot be noted, because the repositories hand out the
 * stored object itself and never see what a caller does to it — so its state is taken when it is
 * handed out (`lend`), which costs one copy per object the operation actually looks at instead of
 * one copy of the books per operation.
 *
 * Outside `run` nothing is recorded, so a repository built on its own behaves as it always did.
 */
export class InMemoryUnitOfWork implements UnitOfWork {
  private readonly frames: Array<{ undo: Array<() => void>; lent: StateCheckpoint }> = [];

  run<T>(work: () => T): T {
    const frame = { undo: [] as Array<() => void>, lent: new StateCheckpoint() };
    this.frames.push(frame);
    try {
      const result = work();
      this.frames.pop();
      // An inner unit that went through still belongs to the outer one, which may yet fail.
      this.note(() => rollBack(frame));
      return result;
    } catch (error) {
      this.frames.pop();
      rollBack(frame);
      throw error;
    }
  }

  /** Records how to take back an insertion that is happening right now. */
  note(undo: () => void): void {
    this.frames.at(-1)?.undo.push(undo);
  }

  /** Hands out a stored object, taking its state first. */
  lend<T extends object>(entity: T): T {
    this.frames.at(-1)?.lent.take(entity);
    return entity;
  }

  lendOrNull<T extends object>(entity: T | undefined): T | null {
    return entity === undefined ? null : this.lend(entity);
  }

  lendAll<T extends object>(entities: T[]): T[] {
    if (this.frames.length > 0) for (const entity of entities) this.lend(entity);
    return entities;
  }
}

function rollBack(frame: { undo: Array<() => void>; lent: StateCheckpoint }): void {
  for (const undo of frame.undo.reverse()) undo();
  frame.lent.restore();
}

export class InMemoryAccountRepository implements AccountRepository {
  private readonly byNumberMap = new Map<string, Account>();
  private readonly byIdMap = new Map<string, Account>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(account: Account): void {
    if (this.byNumberMap.has(account.number.value)) {
      throw new Error(`Repository contract violated: account number ${account.number.value} duplicated`);
    }
    this.byNumberMap.set(account.number.value, account);
    this.byIdMap.set(account.id.value, account);
    this.work.note(() => {
      this.byNumberMap.delete(account.number.value);
      this.byIdMap.delete(account.id.value);
    });
  }

  save(_account: Account): void {
    // In-memory: object identity suffices.
  }

  byNumber(number: AccountNumber): Account | null {
    return this.work.lendOrNull(this.byNumberMap.get(number.value));
  }

  byId(id: Uuid): Account | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  all(): Account[] {
    return this.work.lendAll([...this.byNumberMap.values()].sort((a, b) => a.number.compareTo(b.number)));
  }
}

export class InMemoryFiscalYearRepository implements FiscalYearRepository {
  private readonly byYearMap = new Map<number, FiscalYear>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(fiscalYear: FiscalYear): void {
    const replaced = this.byYearMap.get(fiscalYear.year);
    this.byYearMap.set(fiscalYear.year, fiscalYear);
    this.work.note(() => {
      if (replaced === undefined) this.byYearMap.delete(fiscalYear.year);
      else this.byYearMap.set(fiscalYear.year, replaced);
    });
  }

  save(_fiscalYear: FiscalYear): void {}

  byYear(year: number): FiscalYear | null {
    const fiscalYear = this.byYearMap.get(year);
    return fiscalYear === undefined ? null : this.lend(fiscalYear);
  }

  forDate(date: CalendarDate): FiscalYear | null {
    for (const fiscalYear of this.byYearMap.values()) {
      if (fiscalYear.contains(date)) return this.lend(fiscalYear);
    }
    return null;
  }

  all(): FiscalYear[] {
    return [...this.byYearMap.values()].map((year) => this.lend(year)).sort((a, b) => a.year - b.year);
  }

  /** A year is an aggregate: closing a period changes the period object, not the year's own fields. */
  private lend(fiscalYear: FiscalYear): FiscalYear {
    this.work.lendAll(fiscalYear.periods());
    return this.work.lend(fiscalYear);
  }
}

export class InMemoryJournalRepository implements JournalRepository {
  private readonly entries: JournalEntry[] = [];
  private readonly byIdMap = new Map<string, JournalEntry>();
  private readonly sequences = new Map<number, number>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  append(entry: JournalEntry): void {
    this.entries.push(entry);
    this.byIdMap.set(entry.id.value, entry);
    const { fiscalYear } = entry.periodRef;
    const previous = this.sequences.get(fiscalYear);
    this.sequences.set(fiscalYear, entry.sequenceNumber);
    this.work.note(() => {
      this.entries.pop();
      this.byIdMap.delete(entry.id.value);
      if (previous === undefined) this.sequences.delete(fiscalYear);
      else this.sequences.set(fiscalYear, previous);
    });
  }

  save(_entry: JournalEntry): void {}

  byId(id: Uuid): JournalEntry | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  nextSequenceNumber(fiscalYear: number): number {
    return (this.sequences.get(fiscalYear) ?? 0) + 1;
  }

  all(): JournalEntry[] {
    return this.work.lendAll(
      [...this.entries].sort((a, b) =>
        a.periodRef.fiscalYear !== b.periodRef.fiscalYear
          ? a.periodRef.fiscalYear - b.periodRef.fiscalYear
          : a.sequenceNumber - b.sequenceNumber,
      ),
    );
  }

  forFiscalYear(fiscalYear: number): JournalEntry[] {
    return this.work.lendAll(
      this.entries
        .filter((entry) => entry.periodRef.fiscalYear === fiscalYear)
        .sort((a, b) => a.sequenceNumber - b.sequenceNumber),
    );
  }
}

export class InMemoryVoucherRepository implements VoucherRepository {
  private readonly byIdMap = new Map<string, Voucher>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(voucher: Voucher): void {
    this.byIdMap.set(voucher.id.value, voucher);
    this.work.note(() => this.byIdMap.delete(voucher.id.value));
  }

  byId(id: Uuid): Voucher | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): Voucher[] {
    return [...this.byIdMap.values()].sort((a, b) =>
      compareStrings(a.id.value, b.id.value),
    );
  }
}

export class InMemoryOpenItemRepository implements OpenItemRepository {
  private readonly items: OpenItem[] = [];
  private readonly byIdMap = new Map<string, OpenItem>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(item: OpenItem): void {
    this.items.push(item);
    this.byIdMap.set(item.id.value, item);
    this.work.note(() => {
      this.items.pop();
      this.byIdMap.delete(item.id.value);
    });
  }

  save(_item: OpenItem): void {}

  byId(id: Uuid): OpenItem | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  byOriginEntry(entryId: Uuid): OpenItem[] {
    return this.work.lendAll(
      this.items
        .filter((item) => item.originEntryId.equals(entryId))
        .sort((a, b) =>
          a.originLineIndex !== b.originLineIndex
            ? a.originLineIndex - b.originLineIndex
            : a.id.compareTo(b.id),
        ),
    );
  }

  settledBy(entryId: Uuid): OpenItem[] {
    return this.work.lendAll(
      this.items.filter((item) => item.isSettledBy(entryId)).sort((a, b) => a.id.compareTo(b.id)),
    );
  }

  all(): OpenItem[] {
    return this.work.lendAll([...this.items].sort((a, b) => a.id.compareTo(b.id)));
  }
}

export class InMemoryAuditTrail implements AuditTrail {
  private readonly records: AuditRecord[] = [];

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  append(record: AuditRecord): void {
    // The head is the last record's hash — a redacted shell keeps its own, so an erasure does not
    // move the chain's tip and every later link still resolves.
    const head = this.records.at(-1)?.recordHash ?? null;
    this.records.push(record.chainedTo(head));
    this.work.note(() => this.records.pop());
  }

  all(): AuditRecord[] {
    return [...this.records];
  }

  eraseFor(objectType: string, objectId: Uuid): number {
    let erased = 0;
    for (let i = 0; i < this.records.length; i += 1) {
      const record = this.records[i]!;
      if (record.objectType === objectType && record.objectId.value === objectId.value) {
        // Replaced by its shell, not removed: a deleted row would break the chain at the successor
        // and leave every later verification reporting a manipulation that never happened.
        this.records[i] = record.redactedShell();
        this.work.note(() => {
          this.records[i] = record;
        });
        erased += 1;
      }
    }
    return erased;
  }

  find(criteria: AuditCriteria): { records: AuditRecord[]; count: number } {
    return applyAuditCriteria(this.records, criteria);
  }
}

export class InMemoryPartnerRepository implements PartnerRepository {
  private readonly byIdMap = new Map<string, Partner>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(partner: Partner): void {
    this.byIdMap.set(partner.id.value, partner);
    this.work.note(() => this.byIdMap.delete(partner.id.value));
  }

  save(_partner: Partner): void {}

  byId(id: Uuid): Partner | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  remove(id: Uuid): void {
    const removed = this.byIdMap.get(id.value);
    this.byIdMap.delete(id.value);
    if (removed !== undefined) this.work.note(() => this.byIdMap.set(id.value, removed));
  }

  all(): Partner[] {
    return this.work.lendAll([...this.byIdMap.values()]).sort((a, b) => {
      const byName = compareStrings(a.name(), b.name());
      return byName !== 0 ? byName : compareStrings(a.id.value, b.id.value);
    });
  }
}

/**
 * The tenant record, in memory — the fake behind `TenantRecordRepository`.
 *
 * It stores a copy rather than the object it was handed, so a caller that keeps mutating its own
 * record cannot change what "has been saved" retroactively. That matters here more than in the
 * other fakes: this is the repository whose whole point is that a change outlives the object that
 * made it, and a fake that shares the reference would prove nothing.
 */
export class InMemoryTenantRecordRepository implements TenantRecordRepository {
  private stored: TenantRecordData | null = null;

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  load(): TenantRecordData | null {
    return this.stored === null ? null : (JSON.parse(JSON.stringify(this.stored)) as TenantRecordData);
  }

  save(record: TenantRecordData): void {
    const previous = this.stored;
    this.work.note(() => {
      this.stored = previous;
    });
    this.stored = JSON.parse(JSON.stringify(record)) as TenantRecordData;
  }
}

/** Costing runs, in memory — the fake behind `CostingRunRepository`. */
export class InMemoryCostingRunRepository implements CostingRunRepository {
  private readonly byIdMap = new Map<string, CostingRun>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(run: CostingRun): void {
    this.byIdMap.set(run.id.value, run);
    this.work.note(() => this.byIdMap.delete(run.id.value));
  }

  save(_run: CostingRun): void {}

  byId(id: Uuid): CostingRun | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  all(): CostingRun[] {
    return this.work.lendAll([...this.byIdMap.values()]).sort((a, b) => {
      const byYear = a.period.fiscalYear - b.period.fiscalYear;
      if (byYear !== 0) return byYear;
      const byPeriod = a.period.period - b.period.period;
      return byPeriod !== 0 ? byPeriod : a.version - b.version;
    });
  }
}

export class InMemoryInventoryValuationRepository implements InventoryValuationRepository {
  private readonly items: InventoryValuation[] = [];

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(valuation: InventoryValuation): void {
    this.items.push(valuation);
    this.work.note(() => this.items.pop());
  }

  all(): InventoryValuation[] {
    return [...this.items].sort((a, b) => {
      const byYear = a.period.fiscalYear - b.period.fiscalYear;
      if (byYear !== 0) return byYear;
      const byPeriod = a.period.period - b.period.period;
      return byPeriod !== 0 ? byPeriod : a.version - b.version;
    });
  }
}

export class InMemoryReceivablesValuationRepository implements ReceivablesValuationRepository {
  private readonly items: ReceivablesValuation[] = [];

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(valuation: ReceivablesValuation): void {
    this.items.push(valuation);
    this.work.note(() => this.items.pop());
  }

  all(): ReceivablesValuation[] {
    return [...this.items].sort((a, b) => a.valuationDate.compareTo(b.valuationDate) || a.version - b.version);
  }
}

export class InMemoryDeferralRepository implements DeferralRepository {
  private readonly items: Deferral[] = [];

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(deferral: Deferral): void {
    this.items.push(deferral);
    this.work.note(() => this.items.pop());
  }

  save(_deferral: Deferral): void {}

  all(): Deferral[] {
    return this.work.lendAll([...this.items].sort((a, b) => a.id.compareTo(b.id)));
  }
}

export class InMemoryProvisionRepository implements ProvisionRepository {
  private readonly items: Provision[] = [];
  private readonly byIdMap = new Map<string, Provision>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(provision: Provision): void {
    this.items.push(provision);
    this.byIdMap.set(provision.id.value, provision);
    this.work.note(() => {
      this.items.pop();
      this.byIdMap.delete(provision.id.value);
    });
  }

  save(_provision: Provision): void {}

  byId(id: Uuid): Provision | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  all(): Provision[] {
    return this.work.lendAll([...this.items].sort((a, b) => a.id.compareTo(b.id)));
  }
}

export class InMemoryAssetRepository implements AssetRepository {
  private readonly items: Asset[] = [];
  private readonly byIdMap = new Map<string, Asset>();

  constructor(private readonly work: InMemoryUnitOfWork = new InMemoryUnitOfWork()) {}

  add(asset: Asset): void {
    this.items.push(asset);
    this.byIdMap.set(asset.id.value, asset);
    this.work.note(() => {
      this.items.pop();
      this.byIdMap.delete(asset.id.value);
    });
  }

  save(_asset: Asset): void {}

  byId(id: Uuid): Asset | null {
    return this.work.lendOrNull(this.byIdMap.get(id.value));
  }

  all(): Asset[] {
    return this.work.lendAll([...this.items].sort((a, b) => a.id.compareTo(b.id)));
  }
}
