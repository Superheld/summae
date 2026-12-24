<?php

declare(strict_types=1);

namespace Summae\Core\Port;

use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Uuid;

/**
 * Journal: append-only, gapless sequenceNumber per fiscal year
 * (decision 2026-06-07, DATEV practice). `save` persists
 * status changes (correct/finalize/reversedBy) — the entry itself
 * is never deleted.
 */
interface JournalRepository
{
    public function append(JournalEntry $entry): void;

    public function save(JournalEntry $entry): void;

    public function byId(Uuid $id): ?JournalEntry;

    /** Next gapless journal number in the fiscal year. */
    public function nextSequenceNumber(int $fiscalYear): int;

    /**
     * Sorted by (fiscalYear, sequenceNumber).
     *
     * An iterable, not a list: a year can hold a hundred thousand entries, and almost every reader
     * looks at each of them once. An adapter over a store reads in portions and answers with the
     * entries that existed when the iteration began. An adapter that returns an array keeps the
     * contract as well.
     *
     * @return iterable<int, JournalEntry>
     */
    public function all(): iterable;

    /** @return iterable<int, JournalEntry> sorted by sequenceNumber; an iterable for the same reason */
    public function forFiscalYear(int $fiscalYear): iterable;
}
