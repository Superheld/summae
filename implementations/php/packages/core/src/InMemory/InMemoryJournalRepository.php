<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Substrate\Uuid;

final class InMemoryJournalRepository implements JournalRepository
{
    /** @var list<JournalEntry> in Append-Reihenfolge */
    private array $entries = [];

    /** @var array<string, JournalEntry> */
    private array $byId = [];

    /** @var array<int, int> fiscalYear -> letzte sequenceNumber */
    private array $sequences = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function append(JournalEntry $entry): void
    {
        $this->entries[] = $entry;
        $this->byId[$entry->id->value] = $entry;
        $previous = $this->sequences[$entry->periodRef->fiscalYear] ?? null;
        $this->sequences[$entry->periodRef->fiscalYear] = $entry->sequenceNumber;
        $this->work->note(function () use ($entry, $previous): void {
            array_pop($this->entries);
            unset($this->byId[$entry->id->value]);
            if ($previous === null) {
                unset($this->sequences[$entry->periodRef->fiscalYear]);
            } else {
                $this->sequences[$entry->periodRef->fiscalYear] = $previous;
            }
        });
    }

    public function save(JournalEntry $entry): void
    {
    }

    public function byId(Uuid $id): ?JournalEntry
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function nextSequenceNumber(int $fiscalYear): int
    {
        return ($this->sequences[$fiscalYear] ?? 0) + 1;
    }

    /** @return list<JournalEntry> */
    public function all(): array
    {
        $entries = $this->entries;
        usort($entries, static fn (JournalEntry $a, JournalEntry $b): int =>
            [$a->periodRef->fiscalYear, $a->sequenceNumber] <=> [$b->periodRef->fiscalYear, $b->sequenceNumber]);

        return $this->work->lendAll($entries);
    }

    /** @return list<JournalEntry> */
    public function forFiscalYear(int $fiscalYear): array
    {
        $entries = array_values(array_filter(
            $this->entries,
            static fn (JournalEntry $entry): bool => $entry->periodRef->fiscalYear === $fiscalYear,
        ));
        usort($entries, static fn (JournalEntry $a, JournalEntry $b): int => $a->sequenceNumber <=> $b->sequenceNumber);

        return $this->work->lendAll($entries);
    }
}
