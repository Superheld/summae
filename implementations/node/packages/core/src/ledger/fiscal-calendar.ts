import type { FiscalYearRepository } from '../port.js';
import { CalendarDate } from '../substrate/calendar-date.js';

/**
 * Which fiscal year a date belongs to, also for years that are not set up (IMPL-082).
 *
 * Plans reach further than the fiscal years somebody has created. Taking the calendar year for the rest
 * is right only where the two are the same: with a year from July to June, the months July to December
 * after the last one set up have that year's number, so they were taken for part of it.
 *
 * A year has the number of the calendar year it ends in. Those that are not set up are taken to end in
 * the same month as the nearest one that is.
 */
export class FiscalCalendar {
  constructor(private readonly years: FiscalYearRepository) {}

  yearOf(date: CalendarDate): number {
    const known = this.years.forDate(date);
    if (known !== null) return known.year;

    const last = this.years.all().at(-1);
    return date.month() <= this.lastMonth(last?.end.isBefore(date) === true) ? date.year() : date.year() + 1;
  }

  startOf(year: number): CalendarDate {
    return this.years.byYear(year)?.start ?? this.endOf(year - 1).firstDayOfNextMonth();
  }

  endOf(year: number): CalendarDate {
    const known = this.years.byYear(year);
    if (known !== null) return known.end;

    const last = this.years.all().at(-1);
    const month = this.lastMonth(last !== undefined && last.year < year);
    return CalendarDate.of(`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`).lastDayOfMonth();
  }

  /** The month fiscal years end in, after the last one set up or before the first. */
  private lastMonth(afterTheLast: boolean): number {
    const years = this.years.all();
    if (afterTheLast) return years.at(-1)?.end.month() ?? 12;

    // A first year that starts in January follows a calendar year, even if it is a short one.
    const [first] = years;
    return first === undefined || first.start.month() === 1 ? 12 : first.end.month();
  }
}
