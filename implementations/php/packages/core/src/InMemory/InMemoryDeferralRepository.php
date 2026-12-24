<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Policies\Expansion\Deferrals\Deferral;
use Summae\Core\Port\DeferralRepository;

final class InMemoryDeferralRepository implements DeferralRepository
{
    /** @var list<Deferral> */
    private array $deferrals = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Deferral $deferral): void
    {
        $this->deferrals[] = $deferral;
        $this->work->note(function (): void {
            array_pop($this->deferrals);
        });
    }

    public function save(Deferral $deferral): void
    {
    }

    public function all(): array
    {
        $deferrals = $this->deferrals;
        usort($deferrals, static fn (Deferral $a, Deferral $b): int => $a->id->compareTo($b->id));

        return $this->work->lendAll($deferrals);
    }
}
