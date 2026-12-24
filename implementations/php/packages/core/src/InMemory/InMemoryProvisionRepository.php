<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Policies\Expansion\Provisions\Provision;
use Summae\Core\Port\ProvisionRepository;
use Summae\Core\Substrate\Uuid;

final class InMemoryProvisionRepository implements ProvisionRepository
{
    /** @var list<Provision> */
    private array $provisions = [];

    /** @var array<string, Provision> */
    private array $byId = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Provision $provision): void
    {
        $this->provisions[] = $provision;
        $this->byId[$provision->id->value] = $provision;
        $this->work->note(function () use ($provision): void {
            array_pop($this->provisions);
            unset($this->byId[$provision->id->value]);
        });
    }

    public function save(Provision $provision): void
    {
    }

    public function byId(Uuid $id): ?Provision
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function all(): array
    {
        $provisions = $this->provisions;
        usort($provisions, static fn (Provision $a, Provision $b): int => $a->id->compareTo($b->id));

        return $this->work->lendAll($provisions);
    }
}
