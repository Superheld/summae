<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Records\OpenItem;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Substrate\Uuid;

final class InMemoryOpenItemRepository implements OpenItemRepository
{
    /** @var list<OpenItem> */
    private array $items = [];

    /** @var array<string, OpenItem> */
    private array $byId = [];

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(OpenItem $item): void
    {
        $this->items[] = $item;
        $this->byId[$item->id->value] = $item;
        $this->work->note(function () use ($item): void {
            array_pop($this->items);
            unset($this->byId[$item->id->value]);
        });
    }

    public function save(OpenItem $item): void
    {
    }

    public function byId(Uuid $id): ?OpenItem
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function byOriginEntry(Uuid $entryId): array
    {
        $items = array_values(array_filter(
            $this->items,
            static fn (OpenItem $item): bool => $item->originEntryId->equals($entryId),
        ));
        usort($items, static fn (OpenItem $a, OpenItem $b): int => $a->originLineIndex !== $b->originLineIndex
            ? $a->originLineIndex <=> $b->originLineIndex
            : $a->id->compareTo($b->id));

        return $this->work->lendAll($items);
    }

    public function settledBy(Uuid $entryId): array
    {
        return array_values(array_filter($this->all(), static fn (OpenItem $item): bool => $item->isSettledBy($entryId)));
    }

    public function all(): array
    {
        $items = $this->items;
        usort($items, static fn (OpenItem $a, OpenItem $b): int => $a->id->compareTo($b->id));

        return $this->work->lendAll($items);
    }
}
