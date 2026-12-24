<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

/** What `AtomicityTest` breaks an operation with — no error summae itself would ever raise. */
final class InjectedFault extends \RuntimeException
{
}
