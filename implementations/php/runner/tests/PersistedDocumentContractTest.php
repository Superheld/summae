<?php

declare(strict_types=1);

namespace Summae\Runner\Tests;

use Illuminate\Database\Capsule\Manager as Capsule;
use PHPUnit\Framework\TestCase;
use Summae\Laravel\Schema\SchemaInstaller;

/**
 * Gate for the half of the shared data format that never leaves through `journalExport` (IMPL-046).
 *
 * The root CLAUDE.md calls the adapters' JSON "the shared data format", and the contract obligations
 * say anything the engine reads is validated against `format.schema.json`. For two years that was
 * true of the exchange format and false of everything the adapters store as an aggregate: assets and
 * costing runs were undeclared, and on 2026-08-29 provisions, deferrals and inventory valuations
 * joined them — three new document kinds in a day, in a format that did not know they existed. The
 * cost was not theoretical: the first comparison of two engines' stored documents found PHP writing
 * an empty map as `[]` where Node wrote `{}`.
 *
 * So this test asks the question nothing asked: **does every table the adapter creates hold a
 * document the format declares?** Deliberately the *table* list rather than a hand-kept list of
 * document types — a sixth aggregate arrives as a table, and a table nobody declared is exactly what
 * this must notice.
 *
 * Two tables are columnar rather than one-document-per-row — `fiscal_years.periods` and
 * `tenants.config` — and were exceptions until format 0.11 declared both columns (IMPL-047). There
 * are no exceptions left, and the map for them went with the last one.
 *
 * The SAME checks live in the Node persisted-document-contract.test.ts.
 */
final class PersistedDocumentContractTest extends TestCase
{
    private const REPO_ROOT = __DIR__ . '/../../../..';

    /** table (without prefix) => the `$defs` keys describing the documents it stores. @var array<string, list<string>> */
    private const DECLARED = [
        'accounts' => ['account'],
        'journal_entries' => ['journalEntry'],
        'vouchers' => ['voucher'],
        'partners' => ['partner'],
        'open_items' => ['openItem'],
        'audit_log' => ['auditRecord'],
        'assets' => ['asset', 'assetState'],
        'costing_runs' => ['costingRun'],
        'provisions' => ['provision'],
        'deferrals' => ['deferral'],
        'inventory_valuations' => ['inventoryValuation'],
        'receivables_valuations' => ['receivablesValuation'],
        'fiscal_years' => ['fiscalYearPeriods'],
        'tenants' => ['tenantConfiguration'],
    ];

    /** @return list<string> */
    private static function installedTables(): array
    {
        $capsule = new Capsule();
        $capsule->addConnection([
            'driver' => 'sqlite',
            'database' => ':memory:',
            'foreign_key_constraints' => false,
        ]);
        $connection = $capsule->getConnection();
        SchemaInstaller::create($connection->getSchemaBuilder());

        /** @var list<object{name: string}> $rows */
        $rows = $connection->select("select name from sqlite_master where type = 'table'");

        $tables = [];
        foreach ($rows as $row) {
            $name = $row->name;
            if (str_starts_with($name, SchemaInstaller::PREFIX)) {
                $tables[] = substr($name, strlen(SchemaInstaller::PREFIX));
            }
        }
        sort($tables);

        return $tables;
    }

    /** @return list<string> */
    private static function schemaDefs(): array
    {
        $raw = (string) file_get_contents(self::REPO_ROOT . '/testing/testsuite/schema/format.schema.json');
        /** @var array{'$defs'?: array<string, mixed>} $schema */
        $schema = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);

        return array_map(strval(...), array_keys($schema['$defs'] ?? []));
    }

    public function testTheSchemaInstallsAndIsRead(): void
    {
        self::assertGreaterThan(10, count(self::installedTables()));
        self::assertGreaterThan(20, count(self::schemaDefs()));
    }

    public function testEveryTableTheAdapterCreatesHasADeclaredDocument(): void
    {
        $undeclared = array_values(array_filter(
            self::installedTables(),
            static fn (string $table): bool => !isset(self::DECLARED[$table]),
        ));

        self::assertSame(
            [],
            $undeclared,
            'these tables store documents the format does not declare (IMPL-046)',
        );
    }

    public function testTheMapNamesOnlyExistingDefinitions(): void
    {
        $defs = self::schemaDefs();
        $missing = [];
        foreach (self::DECLARED as $names) {
            foreach ($names as $name) {
                if (!in_array($name, $defs, true)) {
                    $missing[] = $name;
                }
            }
        }

        self::assertSame([], $missing, 'the map points at $defs the schema does not have');
    }

    public function testTheMapNamesOnlyExistingTables(): void
    {
        $tables = self::installedTables();
        $stale = array_values(array_filter(
            array_keys(self::DECLARED),
            static fn (string $table): bool => !in_array($table, $tables, true),
        ));

        self::assertSame([], $stale, 'the map names a table the schema installer does not create');
    }
}
