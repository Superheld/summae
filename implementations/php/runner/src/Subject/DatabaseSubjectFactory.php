<?php

declare(strict_types=1);

namespace Summae\Runner\Subject;

use Illuminate\Database\Capsule\Manager as Capsule;
use Summae\Core\Tenant;
use Summae\Laravel\DatabaseTenantFactory;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * Second runner run (JOB-012): the same conformance suite against the
 * database adapter. A fresh database per fixture — SQLite
 * in-memory by default, Postgres via SUMMAE_DB_DRIVER=pgsql
 * (SUMMAE_DB_HOST/PORT/DATABASE/USERNAME/PASSWORD).
 */
final class DatabaseSubjectFactory implements SubjectFactory
{
    /**
     * The connections the CURRENT fixture opened, closed when the next one starts (IMPL-061).
     *
     * Every fixture gets a fresh connection and nothing ever closed one. Against SQLite
     * `:memory:` that is invisible — the database dies with the object — but against Postgres each
     * one is a **server-side client slot**, and the tenant holds the connection alive for the whole
     * run. At 211 fixtures the suite sat just under the default `max_connections` of 100 open at
     * once; three more fixtures pushed it over and the run died with `sorry, too many clients
     * already` from fixture 182 onward, in a cascade that looked like 32 unrelated failures. A
     * resource leak whose symptom is "the suite is fine until it suddenly is not, at a size nobody
     * chose" is worth closing rather than raising a limit for.
     *
     * Closed at the START of the next fixture rather than at the end of this one, deliberately: a
     * fixture may build SEVERAL tenants (the multi-tenant cases do), and each gets its own
     * connection. Nothing here knows when the last one has been used, but the next `create()` is a
     * point where all of them are certainly finished with.
     *
     * @var list<\Illuminate\Database\Connection>
     */
    private array $open = [];

    public function create(): Subject
    {
        $this->closeOpenConnections();

        return new CoreSubject(function (string $name, mixed ...$args): Tenant {
            $connection = $this->freshConnection();

            /**
             * The trailing four are pack data and arrive only on the `createTenant` path — which
             * did not consult this builder at all until IMPL-051. Forwarded rather than defaulted:
             * a pack asking for per-line tax rounding got per-voucher rounding here once, and the
             * two setups then computed different tax from the same input.
             *
             * `build()`'s ninth parameter is `$tenantId`, which `Tenant::inMemory` does not have —
             * hence the mapping rather than a spread.
             *
             * @var \Summae\Core\Substrate\Currency $currency
             */
            [$currency, $clock, $ids, $dimensions, $taxCodes, $taxProfile, $mappings, $granularity, $packIdentity, $actorAuthentication, $combinations] = $args + [
                1 => null, 2 => null, 3 => null, 4 => null, 5 => null, 6 => null,
                7 => 'perVoucher', 8 => null, 9 => null, 10 => null,
            ];

            /**
             * @var \Summae\Core\Substrate\Clock|null $clock
             * @var \Summae\Core\Substrate\IdGenerator|null $ids
             * @var \Summae\Core\Policies\Constraint\DimensionRegistry|null $dimensions
             * @var \Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry|null $taxCodes
             * @var \Summae\Core\Policies\Expansion\Tax\TaxProfile|null $taxProfile
             * @var \Summae\Core\Policies\Projection\Mapping\MappingRegistry|null $mappings
             * @var string|null $granularity
             * @var array{id: string, version: string}|null $packIdentity
             * @var array{declared: bool, method: string|null}|null $actorAuthentication
             * @var \Summae\Core\Policies\Constraint\AccountCombinationRegistry|null $combinations
             */
            return (new DatabaseTenantFactory($connection))->build(
                $name,
                $currency,
                $clock,
                $ids,
                $dimensions,
                $taxCodes,
                $taxProfile,
                $mappings,
                null,
                $granularity ?? 'perVoucher',
                $packIdentity,
                $actorAuthentication,
                $combinations,
            );
        });
    }

    private function freshConnection(): \Illuminate\Database\Connection
    {
        $driver = getenv('SUMMAE_DB_DRIVER') ?: 'sqlite';

        $capsule = new Capsule();

        if ($driver === 'pgsql') {
            $capsule->addConnection([
                'driver' => 'pgsql',
                'host' => getenv('SUMMAE_DB_HOST') ?: 'postgres',
                'port' => getenv('SUMMAE_DB_PORT') ?: '5432',
                'database' => getenv('SUMMAE_DB_DATABASE') ?: 'summae',
                'username' => getenv('SUMMAE_DB_USERNAME') ?: 'summae',
                'password' => getenv('SUMMAE_DB_PASSWORD') ?: 'summae',
            ]);
        } else {
            $capsule->addConnection([
                'driver' => 'sqlite',
                'database' => ':memory:',
                'foreign_key_constraints' => false,
            ]);
        }

        $connection = $capsule->getConnection();
        $schema = $connection->getSchemaBuilder();

        // Fresh state per fixture (Postgres: rebuild tables).
        SchemaInstaller::drop($schema);
        SchemaInstaller::create($schema);

        $this->open[] = $connection;

        return $connection;
    }

    private function closeOpenConnections(): void
    {
        foreach ($this->open as $connection) {
            $connection->disconnect();
        }

        $this->open = [];
    }
}
