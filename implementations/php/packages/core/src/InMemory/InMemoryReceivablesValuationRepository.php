<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Policies\Expansion\Receivables\ReceivablesValuation;
use Summae\Core\Port\ReceivablesValuationRepository;

final class InMemoryReceivablesValuationRepository implements ReceivablesValuationRepository
{
    /** @var list<ReceivablesValuation> */
    private array $valuations = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(ReceivablesValuation $valuation): void
    {
        $this->valuations[] = $valuation;
        $this->work->note(function (): void {
            array_pop($this->valuations);
        });
    }

    public function all(): array
    {
        $valuations = $this->valuations;
        usort(
            $valuations,
            static fn (ReceivablesValuation $a, ReceivablesValuation $b): int
                => $a->valuationDate->compareTo($b->valuationDate) ?: $a->version <=> $b->version,
        );

        return $valuations;
    }
}
