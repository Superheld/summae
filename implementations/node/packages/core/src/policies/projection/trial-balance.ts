import { DomainError, rejectedValue } from '../../domain-error.js';
import type { AccountRepository, JournalRepository } from '../../port.js';
import type { Currency } from '../../substrate/currency.js';
import { Money } from '../../substrate/money.js';
import { isBalanceCarrying } from '../../substrate/types.js';
import { integerOr } from './parameters.js';
import { compareStrings } from '../../substrate/string-order.js';

interface Totals {
  opening: Money;
  debit: Money;
  credit: Money;
  touched: boolean;
}

/**
 * Trial balance (SuSa) — columns binding (api.md v0.4):
 * - openingBalance: cumulative balance BEFORE the FY (0 for income accounts)
 * - debitTotal/creditTotal: turnover figures of the period (FY up to period)
 * - balance = openingBalance + debitTotal − creditTotal (debit balances positive)
 * Sorting: account number by codepoints (determinismus.md §3).
 */
export class TrialBalanceProjection {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly accounts: AccountRepository,
    private readonly journal: JournalRepository,
  ) {}

  compute(params: Record<string, unknown>): { rows: Array<Record<string, string>> } {
    const fiscalYear = integerOr(params.fiscalYear, 0);
    const throughPeriod = integerOr(params.throughPeriod, Number.MAX_SAFE_INTEGER);
    // A period number starts at 1, so `throughPeriod: 0` and `-1` name no period at all — and they
    // used to come back as a complete, empty, authoritative-looking trial balance (IMPL-059). No
    // upper bound: a fiscal year may have fewer or more than twelve periods, and a number past the
    // last one honestly means "all of them".
    if (params.throughPeriod !== undefined && params.throughPeriod !== null && throughPeriod < 1) {
      throw new DomainError('E_INPUT_INVALID', 'trialBalance: "throughPeriod" must be 1 or greater', {
        throughPeriod: rejectedValue(params.throughPeriod),
      });
    }
    const includeZeroBalances = params.includeZeroBalances === true;

    const zero = Money.zero(this.baseCurrency);
    const totals = new Map<string, Totals>();

    for (const entry of this.journal.all()) {
      const entryYear = entry.periodRef.fiscalYear;
      const entryPeriod = entry.periodRef.period;
      const isPriorYear = entryYear < fiscalYear;
      const isCurrentScope = entryYear === fiscalYear && entryPeriod <= throughPeriod;
      if (!isPriorYear && !isCurrentScope) continue;

      for (const line of entry.lines()) {
        const account = this.accounts.byId(line.accountId);
        if (account === null) continue;
        // Income accounts start at zero each fiscal year (G1).
        if (isPriorYear && !isBalanceCarrying(account.type)) continue;

        const key = account.number.value;
        let total = totals.get(key);
        if (total === undefined) {
          total = { opening: zero, debit: zero, credit: zero, touched: false };
          totals.set(key, total);
        }

        if (isPriorYear) {
          total.opening =
            line.side === 'debit' ? total.opening.add(line.money) : total.opening.subtract(line.money);
          continue;
        }

        if (line.side === 'debit') total.debit = total.debit.add(line.money);
        else total.credit = total.credit.add(line.money);
        total.touched = true;
      }
    }

    if (includeZeroBalances) {
      for (const account of this.accounts.all()) {
        if (!totals.has(account.number.value)) {
          totals.set(account.number.value, { opening: zero, debit: zero, credit: zero, touched: false });
        }
      }
    }

    const numbers = [...totals.keys()].sort(compareStrings);
    const rows: Array<Record<string, string>> = [];
    for (const number of numbers) {
      const total = totals.get(number)!;
      const balance = total.opening.add(total.debit).subtract(total.credit);
      if (!includeZeroBalances && balance.isZero() && !total.touched) continue;
      rows.push({
        account: number,
        openingBalance: total.opening.amountAsString(),
        debitTotal: total.debit.amountAsString(),
        creditTotal: total.credit.amountAsString(),
        balance: balance.amountAsString(),
      });
    }
    return { rows };
  }
}
