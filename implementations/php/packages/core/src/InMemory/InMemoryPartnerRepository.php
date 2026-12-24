<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Partner\Partner;
use Summae\Core\Port\PartnerRepository;
use Summae\Core\Substrate\StringOrder;
use Summae\Core\Substrate\Uuid;

final class InMemoryPartnerRepository implements PartnerRepository
{
    /** @var array<string, Partner> */
    private array $byId = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Partner $partner): void
    {
        $this->byId[$partner->id->value] = $partner;
        $this->work->note(function () use ($partner): void {
            unset($this->byId[$partner->id->value]);
        });
    }

    public function save(Partner $partner): void
    {
    }

    public function byId(Uuid $id): ?Partner
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function remove(Uuid $id): void
    {
        $removed = $this->byId[$id->value] ?? null;
        unset($this->byId[$id->value]);
        if ($removed !== null) {
            $this->work->note(function () use ($removed): void {
                $this->byId[$removed->id->value] = $removed;
            });
        }
    }

    public function all(): array
    {
        $partners = array_values($this->byId);
        usort($partners, static function (Partner $a, Partner $b): int {
            $byName = StringOrder::compare($a->name(), $b->name());

            return $byName !== 0 ? $byName : $a->id->compareTo($b->id);
        });

        return $this->work->lendAll($partners);
    }
}
