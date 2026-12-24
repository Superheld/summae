<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

/**
 * A map with free keys in an answer. PHP has one empty array for lists and maps, and `json_encode` makes
 * `[]` of it, where the contract, and the other implementation, say `{}` (IMPL-081).
 */
final class JsonMap
{
    private function __construct()
    {
    }

    /**
     * An `ArrayObject` rather than `stdClass`, because hosts read these answers by key:
     * `$answer['keys']['81'] ?? null` has to keep working when there is nothing in it.
     *
     * @template T
     *
     * @param array<array-key, T> $map
     *
     * @return non-empty-array<array-key, T>|\ArrayObject<array-key, T>
     */
    public static function of(array $map): array|\ArrayObject
    {
        return $map === [] ? new \ArrayObject() : $map;
    }
}
