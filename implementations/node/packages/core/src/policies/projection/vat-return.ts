import Big from 'big.js';
import type {
  AccountRepository,
  JournalRepository,
  OpenItemRepository,
  VoucherRepository,
} from '../../port.js';
import { AccountNumber } from '../../substrate/account-number.js';
import { mechanismFor } from '../expansion/tax/tax-mechanisms.js';
import { CalendarDate } from '../../substrate/calendar-date.js';
import type { Currency } from '../../substrate/currency.js';
import { Money } from '../../substrate/money.js';
import type { EntryLine } from '../../substrate/entry-line.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';
import type { TaxCodeRegistry } from '../expansion/tax/tax-code-registry.js';
import type { TaxProfile } from '../expansion/tax/tax-profile.js';
import { CashEffect } from './cash-effect.js';
import { integerOr } from './parameters.js';
import { TaxDates } from './tax-dates.js';
import { DomainError, rejectedValue } from '../../domain-error.js';
import { compareStrings } from '../../substrate/string-order.js';

/**
 * Does a date fall in the requested filing period?
 *
 * Three windows, and which one applies is the caller's to say: a month, a quarter, or — when neither
 * is given — the whole year. The month matters more than it looks: for a business above the threshold
 * the monthly period is not a convenience but the prescribed one, and the only alternative an app had
 * was to call twice cumulatively and subtract. That difference is not the period's figure once
 * cash-basis taxation or a reversal is involved, which is why it had to become a window here rather
 * than arithmetic there.
 */
/** Was the parameter given at all? `0` is a sentinel here, so absence and zero must not collapse. */
function present(value: unknown): boolean {
  return value !== undefined && value !== null;
}

function inPeriod(date: CalendarDate, year: number, quarter: number, month: number): boolean {
  if (date.year() !== year) return false;
  if (month !== 0) return date.month() === month;
  return quarter === 0 || Math.floor((date.month() - 1) / 3) + 1 === quarter;
}


interface KeyAmount {
  base: Money;
  tax: Money;
}
interface Share {
  key: string;
  base: Money;
  tax: Money;
  settledAt: CalendarDate;
  /** The date that decides the tax period; differs from `settledAt` for a reversal into the original's. */
  paidAt: CalendarDate;
}

/**
 * VAT return reporting keys via taxTags (SF-09). Either the supply date or the payment (OP
 * settlements, proportional half-up, final remainder exact); see `followsMoney`. Tax bases
 * per reporting key rounded down to full euros, tax to the cent (api.md v0.3).
 */
export class VatReturnProjection {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly journal: JournalRepository,
    private readonly openItems: OpenItemRepository,
    private readonly vouchers: VoucherRepository,
    private readonly accounts: AccountRepository,
    private readonly registry: TaxCodeRegistry,
    private readonly profile: TaxProfile,
  ) {}

  compute(params: Record<string, unknown>): Record<string, unknown> {
    const year = integerOr(params.year, 0);
    const quarter = integerOr(params.quarter, 0);
    const month = integerOr(params.month, 0);

    // Both would describe two different windows, and picking one silently is how a return gets filed
    // for the wrong period. Absent is still "the whole year".
    if (quarter !== 0 && month !== 0) {
      throw new DomainError('E_INPUT_INVALID', 'vatReturn: give either "quarter" or "month", not both', {
        quarter,
        month,
      });
    }

    // Range-checked on PRESENCE, not on the resolved value (IMPL-059). `0` is the sentinel for
    // "no month given", so an explicit `month: 0` used to mean the whole year — a caller asking for
    // a period that does not exist got an authoritative-looking return for a different one. And
    // `quarter` had no range check at all beside this one, so `quarter: 9` matched no entry and
    // came back as a filing with 0.00 in every box: the plausible zero this contract exists to stop.
    if (present(params.month) && (month < 1 || month > 12)) {
      throw new DomainError('E_INPUT_INVALID', 'vatReturn: "month" must be between 1 and 12', {
        month: rejectedValue(params.month),
      });
    }

    if (present(params.quarter) && (quarter < 1 || quarter > 4)) {
      throw new DomainError('E_INPUT_INVALID', 'vatReturn: "quarter" must be between 1 and 4', {
        quarter: rejectedValue(params.quarter),
      });
    }
    const asOf = typeof params.asOf === 'string' ? CalendarDate.of(params.asOf) : null;

    const zero = Money.zero(this.baseCurrency);
    const keys = new Map<string, KeyAmount>();
    const directions = this.registryDirections();
    const taxDates = new TaxDates(this.journal, this.vouchers);

    const add = (key: string, base: Money, tax: Money): void => {
      const current = keys.get(key) ?? { base: zero, tax: zero };
      keys.set(key, { base: current.base.add(base), tax: current.tax.add(tax) });
    };

    for (const share of this.paidShares(directions, taxDates, asOf)) {
      if (asOf !== null && share.settledAt.isAfter(asOf)) continue;
      if (inPeriod(share.paidAt, year, quarter, month)) add(share.key, share.base, share.tax);
    }
    for (const entry of this.journal.all()) {
      if (!inPeriod(taxDates.of(entry), year, quarter, month)) continue;
      if (asOf !== null && entry.entryDate.isAfter(asOf)) continue;
      const onVoucher = (line: EntryLine): boolean => !this.followsMoney(entry, line);
      for (const [key, contribution] of this.entryContributions(entry, directions, onVoucher)) {
        add(key, contribution.base, contribution.tax);
      }
    }

    const sortedKeys = [...keys.keys()].sort(compareStrings);
    const result: Record<string, { base: string; tax: string }> = {};
    let payload = zero;

    for (const key of sortedKeys) {
      const amounts = keys.get(key)!;
      // Official VAT-return convention: round base down to full euros.
      const flooredBase = Money.fromCalculation(
        new Big(amounts.base.amountAsString()).round(0, Big.roundDown),
        this.baseCurrency,
      );
      result[key] = { base: flooredBase.amountAsString(), tax: amounts.tax.amountAsString() };
      const direction = directions.get(key) ?? 'output';
      payload = direction === 'input' ? payload.subtract(amounts.tax) : payload.add(amounts.tax);
    }

    return {
      keys: result,
      payload: payload.toJSON(),
      gapWarnings: [
        ...this.gapWarnings(year, quarter, month, asOf),
        ...this.signMismatchWarnings(sortedKeys, keys),
      ],
    };
  }

  /**
   * Postings that touch a tax account without a tax code (F-TAX-013).
   *
   * The return is built from tax-*coded* postings — `line.taxTag` is what carries the reporting key
   * and the base. That is a defensible design and it is silent: posting expense / input tax / bank
   * by hand balances, satisfies every invariant, and shows correct figures on the accounts and in
   * the trial balance. Only `vatReturn` reports zero, because nothing told it which key the amount
   * belongs to. The books look right everywhere except the one place that decides what is filed,
   * and an application's seed script fell into it on the first attempt.
   *
   * So the warning lives here, at the figures, rather than in a projection of its own that whoever
   * files the return may not open. It is **not** a refusal: correction postings legitimately touch
   * these accounts, and a library that blocked them would be wrong more often than the caller.
   *
   * Which accounts count is the pack's answer, not this code's: `tax_in` and `tax_out` are subtypes
   * the chart assigns, so a jurisdiction without input-tax deduction simply has no `tax_in` account
   * and produces no such warning.
   *
   * The window is the posting's tax date in both taxation methods. An untagged line has nothing to
   * attach it to a settlement, so the cash-basis question "when did the money move" has no answer
   * for it — which is part of what makes it worth reporting.
   */
  private gapWarnings(
    year: number,
    quarter: number,
    month: number,
    asOf: CalendarDate | null,
  ): Array<Record<string, unknown>> {
    const warnings: Array<Record<string, unknown>> = [];
    const taxDates = new TaxDates(this.journal, this.vouchers);

    for (const entry of this.journal.all()) {
      if (!inPeriod(taxDates.of(entry), year, quarter, month)) continue;
      if (asOf !== null && entry.entryDate.isAfter(asOf)) continue;

      for (const line of entry.lines()) {
        if (line.taxTag !== null) continue;
        const account = this.accounts.byId(line.accountId);
        const subtype = account?.subtype ?? null;
        if (subtype !== 'tax_in' && subtype !== 'tax_out') continue;

        warnings.push({
          reason: 'tax_account_without_tax_code',
          sequenceNumber: entry.sequenceNumber,
          entryDate: entry.entryDate.iso,
          account: account?.number.value ?? null,
          side: line.side,
          money: line.money.toJSON(),
        });
      }
    }

    // Journal order, then account: the order the postings happened in is the order somebody
    // checking them will work through.
    warnings.sort((a, b) => {
      const bySeq = (a.sequenceNumber as number) - (b.sequenceNumber as number);
      if (bySeq !== 0) return bySeq;
      const left = String(a.account ?? '');
      const right = String(b.account ?? '');
      return compareStrings(left, right);
    });
    return warnings;
  }

  /**
   * A reporting key whose base and tax point in opposite directions (F-TAX-013, second predicate).
   *
   * **What it catches, and why nothing else could.** An output tax code handed an input direction
   * is accepted by every layer below: it balances, it has a voucher, the account and the trial
   * balance read correctly, and the payload comes out to the same figure as the right code would
   * have produced. Only the COMPOSITION is nonsense — the tax lands in the key for taxable
   * turnover as a NEGATIVE amount on a POSITIVE base, which is a value a real filing cannot carry,
   * and the key where the input tax belongs stays empty. Reported from an application whose
   * language model proposed `USt19` for a fuel receipt and whose books took it (app finding F-33).
   *
   * **Why a warning rather than a refusal.** A refusal would have to know which codes are input
   * codes, and the obvious derivation is wrong: `RC13b`, `IGE19` and `IGE7` all book to a `tax_out`
   * account and all belong on an INPUT entry, because reverse charge is exactly the case where the
   * recipient owes the tax. So "output account ⇒ output direction" would refuse the three codes
   * that make the rule interesting, and a refusal that is wrong about legitimate bookkeeping is
   * worse than the silence it replaces. The decision is recorded in
   * `docs/proposals/open-decisions.md` rather than guessed at here.
   *
   * The predicate itself is jurisdiction-free and needs no pack data: a base and the tax on it move
   * together. A credit note takes both negative, a correction moves both — opposite signs are not a
   * case, they are an artefact.
   */
  private signMismatchWarnings(
    sortedKeys: string[],
    keys: Map<string, { base: Money; tax: Money }>,
  ): Array<Record<string, unknown>> {
    const warnings: Array<Record<string, unknown>> = [];

    for (const key of sortedKeys) {
      const amounts = keys.get(key)!;
      const opposed =
        (amounts.base.isPositive() && amounts.tax.isNegative()) ||
        (amounts.base.isNegative() && amounts.tax.isPositive());
      if (!opposed) continue;

      warnings.push({
        reason: 'reporting_key_sign_mismatch',
        reportingKey: key,
        base: amounts.base.toJSON(),
        tax: amounts.tax.toJSON(),
      });
    }

    return warnings;
  }

  private registryDirections(): Map<string, string> {
    const directions = new Map<string, string>();
    for (const version of this.registry.allVersions()) {
      if (version.reportingKey !== null) {
        directions.set(version.reportingKey, this.accountDirection(version.taxAccount));
      }
      if (version.inputReportingKey !== null) {
        directions.set(version.inputReportingKey, 'input');
      }
      if (version.baseReportingKey !== null) {
        directions.set(
          version.baseReportingKey,
          mechanismFor(version.mechanism).vatReturnDirection ?? this.accountDirection(version.taxAccount),
        );
      }
    }
    return directions;
  }

  private accountDirection(accountNumber: string): string {
    if (accountNumber === '') return 'output';
    const account = this.accounts.byNumber(AccountNumber.of(accountNumber));
    return account?.subtype === 'tax_in' ? 'input' : 'output';
  }

  /**
   * Does the tax on this line wait for the payment? The tenant's taxation method decides that for its
   * own turnover; for everything else the code does (`taxPoint`, IMPL-075).
   */
  private followsMoney(entry: JournalEntry, line: EntryLine): boolean {
    // A reversal may carry its own voucher; whose supply it was, and when, stands on the original's.
    let supply = entry;
    while (supply.reverses !== null) {
      const original = this.journal.byId(supply.reverses);
      if (original === null) break;
      supply = original;
    }
    const voucher = this.vouchers.byId(supply.voucherId);

    const { code, appliedVersion } = line.taxTag ?? {};
    const taxPoint =
      typeof code === 'string' && typeof appliedVersion === 'string'
        ? this.registry.taxPointOf(code, appliedVersion, voucher?.voucherDate ?? supply.entryDate)
        : 'taxationMethod';
    if (taxPoint === 'taxationMethod') return this.profile.isCashBasis();
    return taxPoint === 'supplier' && voucher?.supplierTaxationMethod === 'cash';
  }

  private entryContributions(
    entry: JournalEntry,
    directions: Map<string, string>,
    selects: (line: EntryLine) => boolean,
  ): Map<string, KeyAmount> {
    const zero = Money.zero(this.baseCurrency);
    interface Collected {
      baseFromTax: Money;
      hasTaxBase: boolean;
      baseFallback: Money;
      tax: Money;
    }
    const collected = new Map<string, Collected>();

    for (const line of entry.lines()) {
      const tag = line.taxTag;
      if (tag === null || !selects(line)) continue;
      const rawKey = tag.reportingKey;
      if (typeof rawKey !== 'string' && typeof rawKey !== 'number') continue;
      const key = String(rawKey);

      const account = this.accounts.byId(line.accountId);
      const subtype = account?.subtype ?? null;
      const entryFor = collected.get(key) ?? {
        baseFromTax: zero,
        hasTaxBase: false,
        baseFallback: zero,
        tax: zero,
      };

      if (subtype === 'tax_out' || subtype === 'tax_in') {
        const positiveSide = subtype === 'tax_out' ? 'credit' : 'debit';
        const signed = line.side === positiveSide ? line.money : line.money.negate();
        entryFor.tax = entryFor.tax.add(signed);

        let baseMoney = this.tagBaseMoney(tag);
        if (baseMoney !== null) {
          if (line.money.isNegative()) baseMoney = baseMoney.negate();
          entryFor.baseFromTax = entryFor.baseFromTax.add(baseMoney);
          entryFor.hasTaxBase = true;
        }
      } else {
        const direction = directions.get(key) ?? 'output';
        const positiveSide = direction === 'input' ? 'debit' : 'credit';
        const signed = line.side === positiveSide ? line.money : line.money.negate();
        entryFor.baseFallback = entryFor.baseFallback.add(signed);
      }
      collected.set(key, entryFor);
    }

    const contributions = new Map<string, KeyAmount>();
    for (const [key, parts] of collected) {
      const base = parts.hasTaxBase ? parts.baseFromTax : parts.baseFallback;
      if (base.isZero() && parts.tax.isZero()) continue;
      contributions.set(key, { base, tax: parts.tax });
    }
    return contributions;
  }

  private tagBaseMoney(tag: Record<string, unknown>): Money | null {
    const baseMoney = tag.baseMoney;
    const amount =
      baseMoney !== null && typeof baseMoney === 'object' && typeof (baseMoney as Record<string, unknown>).amount === 'string'
        ? ((baseMoney as Record<string, unknown>).amount as string)
        : null;
    return amount === null ? null : Money.of(amount, this.baseCurrency);
  }

  /**
   * Every contribution, cut into the parts that were paid (`CashEffect`): what an entry moved in money
   * itself, at its posting, and what its open items carry, at each of their settlements. The reversal
   * of an unpaid invoice therefore declares nothing (IMPL-005), and neither does the cancellation of
   * its item (IMPL-008).
   */
  private paidShares(directions: Map<string, string>, taxDates: TaxDates, asOf: CalendarDate | null): Share[] {
    const cashEffect = new CashEffect(this.baseCurrency, this.accounts, this.journal, this.openItems);
    const shares: Share[] = [];
    const push = (share: Share): void => {
      if (!share.base.isZero() || !share.tax.isZero()) shares.push(share);
    };

    for (const entry of this.journal.all()) {
      if (asOf !== null && entry.entryDate.isAfter(asOf)) continue;
      const items = this.openItems.byOriginEntry(entry.id);
      const onPayment = (line: EntryLine): boolean => this.followsMoney(entry, line);
      for (const [key, contribution] of this.entryContributions(entry, directions, onPayment)) {
        const base = cashEffect.split(entry, contribution.base);
        const tax = cashEffect.split(entry, contribution.tax);
        push({ key, base: base[0]!, tax: tax[0]!, settledAt: entry.entryDate, paidAt: taxDates.ofPayment(entry) });

        items.forEach((item, index) => {
          const bases = cashEffect.perSettlement(item, base[index + 1]!);
          const taxes = cashEffect.perSettlement(item, tax[index + 1]!);
          item.settlements().forEach((settlement, position) => {
            const by = this.journal.byId(settlement.entryId);
            push({
              key,
              base: bases[position]!,
              tax: taxes[position]!,
              settledAt: settlement.settledAt,
              // A payment taken back belongs where the reversal says it does.
              paidAt: settlement.cause === 'payment_reversed' && by !== null ? taxDates.ofPayment(by) : settlement.settledAt,
            });
          });
        });
      }
    }
    return shares;
  }
}
