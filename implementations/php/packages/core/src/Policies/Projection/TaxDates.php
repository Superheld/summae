<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\JournalEntry;

/**
 * The date that decides which tax period an entry belongs to. One answer for every return: a
 * recapitulative statement that puts a reversal into another quarter than the return beside it
 * contradicts it, and each of the two looks right on its own.
 *
 * An ordinary entry follows its voucher (supply date, or voucher date). **A reversal follows its own
 * posting date** (SPEC-011): it inherits the original's voucher, but what it corrects happened when
 * it was posted. Unless the original was wrong from the start (`taxPeriod: "original"`) — then it
 * goes wherever that one went, through as many reversals as there are.
 *
 * Built for one evaluation: it reads the vouchers once and keeps the three facts a return needs.
 */
final class TaxDates
{
    /** @var array<string, array{taxDate: CalendarDate, voucherDate: CalendarDate, supplierTaxedOnPayment: bool}>|null */
    private ?array $supplies = null;

    public function __construct(
        private readonly JournalRepository $journal,
        private readonly VoucherRepository $vouchers,
    ) {
    }

    public function of(JournalEntry $entry): CalendarDate
    {
        $deciding = $this->deciding($entry);
        if ($deciding->reverses !== null) {
            return $deciding->entryDate;
        }

        return $this->supply($deciding)['taxDate'] ?? $deciding->entryDate;
    }

    /** The same question where tax follows the money: an entry without open items is the payment. */
    public function ofPayment(JournalEntry $entry): CalendarDate
    {
        return $this->deciding($entry)->entryDate;
    }

    /**
     * When the supply was invoiced, and whether its supplier is taxed on payment. A reversal may
     * carry its own voucher; whose supply it was, and when, stands on the original's.
     *
     * @return array{voucherDate: CalendarDate, supplierTaxedOnPayment: bool}
     */
    public function supplyOf(JournalEntry $entry): array
    {
        $entry = $this->originalOf($entry);

        return $this->supply($entry) ?? ['voucherDate' => $entry->entryDate, 'supplierTaxedOnPayment' => false];
    }

    /** The date of the supply itself, also for what takes it back. */
    public function ofSupply(JournalEntry $entry): CalendarDate
    {
        $entry = $this->originalOf($entry);

        return $this->supply($entry)['taxDate'] ?? $entry->entryDate;
    }

    private function originalOf(JournalEntry $entry): JournalEntry
    {
        while ($entry->reverses !== null) {
            $original = $this->journal->byId($entry->reverses);
            if ($original === null) {
                break;
            }
            $entry = $original;
        }

        return $entry;
    }

    /** @return array{taxDate: CalendarDate, voucherDate: CalendarDate, supplierTaxedOnPayment: bool}|null */
    private function supply(JournalEntry $entry): ?array
    {
        if ($this->supplies === null) {
            $this->supplies = [];
            foreach ($this->vouchers->all() as $voucher) {
                $this->supplies[$voucher->id->value] = [
                    'taxDate' => $voucher->taxDate(),
                    'voucherDate' => $voucher->voucherDate,
                    'supplierTaxedOnPayment' => $voucher->supplierTaxationMethod === 'cash',
                ];
            }
        }

        return $this->supplies[$entry->voucherId->value] ?? null;
    }

    private function deciding(JournalEntry $entry): JournalEntry
    {
        while ($entry->taxInOriginalPeriod && $entry->reverses !== null) {
            $original = $this->journal->byId($entry->reverses);
            if ($original === null) {
                break;
            }
            $entry = $original;
        }

        return $entry;
    }
}
