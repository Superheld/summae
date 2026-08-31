import Big from 'big.js';
import { DomainError } from '../../domain-error.js';
import type { Mapping } from './mapping/mapping.js';
import type { MappingRegistry } from './mapping/mapping-registry.js';
import type {
  AccountRepository,
  FiscalYearRepository,
  JournalRepository,
  OpenItemRepository,
  VoucherRepository,
} from '../../port.js';
import { CalendarDate } from '../../substrate/calendar-date.js';
import type { Currency } from '../../substrate/currency.js';
import { Money } from '../../substrate/money.js';
import type { Account } from '../../substrate/account.js';
import type { EntryLine } from '../../substrate/entry-line.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';
import { isIntegerParam } from './parameters.js';
import { compareStrings } from '../../substrate/string-order.js';

const NON_PROFIT_SUBTYPES = new Set(['bank', 'cash', 'transit', 'ar', 'ap']);

/**
 * Cash-basis accounting as a projection over the double-entry journal — rules R1–R7
 * (euer-projektions-beweis.md). Cash effect via money accounts, OP link on
 * settlement (proportional), 10-day rule, VAT cash-effective, R7 includeNonCash.
 * Bound to the calendar year: a deviating FY → E_CASHBASIS_DEVIATING_FISCAL_YEAR.
 */
export class CashBasisProjection {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly accounts: AccountRepository,
    private readonly journal: JournalRepository,
    private readonly openItems: OpenItemRepository,
    private readonly vouchers: VoucherRepository,
    private readonly fiscalYears: FiscalYearRepository,
    private readonly mappings: MappingRegistry,
  ) {}

  compute(params: Record<string, unknown>): Record<string, unknown> {
    // `year` is required. Defaulting it to 0 built the date "0000-01-01": in Node that used to
    // throw an uncaught InvalidValue, in PHP it returned an empty report (IMPL-006/IMPL-009). Both
    // were wrong in the same place — a missing required parameter must say so.
    if (!isIntegerParam(params.year)) {
      throw new DomainError('E_INPUT_INVALID', 'cashBasisReport requires the parameter "year"', {
        year: params.year === undefined ? null : String(params.year),
      });
    }
    const year = params.year;
    const asOf = typeof params.asOf === 'string' ? CalendarDate.of(params.asOf) : null;
    // An unknown mapping used to be ignored here while incomeStatement/balanceSheet threw on
    // the same value — same parameter, same registry, two behaviours.
    let mapping = null;
    if (params.mapping !== undefined && params.mapping !== null) {
      mapping = typeof params.mapping === 'string' ? this.mappings.byId(params.mapping) : null;
      if (mapping === null) {
        throw new DomainError('E_INPUT_INVALID', `mapping "${String(params.mapping)}" is not loaded`, {
          mapping: String(params.mapping),
        });
      }
    }

    this.assertCalendarYearFiscalYears(year);

    const income = new Map<string, Money>();
    const expenses = new Map<string, Money>();
    // Accounts that fell back to their own name because the mapping assigns them no position.
    const gapAccounts = new Map<string, string>();
    const addTo = (bucket: Map<string, Money>, label: string, amount: Money): void => {
      bucket.set(label, (bucket.get(label) ?? Money.zero(this.baseCurrency)).add(amount));
    };

    for (const entry of this.journal.all()) {
      if (asOf !== null && entry.entryDate.isAfter(asOf)) continue;

      const bankFlow = this.bankFlow(entry);

      if (bankFlow.isZero()) {
        // R7: non-cash mandatory categories (posting year).
        if (mapping === null || entry.entryDate.year() !== year) continue;
        for (const line of entry.lines()) {
          const account = this.accounts.byId(line.accountId);
          if (account === null) continue;
          const leaf = mapping.leafFor(account.number.value);
          if (leaf === null || !leaf.includeNonCash) continue;

          if (account.type === 'revenue' || account.subtype === 'tax_out') {
            const signed = line.side === 'credit' ? line.money : line.money.negate();
            addTo(income, leaf.label, signed);
          } else if (account.type === 'expense' || account.subtype === 'tax_in') {
            const signed = line.side === 'debit' ? line.money : line.money.negate();
            addTo(expenses, leaf.label, signed);
          }
        }
        continue;
      }

      // R1: cash-effective — target year (R2), source possibly via OP link.
      if (this.assignYear(entry) !== year) continue;
      const inflow = bankFlow.isPositive();

      for (const sourced of this.sourceLines(entry)) {
        const account = this.accounts.byId(sourced.line.accountId);
        if (account === null || (account.subtype !== null && NON_PROFIT_SUBTYPES.has(account.subtype))) {
          continue;
        }
        const amount = this.proportional(sourced.line.money, sourced.ratio);

        if (account.subtype === 'tax_out' || account.subtype === 'tax_in') {
          // Tax flows through the cash-basis result only where the pack's category
          // mapping maps the tax account (and provides its label). The German EÜR maps
          // its VAT accounts → VAT becomes income/expense; an unmapped tax account is a
          // neutral pass-through (e.g. US sales tax). No jurisdiction text in the core.
          const taxLeaf = mapping !== null ? mapping.leafFor(account.number.value) : null;
          if (taxLeaf === null) continue;
          if (account.subtype === 'tax_out') {
            addTo(inflow ? income : expenses, taxLeaf.label, amount);
          } else {
            addTo(expenses, taxLeaf.label, amount);
          }
        } else if (account.type === 'revenue') {
          addTo(income, this.label(mapping, account, gapAccounts), amount);
        } else if (account.type === 'expense') {
          addTo(expenses, this.label(mapping, account, gapAccounts), amount);
        }
        // R4/R5: assets, loans, private, pass-through items — neutral.
      }
    }

    // Sorted by account number (code points) for determinism; only accounts that actually
    // contributed are named, which is what a reader of THIS report needs.
    const gapWarnings = [...gapAccounts.keys()]
      .sort(compareStrings)
      .map((account) => ({ account, assignedTo: gapAccounts.get(account)! }));

    // The result the statement exists to produce (F-IO-003).
    //
    // It used to publish every figure it is built from and not the figure itself, and the caller
    // could not fill the gap: subtracting one bucket from the other is arithmetic across a
    // projection's own fields, which this library tells embeddings not to do. Meanwhile
    // `incomeStatement` hands out `netIncome` and `balanceSheet` both totals — three statements of
    // one family, and the third published neither. All of it is a sum over lines already held here.
    const incomeRows = this.serializeBucket(income);
    const expenseRows = this.serializeBucket(expenses);
    const totalIncome = this.total(incomeRows);
    const totalExpenses = this.total(expenseRows);

    return {
      income: incomeRows,
      expenses: expenseRows,
      totalIncome: totalIncome.amountAsString(),
      totalExpenses: totalExpenses.amountAsString(),
      surplus: totalIncome.subtract(totalExpenses).amountAsString(),
      gapWarnings,
    };
  }

  private assertCalendarYearFiscalYears(year: number): void {
    const y = String(year).padStart(4, '0');
    const start = CalendarDate.of(`${y}-01-01`);
    const end = CalendarDate.of(`${y}-12-31`);

    for (const fiscalYear of this.fiscalYears.all()) {
      const overlaps = !fiscalYear.end.isBefore(start) && !fiscalYear.start.isAfter(end);
      if (!overlaps) continue;
      const isCalendarYear =
        fiscalYear.start.iso.slice(5) === '01-01' && fiscalYear.end.iso.slice(5) === '12-31';
      if (!isCalendarYear) {
        throw new DomainError(
          'E_CASHBASIS_DEVIATING_FISCAL_YEAR',
          `Fiscal year ${fiscalYear.year} (${fiscalYear.start.iso} to ${fiscalYear.end.iso}) deviates from the calendar year — cash-basis accounting is bound to the calendar year`,
          { fiscalYear: fiscalYear.year },
        );
      }
    }
  }

  private bankFlow(entry: JournalEntry): Money {
    let flow = Money.zero(this.baseCurrency);
    for (const line of entry.lines()) {
      const account = this.accounts.byId(line.accountId);
      const subtype = account?.subtype ?? null;
      if (subtype !== 'bank' && subtype !== 'cash') continue;
      flow = line.side === 'debit' ? flow.add(line.money) : flow.subtract(line.money);
    }
    return flow;
  }

  private assignYear(entry: JournalEntry): number {
    const voucher = this.vouchers.byId(entry.voucherId);
    if (
      voucher !== null &&
      voucher.recurring &&
      voucher.economicYear !== null &&
      voucher.due !== null &&
      this.inTenDayWindow(entry.entryDate) &&
      this.inTenDayWindow(voucher.due)
    ) {
      return voucher.economicYear;
    }
    return entry.entryDate.year();
  }

  private inTenDayWindow(date: CalendarDate): boolean {
    const month = date.month();
    const day = Number(date.iso.slice(8, 10));
    return (month === 12 && day >= 22) || (month === 1 && day <= 10);
  }

  private sourceLines(entry: JournalEntry): Array<{ line: EntryLine; ratio: Big }> {
    const sourced: Array<{ line: EntryLine; ratio: Big }> = [];

    for (const item of this.openItems.all()) {
      for (const settlement of item.settlements()) {
        if (!settlement.entryId.equals(entry.id)) continue;
        const origin = this.journal.byId(item.originEntryId);
        if (origin === null || item.money.isZero()) continue;
        const ratio = new Big(settlement.money.amountAsString()).div(new Big(item.money.amountAsString()));
        for (const line of origin.lines()) sourced.push({ line, ratio });
      }
    }

    if (sourced.length > 0) return sourced;

    const one = new Big(1);
    for (const line of entry.lines()) sourced.push({ line, ratio: one });
    return sourced;
  }

  private proportional(amount: Money, ratio: Big): Money {
    if (ratio.eq(1)) return amount.abs();
    return Money.fromCalculation(new Big(amount.abs().amountAsString()).times(ratio), this.baseCurrency);
  }

  /**
   * R6: category = mapping label, otherwise the account's own name.
   *
   * The fallback keeps the money visible, and that is the important half — but on its own it is also
   * silent, and this report is the one that gets copied onto an official form. An account that falls
   * back appears under a name that matches no line of that form, and nothing said so. The income
   * statement has warned about its gaps since it gained the catch-all; this one did not, which is the
   * wrong way round: the statement WITHOUT diagnostics was the statement that goes to the tax office.
   *
   * Only when a mapping was requested at all — without one every account "falls back" by definition,
   * and warning about all of them would be noise, not information.
   */
  private label(mapping: Mapping | null, account: Account, gapAccounts: Map<string, string>): string {
    if (mapping !== null) {
      const leaf = mapping.leafFor(account.number.value);
      if (leaf !== null) return leaf.label;
      gapAccounts.set(account.number.value, account.name);
    }
    return account.name;
  }

  /** Summed from the serialized rows, not from the map: what is reported and what is totalled agree. */
  private total(rows: Array<{ category: string; amount: string }>): Money {
    let sum = Money.zero(this.baseCurrency);
    for (const row of rows) sum = sum.add(Money.of(row.amount, this.baseCurrency));
    return sum;
  }

  private serializeBucket(bucket: Map<string, Money>): Array<{ category: string; amount: string }> {
    const labels = [...bucket.keys()].sort(compareStrings);
    const rows: Array<{ category: string; amount: string }> = [];
    for (const label of labels) {
      const amount = bucket.get(label)!;
      if (amount.isZero()) continue;
      rows.push({ category: label, amount: amount.amountAsString() });
    }
    return rows;
  }
}
