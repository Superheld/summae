<?php

declare(strict_types=1);

namespace Summae\Core\Port;

use Summae\Core\Records\OpenItem;
use Summae\Core\Substrate\Uuid;

interface OpenItemRepository
{
    public function add(OpenItem $item): void;

    public function save(OpenItem $item): void;

    public function byId(Uuid $id): ?OpenItem;

    /** @return list<OpenItem> items that arose from this posting, sorted by (origin line index, ID) */
    public function byOriginEntry(Uuid $entryId): array;

    /** @return list<OpenItem> items this entry has a settlement on, of whatever cause, sorted by ID */
    public function settledBy(Uuid $entryId): array;

    /** @return list<OpenItem> sorted by ID */
    public function all(): array;
}
