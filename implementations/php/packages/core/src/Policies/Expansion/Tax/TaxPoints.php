<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\DomainError;
use Summae\Core\Substrate\CalendarDate;

/**
 * The tax point of a code version, which may change over time.
 *
 * It has dates of its own because it does not change with the rate: a rate follows the supply, and a
 * change of the tax point may follow the date of the invoice instead. So the date asked for here is
 * the voucher's, and a supply of December invoiced in January can have the old rate and the new tax
 * point.
 */
final readonly class TaxPoints
{
    /** @param list<array{validFrom: CalendarDate, value: TaxPoint}> $segments */
    private function __construct(private array $segments)
    {
    }

    /** @param mixed $data one kind for all time, or a list of `{validFrom, value}` */
    public static function fromData(mixed $data): self
    {
        $segments = [];
        $list = is_array($data) ? $data : [['validFrom' => '0001-01-01', 'value' => $data]];

        foreach ($data === null ? [] : $list as $segment) {
            $validFrom = is_array($segment) ? $segment['validFrom'] ?? null : null;
            $value = is_array($segment) ? $segment['value'] ?? null : null;
            $kind = is_string($value) ? TaxPoint::tryFrom($value) : null;

            if (!is_string($validFrom) || $kind === null) {
                throw new DomainError(
                    'E_TAXCODE_INVALID',
                    'taxPoint must be a known kind, or a list of { validFrom, value }',
                    ['taxPoint' => is_string($value) ? $value : null],
                );
            }

            $segments[] = ['validFrom' => CalendarDate::of($validFrom), 'value' => $kind];
        }

        usort($segments, static fn (array $a, array $b): int => $a['validFrom']->compareTo($b['validFrom']));

        return new self($segments);
    }

    public function at(CalendarDate $voucherDate): TaxPoint
    {
        $current = TaxPoint::TaxationMethod;
        foreach ($this->segments as $segment) {
            if ($segment['validFrom']->isAfter($voucherDate)) {
                break;
            }
            $current = $segment['value'];
        }

        return $current;
    }
}
