import type {
  AccountRepository,
  AssetRepository,
  AuditCriteria,
  AuditTrail,
  CostingRunRepository,
  InventoryValuationRepository,
  DeferralRepository,
  ProvisionRepository,
  FiscalYearRepository,
  JournalRepository,
  OpenItemRepository,
  PartnerRepository,
  TenantRecordData,
  TenantRecordRepository,
  VoucherRepository,
} from './port.js';
import { applyAuditCriteria } from './records/audit-filter.js';
import type { Asset } from './policies/expansion/assets/asset.js';
import type { CostingRun } from './policies/expansion/costing/costing-run.js';
import type { InventoryValuation } from './policies/expansion/inventory/inventory-valuation.js';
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

export class InMemoryAccountRepository implements AccountRepository {
  private readonly byNumberMap = new Map<string, Account>();
  private readonly byIdMap = new Map<string, Account>();

  add(account: Account): void {
    if (this.byNumberMap.has(account.number.value)) {
      throw new Error(`Repository contract violated: account number ${account.number.value} duplicated`);
    }
    this.byNumberMap.set(account.number.value, account);
    this.byIdMap.set(account.id.value, account);
  }

  save(_account: Account): void {
    // In-memory: object identity suffices.
  }

  byNumber(number: AccountNumber): Account | null {
    return this.byNumberMap.get(number.value) ?? null;
  }

  byId(id: Uuid): Account | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): Account[] {
    return [...this.byNumberMap.values()].sort((a, b) => a.number.compareTo(b.number));
  }
}

export class InMemoryFiscalYearRepository implements FiscalYearRepository {
  private readonly byYearMap = new Map<number, FiscalYear>();

  add(fiscalYear: FiscalYear): void {
    this.byYearMap.set(fiscalYear.year, fiscalYear);
  }

  save(_fiscalYear: FiscalYear): void {}

  byYear(year: number): FiscalYear | null {
    return this.byYearMap.get(year) ?? null;
  }

  forDate(date: CalendarDate): FiscalYear | null {
    for (const fiscalYear of this.byYearMap.values()) {
      if (fiscalYear.contains(date)) return fiscalYear;
    }
    return null;
  }

  all(): FiscalYear[] {
    return [...this.byYearMap.values()].sort((a, b) => a.year - b.year);
  }
}

export class InMemoryJournalRepository implements JournalRepository {
  private readonly entries: JournalEntry[] = [];
  private readonly byIdMap = new Map<string, JournalEntry>();
  private readonly sequences = new Map<number, number>();

  append(entry: JournalEntry): void {
    this.entries.push(entry);
    this.byIdMap.set(entry.id.value, entry);
    this.sequences.set(entry.periodRef.fiscalYear, entry.sequenceNumber);
  }

  save(_entry: JournalEntry): void {}

  byId(id: Uuid): JournalEntry | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  nextSequenceNumber(fiscalYear: number): number {
    return (this.sequences.get(fiscalYear) ?? 0) + 1;
  }

  all(): JournalEntry[] {
    return [...this.entries].sort((a, b) =>
      a.periodRef.fiscalYear !== b.periodRef.fiscalYear
        ? a.periodRef.fiscalYear - b.periodRef.fiscalYear
        : a.sequenceNumber - b.sequenceNumber,
    );
  }

  forFiscalYear(fiscalYear: number): JournalEntry[] {
    return this.entries
      .filter((entry) => entry.periodRef.fiscalYear === fiscalYear)
      .sort((a, b) => a.sequenceNumber - b.sequenceNumber);
  }
}

export class InMemoryVoucherRepository implements VoucherRepository {
  private readonly byIdMap = new Map<string, Voucher>();

  add(voucher: Voucher): void {
    this.byIdMap.set(voucher.id.value, voucher);
  }

  byId(id: Uuid): Voucher | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): Voucher[] {
    return [...this.byIdMap.values()].sort((a, b) =>
      a.id.value < b.id.value ? -1 : a.id.value > b.id.value ? 1 : 0,
    );
  }
}

export class InMemoryOpenItemRepository implements OpenItemRepository {
  private readonly items: OpenItem[] = [];
  private readonly byIdMap = new Map<string, OpenItem>();

  add(item: OpenItem): void {
    this.items.push(item);
    this.byIdMap.set(item.id.value, item);
  }

  save(_item: OpenItem): void {}

  byId(id: Uuid): OpenItem | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  byOriginEntry(entryId: Uuid): OpenItem[] {
    return this.items
      .filter((item) => item.originEntryId.equals(entryId))
      .sort((a, b) =>
        a.originLineIndex !== b.originLineIndex
          ? a.originLineIndex - b.originLineIndex
          : a.id.compareTo(b.id),
      );
  }

  all(): OpenItem[] {
    return [...this.items].sort((a, b) => a.id.compareTo(b.id));
  }
}

export class InMemoryAuditTrail implements AuditTrail {
  private readonly records: AuditRecord[] = [];

  append(record: AuditRecord): void {
    // The head is the last record's hash — a redacted shell keeps its own, so an erasure does not
    // move the chain's tip and every later link still resolves.
    const head = this.records.at(-1)?.recordHash ?? null;
    this.records.push(record.chainedTo(head));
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

  add(partner: Partner): void {
    this.byIdMap.set(partner.id.value, partner);
  }

  save(_partner: Partner): void {}

  byId(id: Uuid): Partner | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  remove(id: Uuid): void {
    this.byIdMap.delete(id.value);
  }

  all(): Partner[] {
    return [...this.byIdMap.values()].sort((a, b) => {
      const byName = a.name() < b.name() ? -1 : a.name() > b.name() ? 1 : 0;
      return byName !== 0 ? byName : a.id.value < b.id.value ? -1 : a.id.value > b.id.value ? 1 : 0;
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

  load(): TenantRecordData | null {
    return this.stored === null ? null : (JSON.parse(JSON.stringify(this.stored)) as TenantRecordData);
  }

  save(record: TenantRecordData): void {
    this.stored = JSON.parse(JSON.stringify(record)) as TenantRecordData;
  }
}

/** Costing runs, in memory — the fake behind `CostingRunRepository`. */
export class InMemoryCostingRunRepository implements CostingRunRepository {
  private readonly byIdMap = new Map<string, CostingRun>();

  add(run: CostingRun): void {
    this.byIdMap.set(run.id.value, run);
  }

  save(_run: CostingRun): void {}

  byId(id: Uuid): CostingRun | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): CostingRun[] {
    return [...this.byIdMap.values()].sort((a, b) => {
      const byYear = a.period.fiscalYear - b.period.fiscalYear;
      if (byYear !== 0) return byYear;
      const byPeriod = a.period.period - b.period.period;
      return byPeriod !== 0 ? byPeriod : a.version - b.version;
    });
  }
}

export class InMemoryInventoryValuationRepository implements InventoryValuationRepository {
  private readonly items: InventoryValuation[] = [];

  add(valuation: InventoryValuation): void {
    this.items.push(valuation);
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

export class InMemoryDeferralRepository implements DeferralRepository {
  private readonly items: Deferral[] = [];

  add(deferral: Deferral): void {
    this.items.push(deferral);
  }

  save(_deferral: Deferral): void {}

  all(): Deferral[] {
    return [...this.items].sort((a, b) => a.id.compareTo(b.id));
  }
}

export class InMemoryProvisionRepository implements ProvisionRepository {
  private readonly items: Provision[] = [];
  private readonly byIdMap = new Map<string, Provision>();

  add(provision: Provision): void {
    this.items.push(provision);
    this.byIdMap.set(provision.id.value, provision);
  }

  save(_provision: Provision): void {}

  byId(id: Uuid): Provision | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): Provision[] {
    return [...this.items].sort((a, b) => a.id.compareTo(b.id));
  }
}

export class InMemoryAssetRepository implements AssetRepository {
  private readonly items: Asset[] = [];
  private readonly byIdMap = new Map<string, Asset>();

  add(asset: Asset): void {
    this.items.push(asset);
    this.byIdMap.set(asset.id.value, asset);
  }

  save(_asset: Asset): void {}

  byId(id: Uuid): Asset | null {
    return this.byIdMap.get(id.value) ?? null;
  }

  all(): Asset[] {
    return [...this.items].sort((a, b) => a.id.compareTo(b.id));
  }
}
