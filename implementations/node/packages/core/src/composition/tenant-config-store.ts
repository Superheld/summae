import { DimensionRegistry } from '../policies/constraint/dimension-registry.js';
import type { AuditWriter } from '../ledger/audit-writer.js';
import type { Uuid } from '../substrate/uuid.js';
import type { TenantRecordData, TenantRecordRepository } from '../port.js';

type TenantConfig = TenantRecordData['config'];

/**
 * Keeps a tenant's configuration where the books already live (SPEC-015).
 *
 * Seven operations change configuration — `setTaxProfile`, `defineDimensionType`,
 * `defineDimensionValue`, `setAllocationScheme`, `setReconciliationRules`, `importMapping` and `setEntityProfile` — and until
 * this existed each of them changed a live object and nothing else. They audited the change durably all the same, which
 * is the part that made it a defect rather than a limitation: the trail stated something the books
 * stopped carrying at the next restart.
 *
 * The store is the one place that writes. Each `remember…` is called by the service that just
 * succeeded, never before, so a rejected operation stores nothing — the same discipline the CLI's
 * `rememberMapping` had to invent for one of the five.
 *
 * **Only what changed is changed** (IMPL-062). The seven blocks share one stored record, and this
 * process may have opened it hours ago: writing back the copy it holds would undo whatever another
 * process configured since. So the record is read again first, inside the operation's unit of work,
 * which is what keeps it from moving in between.
 */
export class TenantConfigStore {
  constructor(
    private readonly repository: TenantRecordRepository,
    private readonly record: TenantRecordData,
  ) {}

  rememberTaxProfile(profile: Record<string, unknown>): void {
    this.change(() => ({ taxProfile: profile }));
  }

  /**
   * Added to what is stored rather than put in its place: types and values are only ever declared,
   * never withdrawn, so the union is what both processes meant.
   */
  rememberDimensions(
    types: Array<{ code: string }>,
    values: Array<{ typeCode: string; code: string }>,
  ): void {
    this.change((stored) => {
      const all = DimensionRegistry.fromData(
        [...stored.dimensionTypes, ...types],
        [...stored.dimensionValues, ...values],
        [],
      ).toData();
      return { dimensionTypes: all.types, dimensionValues: all.values };
    });
  }

  rememberEntityProfile(profile: { legalForm: string; sizeClass: string | null }): void {
    this.change(() => ({ entityProfile: profile }));
  }

  rememberAllocationScheme(scheme: Record<string, unknown>): void {
    this.change(() => ({ allocationScheme: scheme }));
  }

  rememberReconciliationRules(rules: readonly unknown[]): void {
    this.change(() => ({ reconciliationRules: rules }));
  }

  /**
   * Replace by id rather than append: importing the same id twice must update it, not leave two
   * mappings behind that the next load would read as overlapping. (The rule comes from the CLI,
   * which learned it the hard way; it belongs here now that the library does the storing.)
   */
  rememberMapping(mapping: Record<string, unknown>): void {
    const id = typeof mapping.id === 'string' ? mapping.id : null;
    this.change((stored) => {
      const mappings = [...stored.mappings];
      const index = mappings.findIndex((m) => typeof m.id === 'string' && m.id === id);
      if (index === -1) mappings.push(mapping);
      else mappings[index] = mapping;
      return { mappings };
    });
  }

  /**
   * States which pack the books are kept under from here on, and records it if that is new.
   *
   * A pack is passed on every open and never stored, so an embedding that ships a newer version
   * changes the rules without saying so anywhere: the tax codes, the mandatory accounts, the
   * mappings. The version is what an auditor needs to know, and when it changed is a fact about these
   * books. The database factory asks on every open; books that never named their pack record it
   * `from: null`. Compared with what is stored, not with what was read earlier, so of two processes
   * that open the same books after an update only one records it.
   */
  adoptPack(identity: { id: string; version: string }, audit: AuditWriter, tenantId: Uuid): void {
    const before = (this.repository.load() ?? this.record).packIdentity;
    if (samePack(before, identity)) return;

    this.change(() => ({}), { id: identity.id, version: identity.version });
    audit.record(audit.actorOf({}), 'pack', tenantId, 'changed', {
      id: { from: before?.id ?? null, to: identity.id },
      version: { from: before?.version ?? null, to: identity.version },
    });
  }

  /** Whether `adoptPack` would have something to record — asked first, so opening takes no lock. */
  isOnPack(identity: { id: string; version: string }): boolean {
    return samePack(this.record.packIdentity, identity);
  }

  /** What is stored right now — the seed written at first open, or what the operations made of it. */
  snapshot(): TenantRecordData {
    return JSON.parse(JSON.stringify(this.record)) as TenantRecordData;
  }

  /** The live record itself, for the rollback in `Tenant.atomically` — not a copy, see `snapshot`. */
  held(): TenantRecordData {
    return this.record;
  }

  private change(
    patch: (stored: TenantConfig) => Partial<TenantConfig>,
    pack?: { id: string; version: string },
  ): void {
    const stored = this.repository.load() ?? this.record;
    // A new block, never an edit of the old one: the rollback puts the previous one back.
    this.record.config = { ...stored.config, ...patch(stored.config) };
    this.record.packIdentity = pack ?? stored.packIdentity;
    this.repository.save(this.record);
  }
}

/**
 * Opens a tenant's stored configuration, seeding it on first open.
 *
 * **The stored record wins.** What the caller passes at construction is a *seed*: it is written on
 * the first open of a tenant that has no record yet, and ignored on every open after that. The
 * alternative — the arguments win when given — sounds harmless and is the state this whole finding
 * came out of: an embedding's configuration file and the library's tables would both claim to hold
 * the truth, and the two would drift the first time an operation changed one of them.
 *
 * Living with the rule is what makes `defineDimensionType` work: an embedding that used to pass its
 * cost centres in AND declare them (and got `E_DIMENSION_INVALID` for its trouble) can now do
 * either one.
 *
 * The rule lives in the core, not in the adapters, so both languages cannot answer it differently.
 */
export function openTenantConfiguration(
  repository: TenantRecordRepository,
  seed: TenantRecordData,
): { record: TenantRecordData; store: TenantConfigStore; seeded: boolean } {
  const stored = repository.load();
  if (stored !== null) {
    return { record: stored, store: new TenantConfigStore(repository, stored), seeded: false };
  }
  repository.save(seed);
  return { record: seed, store: new TenantConfigStore(repository, seed), seeded: true };
}

/** An empty configuration block — the shape every record carries, with nothing configured yet. */
export function emptyTenantConfig(): TenantRecordData['config'] {
  return {
    taxProfile: null,
    dimensionTypes: [],
    dimensionValues: [],
    allocationScheme: null,
    reconciliationRules: [],
    mappings: [],
    entityProfile: null,
  };
}

function samePack(a: { id: string; version: string } | null, b: { id: string; version: string }): boolean {
  return a !== null && a.id === b.id && a.version === b.version;
}
