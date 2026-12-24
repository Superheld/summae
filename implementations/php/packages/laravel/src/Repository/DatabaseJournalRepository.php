<?php

declare(strict_types=1);

namespace Summae\Laravel\Repository;

use Illuminate\Database\ConnectionInterface;
use Summae\Core\DomainError;
use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\EntryStatus;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Substrate\PeriodRef;
use Summae\Core\Substrate\Timestamp;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Uuid;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * Journal: append-only — `save` updates exclusively the
 * mutable aggregate parts (status, text, line correction,
 * reversal reference); nothing is ever deleted.
 */
final readonly class DatabaseJournalRepository implements JournalRepository
{
    public function __construct(
        private ConnectionInterface $connection,
        private Uuid $tenantId,
        private Currency $currency,
    ) {
    }

    /**
     * Do the books use the decimal places this tenant is opened with? The scale is the pack's and arrives on
     * every open; what is posted cannot follow it. One posting tells, since every other is on the same scale.
     */
    public function assertScaleOfTheBooks(): void
    {
        $row = $this->table()->where('tenant_id', $this->tenantId->value)->first(['lines']);
        $money = $row !== null && is_string($row->lines) ? Hydrator::decodeList($row->lines)[0]['money'] ?? null : null;
        $amount = is_array($money) ? $money['amount'] ?? null : null;
        if (!is_string($amount)) {
            return;
        }
        $point = strpos($amount, '.');
        $stored = $point === false ? 0 : strlen($amount) - $point - 1;
        if ($stored !== $this->currency->scale) {
            throw new DomainError(
                'E_POLICY_INVALID',
                sprintf('The books are kept with %d decimal places and cannot be opened with %d', $stored, $this->currency->scale),
                ['stored' => $stored, 'currencyScale' => $this->currency->scale],
            );
        }
    }

    public function append(JournalEntry $entry): void
    {
        $this->table()->insert([
            'id' => $entry->id->value,
            'tenant_id' => $this->tenantId->value,
            'fiscal_year' => $entry->periodRef->fiscalYear,
            'sequence_number' => $entry->sequenceNumber,
            'period' => $entry->periodRef->period,
            'status' => $entry->status()->value,
            'entry_date' => $entry->entryDate->iso,
            'voucher_date' => $entry->voucherDate?->iso,
            'recorded_at' => Timestamp::canonical($entry->recordedAt),
            'voucher_id' => $entry->voucherId->value,
            'text' => $entry->text(),
            'lines' => Hydrator::encode(array_map(
                static fn (EntryLine $line): array => $line->jsonSerialize(),
                $entry->lines(),
            )),
            'reverses' => $entry->reverses?->value,
            'reversed_by' => $entry->reversedBy()?->value,
            'tax_period' => $entry->taxInOriginalPeriod ? 'original' : null,
        ]);
    }

    public function save(JournalEntry $entry): void
    {
        $this->table()
            ->where('tenant_id', $this->tenantId->value)
            ->where('id', $entry->id->value)->update([
            'status' => $entry->status()->value,
            'text' => $entry->text(),
            'lines' => Hydrator::encode(array_map(
                static fn (EntryLine $line): array => $line->jsonSerialize(),
                $entry->lines(),
            )),
            'reversed_by' => $entry->reversedBy()?->value,
        ]);
    }

    public function byId(Uuid $id): ?JournalEntry
    {
        $row = $this->table()
            ->where('tenant_id', $this->tenantId->value)
            ->where('id', $id->value)->first();

        return $row === null ? null : $this->hydrate($row);
    }

    public function nextSequenceNumber(int $fiscalYear): int
    {
        $max = $this->table()
            ->where('tenant_id', $this->tenantId->value)
            ->where('fiscal_year', $fiscalYear)
            ->max('sequence_number');

        return (is_int($max) ? $max : 0) + 1;
    }

    public function all(): \Generator
    {
        return $this->entriesOf($this->mine());
    }

    public function forFiscalYear(int $fiscalYear): \Generator
    {
        return $this->entriesOf($this->mine()->where('fiscal_year', $fiscalYear));
    }

    /**
     * Year by year, up to where each one ends right now: what is posted while somebody iterates is
     * not part of the answer.
     *
     * @return \Generator<int, JournalEntry>
     */
    private function entriesOf(\Illuminate\Database\Query\Builder $scope): \Generator
    {
        $position = 0;
        $years = $scope->selectRaw('fiscal_year, max(sequence_number) as last')
            ->groupBy('fiscal_year')->orderBy('fiscal_year')->get();

        foreach ($years as $year) {
            /** @var object{fiscal_year: int|string, last: int|string} $year */
            $entries = fn (): \Illuminate\Database\Query\Builder => $this->mine()
                ->where('fiscal_year', (int) $year->fiscal_year)
                ->where('sequence_number', '<=', (int) $year->last);
            foreach (Portions::of($entries, 'sequence_number') as $row) {
                yield $position++ => $this->hydrate($row);
            }
        }
    }

    private function mine(): \Illuminate\Database\Query\Builder
    {
        return $this->table()->where('tenant_id', $this->tenantId->value);
    }

    private function hydrate(object $row): JournalEntry
    {
        /** @var object{id: string, fiscal_year: int|string, sequence_number: int|string, period: int|string, status: string, entry_date: string, voucher_date: ?string, recorded_at: string, voucher_id: string, text: string, lines: string, reverses: ?string, reversed_by: ?string, tax_period: ?string} $row */
        return new JournalEntry(
            Uuid::fromString($row->id),
            (int) $row->sequence_number,
            Hydrator::date($row->entry_date) ?? throw new \RuntimeException('entry_date missing'),
            Hydrator::date($row->voucher_date),
            new \DateTimeImmutable($row->recorded_at),
            new PeriodRef((int) $row->fiscal_year, (int) $row->period),
            Uuid::fromString($row->voucher_id),
            $row->text,
            Hydrator::entryLines(Hydrator::decodeList($row->lines), $this->currency),
            $row->reverses === null ? null : Uuid::fromString($row->reverses),
            $row->reversed_by === null ? null : Uuid::fromString($row->reversed_by),
            EntryStatus::from($row->status),
            $row->tax_period === 'original',
        );
    }

    private function table(): \Illuminate\Database\Query\Builder
    {
        return $this->connection->table(SchemaInstaller::PREFIX . 'journal_entries');
    }
}
