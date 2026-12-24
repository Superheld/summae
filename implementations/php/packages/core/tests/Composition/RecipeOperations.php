<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use Summae\Core\Composition\TenantOperations;
use Summae\Core\Tenant;

/**
 * The dispatcher as the recipes see it — a seam, because `TenantOperations` is final and
 * `AtomicityTest` has to stand between a recipe and the one operation it breaks.
 */
class RecipeOperations
{
    protected readonly TenantOperations $dispatcher;

    public function __construct(Tenant $tenant)
    {
        $this->dispatcher = new TenantOperations($tenant);
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    public function execute(string $op, array $input): array
    {
        return $this->dispatcher->execute($op, $input);
    }

    /**
     * @param array<string, mixed> $params
     *
     * @return array<string, mixed>
     */
    public function project(string $projection, array $params): array
    {
        return $this->dispatcher->project($projection, $params);
    }
}
