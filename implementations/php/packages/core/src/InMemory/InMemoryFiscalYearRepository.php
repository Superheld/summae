<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Substrate\FiscalYear;
use Summae\Core\Port\FiscalYearRepository;
use Summae\Core\Substrate\CalendarDate;

final class InMemoryFiscalYearRepository implements FiscalYearRepository
{
    /** @var array<int, FiscalYear> */
    private array $byYear = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(FiscalYear $fiscalYear): void
    {
        $replaced = $this->byYear[$fiscalYear->year] ?? null;
        $this->byYear[$fiscalYear->year] = $fiscalYear;
        $this->work->note(function () use ($fiscalYear, $replaced): void {
            if ($replaced === null) {
                unset($this->byYear[$fiscalYear->year]);
            } else {
                $this->byYear[$fiscalYear->year] = $replaced;
            }
        });
    }

    public function save(FiscalYear $fiscalYear): void
    {
    }

    public function byYear(int $year): ?FiscalYear
    {
        return isset($this->byYear[$year]) ? $this->lend($this->byYear[$year]) : null;
    }

    public function forDate(CalendarDate $date): ?FiscalYear
    {
        foreach ($this->byYear as $fiscalYear) {
            if ($fiscalYear->contains($date)) {
                return $this->lend($fiscalYear);
            }
        }

        return null;
    }

    public function all(): array
    {
        $years = array_values($this->byYear);
        usort($years, static fn (FiscalYear $a, FiscalYear $b): int => $a->year <=> $b->year);

        return array_map($this->lend(...), $years);
    }

    /** A year is an aggregate: closing a period changes the period object, not the year's own state. */
    private function lend(FiscalYear $fiscalYear): FiscalYear
    {
        $this->work->lendAll($fiscalYear->periods());

        return $this->work->lend($fiscalYear);
    }
}
