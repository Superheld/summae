import type { FiscalCalendar } from '../../ledger/fiscal-calendar.js';
import type { AssetRepository } from '../../port.js';
import type { Asset } from '../expansion/assets/asset.js';
import type { AccountNumber } from '../../substrate/account-number.js';
import { CalendarDate } from '../../substrate/calendar-date.js';
import type { Currency } from '../../substrate/currency.js';
import { Money } from '../../substrate/money.js';
import { integerOr } from './parameters.js';
import { compareStrings } from '../../substrate/string-order.js';

const FIGURES = [
  'openingCost',
  'additions',
  'disposals',
  'transfers',
  'closingCost',
  'openingDepreciation',
  'depreciationOfYear',
  'writeUpsOfYear',
  'depreciationOnDisposals',
  'depreciationOnTransfers',
  'closingDepreciation',
  'openingBookValue',
  'closingBookValue',
] as const;

type Figure = (typeof FIGURES)[number];

/**
 * The fixed-asset movement schedule (F-CORE-055).
 *
 * **The register answers a different question, and that is the whole reason this exists.**
 * `assetRegister` reports the *stock*: what an asset cost, what has been written off it, what it is
 * worth, at a cutoff date. A movement schedule reports the *year*: what was there at the start, what
 * came in, what went out, what was written off during it, and what is left. Every figure below is
 * already in the journal and in the asset records — the projection that shapes them was simply never
 * written, which is why the row sat in the census as "a projection over data that is all present".
 *
 * **Grouped by asset account, because that is what the statement wants.** A schedule is read
 * alongside the balance sheet, position by position, not asset by asset. Both are reported: the
 * per-asset rows because that is where a figure is checked, and the per-account totals because that
 * is where it is filed.
 *
 * **An asset that moved to another account has a row on each** (F-CORE-058): cost and accumulated
 * depreciation leave the one and arrive on the other under `transfers` and `depreciationOnTransfers`,
 * so both columns add up to zero over all accounts.
 *
 * **It explains the asset accounts, so it holds what is on them** (IMPL-082). An asset expensed at once
 * never was. A pooled one that was sold still is, where the pack keeps the pool whole until its term ends.
 *
 * **What a disposal does to the year.** The whole accumulated depreciation of a disposed asset
 * leaves with it: it is reported under `onDisposals` and the closing accumulated depreciation is
 * zero. Netting it into the year's depreciation instead would show a year that wrote off less than
 * it did.
 */
export class AssetScheduleProjection {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly assets: AssetRepository,
    private readonly calendar: FiscalCalendar,
    private readonly leavesAccountOn: (asset: Asset) => CalendarDate | null,
  ) {}

  compute(params: Record<string, unknown>): Record<string, unknown> {
    const fiscalYear = integerOr(params.fiscalYear, 0);
    const yearStart = this.calendar.startOf(fiscalYear);
    const yearEnd = this.calendar.endOf(fiscalYear);

    const stays = this.assets
      .all()
      .filter((asset) => asset.route !== 'immediate_expense')
      .flatMap((asset) => this.staysOf(asset))
      // Not there yet, or gone before the year began: both would show a row of zeros.
      .filter(({ from, until }) => !from.isAfter(yearEnd) && until?.isBefore(yearStart) !== true)
      .sort(
        (a, b) =>
          a.account.compareTo(b.account) ||
          a.asset.acquiredOn.compareTo(b.asset.acquiredOn) ||
          a.asset.id.compareTo(b.asset.id) ||
          a.position - b.position,
      );

    const rows: Array<Record<string, unknown>> = [];
    const byAccount = new Map<string, Record<Figure, Money>>();

    for (const stay of stays) {
      const figures = this.scheduleFor(stay, yearStart, yearEnd);
      const account = stay.account.value;
      rows.push({
        assetId: stay.asset.id.value,
        name: stay.asset.name,
        account,
        ...Object.fromEntries(FIGURES.map((key) => [key, figures[key].amountAsString()])),
      });

      const group = byAccount.get(account) ?? this.zeroFigures();
      for (const key of FIGURES) group[key] = group[key].add(figures[key]);
      byAccount.set(account, group);
    }

    const totals = this.zeroFigures();
    const groups = [...byAccount.keys()].sort(compareStrings).map((account) => {
      const group = byAccount.get(account) as Record<Figure, Money>;
      for (const key of FIGURES) totals[key] = totals[key].add(group[key]);
      return {
        account,
        ...Object.fromEntries(FIGURES.map((key) => [key, group[key].amountAsString()])),
      };
    });

    return {
      fiscalYear,
      assets: rows,
      byAccount: groups,
      totals: Object.fromEntries(FIGURES.map((key) => [key, totals[key].amountAsString()])),
    };
  }

  private zeroFigures(): Record<Figure, Money> {
    const zero = Money.zero(this.baseCurrency);
    return Object.fromEntries(FIGURES.map((key) => [key, zero])) as Record<Figure, Money>;
  }

  /** An asset's time on each account it was on. All but the last end with a transfer. */
  private staysOf(asset: Asset): Stay[] {
    const transfers = asset.assetTransfers();

    return [...transfers, null].map((next, position) => {
      const previous = transfers[position - 1] ?? null;
      return {
        asset,
        position,
        account: next?.from ?? asset.assetAccount,
        from: previous?.date ?? asset.acquiredOn,
        until: next?.date ?? this.leavesAccountOn(asset),
        endsWithTransfer: next !== null,
        firstDepreciation: previous?.depreciationsBefore ?? 0,
        endOfDepreciations: next?.depreciationsBefore ?? Number.MAX_SAFE_INTEGER,
      };
    });
  }

  private scheduleFor(stay: Stay, yearStart: CalendarDate, yearEnd: CalendarDate): Record<Figure, Money> {
    const { asset } = stay;
    const zero = Money.zero(this.baseCurrency);
    const cost = asset.acquisitionCost;
    const heldAtStart = stay.from.isBefore(yearStart);
    const arrivedByTransfer = !heldAtStart && stay.position > 0;
    const left = stay.until !== null && !stay.until.isAfter(yearEnd);

    const openingDepreciation = heldAtStart ? asset.accumulatedDepreciationAt(dayBefore(yearStart)) : zero;
    let arrivedDepreciation = zero;
    let depreciationOfYear = zero;
    let writeUpsOfYear = zero;
    asset.depreciationsForPersistence().forEach((booking, index) => {
      if (index >= stay.endOfDepreciations) return;

      const amount = Money.of(booking.amount.amount, this.baseCurrency);
      if (index < stay.firstDepreciation) {
        if (arrivedByTransfer) arrivedDepreciation = arrivedDepreciation.add(amount);
        return;
      }

      const date = CalendarDate.of(booking.date);
      if (date.isBefore(yearStart) || date.isAfter(yearEnd)) return;
      if (booking.kind === 'writeUp') {
        // A write-up is stored as a negative depreciation so every existing reader picks it up; here
        // it is reported positive under its own name, because a schedule that showed it as "less
        // depreciation" would hide a legally distinct event.
        writeUpsOfYear = writeUpsOfYear.add(amount.negate());
        return;
      }
      depreciationOfYear = depreciationOfYear.add(amount);
    });

    // Whatever leaves the account takes all of its accumulated depreciation with it.
    const accumulated = openingDepreciation.add(arrivedDepreciation).add(depreciationOfYear).subtract(writeUpsOfYear);
    const disposed = left && !stay.endsWithTransfer;
    const movedOn = left && stay.endsWithTransfer;

    const openingCost = heldAtStart ? cost : zero;
    const additions = heldAtStart || arrivedByTransfer ? zero : cost;
    const disposals = disposed ? cost : zero;
    const transfers = (arrivedByTransfer ? cost : zero).subtract(movedOn ? cost : zero);
    const closingCost = openingCost.add(additions).subtract(disposals).add(transfers);
    const depreciationOnDisposals = disposed ? accumulated : zero;
    const depreciationOnTransfers = arrivedDepreciation.subtract(movedOn ? accumulated : zero);
    const closingDepreciation = left ? zero : accumulated;

    return {
      openingCost,
      additions,
      disposals,
      transfers,
      closingCost,
      openingDepreciation,
      depreciationOfYear,
      writeUpsOfYear,
      depreciationOnDisposals,
      depreciationOnTransfers,
      closingDepreciation,
      openingBookValue: openingCost.subtract(openingDepreciation),
      closingBookValue: closingCost.subtract(closingDepreciation),
    };
  }
}

interface Stay {
  readonly asset: Asset;
  readonly position: number;
  readonly account: AccountNumber;
  readonly from: CalendarDate;
  readonly until: CalendarDate | null;
  readonly endsWithTransfer: boolean;
  /** The part of the asset's depreciation history that was booked on this account. */
  readonly firstDepreciation: number;
  readonly endOfDepreciations: number;
}

/**
 * The last day before a fiscal year starts — `accumulatedDepreciationAt` is inclusive, and a
 * schedule's opening figure is what stood there *before* the year, not on its first day.
 */
function dayBefore(date: CalendarDate): CalendarDate {
  const [year, month, day] = date.iso.split('-').map(Number) as [number, number, number];
  const previous = new Date(Date.UTC(year, month - 1, day - 1));
  return CalendarDate.of(previous.toISOString().slice(0, 10));
}
