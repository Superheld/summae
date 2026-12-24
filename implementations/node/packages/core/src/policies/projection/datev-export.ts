import { DomainError, rejectedValue } from '../../domain-error.js';
import type {
  AccountRepository,
  JournalRepository,
  PartnerRepository,
  VoucherRepository,
} from '../../port.js';
import type { EntryLine } from '../../substrate/entry-line.js';
import type { Money } from '../../substrate/money.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';
import type { TaxCodeRegistry } from '../expansion/tax/tax-code-registry.js';
import { integerOr, integerOrNull } from './parameters.js';

const TAX_SUBTYPES = new Set(['tax_in', 'tax_out']);
const DATEV_KINDS: ReadonlySet<string> = new Set(['entries', 'accounts', 'partners']);

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}
function tagCode(line: EntryLine): string | null {
  const code = line.taxTag?.code;
  return typeof code === 'string' ? code : null;
}

interface Posting {
  index: number;
  account: string;
  amount: Money;
  /** Carries a tax tag of its own, as opposed to being the tax. */
  tagged: boolean;
  buKey: string | null;
}

/**
 * DATEV export (F-IO-005): posting batch, account labels, partner
 * master data. Tax lines arise on the DATEV side from the BU key (alias column of the tax-code
 * module) and are therefore folded into the base line where there is one.
 */
export class DatevExportProjection {
  constructor(
    private readonly journal: JournalRepository,
    private readonly accounts: AccountRepository,
    private readonly vouchers: VoucherRepository,
    private readonly partners: PartnerRepository,
    private readonly registry: TaxCodeRegistry,
  ) {}

  compute(params: Record<string, unknown>): Record<string, unknown> {
    // Every unknown kind fell through to the postings export but was echoed back under the
    // label the caller sent: asking for "accounts" and typing "account" produced a file that
    // announced itself as accounts and contained postings. Absent still means "entries".
    const rawKind = params.kind;
    let kind = 'entries';
    if (rawKind !== undefined && rawKind !== null) {
      if (typeof rawKind !== 'string' || !DATEV_KINDS.has(rawKind)) {
        throw new DomainError('E_INPUT_INVALID', 'datevExport: "kind" must be entries, accounts or partners', {
          kind: rejectedValue(rawKind),
        });
      }
      kind = rawKind;
    }
    const rows =
      kind === 'accounts' ? this.accountRows() : kind === 'partners' ? this.partnerRows() : this.entryRows(params);
    return { kind, rows, rowCount: rows.length };
  }

  private entryRows(params: Record<string, unknown>): Array<Record<string, unknown>> {
    const fiscalYear = integerOrNull(params.fiscalYear);
    const fromPeriod = integerOr(params.fromPeriod, 1);
    const throughPeriod = integerOr(params.throughPeriod, Number.MAX_SAFE_INTEGER);

    const entries = fiscalYear === null ? this.journal.all() : this.journal.forFiscalYear(fiscalYear);
    const rows: Array<Record<string, unknown>> = [];
    for (const entry of entries) {
      const period = entry.periodRef.period;
      if (period < fromPeriod || period > throughPeriod) continue;
      rows.push(...this.splitEntry(entry));
    }
    return rows;
  }

  /**
   * A batch row knows two accounts, one amount and one key. So an entry is taken apart in two steps:
   * the tax goes back into the line it belongs to wherever a key will recreate it, and what is left
   * is matched, debits against credits, in the order it was posted.
   *
   * **The rows of an entry move every account by exactly what the entry did** (IMPL-070). It used to
   * put the first line without a tag against each of the others whatever side they were on: an entry
   * with two debits and one credit reached the recipient with one of its expenses CREDITED.
   */
  private splitEntry(entry: JournalEntry): Array<Record<string, unknown>> {
    const voucher = this.vouchers.byId(entry.voucherId);
    // A reversal negates every amount and keeps the sides. The batch wants the original once more,
    // marked as Generalumkehr — unmarked it would double the turnover instead of clearing it.
    const generalReversal = entry.reverses !== null;
    const postings = this.foldTax(entry).map((p) => (generalReversal ? { ...p, amount: p.amount.negate() } : p));

    const debits = postings.filter((p) => p.amount.isPositive());
    const credits = postings.filter((p) => p.amount.isNegative()).map((p) => ({ ...p, amount: p.amount.negate() }));
    const rows: Array<Record<string, unknown>> = [];

    while (debits.length > 0 && credits.length > 0) {
      const debit = debits[0]!;
      const credit = credits[0]!;
      const amount = debit.amount.subtract(credit.amount).isPositive() ? credit.amount : debit.amount;
      // The key works on the contra account, so the line that carries one goes there.
      const debitIsContra = debit.tagged === credit.tagged ? debit.index > credit.index : debit.tagged;
      const [account, contra] = debitIsContra ? [credit, debit] : [debit, credit];
      rows.push({
        generalReversal,
        amount: amount.amountAsString(),
        debitCredit: debitIsContra ? 'H' : 'S',
        account: account.account,
        contraAccount: contra.account,
        buKey: contra.buKey,
        documentField1: voucher === null ? '' : voucher.voucherNumber,
        date: `${pad2(entry.entryDate.month())}${pad2(Number(entry.entryDate.iso.slice(8, 10)))}`,
        text: entry.text(),
        finalized: entry.isFinalized(),
      });
      debit.amount = debit.amount.subtract(amount);
      credit.amount = credit.amount.subtract(amount);
      if (debit.amount.isZero()) debits.shift();
      if (credit.amount.isZero()) credits.shift();
    }
    return rows;
  }

  /** The lines of an entry as signed movements (debit positive), tax folded in where a key exists. */
  private foldTax(entry: JournalEntry): Posting[] {
    const lines = entry.lines().map((line, index) => ({
      index,
      code: tagCode(line),
      isTax: line.taxTag !== null && TAX_SUBTYPES.has(this.accounts.byId(line.accountId)?.subtype ?? ''),
      account: line.account.value,
      amount: line.side === 'debit' ? line.money : line.money.negate(),
    }));
    const byLine = new Map(
      lines.map((line) => [line.index, { ...line, tagged: line.code !== null && !line.isTax, buKey: null as string | null }]),
    );

    let keyedSide: boolean | null = null;
    for (const code of new Set(lines.flatMap((line) => (line.code === null ? [] : [line.code])))) {
      const buKey = this.registry.datevBuFor(code);
      const base = lines.filter((line) => line.code === code && !line.isTax);
      const tax = lines.filter((line) => line.code === code && line.isTax);
      if (buKey === null || base.length === 0) continue;

      const onDebit = base[0]!.amount.isPositive();
      const owed = tax.reduce((sum, line) => sum.add(line.amount), base[0]!.amount.subtract(base[0]!.amount));
      // Without a key, or where the lines are not what the key would recreate, everything stays
      // visible: the recipient then sees the tax posted instead of a gross amount without any. The
      // same goes for a second key facing the first, because a row has room for one.
      const recreatable =
        base.every((line) => line.amount.isPositive() === onDebit) &&
        (owed.isZero() || owed.isPositive() === onDebit) &&
        (keyedSide === null || keyedSide === onDebit);
      if (!recreatable) continue;

      keyedSide = onDebit;
      const shares = owed.allocate(...base.map((line) => line.amount.abs().amountAsString()));
      base.forEach((line, position) => {
        const posting = byLine.get(line.index)!;
        posting.amount = line.amount.add(shares[position]!);
        posting.buKey = buKey;
      });
      for (const line of tax) byLine.delete(line.index);
    }

    return [...byLine.values()];
  }

  private accountRows(): Array<Record<string, unknown>> {
    return this.accounts.all().map((account) => ({
      number: account.number.value,
      name: account.name,
      type: account.type,
    }));
  }

  private partnerRows(): Array<Record<string, unknown>> {
    return this.partners.all().map((partner) => partner.toJSON());
  }
}
