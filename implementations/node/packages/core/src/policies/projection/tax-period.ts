import { DomainError, rejectedValue } from '../../domain-error.js';
import type { CalendarDate } from '../../substrate/calendar-date.js';
import { integerOr } from './parameters.js';

/**
 * The window a tax report is asked for: a month, a quarter, or, when neither is given, the year.
 *
 * One class for all of them, because a window that does not exist has to be refused by each: it
 * matches no entry, and a report with 0.00 in every box looks like one that may be filed (IMPL-059,
 * IMPL-088). The check asks whether the parameter was given, since `0` is what "not given" reads as.
 */
export class TaxPeriod {
  private constructor(
    readonly year: number,
    private readonly quarter: number,
    private readonly month: number,
  ) {}

  static fromParams(params: Record<string, unknown>, projection: string): TaxPeriod {
    const quarter = integerOr(params.quarter, 0);
    const month = integerOr(params.month, 0);
    if (quarter !== 0 && month !== 0) {
      // Two different windows, and picking one silently is how a return is filed for the wrong one.
      throw new DomainError('E_INPUT_INVALID', `${projection}: give either "quarter" or "month", not both`, {
        quarter,
        month,
      });
    }
    TaxPeriod.assertRange(params.month, month, 12, projection, 'month');
    TaxPeriod.assertRange(params.quarter, quarter, 4, projection, 'quarter');
    return new TaxPeriod(integerOr(params.year, 0), quarter, month);
  }

  static quarterOf(date: CalendarDate): number {
    return Math.floor((date.month() - 1) / 3) + 1;
  }

  includes(date: CalendarDate): boolean {
    if (date.year() !== this.year) return false;
    if (this.month !== 0) return date.month() === this.month;
    return this.quarter === 0 || TaxPeriod.quarterOf(date) === this.quarter;
  }

  private static assertRange(raw: unknown, value: number, last: number, projection: string, name: string): void {
    if (raw === undefined || raw === null || (value >= 1 && value <= last)) return;
    throw new DomainError('E_INPUT_INVALID', `${projection}: "${name}" must be between 1 and ${last}`, {
      [name]: rejectedValue(raw),
    });
  }
}
