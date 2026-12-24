import Big from 'big.js';
import { DomainError, rejectedValue } from '../../../domain-error.js';
import type { AuditWriter } from '../../../ledger/audit-writer.js';
import type { FiscalCalendar } from '../../../ledger/fiscal-calendar.js';
import type { Ledger } from '../../../ledger/ledger.js';
import type {
  AccountRepository,
  JournalRepository,
  OpenItemRepository,
  ReceivablesValuationRepository,
  VoucherRepository,
} from '../../../port.js';
import type { OpenItem } from '../../../records/open-item.js';
import { Voucher } from '../../../records/voucher.js';
import { AccountNumber } from '../../../substrate/account-number.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';
import type { Currency } from '../../../substrate/currency.js';
import { InvalidValue } from '../../../substrate/errors.js';
import type { IdGenerator } from '../../../substrate/id-generator.js';
import { Money } from '../../../substrate/money.js';
import { Uuid } from '../../../substrate/uuid.js';
import { ReceivablesValuation, type AllowanceRow, type ValuedReceivable } from './receivables-valuation.js';

/** Per cent, 0 to 100, as plain digits: `1e1` and `+5` are numbers to one language and not to the other. */
const RATE = /^\d{1,3}(\.\d{1,6})?$/;

interface Accounts {
  specificAllowance: string;
  generalAllowance: string;
  expense: string;
  income: string;
}

interface Assessment {
  rate: string;
  reason: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function decimal(money: Money): Big {
  return new Big(money.amountAsString());
}

/**
 * Receivables carried at what is expected to come in (F-CORE-059).
 *
 * **Two allowances, and a receivable is in one of them.** The caller assesses single receivables and says
 * which share will be lost and why. All others get the general rate. One assessed at 0 per cent was looked
 * at and found sound, and the general rate does not apply to it either.
 *
 * **On the net amount.** Output tax on an unpaid invoice is not lost with it; it is taken back when the
 * receivable is written off. The tax share comes from the entry the receivable arose from. One that came
 * in with the opening balances says nothing about tax and counts in full.
 *
 * **The receivables themselves are not touched.** They stay open in full, because that is what is owed. The
 * allowance is on accounts of its own, and only its difference to what they carry is booked. So a
 * receivable that has been paid or written off gives its allowance back with the next valuation.
 *
 * Which accounts is the pack's `receivables` module.
 */
export class ReceivablesService {
  private ruleModule: Record<string, unknown> = {};

  constructor(
    private readonly baseCurrency: Currency,
    private readonly accounts: AccountRepository,
    private readonly journal: JournalRepository,
    private readonly openItems: OpenItemRepository,
    private readonly vouchers: VoucherRepository,
    private readonly valuations: ReceivablesValuationRepository,
    private readonly calendar: FiscalCalendar,
    private readonly ledger: Ledger,
    private readonly ids: IdGenerator,
    private readonly audit: AuditWriter,
  ) {}

  setRuleModule(ruleModule: Record<string, unknown>): void {
    this.ruleModule = ruleModule;
  }

  /** Value the receivables open on a day and book the change (`valuateReceivables`). */
  valuate(input: Record<string, unknown>): Record<string, unknown> {
    const accounts = this.packAccounts();
    const date = CalendarDate.of(typeof input.valuationDate === 'string' ? input.valuationDate : '');
    const generalRate = this.requireRate(input.generalRate, 'generalRate');
    const assessments = this.parseAssessments(input.items, date);

    const items: ValuedReceivable[] = [];
    let generalBase = Money.zero(this.baseCurrency);
    let specificTotal = Money.zero(this.baseCurrency);
    for (const item of this.openItems.all()) {
      if (item.kind !== 'receivable' || item.openedAt.isAfter(date) || item.remainingAt(date).isZero()) continue;

      const remaining = item.remainingAt(date);
      const net = this.netOf(item, remaining);
      const assessment = assessments.get(item.id.value) ?? null;
      const allowance = assessment === null ? null : this.share(net, assessment.rate);
      if (allowance === null) generalBase = generalBase.add(net);
      else specificTotal = specificTotal.add(allowance);

      items.push({
        openItemId: item.id.value,
        remaining: remaining.amountAsString(),
        net: net.amountAsString(),
        rate: assessment?.rate ?? null,
        allowance: allowance?.amountAsString() ?? null,
        reason: assessment?.reason ?? null,
      });
    }

    // More credits than receivables is a debt, and a debt has no allowance.
    const generalTotal = generalBase.isPositive() ? this.share(generalBase, generalRate) : Money.zero(this.baseCurrency);
    const carried = this.carried(accounts, date);
    const specific = this.allowanceRow(accounts.specificAllowance, carried.specific, specificTotal);
    const general = this.allowanceRow(accounts.generalAllowance, carried.general, generalTotal);

    const lines = [...this.linesFor(specific, accounts), ...this.linesFor(general, accounts)];
    const version = 1 + Math.max(0, ...this.valuations.all().filter((v) => v.valuationDate.equals(date)).map((v) => v.version));
    const entryId = lines.length === 0 ? null : this.post(date, version, lines);

    const change = Money.of(specific.change, this.baseCurrency).add(Money.of(general.change, this.baseCurrency));
    const valuation = new ReceivablesValuation(
      this.ids.next(),
      date,
      version,
      items,
      generalRate,
      generalBase,
      specific,
      general,
      change,
      entryId,
    );
    this.valuations.add(valuation);

    this.audit.record(this.audit.actorOf(input), 'receivablesValuation', valuation.id, 'valued', {
      valuationDate: { from: null, to: date.iso },
      specificAllowance: { from: specific.opening, to: specific.closing },
      generalAllowance: { from: general.opening, to: general.closing },
      generalRate: { from: null, to: generalRate },
    });

    return this.report(valuation);
  }

  /** What was valued, and how each figure came about (`receivablesValuation`). */
  valuationReport(params: Record<string, unknown>): Record<string, unknown> {
    const fiscalYear = typeof params.fiscalYear === 'number' ? params.fiscalYear : null;

    return {
      valuations: this.valuations
        .all()
        .filter((valuation) => fiscalYear === null || this.calendar.yearOf(valuation.valuationDate) === fiscalYear)
        .map((valuation) => this.report(valuation)),
    };
  }

  private report(valuation: ReceivablesValuation): Record<string, unknown> {
    const allowance = Money.of(valuation.specific.closing, this.baseCurrency).add(
      Money.of(valuation.general.closing, this.baseCurrency),
    );

    return {
      valuationId: valuation.id.value,
      valuationDate: valuation.valuationDate.iso,
      version: valuation.version,
      items: valuation.items,
      generalRate: valuation.generalRate,
      generalBase: valuation.generalBase.amountAsString(),
      specific: valuation.specific,
      general: valuation.general,
      allowanceTotal: allowance.amountAsString(),
      change: valuation.change.amountAsString(),
      entryId: valuation.entryId?.value ?? null,
    };
  }

  private parseAssessments(raw: unknown, date: CalendarDate): Map<string, Assessment> {
    const assessments = new Map<string, Assessment>();
    for (const [index, item] of (Array.isArray(raw) ? raw : []).entries()) {
      const fields = isRecord(item) ? item : {};
      const id = typeof fields.openItemId === 'string' ? fields.openItemId : '';
      const openItem = this.openItem(id);
      if (openItem === null) {
        throw new DomainError('E_OPENITEM_UNKNOWN', `open item ${id} does not exist`, { openItemId: id });
      }
      if (openItem.kind !== 'receivable' || openItem.openedAt.isAfter(date) || openItem.remainingAt(date).isZero()) {
        throw new DomainError('E_INPUT_INVALID', `valuateReceivables: ${id} is not a receivable open on ${date.iso}`, {
          openItemId: id,
          valuationDate: date.iso,
        });
      }
      if (assessments.has(openItem.id.value)) {
        throw new DomainError('E_INPUT_INVALID', `valuateReceivables: ${id} is given twice`, { openItemId: id });
      }
      const reason = typeof fields.reason === 'string' ? fields.reason.trim() : '';
      if (reason === '') {
        throw new DomainError('E_INPUT_INVALID', `valuateReceivables: items[${index}] requires "reason"`, {
          field: `items[${index}].reason`,
        });
      }
      assessments.set(openItem.id.value, { rate: this.requireRate(fields.rate, `items[${index}].rate`), reason });
    }

    return assessments;
  }

  private openItem(id: string): OpenItem | null {
    try {
      return this.openItems.byId(Uuid.fromString(id));
    } catch (error) {
      if (!(error instanceof InvalidValue)) throw error;
      return null;
    }
  }

  private requireRate(raw: unknown, field: string): string {
    if (typeof raw !== 'string' || !RATE.test(raw) || new Big(raw).gt(100)) {
      throw new DomainError('E_INPUT_INVALID', `valuateReceivables: ${field} must be a percentage from "0" to "100"`, {
        field,
        value: rejectedValue(raw),
      });
    }

    return raw;
  }

  private share(amount: Money, rate: string): Money {
    return Money.fromCalculation(decimal(amount).times(rate).div(100), this.baseCurrency);
  }

  /** What is left of the receivable without the tax its entry contained. */
  private netOf(item: OpenItem, remaining: Money): Money {
    let tax = Money.zero(this.baseCurrency);
    let net = Money.zero(this.baseCurrency);
    for (const line of this.journal.byId(item.originEntryId)?.lines() ?? []) {
      if (this.accounts.byId(line.accountId)?.subtype === 'tax_out') {
        tax = line.side === 'credit' ? tax.add(line.money) : tax.subtract(line.money);
      } else if (line.side === 'credit') {
        net = net.add(line.money);
      }
    }
    const gross = net.add(tax);

    return tax.isZero() || gross.isZero()
      ? remaining
      : Money.fromCalculation(decimal(remaining).times(decimal(net)).div(decimal(gross)), this.baseCurrency);
  }

  /** What the allowance accounts carry at the end of the day. Never stored. */
  private carried(accounts: Accounts, date: CalendarDate): { specific: Money; general: Money } {
    const zero = Money.zero(this.baseCurrency);
    const balances = new Map<string, Money>([
      [accounts.specificAllowance, zero],
      [accounts.generalAllowance, zero],
    ]);
    const numbers = new Map<string, string>();
    for (const number of balances.keys()) {
      const account = this.accounts.byNumber(AccountNumber.of(number));
      if (account !== null) numbers.set(account.id.value, number);
    }

    for (const entry of this.journal.all()) {
      if (entry.entryDate.isAfter(date)) continue;
      for (const line of entry.lines()) {
        const number = numbers.get(line.accountId.value);
        if (number === undefined) continue;
        const balance = balances.get(number) ?? zero;
        balances.set(number, line.side === 'credit' ? balance.add(line.money) : balance.subtract(line.money));
      }
    }

    return {
      specific: balances.get(accounts.specificAllowance) ?? zero,
      general: balances.get(accounts.generalAllowance) ?? zero,
    };
  }

  private allowanceRow(account: string, opening: Money, closing: Money): AllowanceRow {
    return {
      account,
      opening: opening.amountAsString(),
      closing: closing.amountAsString(),
      change: closing.subtract(opening).amountAsString(),
    };
  }

  private linesFor(row: AllowanceRow, accounts: Accounts): Array<Record<string, unknown>> {
    const change = Money.of(row.change, this.baseCurrency);
    if (change.isZero()) return [];
    const money = change.abs().toJSON();

    return change.isPositive()
      ? [
          { account: accounts.expense, side: 'debit', money },
          { account: row.account, side: 'credit', money },
        ]
      : [
          { account: row.account, side: 'debit', money },
          { account: accounts.income, side: 'credit', money },
        ];
  }

  private post(date: CalendarDate, version: number, lines: Array<Record<string, unknown>>): Uuid {
    const voucher = new Voucher({
      id: this.ids.next(),
      voucherNumber: `REC-${date.iso.replaceAll('-', '')}-${version}`,
      voucherDate: date,
      kind: 'internal',
    });
    this.vouchers.add(voucher);

    const entry = this.ledger.post({
      entryDate: date.iso,
      voucherId: voucher.id.value,
      text: `Valuation of receivables ${date.iso}`,
      lines,
    }).entry;
    // Final at once, like every entry a run makes: corrected by valuing again, not by hand.
    this.ledger.finalize({ entryId: entry.id.value });

    return entry.id;
  }

  private packAccounts(): Accounts {
    const module = isRecord(this.ruleModule.receivables) ? this.ruleModule.receivables : {};
    const account = (key: string): string => (typeof module[key] === 'string' ? module[key] : '');
    const accounts = {
      specificAllowance: account('specificAllowanceAccount'),
      generalAllowance: account('generalAllowanceAccount'),
      expense: account('expenseAccount'),
      income: account('incomeAccount'),
    };
    if (Object.values(accounts).includes('') || accounts.specificAllowance === accounts.generalAllowance) {
      throw new DomainError('E_PACK_INCOHERENT', 'the pack does not say how an allowance on receivables is booked', {
        field: 'receivables',
      });
    }

    return accounts;
  }
}
