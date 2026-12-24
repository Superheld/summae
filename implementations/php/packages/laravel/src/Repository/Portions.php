<?php

declare(strict_types=1);

namespace Summae\Laravel\Repository;

use Illuminate\Database\Query\Builder;

/**
 * Reads a result in portions, each starting behind the last key of the one before (IMPL-076).
 *
 * A year of a hundred thousand entries does not fit into the memory a web request usually has, and
 * no reader needs it at once. No query stays open while the caller works on a row.
 */
final class Portions
{
    private const int SIZE = 1000;

    private function __construct()
    {
    }

    /**
     * @param \Closure(): Builder $query builds the query afresh; everything but the portion is its business
     * @param string $key a column every engine orders alike (see the order contract in AccountRepository)
     *
     * @return \Generator<int, \stdClass>
     */
    public static function of(\Closure $query, string $key): \Generator
    {
        $position = 0;
        // No lower bound at first: a uuid column has no value that sorts before every other one.
        $seen = null;
        do {
            $portion = $query();
            if ($seen !== null) {
                $portion->where($key, '>', $seen);
            }
            $rows = $portion->orderBy($key)->limit(self::SIZE)->get();
            foreach ($rows as $row) {
                /** @var \stdClass $row */
                yield $position++ => $row;
                /** @var int|string $seen */
                $seen = $row->{$key};
            }
        } while ($rows->count() === self::SIZE);
    }
}
