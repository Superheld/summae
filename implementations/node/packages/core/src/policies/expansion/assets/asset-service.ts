import { DomainError, rejectedValue } from '../../../domain-error.js';
import type { AuditWriter } from '../../../ledger/audit-writer.js';
import { FiscalCalendar } from '../../../ledger/fiscal-calendar.js';
import type { Ledger } from '../../../ledger/ledger.js';
import { Voucher } from '../../../records/voucher.js';
import type { AccountRepository, AssetRepository, FiscalYearRepository, VoucherRepository } from '../../../port.js';
import { AccountNumber } from '../../../substrate/account-number.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';
import type { Currency } from '../../../substrate/currency.js';
import { InvalidValue } from '../../../substrate/errors.js';
import type { IdGenerator } from '../../../substrate/id-generator.js';
import { Money } from '../../../substrate/money.js';
import { Uuid } from '../../../substrate/uuid.js';
import { Asset } from './asset.js';
import { type AssetRoute, parseAssetRoute } from './asset-route.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

interface Threshold {
  validFrom: string;
  validTo: string | null;
  immediateMax: string;
  poolMin: string | null;
  poolMax: string | null;
  poolYears: number | null;
  poolReducedOnDisposal: boolean | null;
  poolProRataInFirstYear: boolean | null;
}

/**
 * Asset subledger (assets-modell.md): low-value-asset switch at acquisition,
 * depreciation run idempotent per run target, postings through the ledger (finalized immediately).
 * Depreciation distribution: monthly values = allocate of the acquisition cost over the useful life (flat).
 */
export class AssetService {
  private ruleModule: Record<string, unknown> = {};
  private readonly calendar: FiscalCalendar;

  constructor(
    private readonly baseCurrency: Currency,
    private readonly assets: AssetRepository,
    private readonly fiscalYears: FiscalYearRepository,
    private readonly vouchers: VoucherRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: Ledger,
    private readonly ids: IdGenerator,
    // An asset run posts through the ledger, so `journalEntry/created` records exist — but
    // nothing in them says *an asset was acquired*. These records carry the asset event
    // itself (F-CORE-014); the depreciation run has no object of its own, so it names the
    // tenant, like the configuration singletons.
    private readonly tenantId: Uuid | null = null,
    private readonly audit: AuditWriter | null = null,
  ) {
    this.calendar = new FiscalCalendar(fiscalYears);
  }

  private trace(
    input: Record<string, unknown>,
    objectType: string,
    objectId: Uuid,
    action: string,
    changes: Record<string, { from: unknown; to: unknown }>,
  ): void {
    if (this.audit === null) return;
    this.audit.record(this.audit.actorOf(input), objectType, objectId, action, changes);
  }

  setRuleModule(ruleModule: Record<string, unknown>): void {
    this.ruleModule = ruleModule;
  }

  acquire(input: Record<string, unknown>): Record<string, unknown> {
    const name = asString(input.name) ?? '';
    const assetClass = asString(input.assetClass) ?? '';
    const assetAccount = AccountNumber.of(asString(input.assetAccount) ?? '0');
    const cost = this.parseMoney(input.acquisitionCost);
    const acquiredOn = CalendarDate.of(asString(input.acquiredOn) ?? '');
    const voucherIdRaw = asString(input.voucherId);
    if (voucherIdRaw === null) throw new InvalidValue('acquireAsset requires voucherId');
    const voucherId = Uuid.fromString(voucherIdRaw);
    const choice = asString(input.gwgChoice) ?? 'auto';
    const dimensions = AssetService.parseDimensions(input.dimensions);

    const special = input.specialDepreciation === true;
    const totalUnits = AssetService.parseTotalUnits(input.totalUnits);
    const route = this.resolveRoute(choice, cost, acquiredOn);
    const explicitLife = AssetService.parseUsefulLifeMonths(input.usefulLifeMonths);
    const method = AssetService.parseMethod(input.depreciationMethod);

    // Same again: an additional allowance is a share of a capitalised asset's cost, and there is
    // nothing for it to attach to on a route that expenses the whole cost at once.
    if (special && route !== 'capitalize') {
      throw new DomainError(
        'E_INPUT_INVALID',
        `acquireAsset: "specialDepreciation" applies to a capitalised asset, not to route "${route}"`,
        { route },
      );
    }

    // Refused, not ignored. A pooled asset takes its term from the pack's poolYears and an
    // immediately expensed one has no schedule at all, so a life given with either route cannot be
    // honoured — and dropping it in silence would let a caller believe a number took effect that
    // never did.
    if (explicitLife !== null && route !== 'capitalize') {
      throw new DomainError(
        'E_INPUT_INVALID',
        `acquireAsset: "usefulLifeMonths" applies to a capitalised asset, not to route "${route}"`,
        { usefulLifeMonths: explicitLife, route },
      );
    }

    // Same reasoning as the useful life: a method cannot apply to a route that has no schedule of
    // its own, and accepting it in silence would suggest it took effect.
    if (method !== 'straight_line' && route !== 'capitalize') {
      throw new DomainError(
        'E_INPUT_INVALID',
        `acquireAsset: "depreciationMethod" applies to a capitalised asset, not to route "${route}"`,
        { depreciationMethod: method, route },
      );
    }

    let usefulLifeMonths: number | null = null;
    const schedule: Money[] = [];
    if (route === 'capitalize') {
      // The caller's own figure wins over the class average. A table of class averages cannot serve a
      // jurisdiction that lets a taxpayer prove a shorter life for an individual asset, however
      // complete the table is — and without this parameter an asset class missing from the pack was
      // simply unusable.
      usefulLifeMonths = explicitLife ?? this.usefulLifeMonths(assetClass);
      // No schedule for output-based depreciation, on purpose. It cannot know at acquisition what any
      // future period will take — the number comes from outside the books — so there is nothing to
      // plan and the yearly run has nothing to do for this asset.
      if (method !== 'units_of_production') {
        schedule.push(
          ...(method === 'declining_balance'
            ? this.decliningBalanceSchedule(cost, usefulLifeMonths, acquiredOn, assetClass)
            : cost.allocateEvenly(usefulLifeMonths)),
        );
      }
    } else if (route === 'pool') {
      // Pool period comes from the pack (SPEC-004): a fixed five years used to sit here, which is one
      // jurisdiction's rule, so every other jurisdiction with a pooled de-minimis regime would have
      // inherited it silently. The pack says over how long; the core only spreads it evenly.
      const poolYears = this.poolYears(acquiredOn);
      usefulLifeMonths = poolYears * 12;
      for (const yearAmount of cost.allocateEvenly(poolYears)) {
        schedule.push(...yearAmount.allocateEvenly(12));
      }
    }

    if (method === 'units_of_production' && totalUnits === null) {
      throw new DomainError(
        'E_INPUT_INVALID',
        'acquireAsset: "units_of_production" needs "totalUnits" — the expected output is what replaces the schedule',
        { depreciationMethod: method },
      );
    }

    if (totalUnits !== null && method !== 'units_of_production') {
      throw new DomainError(
        'E_INPUT_INVALID',
        'acquireAsset: "totalUnits" applies to "units_of_production", and would have no effect otherwise',
        { depreciationMethod: method },
      );
    }

    const [specialBudget, specialWindowEnd] = special
      ? this.specialDepreciationTerms(cost, acquiredOn, assetClass)
      : [null, null];

    const asset = new Asset(
      this.ids.next(),
      name,
      assetClass,
      assetAccount,
      cost,
      acquiredOn,
      route,
      usefulLifeMonths,
      schedule,
      voucherId,
      dimensions,
      this.planStartFor(route, acquiredOn),
      method,
      specialBudget,
      specialWindowEnd,
      totalUnits,
    );
    this.assets.add(asset);

    const targetAccount = route === 'immediate_expense' ? this.gwgExpenseAccount() : assetAccount.value;
    this.postMachineEntry(acquiredOn, voucherId, `Asset acquisition ${name}`, this.withDimensions(asset, [
      { account: targetAccount, side: 'debit', money: cost.toJSON() },
      { account: this.counterAccount(), side: 'credit', money: cost.toJSON() },
    ]));

    this.trace(input, 'asset', asset.id, 'acquired', {
      name: { from: null, to: name },
      assetClass: { from: null, to: assetClass },
      acquiredOn: { from: null, to: acquiredOn.iso },
      route: { from: null, to: route },
    });

    const result = asset.toJSON();
    result.route = route;
    if (route === 'immediate_expense') result.expenseAccount = targetAccount;
    return result;
  }

  dispose(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    const disposedOn = CalendarDate.of(asString(input.disposedOn) ?? '');
    asset.assertNotTransferredAfter(disposedOn);
    asset.dispose(disposedOn);
    this.assets.save(asset);

    const proceeds = isRecord(input.proceeds) ? this.parseMoney(input.proceeds) : null;
    const bankAccount = asString(input.bankAccount) ?? this.counterAccount();
    const voucherId = asString(input.voucherId) ? Uuid.fromString(asString(input.voucherId)!) : asset.voucherId;

    // Where the pack keeps a disposed item in the pool (F-AST-006, see runDepreciation), the pool
    // keeps running its term and there is no carrying amount of its own to clear — only the
    // proceeds are booked. Where the pack takes it out, it is written off like any other asset.
    const staysPooled = this.staysInPool(asset);
    if (!staysPooled) this.catchUpDepreciation(asset, disposedOn, voucherId);
    // What is written off is what stands on the account, not what an as-of query says stood there
    // on the disposal date (IMPL-026). The two are not the same: a yearly run books the whole year
    // in one entry dated 31 December, so a disposal on 30 September read the carrying amount, saw
    // that entry as later than itself, ignored it, and wrote off the full acquisition cost — of
    // which the run had already written off a part. The asset account was left at a credit balance
    // that nothing clears, while the entry balanced and every invariant held. Every other reader of
    // the accumulated depreciation in this service already asks the whole ledger; the disposal was
    // the only as-of query, and it is the one place an as-of query cannot be right, because what
    // leaves the account must equal what stands on it (F-AST-004).
    const carrying = staysPooled ? Money.zero(this.baseCurrency) : asset.bookValueAt(null);
    const lines = this.disposalLines(asset, carrying, proceeds, bankAccount, asString(input.proceedsAccount));

    if (lines.length > 0) {
      this.postAbout(asset, disposedOn, voucherId, `Asset disposal ${asset.name}`, lines);
    }

    this.trace(input, 'asset', asset.id, 'disposed', {
      status: { from: 'active', to: 'disposed' },
      disposedOn: { from: null, to: disposedOn.iso },
    });

    return asset.toJSON();
  }

  /**
   * Reports what the asset has produced, and writes off what that use consumed.
   *
   * Where a jurisdiction allows it, an asset that wears by use rather than by time may be depreciated
   * by output — kilometres, operating hours, copies. There is nothing to plan: the number comes from
   * goods movements, meter readings, job cards, none of which are in the books. So the caller reports
   * the meter and the core does the arithmetic.
   *
   * The arithmetic is cumulative on purpose. Each report splits the acquisition cost between what the
   * asset has now given and what it has not, and books the difference against what is already written
   * off. Computing each period on its own would let rounding drift, and the last report would leave a
   * stray cent behind on an asset that is fully used up. This way the final report, the one that
   * reaches the total output, lands on the cost exactly.
   *
   * More output than expected is not an error — a lorry can outlive its estimate — but there is no
   * more cost to write off, so the booking is capped at the book value and the answer says so.
   */
  reportAssetUsage(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    if (asset.totalUnits === null) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `asset ${asset.id.value} is not depreciated by output — "units_of_production" has to be chosen on acquisition`,
        { assetId: asset.id.value },
      );
    }

    const units = AssetService.parseTotalUnits(input.units);
    if (units === null) {
      throw new DomainError('E_INPUT_INVALID', 'reportAssetUsage: "units" is required', {
        assetId: asset.id.value,
      });
    }

    const fiscalYear = typeof input.fiscalYear === 'number' ? input.fiscalYear : 0;
    const bookValue = asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null));

    if (bookValue.isZero()) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `asset ${asset.id.value} is already fully depreciated — further output has nothing left to write off`,
        { assetId: asset.id.value },
      );
    }

    const cumulative = asset.reportedUnits() + units;
    const capped = cumulative > asset.totalUnits;
    const effective = capped ? asset.totalUnits : cumulative;

    const target =
      effective === asset.totalUnits
        ? asset.acquisitionCost
        : asset.acquisitionCost.allocate(effective, asset.totalUnits - effective)[0]!;

    const written = asset.accumulatedDepreciationAt(null);
    const amount = target.subtract(written);

    if (amount.isNegative() || amount.isZero()) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `reported output for asset ${asset.id.value} writes off nothing — ${asset.reportedUnits()} of ${asset.totalUnits} units are already accounted for`,
        { assetId: asset.id.value },
      );
    }

    const date = this.calendar.endOf(fiscalYear);

    const voucherId =
      typeof input.voucherId === 'string' && input.voucherId !== ''
        ? this.requireVoucherId(input.voucherId)
        : this.usageVoucher(asset, fiscalYear);

    const entry = this.postAbout(
      asset,
      date,
      voucherId,
      `Output depreciation ${asset.name} ${fiscalYear} (${units} units)`,
      [
        { account: this.depreciationExpenseAccount(), side: 'debit', money: amount.toJSON() },
        { account: asset.assetAccount.value, side: 'credit', money: amount.toJSON() },
      ],
    );

    const before = asset.reportedUnits();
    asset.recordUsage(date, amount, entry, effective);
    this.assets.save(asset);

    this.trace(input, 'asset', asset.id, 'usageReported', {
      reportedUnits: { from: String(before), to: String(effective) },
      bookValue: {
        from: bookValue.amountAsString(),
        to: asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null)).amountAsString(),
      },
    });

    return {
      assetId: asset.id.value,
      entryId: entry.value,
      amount: amount.amountAsString(),
      reportedUnits: effective,
      totalUnits: asset.totalUnits,
      capped,
      bookValue: asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null)).amountAsString(),
    };
  }

  private usageVoucher(asset: Asset, fiscalYear: number): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `LAFA-${fiscalYear}-${asset.id.value.slice(-6)}`,
      voucherDate: this.calendar.endOf(fiscalYear),
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  /**
   * Books part of an additional allowance (see `Asset.specialDepreciationBudget`).
   *
   * Two things make this an operation rather than a plan. The amount is the taxpayer's to choose — a
   * jurisdiction that grants "up to 40 % over five years" grants exactly that, and any split is as
   * valid as any other — and the entitlement itself is a question about the business (a profit limit,
   * a share of business use) that summae has no way to check and does not pretend to. So the caller
   * says how much and when, and the core enforces only what it can know: not more than the budget,
   * not outside the window, not on an asset that has none.
   */
  bookSpecialDepreciation(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    const remaining = asset.specialDepreciationRemaining();
    if (remaining === null || asset.specialDepreciationWindowEnd === null) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `asset ${asset.id.value} carries no special depreciation — it has to be elected on acquisition`,
        { assetId: asset.id.value },
      );
    }

    const fiscalYear = typeof input.fiscalYear === 'number' ? input.fiscalYear : 0;
    const firstYear = this.planMonthYear(asset, 1);

    if (fiscalYear < firstYear || fiscalYear > asset.specialDepreciationWindowEnd) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `special depreciation for asset ${asset.id.value} is available in ${firstYear} through ${asset.specialDepreciationWindowEnd}, not in ${fiscalYear}`,
        { fiscalYear },
      );
    }

    const amount = this.parseMoney(input.amount);
    if (amount.isNegative() || amount.isZero()) {
      throw new DomainError('E_INPUT_INVALID', 'bookSpecialDepreciation: "amount" must be greater than zero', {
        amount: amount.amountAsString(),
      });
    }

    if (amount.compareTo(remaining) > 0) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `special depreciation of ${amount.amountAsString()} exceeds the remaining allowance of ${remaining.amountAsString()}`,
        { amount: amount.amountAsString(), remaining: remaining.amountAsString() },
      );
    }

    const date = this.calendar.endOf(fiscalYear);

    const voucherId =
      typeof input.voucherId === 'string' && input.voucherId !== ''
        ? this.requireVoucherId(input.voucherId)
        : this.specialDepreciationVoucher(asset, fiscalYear);

    const entry = this.postAbout(
      asset,
      date,
      voucherId,
      `Special depreciation ${asset.name} ${fiscalYear}`,
      [
        { account: this.depreciationExpenseAccount(), side: 'debit', money: amount.toJSON() },
        { account: asset.assetAccount.value, side: 'credit', money: amount.toJSON() },
      ],
    );

    asset.recordSpecialDepreciation(date, amount, entry);
    this.assets.save(asset);

    const left = asset.specialDepreciationRemaining();

    this.trace(input, 'asset', asset.id, 'specialDepreciationBooked', {
      remainingAllowance: { from: remaining.amountAsString(), to: left?.amountAsString() ?? null },
      fiscalYear: { from: null, to: String(fiscalYear) },
    });

    return {
      assetId: asset.id.value,
      entryId: entry.value,
      amount: amount.amountAsString(),
      remainingAllowance: left?.amountAsString() ?? null,
      bookValue: asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null)).amountAsString(),
    };
  }

  private specialDepreciationVoucher(asset: Asset, fiscalYear: number): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `SAFA-${fiscalYear}-${asset.id.value.slice(-6)}`,
      voucherDate: this.calendar.endOf(fiscalYear),
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  /**
   * Rate and window of the additional allowance, from the pack. Refused rather than defaulted, like
   * every other pack question here: a core that invents "40 % over five years" has one jurisdiction's
   * tax policy in the substrate.
   */
  private specialDepreciationTerms(cost: Money, acquiredOn: CalendarDate, assetClass: string): [Money, number] {
    const raw = Array.isArray(this.ruleModule.specialDepreciation) ? this.ruleModule.specialDepreciation : [];

    for (const item of raw) {
      if (!isRecord(item) || typeof item.validFrom !== 'string') continue;

      const validFrom = CalendarDate.of(item.validFrom);
      const validTo = typeof item.validTo === 'string' ? CalendarDate.of(item.validTo) : null;
      if (acquiredOn.isBefore(validFrom) || (validTo !== null && acquiredOn.isAfter(validTo))) continue;

      const rate = typeof item.rate === 'string' ? item.rate : null;
      const years = typeof item.years === 'number' && Number.isSafeInteger(item.years) ? item.years : null;
      if (rate === null || years === null || years < 1) continue;

      const rest = String(Math.round((100 - Number(rate)) * 10000) / 10000);
      const budget = cost.allocate(rate, rest)[0]!;

      return [budget, this.calendar.yearOf(acquiredOn) + years - 1];
    }

    throw new DomainError(
      'E_PACK_INCOHERENT',
      `special depreciation was elected, but the pack declares no allowance in force on ${acquiredOn.iso}`,
      { field: 'specialDepreciation', acquiredOn: acquiredOn.iso, assetClass },
    );
  }

  /**
   * An unplanned write-down — the value fell, and not because time passed.
   *
   * The planned schedule answers wear and tear; it has nothing to say about a machine damaged in March
   * or a building whose neighbourhood lost its factory. Where the loss is expected to last, writing
   * the asset down is not an option a preparer takes but an obligation, and until now the only ways to
   * express it were disposing of the asset (wrong — it still exists) or posting by hand past the asset
   * register (wrong — the register then disagrees with the ledger about what the asset is worth).
   *
   * A reason is required. An unplanned write-down that does not say why is not auditable, and "why" is
   * the whole difference between an impairment and a mistake.
   *
   * The remaining plan is rewritten: what is left after the write-down is spread over the plan months
   * still open. Leaving the plan alone would depreciate past zero; stopping the plan would finish the
   * asset early. Carrying the reduced value over the remaining life is what a lasting impairment means.
   */
  writeDownAsset(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (reason === '') {
      throw new DomainError(
        'E_INPUT_INVALID',
        'writeDownAsset: "reason" is required — an unplanned write-down that does not say why is not auditable',
        { assetId: asset.id.value },
      );
    }

    const amount = this.parseMoney(input.amount);
    if (amount.isNegative() || amount.isZero()) {
      throw new DomainError('E_INPUT_INVALID', 'writeDownAsset: "amount" must be greater than zero', {
        amount: amount.amountAsString(),
      });
    }

    const bookValue = asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null));
    if (amount.compareTo(bookValue) > 0) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `writeDownAsset: ${amount.amountAsString()} exceeds the book value of ${bookValue.amountAsString()} — an asset cannot be written below zero`,
        { amount: amount.amountAsString(), bookValue: bookValue.amountAsString() },
      );
    }

    const date = CalendarDate.of(typeof input.date === 'string' ? input.date : '');

    const openPlanMonths: number[] = [];
    for (let planMonth = 1; planMonth <= asset.monthlySchedule.length; planMonth++) {
      if (!asset.isMonthBooked(planMonth)) openPlanMonths.push(planMonth);
    }

    const voucherId =
      typeof input.voucherId === 'string' && input.voucherId !== ''
        ? this.requireVoucherId(input.voucherId)
        : this.writeDownVoucher(asset, date);

    const entry = this.postAbout(
      asset,
      date,
      voucherId,
      `Write-down ${asset.name}: ${reason}`,
      [
        { account: this.impairmentExpenseAccount(), side: 'debit', money: amount.toJSON() },
        { account: asset.assetAccount.value, side: 'credit', money: amount.toJSON() },
      ],
    );

    asset.recordWriteDown(date, amount, entry, openPlanMonths);
    this.assets.save(asset);

    const newBookValue = asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null));

    this.trace(input, 'asset', asset.id, 'writtenDown', {
      bookValue: { from: bookValue.amountAsString(), to: newBookValue.amountAsString() },
      reason: { from: null, to: reason },
    });

    return {
      assetId: asset.id.value,
      entryId: entry.value,
      amount: amount.amountAsString(),
      bookValue: newBookValue.amountAsString(),
      remainingPlanMonths: openPlanMonths.length,
    };
  }

  /**
   * Reverse an earlier write-down when its reason has ceased (`writeUpAsset`, F-CORE-052).
   *
   * **This is a duty, not an option, and its absence was the smallest of the real legal gaps.**
   * `writeDownAsset` has existed for a long time with no counterpart, so an asset written down in a
   * bad year stayed down for ever — which understates equity and the result exactly as permanently
   * as the write-down was meant to state them prudently for one year.
   *
   * **Two caps, and the second is the one that needs the shadow plan.** Nothing may be written back
   * that was not written down (`unreversedWriteDowns`), and the book value may not exceed what it
   * would have been had the write-down never happened (`amortisedCostCeiling`). The second is
   * stricter than the first and is easy to get wrong: a write-down also lowers every remaining
   * planned instalment, so the book value climbs *above* the untouched plan as the years run on.
   * Reversing in full would then carry the asset over its amortised cost.
   *
   * **What the caller decides and what the core decides.** Whether the reason has ceased, and by how
   * much the value has recovered, is an appraisal — a judgement about the world, which no library
   * makes. The amount is therefore an input. The ceiling is arithmetic, and that is the part that is
   * enforced.
   */
  writeUpAsset(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    const reason = typeof input.reason === 'string' ? input.reason.trim() : '';
    if (reason === '') {
      throw new DomainError(
        'E_INPUT_INVALID',
        'writeUpAsset: "reason" is required — a write-up that does not say why the impairment ceased is not auditable',
        { assetId: asset.id.value },
      );
    }

    const amount = this.parseMoney(input.amount);
    if (amount.isNegative() || amount.isZero()) {
      throw new DomainError('E_INPUT_INVALID', 'writeUpAsset: "amount" must be greater than zero', {
        amount: amount.amountAsString(),
      });
    }

    const reversible = asset.unreversedWriteDowns();
    if (amount.compareTo(reversible) > 0) {
      throw new DomainError(
        'E_ASSET_WRITE_UP_EXCEEDS_WRITE_DOWN',
        `writeUpAsset: ${amount.amountAsString()} exceeds the ${reversible.amountAsString()} still written down on this asset`,
        { amount: amount.amountAsString(), reversible: reversible.amountAsString() },
      );
    }

    const bookValue = asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null));
    const ceiling = asset.amortisedCostCeiling();
    if (bookValue.add(amount).compareTo(ceiling) > 0) {
      throw new DomainError(
        'E_ASSET_WRITE_UP_EXCEEDS_CEILING',
        `writeUpAsset: ${amount.amountAsString()} would carry the asset to ` +
          `${bookValue.add(amount).amountAsString()}, above the amortised cost of ${ceiling.amountAsString()}`,
        {
          amount: amount.amountAsString(),
          bookValue: bookValue.amountAsString(),
          ceiling: ceiling.amountAsString(),
        },
      );
    }

    const date = CalendarDate.of(typeof input.date === 'string' ? input.date : '');

    const openPlanMonths: number[] = [];
    for (let planMonth = 1; planMonth <= asset.monthlySchedule.length; planMonth++) {
      if (!asset.isMonthBooked(planMonth)) openPlanMonths.push(planMonth);
    }

    const voucherId =
      typeof input.voucherId === 'string' && input.voucherId !== ''
        ? this.requireVoucherId(input.voucherId)
        : this.writeUpVoucher(asset, date);

    const entry = this.postAbout(
      asset,
      date,
      voucherId,
      `Write-up ${asset.name}: ${reason}`,
      [
        { account: asset.assetAccount.value, side: 'debit', money: amount.toJSON() },
        { account: this.writeUpIncomeAccount(), side: 'credit', money: amount.toJSON() },
      ],
    );

    asset.recordWriteUp(date, amount, entry, openPlanMonths);
    this.assets.save(asset);

    const newBookValue = asset.acquisitionCost.subtract(asset.accumulatedDepreciationAt(null));

    this.trace(input, 'asset', asset.id, 'writtenUp', {
      bookValue: { from: bookValue.amountAsString(), to: newBookValue.amountAsString() },
      reason: { from: null, to: reason },
    });

    return {
      assetId: asset.id.value,
      entryId: entry.value,
      amount: amount.amountAsString(),
      bookValue: newBookValue.amountAsString(),
      ceiling: ceiling.amountAsString(),
      stillReversible: asset.unreversedWriteDowns().amountAsString(),
    };
  }

  /**
   * Where a write-up is booked. **Required from the pack**, and the asymmetry with the impairment
   * account is deliberate rather than an oversight.
   *
   * A write-down that names no account falls back to ordinary depreciation, which is not wrong —
   * only less informative, because both are a charge against the same asset. There is no equivalent
   * on the income side: the disposal-proceeds account is specifically a *gain on disposal*, and a
   * write-up is not one. Borrowing it would put a figure under a heading that says something untrue
   * about it, which is worse than asking the pack to say where it goes.
   */
  private writeUpIncomeAccount(): string {
    const block = isRecord(this.ruleModule.assetAccounts) ? this.ruleModule.assetAccounts : {};
    const value = block.writeUpIncomeAccount;

    if (typeof value !== 'string' || value === '') {
      throw new DomainError(
        'E_PACK_INCOHERENT',
        'assetAccounts.writeUpIncomeAccount is not set in the rule module — a write-up needs an ' +
          'income account of its own; the disposal account would name it something it is not',
        { field: 'assetAccounts.writeUpIncomeAccount' },
      );
    }

    return value;
  }

  private writeUpVoucher(asset: Asset, date: CalendarDate): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `ZUSCHR-${date.iso.replaceAll('-', '')}-${asset.id.value.slice(-6)}`,
      voucherDate: date,
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  /**
   * Moves an asset to another asset account at its carrying amount (F-CORE-058): a building bought to be
   * let that the business now uses itself, a machine that was filed in the wrong place.
   *
   * It is neither a disposal nor an acquisition. Nothing is gained or lost, the plan runs on, and the
   * movement schedule shows it in columns of its own. Doing it by hand moves the balance and leaves the
   * register behind, which goes on depreciating the old account.
   */
  reclassifyAsset(input: Record<string, unknown>): Record<string, unknown> {
    const asset = this.requireAsset(input.assetId);
    asset.assertActive();

    // An expensed asset is on no asset account; a pooled one shares its account with the pool it
    // belongs to and cannot leave it alone.
    if (asset.route !== 'capitalize') {
      throw new DomainError(
        'E_INPUT_INVALID',
        `reclassifyAsset: applies to a capitalised asset, not to route "${asset.route}"`,
        { assetId: asset.id.value, route: asset.route },
      );
    }

    const from = asset.assetAccount;
    const to = AccountNumber.of(asString(input.assetAccount) ?? '');
    const account = this.accounts.byNumber(to);
    if (account === null) {
      throw new DomainError('E_ACCOUNT_UNKNOWN', `account ${to.value} does not exist`, { account: to.value });
    }
    if (account.type !== 'asset' || to.equals(from)) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `reclassifyAsset: "assetAccount" must be another asset account, ${to.value} is ${to.equals(from) ? 'the one it is on' : `of type "${account.type}"`}`,
        { assetAccount: to.value },
      );
    }

    const date = CalendarDate.of(asString(input.date) ?? '');
    const last = asset.lastMovementOn();
    if (date.isBefore(last)) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `reclassifyAsset: something was booked about asset ${asset.id.value} on ${last.iso} already, so its carrying amount on ${date.iso} can no longer be moved`,
        { assetId: asset.id.value, date: date.iso, lastMovementOn: last.iso },
      );
    }

    const bookValue = asset.bookValueAt(null);
    const voucherId = asString(input.voucherId);
    const entryId = bookValue.isZero()
      ? null
      : this.postAbout(
          asset,
          date,
          voucherId === null ? this.reclassificationVoucher(asset, date) : this.requireVoucherId(voucherId),
          asString(input.text) ?? `Reclassification ${asset.name}`,
          [
            { account: to.value, side: 'debit', money: bookValue.toJSON() },
            { account: from.value, side: 'credit', money: bookValue.toJSON() },
          ],
        );

    asset.transferTo(to, date, entryId);
    this.assets.save(asset);
    this.trace(input, 'asset', asset.id, 'reclassified', { assetAccount: { from: from.value, to: to.value } });

    return {
      assetId: asset.id.value,
      entryId: entryId?.value ?? null,
      from: from.value,
      to: to.value,
      acquisitionCost: asset.acquisitionCost.amountAsString(),
      accumulatedDepreciation: asset.accumulatedDepreciationAt(null).amountAsString(),
      bookValue: bookValue.amountAsString(),
    };
  }

  private reclassificationVoucher(asset: Asset, date: CalendarDate): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `UMB-${date.iso.replaceAll('-', '')}-${asset.id.value.slice(-6)}`,
      voucherDate: date,
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  /**
   * The day an asset leaves its account, or null. For a pooled one that its pack keeps in the pool after
   * a sale, that is the end of the pool's term, not the day of the sale.
   */
  leavesAccountOn(asset: Asset): CalendarDate | null {
    const disposedOn = asset.disposedOnDate();
    if (disposedOn === null || !this.staysInPool(asset)) return disposedOn;
    const termEnds = this.calendar.endOf(this.planMonthYear(asset, asset.monthlySchedule.length));
    return termEnds.isAfter(disposedOn) ? termEnds : disposedOn;
  }

  private rebaseAfterSpecialWindow(asset: Asset, fiscalYear: number): void {
    if (
      asset.specialDepreciationWindowEnd === null ||
      fiscalYear <= asset.specialDepreciationWindowEnd ||
      asset.scheduleWasRevised() ||
      !asset.hasSpecialDepreciation()
    ) {
      return;
    }

    const openPlanMonths: number[] = [];
    for (let planMonth = 1; planMonth <= asset.monthlySchedule.length; planMonth++) {
      if (!asset.isMonthBooked(planMonth)) openPlanMonths.push(planMonth);
    }

    asset.rebaseRemainingPlan(openPlanMonths);
    this.assets.save(asset);
  }

  private writeDownVoucher(asset: Asset, date: CalendarDate): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `AFAA-${date.iso.replace(/-/g, '')}-${asset.id.value.slice(-6)}`,
      voucherDate: date,
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  private requireVoucherId(voucherId: string): Uuid {
    const voucher = this.vouchers.byId(Uuid.fromString(voucherId));

    if (voucher === null) {
      throw new DomainError('E_VOUCHER_UNKNOWN', `voucher ${voucherId} does not exist`, { voucherId });
    }

    return voucher.id;
  }

  /**
   * Where an unplanned write-down is booked. A pack that separates it from ordinary depreciation says
   * so; one that does not gets the depreciation account, which is what it had before this operation
   * existed and is not wrong, only less informative.
   */
  private impairmentExpenseAccount(): string {
    const block = isRecord(this.ruleModule.assetAccounts) ? this.ruleModule.assetAccounts : {};
    const value = block.impairmentExpenseAccount;

    return typeof value === 'string' && value !== '' ? value : this.depreciationExpenseAccount();
  }

  runDepreciation(input: Record<string, unknown>): Record<string, unknown> {
    // Without a year nothing is due, and "nothing due" reads like "already done" (IMPL-078).
    if (typeof input.fiscalYear !== 'number') {
      throw new DomainError('E_INPUT_INVALID', 'runDepreciation requires "fiscalYear"', { field: 'fiscalYear' });
    }
    const fiscalYear = input.fiscalYear;
    const period = typeof input.period === 'number' ? input.period : null;

    let entriesCreated = 0;
    let anythingWasDue = false;
    let total = Money.zero(this.baseCurrency);

    for (const asset of this.assets.all()) {
      if (asset.route !== 'capitalize' && asset.route !== 'pool') continue;
      // A disposed asset stops depreciating — unless its pack keeps it in the pool. Whether a
      // disposal reduces the pool is declared per jurisdiction (`poolReducedOnDisposal`); where it
      // does not, the pool runs its fixed term no matter what happened to the individual items
      // (F-AST-006). Stopping unconditionally understated depreciation and overstated profit for
      // every remaining year of the term.
      if (asset.isDisposed() && !this.staysInPool(asset)) continue;

      // The window closed, and part of the cost left the plan while it was open. What is left has
      // to last the remaining life — otherwise the plan keeps asking for the original yearly amount
      // and runs the book value below zero. Once, and only once, per asset.
      this.rebaseAfterSpecialWindow(asset, fiscalYear);

      const [months, amount, alreadyBooked] =
        period === null ? this.yearTarget(asset, fiscalYear) : this.monthTarget(asset, fiscalYear, period);
      if (alreadyBooked) anythingWasDue = true;
      if (months.length === 0 || amount.isZero()) continue;
      anythingWasDue = true;

      const bookingDate = this.bookingDate(asset, fiscalYear, period, months);
      const periodLabel = period === null ? '' : `/${String(period).padStart(2, '0')}`;
      const entry = this.postAbout(
        asset,
        bookingDate,
        this.depreciationVoucher(asset, fiscalYear, period),
        `Depreciation ${asset.name} ${fiscalYear}${periodLabel}`,
        [
          { account: this.depreciationExpenseAccount(), side: 'debit', money: amount.toJSON() },
          { account: asset.assetAccount.value, side: 'credit', money: amount.toJSON() },
        ],
      );

      const monthAmounts = months.length === 1 ? [amount] : this.monthAmounts(asset, months, amount);
      months.forEach((planMonth, index) => {
        asset.recordDepreciation(planMonth, bookingDate, monthAmounts[index]!, entry);
      });

      this.assets.save(asset);
      entriesCreated++;
      total = total.add(amount);
    }

    // A run that created nothing is still an event: "someone ran depreciation for this
    // period and it was already done" is exactly what an auditor reconstructing a timeline
    // wants to see, and leaving it out would make repeated runs invisible.
    if (this.tenantId !== null) {
      this.trace(input, 'depreciationRun', this.tenantId, 'completed', {
        fiscalYear: { from: null, to: fiscalYear },
        period: { from: null, to: period },
        entriesCreated: { from: null, to: entriesCreated },
      });
    }

    // Two states used to come back under one name (app finding F-40): "the period is done" and
    // "there was never anything here". An operator told the first hooks the period off; if in
    // truth no asset was ever capitalised, or the plan starts in a different period, that is
    // precisely the moment to look. The caller cannot tell them apart on its own — "was there
    // anything?" is the question this run just answered.
    //
    // `alreadyRun` KEEPS its meaning ("this run created nothing"), because that is what every
    // existing fixture pins — `pool-reduced-on-disposal` pins it for a period in which the asset
    // was gone and explains in prose what the flag could not say. Widening the answer is additive;
    // redefining the flag would rewrite a contract, which is not what a finding gets to do.
    if (entriesCreated === 0) {
      return { alreadyRun: true, nothingDue: !anythingWasDue, entriesCreated: 0 };
    }
    return { entriesCreated, totalDepreciation: total.toJSON() };
  }

  requireAsset(assetId: unknown): Asset {
    let asset: Asset | null = null;
    if (typeof assetId === 'string' && assetId !== '') {
      try {
        asset = this.assets.byId(Uuid.fromString(assetId));
      } catch (error) {
        if (!(error instanceof InvalidValue)) throw error;
      }
    }
    if (asset === null) {
      throw new DomainError('E_ASSET_UNKNOWN', `asset ${typeof assetId === 'string' ? assetId : '?'} does not exist`);
    }
    return asset;
  }

  // ---- internal --------------------------------------------------------

  private yearTarget(asset: Asset, fiscalYear: number): [number[], Money, boolean] {
    const zero = Money.zero(this.baseCurrency);
    const monthsByYear = new Map<number, number[]>();
    const life = asset.monthlySchedule.length;
    for (let planMonth = 1; planMonth <= life; planMonth++) {
      const year = this.planMonthYear(asset, planMonth);
      const list = monthsByYear.get(year) ?? [];
      list.push(planMonth);
      monthsByYear.set(year, list);
    }
    const months = monthsByYear.get(fiscalYear);
    if (months === undefined) return [[], zero, false];

    let yearAmount: Money;
    if (asset.scheduleIsAuthoritative()) {
      // A declining-balance plan cannot be re-derived from month counts — each year depends on what
      // the previous one left. The schedule IS the plan, so the year's target is simply the sum of
      // its months. Straight line keeps re-allocating, which is what pins its rounding to the values
      // every existing fixture expects.
      yearAmount = zero;
      for (const planMonth of months) {
        yearAmount = yearAmount.add(asset.monthlySchedule[planMonth - 1]!);
      }
    } else {
      const years = [...monthsByYear.keys()];
      const weights = years.map((year) => monthsByYear.get(year)!.length);
      const yearAmounts = asset.acquisitionCost.allocate(...weights);
      const yearIndex = years.indexOf(fiscalYear);
      if (yearIndex === -1) return [[], zero, false];
      yearAmount = yearAmounts[yearIndex]!;
    }

    const openMonths: number[] = [];
    let bookedAmount = zero;
    for (const planMonth of months) {
      if (asset.isMonthBooked(planMonth)) {
        bookedAmount = bookedAmount.add(asset.monthlySchedule[planMonth - 1]!);
        continue;
      }
      openMonths.push(planMonth);
    }

    const amount = yearAmount.subtract(bookedAmount);
    // Nothing open because every month of this year is already booked is a DIFFERENT answer from
    // nothing open because this asset has no month here — see `runDepreciation` (app finding F-40).
    if (openMonths.length === 0) return [[], zero, true];
    if (!amount.isPositive()) return [[], zero, false];
    return [openMonths, amount, false];
  }

  private monthTarget(asset: Asset, fiscalYear: number, period: number): [number[], Money, boolean] {
    const zero = Money.zero(this.baseCurrency);
    const year = this.fiscalYears.byYear(fiscalYear);
    if (year === null) {
      throw new DomainError('E_PERIOD_UNKNOWN', `fiscal year ${fiscalYear} is not set up`);
    }
    const periodEntity = year.period(period);
    const life = asset.monthlySchedule.length;

    if (this.isDissolvedByFiscalYear(asset)) {
      // One part of the pool per fiscal year. A year with fewer periods than plan months takes the rest
      // in its last one.
      const first = (fiscalYear - this.calendar.yearOf(asset.acquiredOn)) * 12 + period;
      if (first < 1 || first > life) return [[], zero, false];
      const isLast = period === year.periods().length;
      const due = Array.from({ length: isLast ? 12 - ((first - 1) % 12) : 1 }, (_, index) => first + index);
      const open = due.filter((planMonth) => !asset.isMonthBooked(planMonth));
      const amount = open.reduce((sum, planMonth) => sum.add(asset.monthlySchedule[planMonth - 1]!), zero);
      return [open, amount, open.length === 0];
    }

    for (let planMonth = 1; planMonth <= life; planMonth++) {
      const date = asset.planMonthDate(planMonth);
      if (!periodEntity.contains(date)) continue;
      if (asset.isMonthBooked(planMonth)) return [[], zero, true];
      return [[planMonth], asset.monthlySchedule[planMonth - 1]!, false];
    }
    return [[], zero, false];
  }

  private monthAmounts(asset: Asset, months: number[], total: Money): Money[] {
    const planned = months.map((planMonth) => asset.monthlySchedule[planMonth - 1]!);
    let plannedSum = Money.zero(this.baseCurrency);
    for (const amount of planned) plannedSum = plannedSum.add(amount);
    if (plannedSum.equals(total)) return planned;
    return total.allocateEvenly(months.length);
  }

  private bookingDate(asset: Asset, fiscalYear: number, period: number | null, months: number[]): CalendarDate {
    const year = this.fiscalYears.byYear(fiscalYear);
    if (period !== null && year !== null) return year.period(period).end;
    if (year !== null) return year.end;
    return asset.planMonthDate(months[months.length - 1]!);
  }

  /**
   * Dimensions the asset carries, in the shape a posting line expects (IMPL-023). Every machine
   * entry about an asset gets them on every line: the whole event belongs to that cost centre, and
   * a line without them would be refused wherever the pack makes a dimension mandatory — which is
   * precisely the case that used to make depreciation impossible to run.
   */
  private static parseDimensions(raw: unknown): Array<{ type: string; code: string }> {
    if (!Array.isArray(raw)) return [];
    const parsed: Array<{ type: string; code: string }> = [];
    for (const item of raw) {
      if (!isRecord(item)) continue;
      const type = asString(item.type);
      const code = asString(item.code);
      if (type !== null && code !== null) parsed.push({ type, code });
    }
    return parsed;
  }

  private withDimensions(
    asset: Asset,
    lines: Array<Record<string, unknown>>,
  ): Array<Record<string, unknown>> {
    if (asset.dimensions.length === 0) return lines;
    return lines.map((line) => ({ ...line, dimensions: asset.dimensions.map((d) => ({ ...d })) }));
  }

  /** An entry about an asset's carrying amount. */
  private postAbout(asset: Asset, date: CalendarDate, voucherId: Uuid, text: string, lines: Array<Record<string, unknown>>): Uuid {
    asset.assertNotTransferredAfter(date);
    return this.postMachineEntry(date, voucherId, text, this.withDimensions(asset, lines));
  }

  private postMachineEntry(
    date: CalendarDate,
    voucherId: Uuid,
    text: string,
    lines: Array<Record<string, unknown>>,
  ): Uuid {
    const result = this.ledger.post({ entryDate: date.iso, voucherId: voucherId.value, text, lines });
    // Machine-generated entry: finalize immediately (machine entries are not hand-correctable).
    this.ledger.finalize({ entryId: result.entry.id.value });
    return result.entry.id;
  }

  private depreciationVoucher(asset: Asset, fiscalYear: number, period: number | null): Uuid {
    const periodLabel = period === null ? '' : `-${String(period).padStart(2, '0')}`;
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `AFA-${fiscalYear}${periodLabel}-${asset.id.value.slice(-6)}`,
      voucherDate: this.calendar.endOf(fiscalYear),
      kind: 'internal',
    });
    this.vouchers.add(voucher);
    return voucher.id;
  }

  private resolveRoute(choice: string, cost: Money, acquiredOn: CalendarDate): AssetRoute {
    if (choice !== 'auto') return parseAssetRoute(choice) ?? 'capitalize';

    const threshold = this.applicableThreshold(acquiredOn);
    if (threshold === null) return 'capitalize';

    if (cost.compareTo(Money.of(threshold.immediateMax, this.baseCurrency)) <= 0) return 'immediate_expense';
    if (
      threshold.poolMin !== null &&
      threshold.poolMax !== null &&
      cost.compareTo(Money.of(threshold.poolMin, this.baseCurrency)) >= 0 &&
      cost.compareTo(Money.of(threshold.poolMax, this.baseCurrency)) <= 0
    ) {
      return 'pool';
    }
    return 'capitalize';
  }

  /** The threshold row in force on the acquisition date — the first whose validity window contains it. */
  private applicableThreshold(acquiredOn: CalendarDate): Threshold | null {
    for (const threshold of this.thresholds()) {
      const validFrom = CalendarDate.of(threshold.validFrom);
      const validTo = threshold.validTo === null ? null : CalendarDate.of(threshold.validTo);
      if (acquiredOn.isBefore(validFrom) || (validTo !== null && acquiredOn.isAfter(validTo))) continue;
      return threshold;
    }
    return null;
  }

  /**
   * How long a pooled asset is written off. Refused rather than defaulted: a pack that opens a pool
   * range without saying over how long is incomplete, and picking a number here would put a statute
   * back into the core — the exact thing SPEC-004 is about. The schema requires the field alongside
   * `poolMax`, so this fires only for hand-fed rule data that never went through a pack.
   */
  private poolYears(acquiredOn: CalendarDate): number {
    const threshold = this.applicableThreshold(acquiredOn);
    if (threshold === null || threshold.poolYears === null) {
      throw new DomainError(
        'E_PACK_INCOHERENT',
        'gwgThresholds: a pool range (poolMin/poolMax) without poolYears — the pack must say over how many years the pool is written off',
        { field: 'poolYears', acquiredOn: acquiredOn.iso },
      );
    }
    return threshold.poolYears;
  }

  /**
   * Whether a disposal takes the item out of the pool. Same reasoning as `poolYears`, and the same
   * refusal: this is a jurisdiction's answer, not a property of pooling. Germany does not reduce
   * the pool when an item leaves (the yearly fraction runs to the end of the term regardless);
   * the UK and Australia take disposals out of their pools. Deciding it here would have put a
   * statute back into the core — which is exactly what IMPL-019 accidentally did before this.
   */
  /**
   * Does the pool's first year get shortened by the acquisition month?
   *
   * Germany says no: the pool is dissolved in the fiscal year it is formed and the following ones by
   * equal fractions, so an asset bought in November still carries a full fraction in that year, and
   * the term ends after `poolYears` fiscal years. Treating a pool like ordinary linear depreciation —
   * pro rata from the month of acquisition — understated the first year and invented a last one.
   *
   * Other pool regimes answer this differently, which is why the pack has to say it rather than the
   * core assuming it — the same reason `poolYears` (SPEC-004) and `poolReducedOnDisposal` (IMPL-019)
   * are pack data.
   */
  private poolProRataInFirstYear(acquiredOn: CalendarDate): boolean {
    const threshold = this.applicableThreshold(acquiredOn);
    if (threshold === null || threshold.poolProRataInFirstYear === null) {
      throw new DomainError(
        'E_PACK_INCOHERENT',
        'gwgThresholds: a pool range (poolMin/poolMax) without poolProRataInFirstYear — the pack must say whether the first year is shortened by the acquisition month',
        { field: 'poolProRataInFirstYear', acquiredOn: acquiredOn.iso },
      );
    }
    return threshold.poolProRataInFirstYear;
  }

  /**
   * Where the depreciation plan starts. Capitalised assets start in the month of acquisition (pro rata
   * temporis). A pooled asset whose pack dissolves the pool in whole fiscal-year fractions starts at
   * the beginning of the fiscal year it was acquired in — that, and nothing else, is what makes the
   * first year full and the term end after `poolYears` years.
   */
  private planStartFor(route: AssetRoute, acquiredOn: CalendarDate): CalendarDate | null {
    if (route !== 'pool') return null;

    const year = this.fiscalYears.forDate(acquiredOn);

    // Acquired on the first day of the fiscal year? Then both answers produce the same plan, and the
    // pack is not asked. That is deliberate and mirrors `poolReducedOnDisposal`, which is only demanded
    // when something is actually disposed: a pack owes an answer where the answer changes the books,
    // not everywhere. The guarantee that a *pack* carries the field is the schema's job.
    if (year !== null && acquiredOn.iso === year.start.iso) return null;

    if (this.poolProRataInFirstYear(acquiredOn)) return null;

    if (year === null) {
      throw new DomainError(
        'E_PERIOD_UNKNOWN',
        `the pool for an asset acquired on ${acquiredOn.iso} is dissolved in whole fiscal-year fractions, but no fiscal year contains that date`,
        { acquiredOn: acquiredOn.iso },
      );
    }

    return year.start;
  }

  private poolReducedOnDisposal(acquiredOn: CalendarDate): boolean {
    const threshold = this.applicableThreshold(acquiredOn);
    if (threshold === null || threshold.poolReducedOnDisposal === null) {
      throw new DomainError(
        'E_PACK_INCOHERENT',
        'gwgThresholds: a pool range (poolMin/poolMax) without poolReducedOnDisposal — the pack must say whether a disposal reduces the pool',
        { field: 'poolReducedOnDisposal', acquiredOn: acquiredOn.iso },
      );
    }
    return threshold.poolReducedOnDisposal;
  }

  /** A pooled asset that its pack keeps in the pool after disposal — the write-off does not apply. */
  private staysInPool(asset: Asset): boolean {
    return asset.route === 'pool' && !this.poolReducedOnDisposal(asset.acquiredOn);
  }

  private thresholds(): Threshold[] {
    const raw = Array.isArray(this.ruleModule.gwgThresholds) ? this.ruleModule.gwgThresholds : [];
    const thresholds: Threshold[] = [];
    for (const item of raw) {
      if (!isRecord(item) || typeof item.validFrom !== 'string' || typeof item.immediateMax !== 'string') continue;
      thresholds.push({
        validFrom: item.validFrom,
        validTo: typeof item.validTo === 'string' ? item.validTo : null,
        immediateMax: item.immediateMax,
        poolMin: typeof item.poolMin === 'string' ? item.poolMin : null,
        poolMax: typeof item.poolMax === 'string' ? item.poolMax : null,
        poolYears: typeof item.poolYears === 'number' && Number.isSafeInteger(item.poolYears) && item.poolYears >= 1
          ? item.poolYears
          : null,
        poolReducedOnDisposal: typeof item.poolReducedOnDisposal === 'boolean' ? item.poolReducedOnDisposal : null,
        poolProRataInFirstYear:
          typeof item.poolProRataInFirstYear === 'boolean' ? item.poolProRataInFirstYear : null,
      });
    }
    return thresholds;
  }

  /**
   * Which yearly bucket a plan month belongs to.
   *
   * The fiscal year that contains the month, when one is set up — NOT its calendar year. Where the
   * two differ the old shortcut came apart badly: for a fiscal year 07/2026–06/2027 (labelled by its
   * end year) an asset acquired in September 2026 had its September-to-December months filed under
   * "2026", a label no fiscal year carries, so no run ever booked them, while months belonging to the
   * following fiscal year were pulled into this one. Which months belong to a fiscal year is what a
   * fiscal year is; reading it off the calendar was simply wrong.
   *
   * A month beyond every fiscal year that has been set up has one as well (`FiscalCalendar`). Leaving it
   * out would push its share into the years that remain; filing it under its calendar year put half of
   * the next year into this one wherever the two differ (IMPL-082).
   */
  private planMonthYear(asset: Asset, planMonth: number): number {
    // A pool is dissolved in equal parts per fiscal year, however short one is, so its twelve plan months
    // belong to one year each time (IMPL-082).
    if (this.isDissolvedByFiscalYear(asset)) {
      return this.calendar.yearOf(asset.acquiredOn) + Math.floor((planMonth - 1) / 12);
    }
    return this.calendar.yearOf(asset.planMonthDate(planMonth));
  }

  private isDissolvedByFiscalYear(asset: Asset): boolean {
    return asset.route === 'pool' && this.applicableThreshold(asset.acquiredOn)?.poolProRataInFirstYear === false;
  }

  /**
   * The depreciation method the caller asked for. Straight line when absent — the method every
   * jurisdiction allows and the only one this core knew until 2026-08-23.
   */
  /**
   * Expected total output. A whole number, at least one — JSON has no int/float split, so 100000.0 is
   * the same value as 100000, but 100000.5 is a caller's mistake and not half a kilometre.
   */
  private static parseTotalUnits(value: unknown): number | null {
    if (value === null || value === undefined) return null;

    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value)) {
      throw new DomainError('E_INPUT_INVALID', 'acquireAsset: "totalUnits" must be a whole number', {
        totalUnits: rejectedValue(value),
      });
    }

    if (value < 1) {
      throw new DomainError('E_INPUT_INVALID', 'acquireAsset: "totalUnits" must be at least 1', {
        totalUnits: value,
      });
    }

    return value;
  }

  private static parseMethod(value: unknown): string {
    if (value === null || value === undefined) return 'straight_line';

    if (value !== 'straight_line' && value !== 'declining_balance' && value !== 'units_of_production') {
      throw new DomainError(
        'E_INPUT_INVALID',
        'acquireAsset: "depreciationMethod" must be "straight_line", "declining_balance" or "units_of_production"',
        { depreciationMethod: rejectedValue(value) },
      );
    }

    return value;
  }

  /**
   * A declining-balance plan, with the switch to straight line built in.
   *
   * Each year takes a fixed percentage of what is LEFT, so the amounts fall and never quite reach
   * zero on their own — which is why every declining-balance regime pairs the method with a switch to
   * straight line over the remaining life, and why the final year simply takes the remainder. Without
   * that last step an asset would keep a residue forever.
   *
   * The switch is taken automatically at the first year where straight line over the remaining life
   * yields more. It is a permission rather than a duty, but no one entitled to it declines it — an
   * option nobody ever sets differently is better expressed as the behaviour.
   *
   * Rate, factor and the window come from the pack: the mechanism is shared (Germany applies it both
   * to movables and, at a different rate, to new residential buildings), the numbers are not. Both the
   * percentage and the remaining-life figure go through allocate, so the cents fall where the rest of
   * the core puts them.
   */
  private decliningBalanceSchedule(
    cost: Money,
    usefulLifeMonths: number,
    acquiredOn: CalendarDate,
    assetClass: string,
  ): Money[] {
    const rule = this.decliningBalanceRule(acquiredOn, assetClass);
    const years = Math.ceil(usefulLifeMonths / 12);

    // min(factor x straight-line rate, cap) — expressed on the cost, not per year, because the rate is
    // a property of the asset's life and does not change as the balance falls.
    const straightLineRate = 100 / years;
    const rate = Math.min(rule.factor * straightLineRate, Number(rule.maxRate));
    const rateWeight = String(Math.round(rate * 10000) / 10000);
    const restWeight = String(Math.round((100 - rate) * 10000) / 10000);

    const schedule: Money[] = [];
    let remaining = cost;

    for (let year = 1; year <= years; year++) {
      const remainingYears = years - year + 1;

      let amount: Money;
      if (year === years) {
        amount = remaining;
      } else {
        const declining = remaining.allocate(rateWeight, restWeight)[0]!;
        const straightLine = remaining.allocate(...Array.from({ length: remainingYears }, () => 1))[0]!;
        amount = declining.compareTo(straightLine) >= 0 ? declining : straightLine;
      }

      remaining = remaining.subtract(amount);
      schedule.push(...amount.allocateEvenly(12));
    }

    return schedule.slice(0, usefulLifeMonths);
  }

  /**
   * The declining-balance rule in force on the acquisition date, for this kind of asset. Refused
   * rather than defaulted, like every other pack question here: a core that invents a rate has one
   * jurisdiction's tax policy in the substrate, and these rates are the most short-lived numbers in
   * the whole pack — Germany's current one applies to a window of two and a half years.
   *
   * Two entries can be in force at once, because a jurisdiction may run one declining-balance regime
   * for movables and another for buildings over overlapping windows — Germany does exactly that. So
   * an entry may name the asset classes it covers, and **a class-specific entry wins over a general
   * one no matter which comes first in the file.** Order-independence is the point: a rule that
   * changed meaning when someone appended a line above it would be a trap, and the general entry is
   * the one a pack author is most likely to add later.
   *
   * An entry without `assetClasses` covers every class, which is what a pack written before this
   * distinction existed says — those keep computing what they always did.
   */
  private decliningBalanceRule(acquiredOn: CalendarDate, assetClass: string): { factor: number; maxRate: string } {
    const raw = Array.isArray(this.ruleModule.decliningBalance) ? this.ruleModule.decliningBalance : [];
    let general: { factor: number; maxRate: string } | null = null;

    for (const item of raw) {
      if (!isRecord(item) || typeof item.validFrom !== 'string') continue;

      const validFrom = CalendarDate.of(item.validFrom);
      const validTo = typeof item.validTo === 'string' ? CalendarDate.of(item.validTo) : null;
      if (acquiredOn.isBefore(validFrom) || (validTo !== null && acquiredOn.isAfter(validTo))) continue;

      const factor = typeof item.factor === 'number' && Number.isSafeInteger(item.factor) ? item.factor : null;
      const maxRate = typeof item.maxRate === 'string' ? item.maxRate : null;
      if (factor === null || factor < 1 || maxRate === null) continue;

      const classes = Array.isArray(item.assetClasses) ? item.assetClasses : null;

      if (classes === null) {
        general ??= { factor, maxRate };
        continue;
      }

      if (classes.includes(assetClass)) return { factor, maxRate };
    }

    if (general !== null) return general;

    throw new DomainError(
      'E_PACK_INCOHERENT',
      `declining-balance depreciation was asked for, but the pack declares no rule in force on ${acquiredOn.iso} for asset class "${assetClass}"`,
      { field: 'decliningBalance', acquiredOn: acquiredOn.iso, assetClass },
    );
  }

  /**
   * A useful life given per acquisition: a whole number of months, at least one. JSON has no
   * int/float split, so 60.0 is the same value as 60 — but 60.4 is a caller's mistake and not a
   * number to round into shape.
   */
  private static parseUsefulLifeMonths(value: unknown): number | null {
    if (value === null || value === undefined) return null;

    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 1) {
      throw new DomainError(
        'E_INPUT_INVALID',
        'acquireAsset: "usefulLifeMonths" must be a whole number of months, at least 1',
        { usefulLifeMonths: rejectedValue(value) },
      );
    }

    return value;
  }

  private usefulLifeMonths(assetClass: string): number {
    const raw = Array.isArray(this.ruleModule.usefulLife) ? this.ruleModule.usefulLife : [];
    for (const item of raw) {
      if (isRecord(item) && item.assetClass === assetClass && typeof item.months === 'number') {
        return item.months;
      }
    }
    throw new DomainError(
      'E_ASSET_UNKNOWN',
      `No useful life for asset class "${assetClass}" in the rule module (see FINDINGS-CLOSED.md)`,
    );
  }

  private counterAccount(): string {
    return this.assetAccount('acquisitionCounterAccount');
  }
  private depreciationExpenseAccount(): string {
    return this.assetAccount('depreciationExpenseAccount');
  }
  private gwgExpenseAccount(): string {
    return this.assetAccount('gwgExpenseAccount');
  }
  /**
   * Depreciation owed up to the disposal, booked before the write-off (IMPL-022).
   *
   * Without this the disposal wrote off whatever carrying amount happened to be booked, and the
   * asset's last months of depreciation never happened at all: `runDepreciation` skips disposed
   * assets, so nobody would book them afterwards either. The expense landed in the disposal
   * account as an inflated loss instead of in depreciation — the total hit the income statement
   * correctly, the split did not, and the depreciation figure the fixed-asset schedule reports
   * was short.
   *
   * Which months are owed follows the schedule's own due-date convention — a plan month falls due
   * on its last day, exactly as `monthTarget` reads it for the regular run. No new rule is
   * invented here, and deliberately so: whether the month an asset leaves in counts as a whole
   * month is a *jurisdiction's* answer (Germany grants it, US conventions are half-year or
   * mid-quarter), so it belongs in a pack, not in this code. Consequence today: an asset disposed
   * mid-month gets no depreciation for that month. Recorded as a follow-up.
   */
  private catchUpDepreciation(asset: Asset, disposedOn: CalendarDate, voucherId: Uuid): void {
    const due: number[] = [];
    for (let planMonth = 1; planMonth <= asset.monthlySchedule.length; planMonth++) {
      if (asset.planMonthDate(planMonth).isAfter(disposedOn)) break;
      if (!asset.isMonthBooked(planMonth)) due.push(planMonth);
    }
    if (due.length === 0) return;

    let amount = Money.zero(this.baseCurrency);
    for (const planMonth of due) amount = amount.add(asset.monthlySchedule[planMonth - 1]!);
    if (amount.isZero()) return;

    const entry = this.postAbout(
      asset,
      disposedOn,
      voucherId,
      `Depreciation up to disposal ${asset.name}`,
      [
        { account: this.depreciationExpenseAccount(), side: 'debit', money: amount.toJSON() },
        { account: asset.assetAccount.value, side: 'credit', money: amount.toJSON() },
      ],
    );

    const amounts = this.monthAmounts(asset, due, amount);
    due.forEach((planMonth, index) => {
      asset.recordDepreciation(planMonth, disposedOn, amounts[index]!, entry);
    });
    this.assets.save(asset);
  }

  private disposalProceedsAccount(): string {
    return this.assetAccount('disposalProceedsAccount');
  }
  private disposalLossAccount(): string {
    return this.assetAccount('disposalLossAccount');
  }

  /**
   * The disposal entry (F-AST-004). Two things leave the books at once: the asset's carrying
   * amount, and the difference between that and what the sale brought in.
   *
   * This core depreciates *net* — `runDepreciation` credits the asset account directly, there is
   * no accumulated-depreciation account — so the write-off is a single credit of the carrying
   * amount against that same account, not the gross form with an offsetting contra account.
   *
   * The difference is a gain (proceeds above book value) or a loss (below, including a scrapping
   * with no proceeds at all), and it goes to the account the pack names for it. Before this,
   * `dispose` booked only `bank → proceedsAccount`: the asset stayed in the balance sheet at its
   * carrying amount and the proceeds counted as income in full, overstating profit by exactly
   * that amount.
   *
   * The `proceedsAccount` input parameter still wins over the pack's account — it is documented
   * and fixtures pass it — but is no longer required for the entry to happen.
   */
  private disposalLines(
    asset: Asset,
    carrying: Money,
    proceeds: Money | null,
    bankAccount: string,
    proceedsAccountOverride: string | null,
  ): Array<Record<string, unknown>> {
    const lines: Array<Record<string, unknown>> = [];
    const received = proceeds ?? Money.zero(this.baseCurrency);

    if (received.isPositive()) {
      lines.push({ account: bankAccount, side: 'debit', money: received.toJSON() });
    }
    if (carrying.isPositive()) {
      lines.push({ account: asset.assetAccount.value, side: 'credit', money: carrying.toJSON() });
    }

    const difference = received.subtract(carrying);
    if (difference.isPositive()) {
      const gainAccount = proceedsAccountOverride ?? this.disposalProceedsAccount();
      lines.push({ account: gainAccount, side: 'credit', money: difference.toJSON() });
    } else if (!difference.isZero()) {
      lines.push({ account: this.disposalLossAccount(), side: 'debit', money: difference.negate().toJSON() });
    }

    // Nothing moved: a fully depreciated asset scrapped without proceeds. Booking a zero entry
    // would put an empty voucher in the journal for no reason.
    return lines.length > 1 ? lines : [];
  }

  private assetAccount(key: string): string {
    const block = isRecord(this.ruleModule.assetAccounts) ? this.ruleModule.assetAccounts : {};
    const value = block[key];
    if (typeof value === 'string' && value !== '') return value;
    throw new DomainError('E_ACCOUNT_UNKNOWN', `assetAccounts.${key} is not set in the rule module`, { key });
  }

  private parseMoney(raw: unknown): Money {
    const amount = isRecord(raw) ? asString(raw.amount) : null;
    if (amount === null) throw new InvalidValue('amount missing');
    return Money.of(amount, this.baseCurrency);
  }
}
