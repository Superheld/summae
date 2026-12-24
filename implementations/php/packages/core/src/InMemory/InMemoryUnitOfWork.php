<?php

declare(strict_types=1);

namespace Summae\Core\InMemory;

use Summae\Core\Composition\StateCheckpoint;
use Summae\Core\Port\UnitOfWork;

/**
 * The in-memory unit of work: what the in-memory repositories did since `run` began, and how to
 * undo it.
 *
 * Two things have to be undone and they are recorded differently. An *insertion* is noted as the
 * step that removes it again. A *mutation* cannot be noted, because the repositories hand out the
 * stored object itself and never see what a caller does to it — so its state is taken when it is
 * handed out (`lend`), which costs one copy per object the operation actually looks at instead of
 * one copy of the books per operation.
 *
 * Outside `run` nothing is recorded, so a repository built on its own behaves as it always did.
 */
final class InMemoryUnitOfWork implements UnitOfWork
{
    /** @var list<StateCheckpoint> one per nesting level: the state of what was handed out there */
    private array $lent = [];

    /** @var list<list<\Closure(): void>> one per nesting level: how to take the insertions back */
    private array $undo = [];

    public function run(\Closure $work): mixed
    {
        $this->lent[] = new StateCheckpoint();
        $this->undo[] = [];

        try {
            $result = $work();
        } catch (\Throwable $error) {
            self::rollBack($this->pop());
            throw $error;
        }

        // An inner unit that went through still belongs to the outer one, which may yet fail.
        $done = $this->pop();
        $this->note(static fn () => self::rollBack($done));

        return $result;
    }

    /**
     * Records how to take back an insertion that is happening right now.
     *
     * @param \Closure(): void $undo
     */
    public function note(\Closure $undo): void
    {
        $level = count($this->undo) - 1;
        if ($level >= 0) {
            $this->undo[$level][] = $undo;
        }
    }

    /**
     * Hands out a stored object, taking its state first.
     *
     * @template T of object|null
     *
     * @param T $entity
     *
     * @return T
     */
    public function lend(?object $entity): ?object
    {
        if ($this->lent !== []) {
            $this->lent[count($this->lent) - 1]->take($entity);
        }

        return $entity;
    }

    /**
     * @template T of object
     *
     * @param list<T> $entities
     *
     * @return list<T>
     */
    public function lendAll(array $entities): array
    {
        if ($this->lent !== []) {
            foreach ($entities as $entity) {
                $this->lend($entity);
            }
        }

        return $entities;
    }

    /** @return array{undo: list<\Closure(): void>, lent: StateCheckpoint} */
    private function pop(): array
    {
        return [
            'undo' => array_pop($this->undo) ?? [],
            'lent' => array_pop($this->lent) ?? new StateCheckpoint(),
        ];
    }

    /** @param array{undo: list<\Closure(): void>, lent: StateCheckpoint} $level */
    private static function rollBack(array $level): void
    {
        foreach (array_reverse($level['undo']) as $undo) {
            $undo();
        }
        $level['lent']->restore();
    }
}
