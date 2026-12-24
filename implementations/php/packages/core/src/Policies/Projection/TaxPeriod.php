<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;
use Summae\Core\Substrate\CalendarDate;

/**
 * The window a tax report is asked for: a month, a quarter, or, when neither is given, the year.
 *
 * One class for all of them, because a window that does not exist has to be refused by each: it
 * matches no entry, and a report with 0.00 in every box looks like one that may be filed (IMPL-059,
 * IMPL-088). The check asks whether the parameter was given, since `0` is what "not given" reads as.
 */
final readonly class TaxPeriod
{
    private function __construct(
        public int $year,
        private int $quarter,
        private int $month,
    ) {
    }

    /** @param array<string, mixed> $params year, quarter?, month? */
    public static function fromParams(array $params, string $projection): self
    {
        $quarter = Parameters::integerOr($params['quarter'] ?? null, 0);
        $month = Parameters::integerOr($params['month'] ?? null, 0);
        if ($quarter !== 0 && $month !== 0) {
            // Two different windows, and picking one silently is how a return is filed for the wrong one.
            throw new DomainError(
                'E_INPUT_INVALID',
                sprintf('%s: give either "quarter" or "month", not both', $projection),
                ['quarter' => $quarter, 'month' => $month],
            );
        }
        self::assertRange($params['month'] ?? null, $month, 12, $projection, 'month');
        self::assertRange($params['quarter'] ?? null, $quarter, 4, $projection, 'quarter');

        return new self(Parameters::integerOr($params['year'] ?? null, 0), $quarter, $month);
    }

    public static function quarterOf(CalendarDate $date): int
    {
        return intdiv($date->month() - 1, 3) + 1;
    }

    public function includes(CalendarDate $date): bool
    {
        if ($date->year() !== $this->year) {
            return false;
        }
        if ($this->month !== 0) {
            return $date->month() === $this->month;
        }

        return $this->quarter === 0 || self::quarterOf($date) === $this->quarter;
    }

    private static function assertRange(mixed $raw, int $value, int $last, string $projection, string $name): void
    {
        if ($raw === null || ($value >= 1 && $value <= $last)) {
            return;
        }

        throw new DomainError(
            'E_INPUT_INVALID',
            sprintf('%s: "%s" must be between 1 and %d', $projection, $name, $last),
            [$name => DomainError::rejectedValue($raw)],
        );
    }
}
