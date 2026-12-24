<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Connection;
use PHPUnit\Framework\TestCase;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;
use Summae\Core\Substrate\Currency;
use Summae\Core\Tenant;
use Summae\Laravel\DatabaseTenantFactory;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * NF-6 where it can actually fail: several operating-system processes, one set of books (IMPL-062).
 *
 * The core's own NF-6 test posts a thousand entries from a single thread and proves that numbers
 * are handed out without gaps. It says nothing about two writers reading the same next number, and
 * nothing at all about the audit trail, whose head has the identical problem — an append-only
 * chain that forks once reports manipulation for ever after, because it cannot be repaired.
 *
 * Runs on a SQLite file, and on Postgres with `SUMMAE_DB_DRIVER=pgsql` — the lock is a different
 * one there, so the second run is not a repetition of the first.
 *
 * Node twin: `packages/knex/test/concurrent-writers.test.ts`.
 */
final class ConcurrentWritersTest extends TestCase
{
    private string $file;

    /** @var array<string, mixed> */
    private array $config;

    private Tenant $tenant;

    protected function setUp(): void
    {
        $this->file = (string) tempnam(sys_get_temp_dir(), 'summae-concurrent-');
        $this->config = getenv('SUMMAE_DB_DRIVER') === 'pgsql'
            ? [
                'driver' => 'pgsql',
                'host' => getenv('SUMMAE_DB_HOST') ?: 'postgres',
                'port' => getenv('SUMMAE_DB_PORT') ?: '5432',
                'database' => getenv('SUMMAE_DB_DATABASE') ?: 'summae',
                'username' => getenv('SUMMAE_DB_USERNAME') ?: 'summae',
                'password' => getenv('SUMMAE_DB_PASSWORD') ?: 'summae',
            ]
            : ['driver' => 'sqlite', 'database' => $this->file];

        $connection = $this->connect();
        SchemaInstaller::drop($connection->getSchemaBuilder());
        SchemaInstaller::create($connection->getSchemaBuilder());

        $this->tenant = (new DatabaseTenantFactory($connection))->build('Concurrent GmbH', Currency::of('EUR'));
        $ops = new TenantOperations($this->tenant);
        $ops->execute('createFiscalYear', ['year' => 2026, 'start' => '2026-01-01', 'end' => '2026-12-31']);
        $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset']);
        $ops->execute('createAccount', ['number' => '8400', 'name' => 'Revenue', 'type' => 'revenue']);
    }

    protected function tearDown(): void
    {
        @unlink($this->file);
    }

    public function testEveryPostingArrivesNumberedWithoutGapsOnAnUnbrokenTrail(): void
    {
        $processes = 6;
        $each = 10;

        $running = [];
        for ($i = 0; $i < $processes; ++$i) {
            $process = proc_open(
                [
                    PHP_BINARY,
                    __DIR__ . '/Support/concurrent-writer.php',
                    json_encode($this->config, JSON_THROW_ON_ERROR),
                    $this->tenant->id->value,
                    'P' . $i,
                    (string) $each,
                ],
                [1 => ['pipe', 'w'], 2 => ['pipe', 'w']],
                $pipes,
            );
            self::assertIsResource($process);
            $running[] = [$process, $pipes];
        }
        foreach ($running as [$process, $pipes]) {
            $output = stream_get_contents($pipes[1]) . stream_get_contents($pipes[2]);
            self::assertSame(0, proc_close($process), $output);
        }

        $sequence = array_map(static fn ($entry): int => $entry->sequenceNumber, [...$this->tenant->journal->all()]);
        self::assertSame(range(1, $processes * $each), $sequence);
        self::assertCount($processes * $each, [...$this->tenant->vouchers->all()]);

        $trail = (new TenantOperations($this->tenant))->project('auditTrailIntegrity', []);
        self::assertTrue($trail['intact'] ?? null);
        self::assertSame([], $trail['breaks'] ?? null);
    }

    public function testAWriterThatCannotGetItsTurnIsToldSoAndHasWrittenNothing(): void
    {
        $impatient = $this->connect();
        $impatient->statement($impatient->getDriverName() === 'pgsql' ? "set lock_timeout = '1ms'" : 'PRAGMA busy_timeout = 0');
        $ops = new TenantOperations(
            (new DatabaseTenantFactory($impatient))->build(tenantId: $this->tenant->id),
        );
        $post = static fn (): array => $ops->execute('createPartner', ['name' => 'Kunde AG', 'kind' => 'customer']);

        $code = $this->tenant->atomically(static function () use ($post): ?string {
            try {
                $post();
            } catch (DomainError $error) {
                return $error->errorCode;
            }

            return null;
        });
        self::assertSame('E_WRITE_CONFLICT', $code);
        self::assertSame([], $this->tenant->partners->all());

        // Nothing is stuck: the same call goes through once the other writer is done.
        $post();
        self::assertCount(1, $this->tenant->partners->all());
    }

    /** The six configuration blocks share one row; each used to be written back from memory, whole. */
    public function testConfigurationSetByOneProcessSurvivesAChangeMadeByAnother(): void
    {
        $open = fn (): Tenant => (new DatabaseTenantFactory($this->connect()))->build(tenantId: $this->tenant->id);
        $other = $open();

        (new TenantOperations($other))->execute('defineDimensionType', ['code' => 'project']);
        (new TenantOperations($this->tenant))->execute('defineDimensionType', ['code' => 'costCenter']);
        (new TenantOperations($other))->execute('defineDimensionValue', ['type' => 'project', 'code' => 'P1']);

        self::assertSame(
            [
                'types' => [['code' => 'costCenter'], ['code' => 'project']],
                'values' => [['typeCode' => 'project', 'code' => 'P1']],
            ],
            $open()->ledger->dimensionRegistry()->toData(),
        );
    }

    private function connect(): Connection
    {
        $capsule = new Capsule();
        $capsule->addConnection($this->config);

        return $capsule->getConnection();
    }
}
