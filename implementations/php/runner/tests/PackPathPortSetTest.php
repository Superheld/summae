<?php

declare(strict_types=1);

namespace Summae\Runner\Tests;

use PHPUnit\Framework\TestCase;
use Summae\Core\Tenant;
use Summae\Runner\Subject\CoreSubject;
use Summae\Runner\Subject\DatabaseSubjectFactory;

/**
 * IMPL-051: `createTenant` with a pack builds through the **injected** port set, like every other
 * path.
 *
 * **What this guards is a hole no fixture could see, and it lasted as long as packs have.**
 * `--subject=database` swaps the port set by handing `CoreSubject` a builder. The `setup` path
 * honoured it; the pack path went through `TenantFactory`, which called `Tenant::inMemory` itself —
 * so **every pack fixture ran in memory in both subjects**. The resolver, the modules and all three
 * policy kinds had never once been executed against real persistence, and the two fixtures that pin
 * the behaviour a reported defect broke (`xx-10-constraint-rules-readable`,
 * `de-entgeltminderung-erzwungen-current`) stayed green throughout, because the run that would have
 * failed never reached them.
 *
 * The acceptance criterion the finding named was exactly this: those fixtures must be *able* to
 * fail under `--subject=database`. A green suite does not show that — a suite that never runs the
 * code is green too — so what is asserted here is that the builder is **called**, with the pack's
 * data in it.
 *
 * Node twin: `runner/test/pack-path-port-set.test.ts`.
 */
final class PackPathPortSetTest extends TestCase
{
    public function testThePackPathAsksTheBuilderRatherThanBuildingInMemoryItself(): void
    {
        $calls = [];
        $subject = new CoreSubject(function (string $name, mixed ...$args) use (&$calls): Tenant {
            $calls[] = [$name, ...$args];

            /** @phpstan-ignore-next-line builder contract: arguments correspond to Tenant::inMemory */
            return Tenant::inMemory($name, ...$args);
        });

        $subject->setup([]);
        $subject->execute('createTenant', ['pack' => 'de', 'name' => 'Pack GmbH', 'baseCurrency' => 'EUR']);

        self::assertCount(1, $calls, 'the pack path built a tenant without asking the builder');
    }

    /**
     * The trailing pack arguments matter as much as the call: `taxRoundingGranularity` reached the
     * database adapter *nowhere* once before (0.12.0), and a pack asking for per-line rounding got
     * per-voucher rounding as soon as it ran against a database — two setups, different tax, same
     * input.
     */
    public function testTheBuilderIsHandedThePackDataAndNotJustAName(): void
    {
        $calls = [];
        $subject = new CoreSubject(function (string $name, mixed ...$args) use (&$calls): Tenant {
            $calls[] = [$name, ...$args];

            /** @phpstan-ignore-next-line builder contract: arguments correspond to Tenant::inMemory */
            return Tenant::inMemory($name, ...$args);
        });

        $subject->setup([]);
        $subject->execute('createTenant', ['pack' => 'de', 'name' => 'Pack GmbH', 'baseCurrency' => 'EUR']);

        $args = $calls[0] ?? [];
        // Index 8 = taxRoundingGranularity, 9 = packIdentity, 11 = the constraint registry.
        self::assertIsString($args[8] ?? null);
        self::assertIsArray($args[9] ?? null, 'the tenant must pin the pack it was built from');
        self::assertNotNull($args[11] ?? null, 'the pack ships constraint rules and they must reach the tenant');
    }

    /** End to end: the same call under the database subject really writes to a database. */
    public function testTheDatabaseSubjectProducesADatabaseBackedPackTenant(): void
    {
        $subject = (new DatabaseSubjectFactory())->create();
        $subject->setup([]);

        $created = $subject->execute('createTenant', ['pack' => 'de', 'name' => 'Pack GmbH', 'baseCurrency' => 'EUR']);
        $tenantId = $created['id'] ?? null;
        self::assertIsString($tenantId);

        // A pack tenant comes with the pack's chart. Reading it back goes through the repository the
        // builder wired — in memory this passes either way, which is why the two cases above exist.
        $accounts = $subject->project('accounts', ['tenant' => $tenantId]);
        self::assertIsArray($accounts['accounts'] ?? null);
        self::assertNotEmpty($accounts['accounts']);
    }
}
