<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Receivables;

use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\Uuid;

/**
 * One act of valuing the receivables, recorded (F-CORE-059).
 *
 * Never changed. Valuing the same day again gives the next version, and its entry is the difference to
 * what the allowance accounts carry by then, so an unchanged second one books nothing.
 *
 * `items` holds every receivable open on the day; `rate` is null where the general rate applied.
 *
 * @phpstan-type ValuedReceivable array{openItemId: string, remaining: string, net: string, rate: ?string, allowance: ?string, reason: ?string}
 * @phpstan-type AllowanceRow array{account: string, opening: string, closing: string, change: string}
 */
final readonly class ReceivablesValuation
{
    /**
     * @param list<ValuedReceivable> $items
     * @param AllowanceRow $specific
     * @param AllowanceRow $general
     */
    public function __construct(
        public Uuid $id,
        public CalendarDate $valuationDate,
        public int $version,
        public array $items,
        public string $generalRate,
        public Money $generalBase,
        public array $specific,
        public array $general,
        public Money $change,
        public ?Uuid $entryId,
    ) {
    }

    /** @return array<string, mixed> */
    public function jsonSerialize(): array
    {
        return [
            'id' => $this->id->value,
            'valuationDate' => $this->valuationDate->iso,
            'version' => $this->version,
            'items' => $this->items,
            'generalRate' => $this->generalRate,
            'generalBase' => $this->generalBase->jsonSerialize(),
            'specific' => $this->specific,
            'general' => $this->general,
            'change' => $this->change->jsonSerialize(),
            'entryId' => $this->entryId?->value,
        ];
    }
}
