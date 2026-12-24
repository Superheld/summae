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
 */
final readonly class TaxDates
{
    public function __construct(private JournalRepository $journal, private VoucherRepository $vouchers)
    {
    }

    public function of(JournalEntry $entry): CalendarDate
    {
        $deciding = $this->deciding($entry);
        if ($deciding->reverses !== null) {
            return $deciding->entryDate;
        }

        return $this->vouchers->byId($deciding->voucherId)?->taxDate() ?? $deciding->entryDate;
    }

    /** The same question where tax follows the money: an entry without open items is the payment. */
    public function ofPayment(JournalEntry $entry): CalendarDate
    {
        return $this->deciding($entry)->entryDate;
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
