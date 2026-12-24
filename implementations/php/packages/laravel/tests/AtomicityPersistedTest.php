<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Connection;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Tenant;
use Summae\Core\Tests\Composition\AtomicityTest;
use Summae\Laravel\DatabaseTenantFactory;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * All or nothing, against **real persistence** (IMPL-049) — every case inherited from the core
 * test, and only the store differs: here it is the tables, read raw, past every repository.
 *
 * Node twin: `packages/knex/test/atomicity.test.ts`.
 */
final class AtomicityPersistedTest extends AtomicityTest
{
    private Connection $connection;

    protected function buildTenant(FixedClock $clock, IdGenerator $ids): Tenant
    {
        $capsule = new Capsule();
        $capsule->addConnection(['driver' => 'sqlite', 'database' => ':memory:', 'foreign_key_constraints' => false]);
        $this->connection = $capsule->getConnection();
        SchemaInstaller::create($this->connection->getSchemaBuilder());

        return (new DatabaseTenantFactory($this->connection))->build('Atomic GmbH', Currency::of('EUR'), $clock, $ids);
    }

    protected function storedState(Tenant $tenant): mixed
    {
        $tables = $this->connection->table('sqlite_master')
            ->where('type', 'table')
            ->where('name', 'like', SchemaInstaller::PREFIX . '%')
            ->orderBy('name')
            ->pluck('name');

        $state = [];
        foreach ($tables as $table) {
            self::assertIsString($table);
            $state[$table] = $this->connection->table($table)->get()->all();
        }
        self::assertNotEmpty($state);

        return $state;
    }
}
