<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

use Summae\Core\Substrate\Exception\InvalidValue;

/**
 * The one rule for ordering a domain string, in both languages (IMPL-053).
 *
 * **The rule is UTF-16 code-unit order**, and it is not a taste: RFC 8785 §3.2.3 already forces it
 * on the data format, so canonical JSON sorts its object keys that way. A second rule for the values
 * *inside* that JSON would mean summae orders by one convention and serialises by another.
 *
 * **Why PHP needs a class for what JS gets from `<`.** Node compares strings by UTF-16 code unit
 * (`a < b`); PHP's `strcmp` compares UTF-8 **bytes**, which is Unicode **code point** order. The two
 * agree across the whole BMP and disagree above it, because UTF-8 keeps astral characters after
 * U+FFFF while UTF-16 spells them as surrogates in `D800..DFFF`, ahead of `E000..FFFF`. So
 * `U+1F600` sorts *before* `U+FF01` in Node and *after* it in PHP — and account numbers accept any
 * character that is not whitespace or a control character, partner names accept anything at all.
 * Both feed `journalExport`'s `accounts` and `partners` streams, whose bytes are hashed into the
 * manifest. A divergence there is a cross-language mismatch on the normative export.
 *
 * The conversion already existed as `CanonicalJson`'s private `utf16SortKey`, written for exactly
 * this reason and used in exactly one method, while `AccountNumber::compareTo`, `Uuid::compareTo`
 * and every partner sort kept the plain comparison. It lives here now and the serialiser calls it,
 * so there is one rule rather than one rule and one exception.
 *
 * The same shape as {@see JsonNumber} and {@see JsonInput}: work this side has to do to reach the
 * behaviour the other side gets from its runtime, named once so it cannot be forgotten twice.
 *
 * Node twin: `core/src/substrate/string-order.ts`, which is `<` with a docblock — there is nothing
 * to compute over there, and the name exists so the rule is greppable in both trees.
 */
final class StringOrder
{
    /**
     * Order two domain strings. Returns -1, 0 or 1, so it can be handed straight to `usort`.
     *
     * Equal strings are answered without converting either one, which is the common case in a sort
     * over account numbers that share a prefix.
     */
    public static function compare(string $a, string $b): int
    {
        if ($a === $b) {
            return 0;
        }

        // ASCII is identical under both encodings, so the whole conversion is skippable for the
        // overwhelming majority of real account numbers, codes and IDs.
        if (self::isAscii($a) && self::isAscii($b)) {
            return strcmp($a, $b) <=> 0;
        }

        return strcmp(self::sortKey($a), self::sortKey($b)) <=> 0;
    }

    /**
     * UTF-16BE byte sequence of a UTF-8 string: byte-wise comparison on it is exactly comparison by
     * UTF-16 code unit (surrogate pairs sort before U+E000..U+FFFF).
     *
     * Public because `CanonicalJson` sorts *keys by a key* rather than pairwise, and computing the
     * conversion once per key is the difference between O(n log n) conversions and O(n).
     */
    public static function sortKey(string $utf8): string
    {
        if (preg_match('//u', $utf8) !== 1) {
            throw new InvalidValue('String is not valid UTF-8');
        }

        $units = '';
        $length = strlen($utf8);
        $i = 0;

        while ($i < $length) {
            $byte = ord($utf8[$i]);

            if ($byte < 0x80) {
                $codepoint = $byte;
                $i += 1;
            } elseif (($byte & 0xE0) === 0xC0) {
                $codepoint = (($byte & 0x1F) << 6)
                    | (ord($utf8[$i + 1]) & 0x3F);
                $i += 2;
            } elseif (($byte & 0xF0) === 0xE0) {
                $codepoint = (($byte & 0x0F) << 12)
                    | ((ord($utf8[$i + 1]) & 0x3F) << 6)
                    | (ord($utf8[$i + 2]) & 0x3F);
                $i += 3;
            } else {
                $codepoint = (($byte & 0x07) << 18)
                    | ((ord($utf8[$i + 1]) & 0x3F) << 12)
                    | ((ord($utf8[$i + 2]) & 0x3F) << 6)
                    | (ord($utf8[$i + 3]) & 0x3F);
                $i += 4;
            }

            if ($codepoint < 0x10000) {
                $units .= pack('n', $codepoint);
            } else {
                $codepoint -= 0x10000;
                $units .= pack('n', 0xD800 | ($codepoint >> 10));
                $units .= pack('n', 0xDC00 | ($codepoint & 0x3FF));
            }
        }

        return $units;
    }

    private static function isAscii(string $value): bool
    {
        return preg_match('/[\x80-\xFF]/', $value) !== 1;
    }
}
