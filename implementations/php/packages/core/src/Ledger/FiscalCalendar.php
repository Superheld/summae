<?php

declare(strict_types=1);

namespace Summae\Core\Ledger;

use Summae\Core\Port\FiscalYearRepository;
use Summae\Core\Substrate\CalendarDate;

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
final readonly class FiscalCalendar
{
    public function __construct(private FiscalYearRepository $years)
    {
    }

    public function yearOf(CalendarDate $date): int
    {
        $known = $this->years->forDate($date);
        if ($known !== null) {
            return $known->year;
        }

        $all = $this->years->all();
        $last = end($all);
        $afterTheLast = $last !== false && $last->end->isBefore($date);

        return $date->month() <= $this->lastMonth($afterTheLast) ? $date->year() : $date->year() + 1;
    }

    public function startOf(int $year): CalendarDate
    {
        return $this->years->byYear($year)->start ?? $this->endOf($year - 1)->firstDayOfNextMonth();
    }

    public function endOf(int $year): CalendarDate
    {
        $known = $this->years->byYear($year);
        if ($known !== null) {
            return $known->end;
        }

        $all = $this->years->all();
        $last = end($all);

        return CalendarDate::of(
            sprintf('%04d-%02d-01', $year, $this->lastMonth($last !== false && $last->year < $year)),
        )->lastDayOfMonth();
    }

    /** The month fiscal years end in, after the last one set up or before the first. */
    private function lastMonth(bool $afterTheLast): int
    {
        $years = $this->years->all();
        if ($years === []) {
            return 12;
        }
        if ($afterTheLast) {
            return $years[count($years) - 1]->end->month();
        }

        // A first year that starts in January follows a calendar year, even if it is a short one.
        return $years[0]->start->month() === 1 ? 12 : $years[0]->end->month();
    }
}
