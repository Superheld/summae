// Shared Kernel
export { Currency } from './substrate/currency.js';
export { Money } from './substrate/money.js';
export { canonicalJson } from './substrate/canonical-json.js';
// Exported because an adapter sorts domain strings too — one rule, not one per package (IMPL-053).
export { compareStrings } from './substrate/string-order.js';
export { type Clock, SystemClock, FixedClock } from './substrate/clock.js';
export { Uuid } from './substrate/uuid.js';
export { FORMAT_VERSION } from './substrate/format-version.js';
export {
  type IdGenerator,
  UuidV7IdGenerator,
  DeterministicIdGenerator,
} from './substrate/id-generator.js';
export { InvalidValue, CurrencyMismatch } from './substrate/errors.js';
export { CalendarDate } from './substrate/calendar-date.js';
export { AccountNumber } from './substrate/account-number.js';
export { PeriodRef } from './substrate/period-ref.js';
export { DimensionValue } from './substrate/dimension-value.js';

// Fehler
// `rejectedValue` travels with it: PHP carries the same helper as `DomainError::rejectedValue`, a
// public static that every embedder there already has, while this side kept it module-private — so
// an adapter or CLI on this side could not build the one detail field both languages must agree on
// byte for byte. Same asymmetry as `ACCOUNT_TYPES` (IMPL-050), same fix.
export { DomainError, rejectedValue } from './domain-error.js';

// Ledger
export {
  type Side,
  type AccountType,
  type AccountStatus,
  type EntryStatus,
  type PeriodStatus,
  type FiscalYearStatus,
  type AccountSubtype,
  type OpenItemKind,
  type OpenItemStatus,
  type SettlementCause,
  type SettlementDifferenceKind,
  ACCOUNT_TYPES,
  ACCOUNT_SUBTYPES,
  isAccountType,
  isAccountSubtype,
  isBalanceCarrying,
  parseOpenItemKind,
  parseSettlementCause,
  parseSettlementDifferenceKind,
} from './substrate/types.js';
export { Account } from './substrate/account.js';
export { EntryLine } from './substrate/entry-line.js';
export { JournalEntry } from './substrate/journal-entry.js';
export { Voucher, type VoucherProps } from './records/voucher.js';
export { Period } from './substrate/period.js';
export { FiscalYear, type PeriodDefinition } from './substrate/fiscal-year.js';
export { AuditRecord, type AuditChanges } from './records/audit-record.js';
export { applyAuditCriteria } from './records/audit-filter.js';
export { UnfinalizedEntriesProjection } from './policies/projection/unfinalized-entries.js';
export { SystemDescriptionProjection, API_OPERATIONS, API_PROJECTIONS, AUDITED_EVENTS } from './policies/projection/system-description.js';
export { TenantConfigurationProjection } from './policies/projection/tenant-configuration.js';
export {
  TenantConfigStore,
  emptyTenantConfig,
  openTenantConfiguration,
} from './composition/tenant-config-store.js';
export { CashJournalProjection } from './policies/projection/cash-journal.js';
export { OpenItem } from './records/open-item.js';
export { Settlement } from './policies/expansion/settlement.js';
export { PostResult } from './substrate/post-result.js';
export {
  DimensionRegistry,
  type DimensionTypeData,
  type DimensionValueData,
  type DimensionRuleData,
} from './policies/constraint/dimension-registry.js';
// The constraint socket's other two predicates. Unexported until 2026-08-30, which is half of why
// the knex adapter never passed them: an adapter cannot wire a type it cannot name (app finding
// F-34). Its sibling above was exported from the day it existed, because the adapter needed it.
export {
  AccountCombinationRegistry,
  type AccountCombinationRuleData,
  type AccountUsageRuleData,
} from './policies/constraint/account-combination-registry.js';
export { Ledger } from './ledger/ledger.js';

// Ports & Adapter
export type {
  AccountRepository,
  FiscalYearRepository,
  JournalRepository,
  VoucherRepository,
  OpenItemRepository,
  AssetRepository,
  CostingRunRepository,
  InventoryValuationRepository,
  ReceivablesValuationRepository,
  DeferralRepository,
  ProvisionRepository,
  TenantRecordRepository,
  TenantRecordData,
  AuditCriteria,
  AuditTrail,
  UnitOfWork,
} from './port.js';
export {
  InMemoryAccountRepository,
  InMemoryFiscalYearRepository,
  InMemoryJournalRepository,
  InMemoryVoucherRepository,
  InMemoryOpenItemRepository,
  InMemoryAssetRepository,
  InMemoryTenantRecordRepository,
  InMemoryAuditTrail,
  InMemoryUnitOfWork,
} from './in-memory.js';

// Assets
export { Asset } from './policies/expansion/assets/asset.js';
export { type AssetRoute, parseAssetRoute } from './policies/expansion/assets/asset-route.js';
export { AssetService } from './policies/expansion/assets/asset-service.js';

// Costing
export { CostingRun } from './policies/expansion/costing/costing-run.js';
export type { Reconciliation } from './policies/expansion/costing/reconciliation-rules.js';
export {
  InventoryValuation,
  type InventoryCategoryRow,
} from './policies/expansion/inventory/inventory-valuation.js';
export { InventoryService } from './policies/expansion/inventory/inventory-service.js';
export {
  ReceivablesValuation,
  type AllowanceRow,
  type ValuedReceivable,
} from './policies/expansion/receivables/receivables-valuation.js';
export { ReceivablesService } from './policies/expansion/receivables/receivables-service.js';
export {
  parseProvisionStatus,
  Provision,
  type ProvisionMovement,
  PROVISION_STATUSES,
} from './policies/expansion/provisions/provision.js';
export { ProvisionService } from './policies/expansion/provisions/provision-service.js';
export {
  Deferral,
  DEFERRAL_KINDS,
  DEFERRAL_STATUSES,
  parseDeferralKind,
  parseDeferralStatus,
  type DeferralInstalment,
  type DeferralRelease,
} from './policies/expansion/deferrals/deferral.js';
export { DeferralService } from './policies/expansion/deferrals/deferral-service.js';
export {
  CostingService,
  type OverheadRate,
  type ProductionCostResult,
  type RateWarning,
} from './policies/expansion/costing/costing-service.js';

// Partner
export { Partner } from './partner/partner.js';
export { PartnerService } from './partner/partner-service.js';
export type { PartnerRepository } from './port.js';
export {
  InMemoryPartnerRepository,
  InMemoryCostingRunRepository,
  InMemoryInventoryValuationRepository,
  InMemoryReceivablesValuationRepository,
  InMemoryProvisionRepository,
  InMemoryDeferralRepository,
} from './in-memory.js';
export { EcSalesListProjection } from './policies/projection/ec-sales-list.js';

// Projektionen
export { TrialBalanceProjection } from './policies/projection/trial-balance.js';
export { OpenItemsProjection } from './policies/projection/open-items.js';
export { AccountSheetProjection } from './policies/projection/account-sheet.js';
export { AccountsProjection } from './policies/projection/accounts.js';
export { FiscalYearsProjection } from './policies/projection/fiscal-years.js';
export { JournalProjection } from './policies/projection/journal.js';
export { AuditLogProjection } from './policies/projection/audit-log.js';
export { VatReturnProjection } from './policies/projection/vat-return.js';
export { IncomeStatementProjection } from './policies/projection/income-statement.js';
export { BalanceSheetProjection } from './policies/projection/balance-sheet.js';
export { CashBasisProjection } from './policies/projection/cash-basis.js';
export { AssetRegisterProjection } from './policies/projection/asset-register.js';
export { JournalExportProjection } from './policies/projection/journal-export.js';
export { DatevExportProjection } from './policies/projection/datev-export.js';

// Mappings
export { Mapping, type MappingLeaf, leafMatches } from './policies/projection/mapping/mapping.js';
export { MappingRegistry } from './policies/projection/mapping/mapping-registry.js';
export { MappingImporter } from './policies/projection/mapping/mapping-importer.js';

// Tax
export { TaxCode } from './policies/expansion/tax/tax-code.js';
export { TaxCodeVersion } from './policies/expansion/tax/tax-code-version.js';
export { TaxCodeRegistry } from './policies/expansion/tax/tax-code-registry.js';
export { TaxProfile } from './policies/expansion/tax/tax-profile.js';
export { TaxService } from './policies/expansion/tax/tax-service.js';

// Komposition
export { Tenant } from './composition/tenant.js';
export { TenantOperations } from './composition/tenant-operations.js';
export {
  PROJECTION_PARAMETERS,
  validateProjectionParams,
  type ParameterSpec,
} from './composition/projection-parameters.js';
export { OPERATION_PARAMETERS, validateOperationInput } from './composition/operation-parameters.js';
export { PostVoucherService } from './composition/post-voucher-service.js';
export { AuditWriter } from './ledger/audit-writer.js';
export { RuleBundle } from './composition/rule-bundle.js';
export { TenantFactory, type TenantPortSet } from './composition/tenant-factory.js';
export {
  findManifest,
  resolvePack,
  ruleModulesFromResolved,
  type ResolvedPack,
  type PackModule,
  type PackManifest,
  type ModuleRef,
} from './composition/pack-resolver.js';

// The two closed repertoires of the tax expansion. Exported because a document that names them —
// `docs/gobd-conformance.md` §15 does — is making a checkable claim, and the PHP twins
// (`TaxMechanisms::all()`, `TaxBases::all()`) have always been reachable. Symmetry, not new surface.
export { allTaxMechanisms } from './policies/expansion/tax/tax-mechanisms.js';
export { allTaxBaseKinds, type TaxBaseKind } from './policies/expansion/tax/tax-bases.js';
export { DECLARED_ADDRESS_KEYS } from './policies/projection/personal-data-description.js';
