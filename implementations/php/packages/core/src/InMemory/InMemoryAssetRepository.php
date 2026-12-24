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

    public function __construct(
        private readonly InMemoryUnitOfWork $work = new InMemoryUnitOfWork(),
    ) {
    }

    public function add(Asset $asset): void
    {
        $this->assets[] = $asset;
        $this->byId[$asset->id->value] = $asset;
        $this->work->note(function () use ($asset): void {
            array_pop($this->assets);
            unset($this->byId[$asset->id->value]);
        });
    }

    public function save(Asset $asset): void
    {
    }

    public function byId(Uuid $id): ?Asset
    {
        return $this->work->lend($this->byId[$id->value] ?? null);
    }

    public function all(): array
    {
        $assets = $this->assets;
        usort($assets, static fn (Asset $a, Asset $b): int => $a->id->compareTo($b->id));

        return $this->work->lendAll($assets);
    }
}
