import {
  AuditWriter,
  AccountCombinationRegistry,
  type Clock,
  Currency,
  DimensionRegistry,
  emptyTenantConfig,
  type IdGenerator,
  Mapping,
  MappingRegistry,
  RuleBundle,
  openTenantConfiguration,
  TaxCodeRegistry,
  TaxProfile,
  Tenant,
  type TenantRecordData,
  Uuid,
} from '@superheld/summae-core';
import {
  DatabaseAccountRepository,
  DatabaseAssetRepository,
  DatabaseAuditTrail,
  DatabaseFiscalYearRepository,
  DatabaseJournalRepository,
  DatabaseOpenItemRepository,
  DatabaseCostingRunRepository,
  DatabaseInventoryValuationRepository,
  DatabaseReceivablesValuationRepository,
  DatabaseProvisionRepository,
  DatabaseDeferralRepository,
  DatabasePartnerRepository,
  DatabaseTenantRecordRepository,
  DatabaseVoucherRepository,
} from './repositories.js';
import type { SyncDb } from './sync-db.js';

export interface DatabaseTenantOptions {
  /** The tenant to open. Omitted means "a new one", and the IdGenerator names it. */
  tenantId?: Uuid;

  /**
   * Seed values — written on the **first** open of a tenant and ignored on every one after it,
   * because from then on the stored record is the truth (SPEC-015). Passing them again is harmless
   * and pointless; leaving them out once the tenant exists is the intended shape.
   */
  name?: string;
  baseCurrency?: Currency;
  taxProfile?: TaxProfile;
  dimensions?: DimensionRegistry;
  mappings?: MappingRegistry;

  /**
   * Pack data — supplied on **every** open, never stored. A pack is versioned product data the
   * embedding pins and ships; storing a copy of it beside the books would make two answers to
   * "which rules is this tenant on" out of one. `dimensions` is in both lists on purpose: its
   * *rules* (which accounts require a dimension) are the pack's and come from here, its types and
   * values are the tenant's and come from the record.
   */
  /**
   * The resolved bundle (`ruleModulesFromResolved(resolvePack(…))`), and the way to pass a pack:
   * every option below that is not given is taken from it, and the services that read pack data get
   * it. Passing the parts one by one still works and means wiring each of them (IMPL-064).
   */
  ruleModules?: Record<string, unknown>;
  taxCodes?: TaxCodeRegistry;
  taxRoundingGranularity?: string;
  packIdentity?: { id: string; version: string } | null;
  /** The embedding's declaration about `actor` (SPEC-020) — passed on every open, never stored. */
  actorAuthentication?: { declared: boolean; method: string | null } | null;

  /**
   * The constraint socket's second and third predicates — which accounts must or must not meet in
   * one entry, and which this tenant may not post at all (F-CORE-042/047). Pack data like
   * `taxCodes`, so it arrives on every open and is never stored.
   *
   * **It was missing here for three minor versions, and the shape of that is the point.** The
   * socket was built in 0.16.0, the German pack shipped three rules for it in 0.18.0, and
   * `Tenant.fromPorts` grew a THIRTEENTH parameter for it — which this factory, calling twelve,
   * simply did not pass. Nothing failed to compile, nothing warned: an optional trailing parameter
   * makes "not wired" and "deliberately empty" the same expression. So every rule the pack declared
   * was in force on an in-memory tenant and inert wherever a database was involved, and
   * `tenantConfiguration` reported two empty lists to an embedding that could see the rules resolve.
   * Reported from an application that compared the two (app finding F-34).
   *
   * This factory has met that exact failure once before — three services took an OPTIONAL
   * AuditWriter and it left all three off, so real persistence wrote no audit record for tax
   * profile, asset events or costing runs while every in-memory test stayed green. Same file, same
   * mechanism, second time.
   */
  combinations?: AccountCombinationRegistry;
}

/**
 * Builds a `Tenant` with DB-backed ports — counterpart to PHP's `DatabaseTenantFactory::build`.
 * The schema must be installed beforehand (`installSchema`).
 *
 * Name and currency used to be required arguments, because nothing stored them and every open had
 * to be told again who this was. They are seed options now: `build(db, clock, ids, { tenantId })`
 * is the whole call for a tenant that exists.
 */
export class DatabaseTenantFactory {
  static build(db: SyncDb, clock: Clock, ids: IdGenerator, options: DatabaseTenantOptions = {}): Tenant {
    const tenantId = options.tenantId ?? ids.next();
    const records = new DatabaseTenantRecordRepository(db, tenantId);
    const rules = options.ruleModules === undefined ? null : new RuleBundle(options.ruleModules);
    const pack = options.packIdentity ?? rules?.packIdentity() ?? null;

    const seed: TenantRecordData = {
      id: tenantId.value,
      name: options.name ?? 'Tenant',
      baseCurrency: (options.baseCurrency ?? Currency.of('EUR')).code,
      packIdentity: pack,
      config: {
        ...emptyTenantConfig(),
        taxProfile: (options.taxProfile ?? TaxProfile.default()).toJSON(),
        ...dimensionSeed(options.dimensions),
      },
    };

    // In a transaction because the first open writes: two processes opening a new tenant at the same
    // moment would otherwise both find nothing and both seed it. An existing tenant is only read,
    // and opening one must not queue behind whoever is posting.
    const { record, store } =
      records.load() === null
        ? db.transaction(() => openTenantConfiguration(records, seed))
        : openTenantConfiguration(records, seed);
    const audit = new DatabaseAuditTrail(db, tenantId);
    if (pack !== null && !store.isOnPack(pack)) {
      db.transaction(() => store.adoptPack(pack, new AuditWriter(audit, clock, ids), tenantId));
    }
    const config = record.config;

    // The pack's rules, the tenant's master data — see `withMasterData`.
    const dimensions = (options.dimensions ?? rules?.dimensions() ?? DimensionRegistry.empty()).withMasterData(
      config.dimensionTypes,
      config.dimensionValues,
    );

    // Pack mappings first, then the imported ones on top: an import that replaced a pack mapping
    // has to keep winning after a restart, or the report changes shape when the process does.
    const mappings = options.mappings ?? rules?.mappings() ?? MappingRegistry.empty();
    for (const mapping of config.mappings) mappings.add(Mapping.fromData(mapping));

    // The scale is a PACK parameter (`packPolicy.currencyScale`), so it comes from the caller on
    // every open — not from the record, which stores the code alone. Absent means "whatever this
    // currency's own scale is", which is not the same as EUR's. Hoisted out of the call because the
    // repositories that hydrate money need it too: reading an amount on the ISO default when the
    // tenant runs on another scale is IMPL-040.
    const baseCurrency =
      options.baseCurrency === undefined && rules !== null
        ? rules.currency(record.baseCurrency)
        : Currency.of(record.baseCurrency, options.baseCurrency?.scale);

    const journal = new DatabaseJournalRepository(db, tenantId, baseCurrency);
    journal.assertScaleOfTheBooks();

    const tenant = Tenant.fromPorts(
      tenantId,
      record.name,
      baseCurrency,
      {
        accounts: new DatabaseAccountRepository(db, tenantId),
        fiscalYears: new DatabaseFiscalYearRepository(db, tenantId),
        vouchers: new DatabaseVoucherRepository(db, tenantId),
        journal,
        openItems: new DatabaseOpenItemRepository(db, tenantId, baseCurrency),
        assets: new DatabaseAssetRepository(db, tenantId, baseCurrency),
        partners: new DatabasePartnerRepository(db, tenantId),
        costingRuns: new DatabaseCostingRunRepository(db, tenantId, baseCurrency),
        inventoryValuations: new DatabaseInventoryValuationRepository(db, tenantId, baseCurrency),
        receivablesValuations: new DatabaseReceivablesValuationRepository(db, tenantId, baseCurrency),
        provisions: new DatabaseProvisionRepository(db, tenantId, baseCurrency),
        deferrals: new DatabaseDeferralRepository(db, tenantId, baseCurrency),
        audit,
        unitOfWork: { run: (work) => db.transaction(work) },
      },
      clock,
      ids,
      dimensions,
      options.taxCodes ?? rules?.taxCodes(),
      // `restore`, not `fromData`: these values were validated when they arrived, and re-checking
      // them on the way out of our own store would stop a tenant opening after its pack drops a
      // filing window — a rule change reaching backwards into books kept correctly (SPEC-016).
      config.taxProfile === null ? TaxProfile.default() : TaxProfile.restore(config.taxProfile),
      mappings,
      options.taxRoundingGranularity ?? rules?.taxRoundingGranularity(),
      record.packIdentity,
      store,
      options.actorAuthentication ?? null,
      options.combinations ?? rules?.combinations() ?? AccountCombinationRegistry.empty(),
    );

    rules?.applyTo(tenant);

    // Replayed, not re-set: `restore…` runs the same validation without auditing a change nobody
    // made and without writing back what it just read.
    if (config.allocationScheme !== null) {
      tenant.costing.restoreAllocationScheme(config.allocationScheme);
    }
    tenant.costing.restoreReconciliationRules(config.reconciliationRules);
    // Same idea, and lenient on purpose (F-CORE-039): the catalogue itself arrives with the pack on
    // every open, so what the record holds is only WHICH form was declared. A pack that has since
    // dropped that form makes the rule stop applying, never the tenant stop opening.
    tenant.legalForms.restore(config.entityProfile);

    return tenant;
  }
}

function dimensionSeed(
  registry: DimensionRegistry | undefined,
): Pick<TenantRecordData['config'], 'dimensionTypes' | 'dimensionValues'> {
  if (registry === undefined) return { dimensionTypes: [], dimensionValues: [] };
  const data = registry.toData();
  return { dimensionTypes: data.types, dimensionValues: data.values };
}
