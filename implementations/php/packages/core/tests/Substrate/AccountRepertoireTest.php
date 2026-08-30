<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Substrate;

use PHPUnit\Framework\TestCase;
use Summae\Core\Substrate\AccountSubtype;
use Summae\Core\Substrate\AccountType;

/**
 * Two closed repertoires, one shared declaration. `AccountSubtype` carries a long note saying why a
 * closed list is safer than a free string — and nothing held the list itself against anything. It
 * went stale the same week: format 0.10 added `inventory` and `provision` to the engine and to two
 * shipped packs, the CHANGELOG announced the growth "from eleven to thirteen", and
 * `format.schema.json` went on declaring eleven for two weeks with every gate green (IMPL-050).
 *
 * The schema is the shared source, so it is what both languages compare against — the same
 * arrangement `api-parameters.json` has with the parameter constants, and for the same reason: two
 * hand-kept lists agree until they do not, three lists against one file cannot drift silently.
 * ORDER matters as well as membership: these lists are reported to embeddings that build a select
 * out of them, and a repertoire that reshuffles between versions is a repertoire nobody can pin.
 *
 * The SAME check lives in the Node account-repertoire.test.ts.
 */
final class AccountRepertoireTest extends TestCase
{
    /** @return array{type: list<string>, subtype: list<string>} */
    private static function declared(): array
    {
        $path = __DIR__ . '/../../../../../../testing/testsuite/schema/format.schema.json';
        $raw = file_get_contents($path);
        self::assertIsString($raw, 'schema not readable: ' . $path);

        $decoded = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        self::assertIsArray($decoded);

        $defs = $decoded['$defs'] ?? null;
        self::assertIsArray($defs);
        $account = $defs['account'] ?? null;
        self::assertIsArray($account);
        $properties = $account['properties'] ?? null;
        self::assertIsArray($properties);
        /** @var array<string, mixed> $properties */

        return [
            'type' => self::enumOf($properties, 'type'),
            'subtype' => self::enumOf($properties, 'subtype'),
        ];
    }

    /**
     * @param array<string, mixed> $properties
     *
     * @return list<string>
     */
    private static function enumOf(array $properties, string $field): array
    {
        $declaration = $properties[$field] ?? null;
        self::assertIsArray($declaration);
        $values = $declaration['enum'] ?? null;
        self::assertIsArray($values);

        $out = [];
        foreach ($values as $value) {
            self::assertIsString($value);
            $out[] = $value;
        }

        return $out;
    }

    public function testTheFiveTypesEqualTheOnesTheFormatDeclares(): void
    {
        self::assertSame(
            self::declared()['type'],
            array_map(static fn (AccountType $t): string => $t->value, AccountType::cases()),
        );
    }

    public function testTheThirteenSubtypesEqualTheOnesTheFormatDeclares(): void
    {
        self::assertSame(
            self::declared()['subtype'],
            array_map(static fn (AccountSubtype $s): string => $s->value, AccountSubtype::cases()),
        );
    }
}
