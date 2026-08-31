<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Substrate;

use PHPUnit\Framework\TestCase;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\CanonicalJson;
use Summae\Core\Substrate\StringOrder;

/**
 * IMPL-053: the one ordering rule, asserted against the same expectations as its Node twin.
 *
 * Every case here is written so that `string-order.test.ts` can assert **the same answer**. That is
 * the whole point: the defect was two comparators that were each individually documented and
 * correct — `strcmp` said "code point", `<` said "code unit" — and no test in either tree that
 * asked them the same question.
 */
final class StringOrderTest extends TestCase
{
    /** ASCII is identical under both encodings, so the fast path must not change any answer. */
    public function testAsciiOrdersByteWise(): void
    {
        self::assertSame(-1, StringOrder::compare('0420', '1200'));
        self::assertSame(-1, StringOrder::compare('1200', '8400'));
        self::assertSame(0, StringOrder::compare('8400', '8400'));
        self::assertSame(1, StringOrder::compare('9', '10'), 'string order, not numeric');
        // Case matters and upper case wins, because this is bytes and not a locale: the shape the
        // Node `localeCompare` in assetSchedule got wrong, with no astral character in sight.
        self::assertSame(-1, StringOrder::compare('A100', 'a050'));
    }

    /**
     * The divergence itself. U+1F600 is a surrogate pair `D83D DE00` in UTF-16 and the four bytes
     * `F0 9F 98 80` in UTF-8, so it sorts **before** U+FF01 by code unit and **after** it by byte.
     * `strcmp` answered the second; Node answers the first; the format (RFC 8785) requires the first.
     */
    public function testAstralCharactersSortBeforeTheTopOfTheBmp(): void
    {
        self::assertSame(-1, StringOrder::compare("\u{1F600}", "\u{FF01}"));
        self::assertSame(1, StringOrder::compare("\u{FF01}", "\u{1F600}"));
        self::assertSame(
            1,
            strcmp("\u{1F600}", "\u{FF01}") <=> 0,
            'the old rule gave the opposite answer — if this ever changes, PHP itself did',
        );
    }

    /** Below the BMP the two conventions agree, and nothing that ships today reaches above it. */
    public function testTheTwoConventionsAgreeAcrossTheWholeBmp(): void
    {
        // Written out rather than derived, so the Node twin can assert the identical numbers — and
        // note they are not alphabetical: this is code-unit order, so 'Ä' (U+00C4) follows 'B'.
        $pairs = [['Ä', 'B', 1], ['ß', 'z', 1], ['é', 'f', 1], ["\u{4E2D}", "\u{FF01}", -1]];

        foreach ($pairs as [$left, $right, $expected]) {
            self::assertSame($expected, StringOrder::compare($left, $right));
            self::assertSame(
                $expected,
                strcmp($left, $right) <=> 0,
                sprintf('%s vs %s is a BMP pair, where the two conventions must still agree', $left, $right),
            );
        }
    }

    public function testTheRuleIsTotalAndAntisymmetric(): void
    {
        $values = ['', '0', '00', '1200', 'Ä', 'z', "\u{FF01}", "\u{1F600}", "\u{1F600}a"];

        foreach ($values as $a) {
            self::assertSame(0, StringOrder::compare($a, $a));
            foreach ($values as $b) {
                self::assertSame(
                    -StringOrder::compare($b, $a),
                    StringOrder::compare($a, $b),
                    sprintf('%s vs %s is not antisymmetric', bin2hex($a), bin2hex($b)),
                );
            }
        }
    }

    /** A prefix sorts before the string that extends it, in both directions of the fast path. */
    public function testAPrefixSortsFirst(): void
    {
        self::assertSame(-1, StringOrder::compare('12', '120'));
        self::assertSame(-1, StringOrder::compare("\u{1F600}", "\u{1F600}a"));
    }

    /**
     * The reason the rule is UTF-16 and not code points: the serialiser already is, so a second
     * convention for values would order the books by one rule and write them by another.
     */
    public function testTheSerialiserUsesTheSameRule(): void
    {
        $json = CanonicalJson::encode(["\u{FF01}" => 1, "\u{1F600}" => 2]);

        self::assertStringStartsWith('{"' . "\u{1F600}" . '"', $json);
    }

    /** An account number may carry an astral character, which is why any of this is reachable. */
    public function testAnAccountNumberOrdersByTheRule(): void
    {
        $emoji = AccountNumber::of("\u{1F600}00");
        $fullwidth = AccountNumber::of("\u{FF01}00");

        self::assertSame(-1, $emoji->compareTo($fullwidth));
        self::assertSame(1, $fullwidth->compareTo($emoji));
    }
}
