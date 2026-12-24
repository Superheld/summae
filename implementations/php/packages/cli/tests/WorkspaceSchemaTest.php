<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\TestCase;
use Summae\Cli\Workspace;

/**
 * Books made by an older version of the CLI gain what has been added since (IMPL-079). Node twin:
 * workspace-schema.test.ts.
 */
final class WorkspaceSchemaTest extends TestCase
{
    public function testBringsTheDatabaseOfAnOlderVersionUpToDateWhenItIsOpened(): void
    {
        $dir = sys_get_temp_dir() . '/summae-schema-' . bin2hex(random_bytes(4));
        mkdir($dir);
        Workspace::in($dir)->initialize('Old Ltd', 'EUR', []);
        $db = new \PDO('sqlite:' . $dir . '/summae.sqlite');
        $db->exec('ALTER TABLE summae_journal_entries DROP COLUMN tax_period; DROP TABLE summae_provisions;');

        Workspace::in($dir)->tenant();

        self::assertSame(1, self::rowsIn($db, "pragma_table_info('summae_journal_entries') WHERE name = 'tax_period'"));
        self::assertSame(1, self::rowsIn($db, "sqlite_master WHERE name = 'summae_provisions'"));
    }

    private static function rowsIn(\PDO $db, string $from): mixed
    {
        $statement = $db->query('SELECT count(*) FROM ' . $from);
        self::assertNotFalse($statement);

        return $statement->fetchColumn();
    }
}
