<?php

declare(strict_types=1);

namespace Summae\Laravel\Repository;

use Illuminate\Database\ConnectionInterface;
use Summae\Core\Policies\Expansion\Receivables\ReceivablesValuation;
use Summae\Core\Port\ReceivablesValuationRepository;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Uuid;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * Valuations of receivables, payload as JSON, one row per act (F-CORE-059).
 *
 * @phpstan-import-type ValuedReceivable from ReceivablesValuation
 * @phpstan-import-type AllowanceRow from ReceivablesValuation
 */
final readonly class DatabaseReceivablesValuationRepository implements ReceivablesValuationRepository
{
    public function __construct(
        private ConnectionInterface $connection,
        private Uuid $tenantId,
        private Currency $currency,
    ) {
    }

    public function add(ReceivablesValuation $valuation): void
    {
        $this->table()->insert([
            'id' => $valuation->id->value,
            'tenant_id' => $this->tenantId->value,
            'valuation_date' => $valuation->valuationDate->iso,
            'version' => $valuation->version,
            'payload' => Hydrator::encode($valuation->jsonSerialize()),
        ]);
    }

    public function all(): array
    {
        $valuations = [];
        foreach ($this->table()->where('tenant_id', $this->tenantId->value)->get() as $row) {
            $valuations[] = $this->hydrate($row);
        }
        usort(
            $valuations,
            static fn (ReceivablesValuation $a, ReceivablesValuation $b): int
                => $a->valuationDate->compareTo($b->valuationDate) ?: $a->version <=> $b->version,
        );

        return $valuations;
    }

    private function hydrate(object $row): ReceivablesValuation
    {
        /** @var object{id: string, version: int, payload: string} $row */
        /** @var array{valuationDate: string, items: list<ValuedReceivable>, generalRate: string, generalBase: array<string, mixed>, specific: AllowanceRow, general: AllowanceRow, change: array<string, mixed>, entryId: ?string} $data */
        $data = Hydrator::decode($row->payload);

        return new ReceivablesValuation(
            Uuid::fromString($row->id),
            CalendarDate::of($data['valuationDate']),
            (int) $row->version,
            $data['items'],
            $data['generalRate'],
            Hydrator::money($data['generalBase'], $this->currency),
            $data['specific'],
            $data['general'],
            Hydrator::money($data['change'], $this->currency),
            $data['entryId'] === null ? null : Uuid::fromString($data['entryId']),
        );
    }

    private function table(): \Illuminate\Database\Query\Builder
    {
        return $this->connection->table(SchemaInstaller::PREFIX . 'receivables_valuations');
    }
}
