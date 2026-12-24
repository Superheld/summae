<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Substrate;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Summae\Core\DomainError;
use Summae\Core\Substrate\JsonInput;

/**
 * IMPL-055: an object whose keys spell a list must not become one.
 *
 * `json_decode($raw, true)` turns `{"0":a,"1":b}` into a PHP array that `array_is_list()` calls a
 * list, so a posting whose `lines` arrived as a numeric-keyed object was **booked here and refused
 * by Node**. One engine had a journal entry with a sequence number in its `journalExport` manifest;
 * the other had an empty ledger and an `E_INPUT_INVALID`.
 *
 * There is no Node twin of this file, because `JSON.parse` keeps `{}` and `[]` apart natively —
 * this guards the side that can lose the distinction.
 */
final class JsonInputTest extends TestCase
{
    public function testDecodesAnOrdinaryPayloadIntoArrays(): void
    {
        self::assertSame(
            ['entryDate' => '2026-03-01', 'lines' => [['account' => '1200']]],
            JsonInput::decode('{"entryDate":"2026-03-01","lines":[{"account":"1200"}]}', 'test'),
        );
    }

    /** @return array<string, array{0: string, 1: string}> */
    public static function listShapedObjects(): array
    {
        return [
            'at the top level' => ['{"0":"a","1":"b"}', 'the payload'],
            'nested one deep' => ['{"lines":{"0":{"a":1},"1":{"a":2}}}', 'lines'],
            'a single member' => ['{"lines":{"0":{"a":1}}}', 'lines'],
            'inside a real array' => ['{"lines":[{"dimensions":{"0":{"type":"x"}}}]}', 'lines.0.dimensions'],
        ];
    }

    #[DataProvider('listShapedObjects')]
    public function testRefusesAnObjectWhoseKeysSpellAList(string $json, string $path): void
    {
        try {
            JsonInput::decode($json, 'test');
            self::fail(sprintf('%s was accepted', $json));
        } catch (DomainError $e) {
            self::assertSame('E_INPUT_INVALID', $e->errorCode);
            self::assertStringContainsString($path, $e->getMessage());
        }
    }

    /**
     * The trap that made the first version of this check inert, pinned so it cannot come back:
     * `get_object_vars` hands back a PHP array and PHP casts a numeric string key to an **int** on
     * the way in, so `"0"` arrives as `0`. A strict `!==` against `"0"` therefore answered "not a
     * list" for precisely the shape the class exists to catch, and every test above passed for the
     * wrong reason until the comparison was made on the string form.
     */
    public function testTheNumericKeysAreComparedAsStringsRatherThanIdentically(): void
    {
        $this->expectException(DomainError::class);
        JsonInput::decode('{"lines":{"0":1,"1":2,"2":3}}', 'test');
    }

    /** @return array<string, array{0: string}> */
    public static function unambiguousObjects(): array
    {
        return [
            'ordinary keys' => ['{"a":1,"b":2}'],
            'the empty object' => ['{}'],
            'keys that do not start at zero' => ['{"1":"a","2":"b"}'],
            'keys out of order' => ['{"1":"b","0":"a"}'],
            'a gap in the sequence' => ['{"0":"a","2":"b"}'],
            'a numeric key beside a word' => ['{"0":"a","name":"b"}'],
            'a single non-zero key' => ['{"2":"x"}'],
        ];
    }

    /**
     * Narrow on purpose. Only the exact sequence `0…n-1` is ambiguous — everything here survives
     * `json_decode(…, true)` as a non-list array and can never be mistaken for one, so refusing it
     * would forbid input that has nothing wrong with it.
     */
    #[DataProvider('unambiguousObjects')]
    public function testLetsThroughEveryObjectThatCannotBeMistakenForAList(string $json): void
    {
        $decoded = JsonInput::decode($json, 'test');

        self::assertIsArray($decoded);
    }

    public function testAnEmptyObjectAndAnEmptyArrayStayIndistinguishableAsTheyAlreadyWere(): void
    {
        self::assertSame([], JsonInput::decode('{}', 'test'));
        self::assertSame([], JsonInput::decode('[]', 'test'));
    }

    public function testScalarsPassThroughUntouched(): void
    {
        self::assertSame(5, JsonInput::decode('5', 'test'));
        self::assertSame('x', JsonInput::decode('"x"', 'test'));
        self::assertNull(JsonInput::decode('null', 'test'));
        self::assertTrue(JsonInput::decode('true', 'test'));
    }

    public function testMalformedJsonStaysAJsonExceptionSoTheCallerPicksTheCode(): void
    {
        $this->expectException(\JsonException::class);
        JsonInput::decode('{"a":', 'test');
    }
}
