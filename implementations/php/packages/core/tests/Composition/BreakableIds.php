<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use Summae\Core\Substrate\Clock;
use Summae\Core\Substrate\DeterministicIdGenerator;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Substrate\Uuid;

/** Hands out the same ids as always, until it is told to break at the n-th one from now. */
final class BreakableIds implements IdGenerator
{
    private readonly DeterministicIdGenerator $inner;

    private ?int $remaining = null;

    public function __construct(Clock $clock)
    {
        $this->inner = new DeterministicIdGenerator($clock);
    }

    public function breakAfter(?int $count): void
    {
        $this->remaining = $count;
    }

    public function next(): Uuid
    {
        if ($this->remaining === 0) {
            throw new InjectedFault('injected');
        }
        if ($this->remaining !== null) {
            --$this->remaining;
        }

        return $this->inner->next();
    }
}
