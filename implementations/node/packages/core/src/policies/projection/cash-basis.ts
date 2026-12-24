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
import { CashEffect } from './cash-effect.js';
import { isIntegerParam } from './parameters.js';
import { compareStrings } from '../../substrate/string-order.js';

const NON_PROFIT_SUBTYPES = new Set(['bank', 'cash', 'transit', 'ar', 'ap']);

/**
 * Cash-basis accounting as a projection over the double-entry journal — rules R1–R7
 * (euer-projektions-beweis.md). What is paid when is `CashEffect`'s answer; here it gets a year
 * (10-day rule) and a category. R7 includeNonCash.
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
    const notPaid: Array<Record<string, unknown>> = [];
    const cashEffect = new CashEffect(this.baseCurrency, this.accounts, this.journal, this.openItems);
    /**
     * `amount` is signed, debit positive. The bucket follows the account and the sign follows the
     * side: what comes back reduces what went out (IMPL-073).
     */
    const add = (account: Account, line: EntryLine, amount: Money, label: string): void => {
      const isIncome =
        account.type === 'revenue' ||
        // Tax on a turnover belongs to the income, also when it is given back. An untagged line on the
        // same account is a payment to the tax office or a refund from it.
        (account.subtype === 'tax_out' && (line.taxTag !== null || line.side === 'credit')) ||
        (account.type === 'liability' && account.subtype !== 'tax_out');
      const bucket = isIncome ? income : expenses;
      const current = bucket.get(label) ?? Money.zero(this.baseCurrency);
      bucket.set(label, isIncome ? current.subtract(amount) : current.add(amount));
    };

    for (const entry of this.journal.all()) {
      if (asOf !== null && entry.entryDate.isAfter(asOf)) continue;

      // R7: categories that need no payment count when they are posted, whatever the entry moves.
      if (mapping !== null && entry.entryDate.year() === year) {
        for (const line of entry.lines()) {
          const account = this.accounts.byId(line.accountId);
          const leaf = account === null ? null : mapping.leafFor(account.number.value);
          if (account === null || leaf === null || !leaf.includeNonCash) continue;
          add(account, line, CashEffect.signed(line), leaf.label);
        }
      }

      if (!cashEffect.moves(entry)) {
        if (entry.entryDate.year() === year) notPaid.push(...this.withoutOpenItem(entry, mapping));
        continue;
      }

      // R1: cash-effective — target year (R2), source possibly via OP link.
      if (this.assignYear(entry) !== year) continue;

      for (const { line, amount } of cashEffect.realisedBy(entry)) {
        const account = this.accounts.byId(line.accountId);
        if (account === null || (account.subtype !== null && NON_PROFIT_SUBTYPES.has(account.subtype))) {
          continue;
        }
        const leaf = mapping === null ? null : mapping.leafFor(account.number.value);
        if (leaf?.includeNonCash === true) continue;
        if (account.type === 'revenue' || account.type === 'expense') {
          add(account, line, amount, this.label(mapping, account, gapAccounts));
        } else if (leaf !== null) {
          // R4/R5: assets, loans, private, pass-through items are neutral, unless the pack's mapping
          // names the account. The German EÜR names its VAT accounts and advances received; US sales
          // tax is unmapped and stays a pass-through. No jurisdiction text in the core.
          add(account, line, amount, leaf.label);
        }
      }
    }

    // Sorted by account number (code points) for determinism; only accounts that actually
    // contributed are named, which is what a reader of THIS report needs.
    const gapWarnings = [...gapAccounts.keys()]
      .sort(compareStrings)
      .map((account): Record<string, unknown> => ({ account, assignedTo: gapAccounts.get(account)! }))
      .concat(notPaid);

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

  /**
   * Income or expense this statement will never see. It waits for money, and what ties the money to
   * it is an open item; against a liability account that opens none (wages payable, say) the payment
   * is only a payment, and the expense is missing without a trace. So it is named.
   */
  private withoutOpenItem(entry: JournalEntry, mapping: Mapping | null): Array<Record<string, unknown>> {
    if (entry.reverses !== null || entry.reversedBy() !== null) return [];
    const lines = entry.lines().map((line) => ({ line, account: this.accounts.byId(line.accountId) }));
    if (!lines.some(({ account }) => account?.type === 'liability' && account.subtype === null)) return [];
    if (lines.some(({ account }) => account?.subtype === 'ar' || account?.subtype === 'ap')) return [];

    return lines.flatMap(({ line, account }) =>
      account !== null &&
      (account.type === 'revenue' || account.type === 'expense') &&
      mapping?.leafFor(account.number.value)?.includeNonCash !== true
        ? [
            {
              reason: 'no_open_item',
              sequenceNumber: entry.sequenceNumber,
              entryDate: entry.entryDate.iso,
              account: account.number.value,
              side: line.side,
              money: line.money.toJSON(),
            },
          ]
        : [],
    );
  }

  private assignYear(entry: JournalEntry): number {
    // The date first: outside the window the voucher cannot change the answer, so it is not fetched.
    if (!this.inTenDayWindow(entry.entryDate)) return entry.entryDate.year();
    const voucher = this.vouchers.byId(entry.voucherId);
    if (
      voucher !== null &&
      voucher.recurring &&
      voucher.economicYear !== null &&
      voucher.due !== null &&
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
