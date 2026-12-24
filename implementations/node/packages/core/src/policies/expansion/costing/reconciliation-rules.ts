import { DomainError, rejectedValue } from '../../../domain-error.js';
import type { AccountRepository } from '../../../port.js';
import { AccountNumber } from '../../../substrate/account-number.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';
import type { Currency } from '../../../substrate/currency.js';
import type { EntryLine } from '../../../substrate/entry-line.js';
import { InvalidValue } from '../../../substrate/errors.js';
import { Money } from '../../../substrate/money.js';
import type { Period } from '../../../substrate/period.js';
import { compareStrings } from '../../../substrate/string-order.js';

/** Where the books and the cost accounts part ways, frozen into a run. All figures as decimal strings. */
export interface Reconciliation {
  financial: { revenue: string; expense: string; result: string };
  adjustments: Array<{
    kind: string;
    costType: string;
    accounts: string[];
    financial: string;
    imputed: string;
    effect: string;
  }>;
  costing: { revenue: string; costs: string; result: string };
  costCenters: Array<{ costCenter: string; financial: string; imputed: string }>;
}

interface Rule {
  kind: 'exclude' | 'replace' | 'add';
  costType: string;
  accounts: string[];
  amounts: Array<{ costCenter: string; money: Money }>;
  validFrom: CalendarDate | null;
  validTo: CalendarDate | null;
}

/**
 * How the expenses in the books become costs (F-KLR-002, F-KLR-005).
 *
 * Without a rule an expense is a cost. A rule says otherwise, in one of three ways:
 *
 * - **`exclude`**: neutral. A loss from selling a machine is no cost of what was produced. Works for revenue
 *   accounts too.
 * - **`replace`**: a different amount. The books depreciate over the tax life, the costs over the real one.
 * - **`add`**: a cost the books do not have, such as the owner's own work.
 *
 * The amounts of `replace` and `add` hold per period and cost centre and are the caller's figures: how
 * interest on one's own capital is worked out is a decision and not arithmetic.
 *
 * **Nothing here reaches the journal.** The rules change what a costing run counts.
 */
export class ReconciliationRules {
  private constructor(private readonly rules: readonly Rule[]) {}

  static none(): ReconciliationRules {
    return new ReconciliationRules([]);
  }

  static fromData(data: readonly unknown[], currency: Currency): ReconciliationRules {
    const rules = data.map((raw, index) => parseRule(raw, index, currency));
    rules.forEach((rule, index) => {
      for (const other of rules.slice(0, index)) {
        const account = rule.accounts.find((number) => other.accounts.includes(number));
        if (account !== undefined && overlap(rule, other)) {
          throw invalid(index, 'accounts', `account ${account} already has a rule at that time`, account);
        }
      }
    });

    return new ReconciliationRules(rules);
  }

  /** The accounts exist and are of a kind the rule can work with. Asked when the rules are set. */
  assertAccounts(accounts: AccountRepository): void {
    this.rules.forEach((rule, index) => {
      for (const number of rule.accounts) {
        const account = accounts.byNumber(AccountNumber.of(number));
        if (account === null) throw new DomainError('E_ACCOUNT_UNKNOWN', `Account ${number} does not exist`, { account: number });
        if (account.type !== 'expense' && !(rule.kind === 'exclude' && account.type === 'revenue')) {
          throw invalid(index, 'accounts', `account ${number} is of type "${account.type}"`, number);
        }
      }
    });
  }

  count(): number {
    return this.rules.length;
  }

  /** Those in force at the start of the period. A period that is not set up has none. */
  forPeriod(period: Period | null, currency: Currency): PeriodReconciliation {
    return new PeriodReconciliation(
      period === null
        ? []
        : this.rules.filter(
            (rule) =>
              !(rule.validFrom !== null && period.start.isBefore(rule.validFrom)) &&
              !(rule.validTo !== null && period.start.isAfter(rule.validTo)),
          ),
      currency,
    );
  }
}

/** Collects one period, line by line. */
export class PeriodReconciliation {
  /** What the books say about the costs of a cost centre, without what is excluded. */
  readonly bookCosts = new Map<string, Money>();
  /** What the costing run distributes: replaced expenses with their other amount, and what was added. */
  readonly costs = new Map<string, Money>();

  private readonly adopted = new Map<string, Money>();
  private readonly imputed = new Map<string, Money>();
  private readonly booked: Money[];
  private readonly ruleOf = new Map<string, number>();
  private revenue: Money;
  private expense: Money;
  private adoptedRevenue: Money;
  private adoptedExpense: Money;

  constructor(
    private readonly rules: readonly Rule[],
    private readonly currency: Currency,
  ) {
    const zero = Money.zero(currency);
    this.revenue = zero;
    this.expense = zero;
    this.adoptedRevenue = zero;
    this.adoptedExpense = zero;
    this.booked = rules.map(() => zero);
    rules.forEach((rule, index) => {
      for (const number of rule.accounts) this.ruleOf.set(number, index);
      for (const { costCenter, money } of rule.amounts) {
        this.add(this.costs, costCenter, money);
        this.add(this.imputed, costCenter, money);
      }
    });
  }

  /** `signed`: debit positive, as everything about costs is. */
  take(account: string, type: string, line: EntryLine, signed: Money): void {
    if (type !== 'expense' && type !== 'revenue') return;
    const index = this.ruleOf.get(account);
    if (index !== undefined) this.booked[index] = this.booked[index]!.add(signed);
    if (type === 'revenue') {
      this.revenue = this.revenue.subtract(signed);
      if (index === undefined) this.adoptedRevenue = this.adoptedRevenue.subtract(signed);
      return;
    }

    this.expense = this.expense.add(signed);
    if (index === undefined) this.adoptedExpense = this.adoptedExpense.add(signed);
    if (index !== undefined && this.rules[index]!.kind === 'exclude') return;
    for (const dimension of line.dimensions) {
      if (dimension.type !== 'costCenter') continue;
      this.add(this.bookCosts, dimension.code, signed);
      if (index === undefined) {
        this.add(this.costs, dimension.code, signed);
        this.add(this.adopted, dimension.code, signed);
      }
    }
  }

  /** Whether the costs differ from what the books say, so that production cost needs its own allocation. */
  departsFromTheBooks(): boolean {
    return this.rules.some((rule) => rule.kind !== 'exclude');
  }

  toJSON(): Reconciliation {
    const zero = Money.zero(this.currency);
    let costs = this.adoptedExpense;
    const adjustments = this.rules.map((rule, index) => {
      const imputed = rule.amounts.reduce((sum, { money }) => sum.add(money), zero);
      const booked = this.booked[index]!;
      costs = costs.add(imputed);
      return {
        kind: rule.kind,
        costType: rule.costType,
        accounts: rule.accounts,
        financial: booked.amountAsString(),
        imputed: imputed.amountAsString(),
        // What it does to the result: an expense not counted raises it, a cost added lowers it.
        effect: booked.subtract(imputed).amountAsString(),
      };
    });
    const centers = [...new Set([...this.adopted.keys(), ...this.imputed.keys()])].sort(compareStrings);

    return {
      financial: {
        revenue: this.revenue.amountAsString(),
        expense: this.expense.amountAsString(),
        result: this.revenue.subtract(this.expense).amountAsString(),
      },
      adjustments,
      costing: {
        revenue: this.adoptedRevenue.amountAsString(),
        costs: costs.amountAsString(),
        result: this.adoptedRevenue.subtract(costs).amountAsString(),
      },
      costCenters: centers.map((costCenter) => ({
        costCenter,
        financial: (this.adopted.get(costCenter) ?? zero).amountAsString(),
        imputed: (this.imputed.get(costCenter) ?? zero).amountAsString(),
      })),
    };
  }

  private add(totals: Map<string, Money>, code: string, money: Money): void {
    totals.set(code, (totals.get(code) ?? Money.zero(this.currency)).add(money));
  }
}

function overlap(a: Rule, b: Rule): boolean {
  const before = (one: Rule, other: Rule) => one.validTo !== null && other.validFrom !== null && one.validTo.isBefore(other.validFrom);
  return !before(a, b) && !before(b, a);
}

function invalid(index: number, field: string, reason: string, value: unknown): DomainError {
  return new DomainError('E_RECONCILIATION_RULE_INVALID', `setReconciliationRules: rules[${index}].${field}: ${reason}`, {
    field: `rules[${index}].${field}`,
    value: rejectedValue(value),
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseRule(raw: unknown, index: number, currency: Currency): Rule {
  const data = isRecord(raw) ? raw : {};
  const kind = data.kind;
  if (kind !== 'exclude' && kind !== 'replace' && kind !== 'add') {
    throw invalid(index, 'kind', 'must be "exclude", "replace" or "add"', kind);
  }
  const costType = typeof data.costType === 'string' ? data.costType : '';
  if (costType === '') throw invalid(index, 'costType', 'is required', data.costType);

  const accounts = Array.isArray(data.accounts) ? data.accounts : [];
  if (!accounts.every((number): number is string => typeof number === 'string') || new Set(accounts).size !== accounts.length) {
    throw invalid(index, 'accounts', 'must be account numbers, each once', accounts);
  }
  if ((kind === 'add') !== (accounts.length === 0)) {
    throw invalid(index, 'accounts', kind === 'add' ? 'an added cost has no account' : 'at least one is required', accounts);
  }

  const rows = Array.isArray(data.amounts) ? data.amounts : [];
  if ((kind === 'exclude') !== (rows.length === 0)) {
    throw invalid(index, 'amounts', kind === 'exclude' ? 'an excluded account has none' : 'at least one is required', rows);
  }
  const amounts = rows.map((row, position) => {
    const field = `amounts[${position}]`;
    const costCenter = isRecord(row) && typeof row.costCenter === 'string' ? row.costCenter : '';
    if (costCenter === '') throw invalid(index, `${field}.costCenter`, 'is required', costCenter);
    const money = parseMoney(isRecord(row) ? row.money : null, currency);
    if (money === null) throw invalid(index, `${field}.money`, `must be a positive amount in ${currency.code}`, isRecord(row) ? row.money : null);
    return { costCenter, money };
  });

  const date = (field: 'validFrom' | 'validTo'): CalendarDate | null => {
    const value = data[field];
    if (value === undefined || value === null) return null;
    try {
      return CalendarDate.of(typeof value === 'string' ? value : '');
    } catch (error) {
      if (!(error instanceof InvalidValue)) throw error;
      throw invalid(index, field, 'is not a calendar date', value);
    }
  };
  const validFrom = date('validFrom');
  const validTo = date('validTo');
  if (validFrom !== null && validTo !== null && validTo.isBefore(validFrom)) {
    throw invalid(index, 'validTo', 'is before validFrom', validTo.iso);
  }

  return { kind, costType, accounts, amounts, validFrom, validTo };
}

function parseMoney(raw: unknown, currency: Currency): Money | null {
  if (!isRecord(raw) || typeof raw.amount !== 'string' || (raw.currency ?? currency.code) !== currency.code) return null;
  try {
    const money = Money.of(raw.amount, currency);
    return money.isPositive() ? money : null;
  } catch (error) {
    if (!(error instanceof InvalidValue)) throw error;
    return null;
  }
}
