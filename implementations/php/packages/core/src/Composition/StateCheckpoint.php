<?php

declare(strict_types=1);

namespace Summae\Core\Composition;

/**
 * The state of live objects, taken once and put back in place (IMPL-049).
 *
 * A database forgets a rolled-back write by itself. An object in this process does not: an entry
 * that was marked reversed, a tax profile that gained a segment, a period that was closed all keep
 * the change when the operation that made it fails afterwards. This takes the properties of such an
 * object before the operation touches it and assigns them back if it does not go through.
 *
 * **Generic on purpose.** The alternative is a `checkpoint()` method on every mutable class, and
 * the defect that invites is the property somebody adds later and forgets there — invisible until
 * an operation fails halfway. Taking *every* own property cannot forget one. Arrays are values here
 * and need no copying; what is inside them is either immutable or an entity that is taken in its
 * own right (a fiscal year hands its periods over next to itself).
 *
 * In place, not by replacement: a caller holding the object keeps holding the one that is in the
 * books.
 */
final class StateCheckpoint
{
    /** @var array<int, array{object: object, state: array<array-key, mixed>}> keyed by object id */
    private array $taken = [];

    public static function of(?object ...$targets): self
    {
        $checkpoint = new self();
        foreach ($targets as $target) {
            $checkpoint->take($target);
        }

        return $checkpoint;
    }

    /** Takes the object's state, once — a second call for the same object keeps the first answer. */
    public function take(?object $target): void
    {
        // The object itself is kept next to its state, which is also what keeps its id from being
        // reused by another object while this checkpoint is alive.
        if ($target === null || isset($this->taken[spl_object_id($target)])) {
            return;
        }

        $read = \Closure::bind(static fn (object $object): array => get_object_vars($object), null, $target::class);
        $this->taken[spl_object_id($target)] = ['object' => $target, 'state' => $read($target)];
    }

    public function restore(): void
    {
        foreach ($this->taken as ['object' => $target, 'state' => $state]) {
            // Only what differs is assigned: a readonly property never does, and assigning one is
            // an error even when the value is the same.
            \Closure::bind(static function (object $object, array $state): void {
                foreach ($state as $name => $value) {
                    if ($object->{$name} !== $value) {
                        $object->{$name} = $value;
                    }
                }
            }, null, $target::class)($target, $state);
        }
    }
}
