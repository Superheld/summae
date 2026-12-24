import { AssetService } from '../policies/expansion/assets/asset-service.js';
import { ResultAppropriationService } from '../policies/expansion/result-appropriation-service.js';
import { EntityProfileService, LegalFormRegistry } from '../policies/projection/legal-forms.js';
import { CostingService } from '../policies/expansion/costing/costing-service.js';
import { InventoryService } from '../policies/expansion/inventory/inventory-service.js';
import { FiscalCalendar } from '../ledger/fiscal-calendar.js';
import { ReceivablesService } from '../policies/expansion/receivables/receivables-service.js';
import { ProvisionService } from '../policies/expansion/provisions/provision-service.js';
import { DeferralService } from '../policies/expansion/deferrals/deferral-service.js';
import { InputTaxAdjustmentService } from '../policies/expansion/tax/input-tax-adjustment-service.js';
import {
  InMemoryAccountRepository,
  InMemoryAssetRepository,
  InMemoryAuditTrail,
  InMemoryFiscalYearRepository,
  InMemoryJournalRepository,
  InMemoryOpenItemRepository,
  InMemoryCostingRunRepository,
  InMemoryInventoryValuationRepository,
  InMemoryReceivablesValuationRepository,
  InMemoryProvisionRepository,
  InMemoryDeferralRepository,
  InMemoryPartnerRepository,
  InMemoryTenantRecordRepository,
  InMemoryUnitOfWork,
  InMemoryVoucherRepository,
} from '../in-memory.js';
import { PartnerService } from '../partner/partner-service.js';
import { AccountCombinationRegistry } from '../policies/constraint/account-combination-registry.js';
import { DimensionRegistry } from '../policies/constraint/dimension-registry.js';
import { AuditWriter } from '../ledger/audit-writer.js';
import {
  emptyTenantConfig,
  openTenantConfiguration,
  type TenantConfigStore,
} from './tenant-config-store.js';
import { Ledger } from '../ledger/ledger.js';
import { MappingRegistry } from '../policies/projection/mapping/mapping-registry.js';
import { TaxCodeRegistry } from '../policies/expansion/tax/tax-code-registry.js';
import { TaxProfile } from '../policies/expansion/tax/tax-profile.js';
import { TaxService } from '../policies/expansion/tax/tax-service.js';
import type {
  AccountRepository,
  AssetRepository,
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
  UnitOfWork,
  VoucherRepository,
} from '../port.js';
import { AccountMemo } from './account-memo.js';
import { StateCheckpoint } from './state-checkpoint.js';
import { type Clock, SystemClock } from '../substrate/clock.js';
import type { Currency } from '../substrate/currency.js';
import { type IdGenerator, UuidV7IdGenerator } from '../substrate/id-generator.js';
import type { Uuid } from '../substrate/uuid.js';

/**
 * Tenant: bookkeeping unit, top-most data boundary (glossary `tenant`). Bundles
 * ports + services of one instance. Grows with the slices (Tax/Partner/Asset/
 * Costing follow); the adapter replaces only the ports.
 */
export class Tenant {
  constructor(
    readonly id: Uuid,
    readonly name: string,
    readonly baseCurrency: Currency,
    readonly accounts: AccountMemo,
    readonly fiscalYears: FiscalYearRepository,
    readonly vouchers: VoucherRepository,
    readonly journal: JournalRepository,
    readonly openItems: OpenItemRepository,
    readonly assets: AssetRepository,
    readonly partners: PartnerRepository,
    /** Reachable from the tenant like every other repository, so `costingRuns` can read it. */
    readonly costingRuns: CostingRunRepository,
    /** Same, for stock (F-CORE-050) — `inventoryValuation` reads it. */
    readonly inventoryValuations: InventoryValuationRepository,
    /** Same, for receivables (F-CORE-059): `receivablesValuation` reads it. */
    readonly receivablesValuations: ReceivablesValuationRepository,
    /** Same, for provisions (F-CORE-051) — `provisionRegister` reads it. */
    readonly provisions: ProvisionRepository,
    /** Same, for prepaid and deferred items (F-CORE-053) — `deferralRegister` reads it. */
    readonly deferrals: DeferralRepository,
    readonly audit: AuditTrail,
    /**
     * Required, and that is the point (IMPL-049): every optional collaborator this constructor ever
     * took was at some time left off by a factory, silently. Forgetting this one would mean books
     * that keep half an operation.
     */
    private readonly unitOfWork: UnitOfWork,
    readonly ledger: Ledger,
    readonly tax: TaxService,
    readonly assetService: AssetService,
    readonly resultAppropriation: ResultAppropriationService,
    readonly costing: CostingService,
    readonly inventory: InventoryService,
    readonly receivables: ReceivablesService,
    readonly provisionService: ProvisionService,
    readonly deferralService: DeferralService,
    /**
     * The input-tax adjustment (F-CORE-056). No repository: the register of what is under
     * observation is the embedding application's, because its trigger — a change of use — is never
     * posted. Only the arithmetic and the posting live here.
     */
    readonly inputTaxAdjustment: InputTaxAdjustmentService,
    readonly partnerService: PartnerService,
    readonly mappings: MappingRegistry,
    readonly clock: Clock,
    readonly ids: IdGenerator,
    /**
     * Which pack this tenant was composed from — null for an inline rule bundle, where there
     * is no manifest to name. Provenance, not rules: it exists so the system description can
     * say what the books were kept under (F-IO-007).
     */
    readonly packIdentity: { id: string; version: string } | null = null,
    /** Where configuration changes are kept; null when this tenant has no record (SPEC-015). */
    readonly configStore: TenantConfigStore | null = null,
    /**
     * What the embedding declares about the identity behind `actor` (SPEC-020). Null = it has not
     * said, which `systemDescription` reports as null rather than as "no". Not stored: it describes
     * the running installation, not the books.
     */
    readonly actorAuthentication: { declared: boolean; method: string | null } | null = null,
    /**
     * Which legal forms the pack knows and which one this tenant is (F-CORE-039). Unlike
     * `actorAuthentication` this one IS stored — it describes the entity whose books these are, not
     * the installation running them, and changing it is an audited event with a date.
     */
    readonly legalForms: LegalFormRegistry = LegalFormRegistry.empty(),
    readonly entityProfile: EntityProfileService | null = null,
  ) {}

  /**
   * Runs `work` as one unit: all of its writes, or none (IMPL-049).
   *
   * `TenantOperations.execute` puts every operation in here, so a caller needs this only to bundle
   * several — "create the voucher, then post against it" as one act. Reaching past the dispatcher
   * to `tenant.ledger` directly is outside it unless wrapped here.
   *
   * The ports answer for what they store. What this process keeps beside them — the tax profile,
   * dimensions, mappings, the legal form, the allocation scheme — is put back here, because a
   * refused change that stays effective until the next restart is the worse half of a rollback.
   */
  atomically<T>(work: () => T): T {
    const held = StateCheckpoint.of(
      this.tax.profile(),
      this.ledger.dimensionRegistry(),
      this.mappings,
      this.legalForms,
      this.costing,
      this.configStore?.held() ?? null,
    );
    try {
      return this.unitOfWork.run(work);
    } catch (error) {
      held.restore();
      throw error;
    }
  }

  /**
   * What would `work` do? Runs it for real and takes everything back, so the answer, or the refusal, is
   * the one the real thing would give. Ids and sequence numbers in it belong to nothing.
   */
  dryRun<T>(work: () => T): T {
    const done: { result?: T } = {};
    const takeBack = new Error('dry run');
    try {
      this.atomically(() => {
        done.result = work();
        throw takeBack;
      });
    } catch (error) {
      if (error !== takeBack) throw error;
    }
    return done.result as T;
  }

  static inMemory(
    name: string,
    baseCurrency: Currency,
    clock: Clock = new SystemClock(),
    ids?: IdGenerator,
    dimensions: DimensionRegistry = DimensionRegistry.empty(),
    taxCodes: TaxCodeRegistry = TaxCodeRegistry.empty(),
    taxProfile: TaxProfile = TaxProfile.default(),
    mappings: MappingRegistry = MappingRegistry.empty(),
    taxRoundingGranularity = 'perVoucher',
    packIdentity: { id: string; version: string } | null = null,
    actorAuthentication: { declared: boolean; method: string | null } | null = null,
    /**
     * The constraint socket's second plug (F-CORE-042). Appended rather than slotted next to
     * `dimensions`, where it belongs by subject: thirteen call sites take the defaults, and moving
     * a positional parameter to keep two related arguments adjacent would have edited all of them
     * to say the same thing they already say.
     */
    combinations: AccountCombinationRegistry = AccountCombinationRegistry.empty(),
  ): Tenant {
    const idGen = ids ?? new UuidV7IdGenerator(clock);
    const tenantId = idGen.next(); // tenant ID = first generated ID (determinism)
    // An in-memory tenant gets a record too, so the four configuration operations behave the same
    // way here as they do behind a database. It buys nothing within one process — which is exactly
    // why the defect could hide from every fixture — but one code path is worth more than the
    // saving, and a core test can now prove the round trip without an adapter.
    const work = new InMemoryUnitOfWork();
    const { store } = openTenantConfiguration(new InMemoryTenantRecordRepository(work), {
      id: tenantId.value,
      name,
      baseCurrency: baseCurrency.code,
      packIdentity,
      config: emptyTenantConfig(),
    });
    return Tenant.fromPorts(
      tenantId,
      name,
      baseCurrency,
      {
        accounts: new InMemoryAccountRepository(work),
        fiscalYears: new InMemoryFiscalYearRepository(work),
        vouchers: new InMemoryVoucherRepository(work),
        journal: new InMemoryJournalRepository(work),
        openItems: new InMemoryOpenItemRepository(work),
        assets: new InMemoryAssetRepository(work),
        partners: new InMemoryPartnerRepository(work),
        costingRuns: new InMemoryCostingRunRepository(work),
        inventoryValuations: new InMemoryInventoryValuationRepository(work),
        receivablesValuations: new InMemoryReceivablesValuationRepository(work),
        provisions: new InMemoryProvisionRepository(work),
        deferrals: new InMemoryDeferralRepository(work),
        audit: new InMemoryAuditTrail(work),
        unitOfWork: work,
      },
      clock,
      idGen,
      dimensions,
      taxCodes,
      taxProfile,
      mappings,
      taxRoundingGranularity,
      packIdentity,
      store,
      actorAuthentication,
      combinations,
    );
  }

  /**
   * Build a tenant from arbitrary ports (service wiring stays here in the core).
   * `inMemory` uses this with in-memory ports; the persistence adapter
   * (`@superheld/summae-knex`) passes in DB-backed ports — the same
   * `Tenant`, only different ports.
   */
  static fromPorts(
    tenantId: Uuid,
    name: string,
    baseCurrency: Currency,
    ports: {
      accounts: AccountRepository;
      fiscalYears: FiscalYearRepository;
      vouchers: VoucherRepository;
      journal: JournalRepository;
      openItems: OpenItemRepository;
      assets: AssetRepository;
      partners: PartnerRepository;
      costingRuns: CostingRunRepository;
      inventoryValuations: InventoryValuationRepository;
      receivablesValuations: ReceivablesValuationRepository;
      provisions: ProvisionRepository;
      deferrals: DeferralRepository;
      audit: AuditTrail;
      unitOfWork: UnitOfWork;
    },
    clock: Clock,
    ids: IdGenerator,
    dimensions: DimensionRegistry = DimensionRegistry.empty(),
    taxCodes: TaxCodeRegistry = TaxCodeRegistry.empty(),
    taxProfile: TaxProfile = TaxProfile.default(),
    mappings: MappingRegistry = MappingRegistry.empty(),
    taxRoundingGranularity = 'perVoucher',
    packIdentity: { id: string; version: string } | null = null,
    /**
     * Where configuration changes are kept (SPEC-015). Null leaves the four configuration
     * operations effective for this object only — which is what every tenant did before the
     * record existed, and what an adapter without the table still does.
     */
    configStore: TenantConfigStore | null = null,
    /** See the constructor: the embedding's declaration about `actor` (SPEC-020). */
    actorAuthentication: { declared: boolean; method: string | null } | null = null,
    /** The constraint socket's second plug (F-CORE-042) — see `inMemory` for why it is last. */
    combinations: AccountCombinationRegistry = AccountCombinationRegistry.empty(),
  ): Tenant {
    const {
      fiscalYears,
      vouchers,
      journal,
      openItems,
      assets,
      partners,
      costingRuns,
      inventoryValuations,
      receivablesValuations,
      provisions,
      deferrals,
      audit,
      unitOfWork,
    } = ports;
    const accounts = new AccountMemo(ports.accounts);
    // Built before the ledger, not with the other services below: the ledger reads the declared
    // legal form on every posting to evaluate conditional constraint rules (F-CORE-047), and it
    // must hold the same object `setEntityProfile` later writes to.
    const legalForms = new LegalFormRegistry();
    const ledger = new Ledger(
      baseCurrency,
      accounts,
      fiscalYears,
      vouchers,
      journal,
      openItems,
      audit,
      dimensions,
      clock,
      ids,
      taxCodes,
      tenantId,
      configStore,
      combinations,
      legalForms,
      taxProfile,
    );
    const auditWriter = new AuditWriter(audit, clock, ids);
    const tax = new TaxService(
      baseCurrency,
      taxCodes,
      taxProfile,
      journal,
      taxRoundingGranularity,
      tenantId,
      auditWriter,
      configStore,
    );
    const assetService = new AssetService(baseCurrency, assets, fiscalYears, vouchers, accounts, ledger, ids, tenantId, auditWriter);
    const resultAppropriation = new ResultAppropriationService(baseCurrency, accounts, journal, ledger, auditWriter);
    const costing = new CostingService(
      baseCurrency,
      accounts,
      journal,
      fiscalYears,
      costingRuns,
      ids,
      tenantId,
      auditWriter,
      configStore,
    );
    const inventory = new InventoryService(
      baseCurrency,
      accounts,
      journal,
      vouchers,
      costingRuns,
      inventoryValuations,
      ledger,
      ids,
      {},
      tenantId,
      auditWriter,
    );
    const receivables = new ReceivablesService(
      baseCurrency,
      accounts,
      journal,
      openItems,
      vouchers,
      receivablesValuations,
      new FiscalCalendar(fiscalYears),
      ledger,
      ids,
      auditWriter,
    );
    const provisionService = new ProvisionService(
      baseCurrency,
      accounts,
      vouchers,
      provisions,
      ledger,
      ids,
      {},
      auditWriter,
    );
    const deferralService = new DeferralService(
      baseCurrency,
      accounts,
      fiscalYears,
      vouchers,
      deferrals,
      ledger,
      ids,
      {},
      tenantId,
      auditWriter,
    );
    const inputTaxAdjustment = new InputTaxAdjustmentService(
      baseCurrency,
      accounts,
      vouchers,
      ledger,
      ids,
      {},
      auditWriter,
    );
    const partnerService = new PartnerService(partners, audit, clock, ids, accounts, vouchers, openItems);
    const entityProfile = new EntityProfileService(legalForms, auditWriter, tenantId, configStore);

    return new Tenant(
      tenantId,
      name,
      baseCurrency,
      accounts,
      fiscalYears,
      vouchers,
      journal,
      openItems,
      assets,
      partners,
      costingRuns,
      inventoryValuations,
      receivablesValuations,
      provisions,
      deferrals,
      audit,
      unitOfWork,
      ledger,
      tax,
      assetService,
      resultAppropriation,
      costing,
      inventory,
      receivables,
      provisionService,
      deferralService,
      inputTaxAdjustment,
      partnerService,
      mappings,
      clock,
      ids,
      packIdentity,
      configStore,
      actorAuthentication,
      legalForms,
      entityProfile,
    );
  }
}
