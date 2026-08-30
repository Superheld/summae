<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Policies\Expansion\Assets\Asset;
use Summae\Core\Port\AssetRepository;
use Summae\Core\Substrate\Uuid;

final class InMemoryAssetRepository implements AssetRepository
{
    /** @var list<Asset> */
    private array $assets = [];

    /** @var array<string, Asset> */
    private array $byId = [];

    public function add(Asset $asset): void
    {
        $this->assets[] = $asset;
        $this->byId[$asset->id->value] = $asset;
    }

    public function save(Asset $asset): void
    {
    }

    public function byId(Uuid $id): ?Asset
    {
        return $this->byId[$id->value] ?? null;
    }

    public function all(): array
    {
        $assets = $this->assets;
        usort($assets, static fn (Asset $a, Asset $b): int => $a->id->compareTo($b->id));

        return $assets;
    }
}
