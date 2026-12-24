import { FiscalCalendar } from '../ledger/fiscal-calendar.js';
import { DomainError } from '../domain-error.js';
import { CurrencyMismatch, InvalidValue } from '../substrate/errors.js';
import { Money } from '../substrate/money.js';
import { AssetRegisterProjection } from '../policies/projection/asset-register.js';
import { AssetScheduleProjection } from '../policies/projection/asset-schedule.js';
import { AuditWriter } from '../ledger/audit-writer.js';
import { AuditDataExportProjection } from '../policies/projection/audit-data-export.js';
import { MappingImporter } from '../policies/projection/mapping/mapping-importer.js';
import { AccountSheetProjection } from '../policies/projection/account-sheet.js';
import { GdpduExportProjection } from '../policies/projection/gdpdu-export.js';
import { AuditTrailIntegrityProjection } from '../policies/projection/audit-trail-integrity.js';
import { AuditLogProjection } from '../policies/projection/audit-log.js';
import { CashJournalProjection } from '../policies/projection/cash-journal.js';
import { CostingRunsProjection } from '../policies/projection/costing-runs.js';
import { MeasurementConsistencyProjection } from '../policies/projection/measurement-consistency.js';
import { PartnersProjection } from '../policies/projection/partners.js';
import { PersonalDataProjection } from '../policies/projection/personal-data.js';
import { PersonalDataDescriptionProjection } from '../policies/projection/personal-data-description.js';
import { SystemDescriptionProjection } from '../policies/projection/system-description.js';
import { TenantConfigurationProjection } from '../policies/projection/tenant-configuration.js';
import { UnfinalizedEntriesProjection } from '../policies/projection/unfinalized-entries.js';
import { BalanceSheetProjection } from '../policies/projection/balance-sheet.js';
import { CashBasisProjection } from '../policies/projection/cash-basis.js';
import { DatevExportProjection } from '../policies/projection/datev-export.js';
import { DuplicateVouchersProjection } from '../policies/projection/duplicate-vouchers.js';
import { JournalExportProjection } from '../policies/projection/journal-export.js';
import { IncomeStatementProjection } from '../policies/projection/income-statement.js';
import { DestinationTaxReturnProjection } from '../policies/projection/destination-tax-return.js';
import { EcSalesListProjection } from '../policies/projection/ec-sales-list.js';
import { OpenItemsProjection } from '../policies/projection/open-items.js';
import { AccountsProjection } from '../policies/projection/accounts.js';
import { FiscalYearsProjection } from '../policies/projection/fiscal-years.js';
import { UnappropriatedResult, UnappropriatedResultProjection } from '../policies/projection/unappropriated-result.js';
import { JournalProjection } from '../policies/projection/journal.js';
import { TrialBalanceProjection } from '../policies/projection/trial-balance.js';
import { VatReturnProjection } from '../policies/projection/vat-return.js';
import { PostVoucherService } from './post-voucher-service.js';
import { validateProjectionParams } from './projection-parameters.js';
import { validateOperationInput } from './operation-parameters.js';
import type { Tenant } from './tenant.js';

/** Plain-JSON serialization via toJSON() (like PHP's json_encode/decode). */
function serialize(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}

/**
 * Generic entry into all operations and projections of a tenant —
 * the interface for CLI and conformance runner. Names exactly per api.md.
 * Grows with the slices; the unimplemented reports E_NOT_IMPLEMENTED.
 */
export class TenantOperations {
  constructor(private readonly tenant: Tenant) {}

  execute(op: string, input: Record<string, unknown>): Record<string, unknown> {
    // The input contract is checked here, before routing: one place instead of one check per
    // handler, and the same place in both languages — the mirror of what `project()` does below.
    // An operation below therefore reads inputs that are either absent or of the declared type.
    validateOperationInput(op, input);

    try {
      return this.tenant.atomically(() => this.tenant.accounts.during(() => this.dispatchOperation(op, input)));
    } catch (error) {
      throw asInputError(error, op);
    }
  }

  private dispatchOperation(op: string, input: Record<string, unknown>): Record<string, unknown> {
    const ledger = this.tenant.ledger;

    switch (op) {
      case 'expandTax':
        return this.tenant.tax.expand(input);
      case 'setTaxProfile':
        return serialize(this.tenant.tax.setProfile(input));
      case 'postVoucher':
        return new PostVoucherService(this.tenant).post(input);
      case 'createVoucher':
        return new PostVoucherService(this.tenant).createVoucher(input);
      case 'post': {
        const result = ledger.post(input);
        return {
          ...serialize(result.entry),
          openItemsCreated: result.openItemsCreated.map((item) => serialize(item)),
        };
      }
      case 'correct':
        return serialize(ledger.correct(input));
      case 'settle':
        return { openItems: ledger.settle(input).map((item) => serialize(item)) };
      case 'finalize':
        return { finalizedCount: ledger.finalize(input) };
      case 'reverse':
        return serialize(ledger.reverse(input));
      case 'closePeriod':
        return ledger.closePeriod(input);
      case 'reopenPeriod':
        return ledger.reopenPeriod(input);
      case 'closeFiscalYear':
        return { fiscalYear: ledger.closeFiscalYear(input).year, status: 'closed' };
      case 'appropriateResult':
        return this.tenant.resultAppropriation.appropriate(input);
      case 'setEntityProfile': {
        const service = this.tenant.entityProfile;
        if (service === null) throw new DomainError('E_NOT_IMPLEMENTED', 'Operation "setEntityProfile" is not defined');
        return service.set(input);
      }
      case 'createAccount':
        return serialize(ledger.createAccount(input));
      case 'defineDimensionType':
        return ledger.defineDimensionType(input);
      case 'defineDimensionValue':
        return ledger.defineDimensionValue(input);
      case 'createFiscalYear': {
        const fiscalYear = ledger.createFiscalYear(input);
        return { year: fiscalYear.year, periodCount: fiscalYear.periods().length };
      }
      case 'lockAccount':
        return serialize(ledger.lockAccount(input));
      case 'unlockAccount':
        return serialize(ledger.unlockAccount(input));
      case 'importChartOfAccounts':
        return { importedCount: ledger.importChartOfAccounts(input) };
      case 'importMapping':
        return new MappingImporter(
          this.tenant.accounts,
          this.tenant.mappings,
          this.tenant.id,
          new AuditWriter(this.tenant.audit, this.tenant.clock, this.tenant.ids),
          this.tenant.configStore,
        ).import(input);
      case 'createPartner':
        return serialize(this.tenant.partnerService.create(input));
      case 'deactivatePartner':
        return serialize(this.tenant.partnerService.setStatus(input, 'inactive'));
      case 'reactivatePartner':
        return serialize(this.tenant.partnerService.setStatus(input, 'active'));
      case 'updatePartner':
        return serialize(this.tenant.partnerService.update(input));
      case 'erasePartner':
        return this.tenant.partnerService.erase(input);
      case 'acquireAsset':
        return this.tenant.assetService.acquire(input);
      case 'disposeAsset':
        return this.tenant.assetService.dispose(input);
      case 'reportAssetUsage':
        return this.tenant.assetService.reportAssetUsage(input);
      case 'bookSpecialDepreciation':
        return this.tenant.assetService.bookSpecialDepreciation(input);
      case 'writeDownAsset':
        return this.tenant.assetService.writeDownAsset(input);
      case 'writeUpAsset':
        return this.tenant.assetService.writeUpAsset(input);
      case 'reclassifyAsset':
        return this.tenant.assetService.reclassifyAsset(input);
      case 'runDepreciation':
        return this.tenant.assetService.runDepreciation(input);
      case 'valuateInventory':
        return this.tenant.inventory.valuate(input);
      case 'valuateReceivables':
        return this.tenant.receivables.valuate(input);
      case 'recognizeProvision':
        return this.tenant.provisionService.recognize(input);
      case 'useProvision':
        return this.tenant.provisionService.use(input);
      case 'releaseProvision':
        return this.tenant.provisionService.release(input);
      case 'remeasureProvision':
        return this.tenant.provisionService.remeasure(input);
      case 'recognizeDeferral':
        return this.tenant.deferralService.recognize(input);
      case 'runDeferralRelease':
        return this.tenant.deferralService.runRelease(input);
      case 'adjustInputTax':
        return this.tenant.inputTaxAdjustment.adjust(input);
      case 'allocate': {
        // Largest-remainder distribution (Money.allocate), scale from the tenant currency
        // (pack parameter currencyScale). Pure computation, no journal effect.
        const totalRaw = input.total;
        const amount =
          totalRaw !== null && typeof totalRaw === 'object' && !Array.isArray(totalRaw)
            ? (totalRaw as Record<string, unknown>).amount
            : null;
        const total = Money.of(typeof amount === 'string' ? amount : '', this.tenant.baseCurrency);
        const weights = Array.isArray(input.weights) ? (input.weights as Array<number | string>) : [];
        const parts = total.allocate(...weights);
        return { parts: parts.map((part) => part.toJSON()), total: total.toJSON() };
      }
      case 'setReconciliationRules':
        return this.tenant.costing.setReconciliationRules(input);
      case 'setAllocationScheme':
        return this.tenant.costing.setAllocationScheme(input);
      case 'runCosting': {
        const run = this.tenant.costing.run(input);
        return { runId: run.id.value, status: run.status(), version: run.version };
      }
      case 'releaseCosting': {
        const released = this.tenant.costing.release(input);
        return { runId: released.id.value, status: released.status() };
      }
      default:
        throw new DomainError('E_NOT_IMPLEMENTED', `Operation "${op}" is not defined`);
    }
  }

  project(name: string, params: Record<string, unknown>): Record<string, unknown> {
    // The parameter contract is checked here, before routing: one place instead of one check
    // per projection, and the same place in both languages. Projections below therefore read
    // parameters that are either absent or of the declared type.
    validateProjectionParams(name, params);

    try {
      return this.tenant.accounts.during(() => this.computeProjection(name, params));
    } catch (error) {
      throw asInputError(error, name);
    }
  }

  private computeProjection(name: string, params: Record<string, unknown>): Record<string, unknown> {
    const tenant = this.tenant;

    switch (name) {
      case 'trialBalance':
        return new TrialBalanceProjection(tenant.baseCurrency, tenant.accounts, tenant.journal).compute(params);
      case 'openItems':
        return new OpenItemsProjection(
          tenant.openItems,
          tenant.vouchers,
          tenant.journal,
          tenant.partners,
        ).compute(params);
      case 'accounts':
        return new AccountsProjection(tenant.accounts).compute(params);
      case 'journal':
        return new JournalProjection(tenant.accounts, tenant.journal, tenant.vouchers, tenant.audit).compute(params);
      case 'fiscalYears':
        return new FiscalYearsProjection(tenant.fiscalYears).compute(params);
      case 'unappropriatedResult':
        return new UnappropriatedResultProjection(
          new UnappropriatedResult(tenant.baseCurrency, tenant.accounts, tenant.journal),
          tenant.fiscalYears,
          tenant.legalForms,
        ).compute(params);
      case 'accountSheet':
        return new AccountSheetProjection(tenant.baseCurrency, tenant.accounts, tenant.journal).compute(params);
      case 'auditLog':
        return new AuditLogProjection(tenant.audit).compute(params);
      case 'unfinalizedEntries':
        return new UnfinalizedEntriesProjection(tenant.journal, tenant.clock, tenant.audit).compute(params);
      case 'partners':
        return new PartnersProjection(tenant.partners).compute(params);
      case 'personalData':
        return new PersonalDataProjection(
          tenant.accounts,
          tenant.partners,
          tenant.vouchers,
          tenant.openItems,
          tenant.journal,
          tenant.assets,
          tenant.provisions ?? null,
          tenant.deferrals ?? null,
          tenant.receivablesValuations ?? null,
          tenant.audit,
        ).compute(params);
      case 'personalDataDescription':
        return new PersonalDataDescriptionProjection(
          tenant.partners,
          tenant.vouchers,
          tenant.audit,
          tenant.assets,
          tenant.provisions,
          tenant.deferrals,
          tenant.receivablesValuations,
          tenant.accounts,
        ).compute(params);
      case 'auditTrailIntegrity':
        return new AuditTrailIntegrityProjection(tenant.audit).run();
      case 'duplicateVouchers':
        return new DuplicateVouchersProjection(
          tenant.baseCurrency,
          tenant.vouchers,
          tenant.journal,
          tenant.partners,
        ).compute();
      case 'systemDescription':
        return new SystemDescriptionProjection(
          tenant.id,
          tenant.name,
          tenant.baseCurrency,
          tenant.packIdentity,
          tenant.tax.profile().toJSON(),
          tenant.actorAuthentication,
        ).compute(params);
      case 'tenantConfiguration':
        return new TenantConfigurationProjection(
          tenant.tax.profile().toJSON(),
          tenant.ledger.dimensionRegistry(),
          tenant.costing.allocationScheme(),
          tenant.costing.reconciliationRules(),
          tenant.mappings,
          tenant.resultAppropriation.offeredTargets(),
          tenant.legalForms.declared(),
          tenant.legalForms.offered(),
          tenant.legalForms.offeredSizeClasses(),
          tenant.ledger.combinationRegistry(),
          tenant.tax.registryHandle(),
        ).compute(params);
      case 'costingRuns':
        return new CostingRunsProjection(tenant.costingRuns).compute(params);
      case 'cashJournal':
        return new CashJournalProjection(tenant.baseCurrency, tenant.accounts, tenant.journal).compute(params);
      case 'assetRegister':
        return new AssetRegisterProjection(tenant.assets).compute(params);
      case 'assetSchedule':
        return new AssetScheduleProjection(tenant.baseCurrency, tenant.assets, new FiscalCalendar(tenant.fiscalYears), (asset) =>
          tenant.assetService.leavesAccountOn(asset),
        ).compute(params);
      case 'reconciliationBridge':
        return tenant.costing.reconciliationBridge(params);
      case 'costAllocationSheet':
        return tenant.costing.costAllocationSheet(params);
      case 'overheadRates':
        return tenant.costing.overheadRates(params);
      case 'productionCost':
        return tenant.costing.productionCost(params);
      case 'measurementConsistency':
        return new MeasurementConsistencyProjection(tenant.costingRuns).compute(params);
      case 'receivablesValuation':
        return tenant.receivables.valuationReport(params);
      case 'inventoryValuation':
        return tenant.inventory.valuationReport(params);
      case 'provisionRegister':
        return tenant.provisionService.register(params);
      case 'deferralRegister':
        return tenant.deferralService.register(params);
      case 'destinationTaxReturn':
        return new DestinationTaxReturnProjection(tenant.baseCurrency, tenant.journal, tenant.vouchers).compute(params);
      case 'ecSalesList':
        return new EcSalesListProjection(
          tenant.baseCurrency,
          tenant.journal,
          tenant.vouchers,
          tenant.partners,
          tenant.tax.registryHandle(),
        ).compute(params);
      case 'incomeStatement':
        return new IncomeStatementProjection(
          tenant.baseCurrency,
          tenant.accounts,
          tenant.journal,
          tenant.mappings,
        ).compute(params);
      case 'balanceSheet':
        return new BalanceSheetProjection(
          tenant.baseCurrency,
          tenant.accounts,
          tenant.journal,
          tenant.mappings,
        ).compute(params);
      case 'vatReturn':
        return new VatReturnProjection(
          tenant.baseCurrency,
          tenant.journal,
          tenant.openItems,
          tenant.vouchers,
          tenant.accounts,
          tenant.tax.registryHandle(),
          tenant.tax.profile(),
        ).compute(params);
      case 'cashBasisReport':
        return new CashBasisProjection(
          tenant.baseCurrency,
          tenant.accounts,
          tenant.journal,
          tenant.openItems,
          tenant.vouchers,
          tenant.fiscalYears,
          tenant.mappings,
        ).compute(params);
      case 'gdpduExport':
        return new GdpduExportProjection(
          tenant.id,
          tenant.name,
          tenant.baseCurrency,
          tenant.journal,
          tenant.accounts,
          tenant.vouchers,
          tenant.partners,
          tenant.audit,
          tenant.clock,
        ).compute(params);
      case 'journalExport':
        return new JournalExportProjection(
          tenant.id,
          tenant.name,
          tenant.baseCurrency,
          tenant.journal,
          tenant.accounts,
          tenant.vouchers,
          tenant.partners,
          tenant.audit,
          tenant.clock,
        ).compute(params);
      case 'datevExport':
        return new DatevExportProjection(
          tenant.journal,
          tenant.accounts,
          tenant.vouchers,
          tenant.partners,
          tenant.tax.registryHandle(),
        ).compute(params);
      case 'auditDataExport':
        return new AuditDataExportProjection(
          tenant.baseCurrency,
          tenant.journal,
          tenant.accounts,
          tenant.vouchers,
        ).compute(params);
      default:
        throw new DomainError('E_NOT_IMPLEMENTED', `Projection "${name}" is not defined`);
    }
  }
}

/**
 * A value object refusing a value is a caller error, and it leaves as one (IMPL-058).
 *
 * `InvalidValue` and `CurrencyMismatch` are what the substrate throws when something it is handed
 * cannot be the thing it is meant to be: `2026-02-30` is not a date, a 65-character string is not
 * an account number, a settlement in USD is not an allocation against a EUR item. Every one of
 * those is the caller's mistake — and every one of them used to leave the dispatcher as a **raw
 * exception**, past the error catalogue, past the exit-code mapping, and out of the CLI as
 * `E_UNEXPECTED` with a class name in it. `E_UNEXPECTED` means *summae failed to classify this*;
 * it is a bug report, and a mistyped date is not one.
 *
 * Wrapped at the dispatcher rather than at each of the eighty handlers, for the same reason the
 * parameter contract is validated here: one place, and the same place in both languages. The
 * message is passed through untouched, because the value objects' messages are already mirrored
 * word for word — that is what makes the two engines answer identically rather than merely both
 * refusing.
 *
 * A `DomainError` passes through unchanged: it has already classified itself.
 */
function asInputError(error: unknown, operation: string): unknown {
  if (error instanceof InvalidValue || error instanceof CurrencyMismatch) {
    return new DomainError('E_INPUT_INVALID', error.message, { operation });
  }

  return error;
}
