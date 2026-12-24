<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

/**
 * Why an open item was settled (IMPL-008). `Payment` is the ordinary case and the default when the
 * field is absent; `Cancellation` arises only from `reverse` and means the item is done because its
 * origin entry was reversed — no money moved. Without the distinction a reversal is indistinguishable
 * from a payment, and cash-basis VAT would declare tax for money that never arrived.
 * `PaymentReversed` is the counterpart of a payment that was reversed itself, with a negative amount:
 * the item is open again (IMPL-074).
 */
enum SettlementCause: string
{
    case Payment = 'payment';
    case Cancellation = 'cancellation';
    case PaymentReversed = 'payment_reversed';

    public static function parse(mixed $value): self
    {
        return (is_string($value) ? self::tryFrom($value) : null) ?? self::Payment;
    }
}
