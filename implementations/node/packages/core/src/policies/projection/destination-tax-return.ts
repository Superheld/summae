import type { JournalRepository, VoucherRepository } from '../../port.js';
import { DomainError } from '../../domain-error.js';
import type { Currency } from '../../substrate/currency.js';
import { Money } from '../../substrate/money.js';
import { compareStrings } from '../../substrate/string-order.js';
import { TaxDates } from './tax-dates.js';
import { TaxPeriod } from './tax-period.js';
import { integerOr } from './parameters.js';

interface Row {
  code: string;
  country: string;
  rate: string;
  base: Money;
  tax: Money;
}
interface Correction {
  year: number;
  quarter: number;
  country: string;
  tax: Money;
}

/**
 * What a quarter owes to other jurisdictions (F-TAX-015), from the postings of the codes that tax a
 * supply at its destination: base and tax per code, country and rate.
 *
 * It follows the supply, never the payment: this tax is not the tenant's own, so the method the tenant
 * is taxed by at home does not reach it.
 *
 * A supply counts in its own quarter, also when it was posted later. What takes a supply back, a
 * reversal or a reduction, may come when that quarter is filed. Posted in a later quarter, it is a
 * correction there, with the quarter it corrects, and leaves the figures of that one as they were.
 */
export class DestinationTaxReturnProjection {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly journal: JournalRepository,
    private readonly vouchers: VoucherRepository,
  ) {}

  compute(params: Record<string, unknown>): Record<string, unknown> {
    if (params.quarter === undefined || params.quarter === null) {
      throw new DomainError('E_INPUT_INVALID', 'destinationTaxReturn requires the parameter "quarter"');
    }
    const period = TaxPeriod.fromParams(params, 'destinationTaxReturn');
    const zero = Money.zero(this.baseCurrency);
    const rows = new Map<string, Row>();
    const corrections = new Map<string, Correction>();
    const taxDates = new TaxDates(this.journal, this.vouchers);

    for (const entry of this.journal.all()) {
      const lines = entry.lines().filter((line) => line.taxTag?.destination !== undefined);
      if (lines.length === 0) continue;

      const supplied = taxDates.ofSupply(entry);
      const later = entry.entryDate.year() * 4 + TaxPeriod.quarterOf(entry.entryDate) > supplied.year() * 4 + TaxPeriod.quarterOf(supplied);

      for (const line of lines) {
        const tag = line.taxTag!;
        const { country, rate } = tag.destination as { country: string; rate: string };
        const amount = line.side === 'credit' ? line.money : line.money.negate();
        // The base carries the reporting key of the return at home, the tax belongs to none there.
        const isBase = tag.reportingKey !== undefined;

        if (later && (entry.reverses !== null || amount.isNegative())) {
          if (isBase || !period.includes(entry.entryDate)) continue;
          const [year, quarter] = [supplied.year(), TaxPeriod.quarterOf(supplied)];
          const key = `${String(year).padStart(4, '0')}/${quarter}/${country}`;
          const correction = corrections.get(key) ?? { year, quarter, country, tax: zero };
          corrections.set(key, { ...correction, tax: correction.tax.add(amount) });
          continue;
        }

        if (!period.includes(supplied)) continue;
        const code = String(tag.code);
        const key = `${country}/${rate.padStart(5, '0')}/${code}`;
        const row = rows.get(key) ?? { code, country, rate, base: zero, tax: zero };
        rows.set(key, isBase ? { ...row, base: row.base.add(amount) } : { ...row, tax: row.tax.add(amount) });
      }
    }

    const sorted = <T>(map: Map<string, T>): T[] => [...map.keys()].sort(compareStrings).map((key) => map.get(key)!);
    const reported = sorted(rows).filter((row) => !row.base.isZero() || !row.tax.isZero());
    const corrected = sorted(corrections).filter((row) => !row.tax.isZero());
    const payable = [...reported, ...corrected].reduce((sum, row) => sum.add(row.tax), zero);

    return {
      year: integerOr(params.year, 0),
      quarter: integerOr(params.quarter, 0),
      rows: reported.map((row) => ({ ...row, base: row.base.amountAsString(), tax: row.tax.amountAsString() })),
      corrections: corrected.map((row) => ({ ...row, tax: row.tax.amountAsString() })),
      payable: payable.toJSON(),
    };
  }
}
