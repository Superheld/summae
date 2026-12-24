<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

use Summae\Core\DomainError;

/**
 * Decoding caller JSON without losing the object/array distinction — PHP only, and the asymmetry is
 * the point (IMPL-055).
 *
 * **What went wrong.** `json_decode($raw, true)` turns a JSON *object* with the keys `"0"`, `"1"`,
 * … into a PHP array that `array_is_list()` calls a list. So `{"0":a,"1":b}` was indistinguishable
 * from `[a,b]` by the time the parameter contract looked at it, and a posting sent as
 *
 *     "lines": {"0": {…}, "1": {…}}
 *
 * was **accepted here and refused by Node** (`Array.isArray({"0":…})` is false). One engine wrote a
 * journal entry, gave it a sequence number, put it in the trial balance and hashed it into the
 * `journalExport` manifest; the other answered `E_INPUT_INVALID` and had an empty ledger. Two
 * engines on one contract, disagreeing about whether the books contain a posting.
 *
 * It was **order-dependent** on top of that: `{"1":b,"0":a}` was correctly refused, because PHP
 * only calls the array a list when the keys arrive in order. Whether a voucher was booked depended
 * on how the client had sorted its JSON keys.
 *
 * **The fix, and why it is shaped like this.** The distinction exists in the JSON text and nowhere
 * after `json_decode(…, true)`, so it has to be caught while it still exists: decode with objects
 * (`stdClass`), walk the tree, refuse a `stdClass` whose keys spell `0`, `1`, `2`, …, and only then
 * convert to the arrays the core reads. The core's API takes PHP arrays and always will — in PHP
 * `['a','b']` *is* a list, full stop — so the honest place for this is the JSON boundary rather
 * than the type check.
 *
 * **What is refused is narrow on purpose:** only an object whose keys form the exact sequence
 * `0…n-1`, which is the one shape that is ambiguous. `{"2":x}` and `{"a":1}` and any object with a
 * non-numeric key pass through untouched, because none of them can be mistaken for a list.
 *
 * There is no Node twin. `JSON.parse` keeps `{}` and `[]` apart natively, which is why that side
 * was right all along — the same shape as `JsonNumber` and `CanonicalJson::utf16SortKey`: work PHP
 * has to do to reach the behaviour Node's runtime already has.
 */
final class JsonInput
{
    private function __construct()
    {
    }

    /**
     * Decode caller JSON to the arrays the core reads, refusing what PHP cannot tell apart.
     *
     * @throws \JsonException on malformed JSON — the caller decides which error code that is
     * @throws DomainError    on an object whose keys spell a list
     */
    public static function decode(string $raw, string $subject): mixed
    {
        return self::convert(json_decode($raw, false, 512, JSON_THROW_ON_ERROR), $subject, '');
    }

    private static function convert(mixed $value, string $subject, string $path): mixed
    {
        if ($value instanceof \stdClass) {
            /** @var array<string, mixed> $members */
            $members = get_object_vars($value);

            if (self::spellsAList($members)) {
                throw new DomainError('E_INPUT_INVALID', sprintf(
                    '%s: %s is a JSON object with the keys of a list — send an array, or keys that are not 0, 1, 2, …',
                    $subject,
                    $path === '' ? 'the payload' : $path,
                ), ['path' => $path]);
            }

            $out = [];
            foreach ($members as $key => $member) {
                $out[$key] = self::convert($member, $subject, self::join($path, (string) $key));
            }

            return $out;
        }

        if (is_array($value)) {
            $out = [];
            foreach ($value as $index => $member) {
                $out[$index] = self::convert($member, $subject, self::join($path, (string) $index));
            }

            return $out;
        }

        return $value;
    }

    /**
     * Do these keys spell `0`, `1`, `2`, … in order? That is exactly the shape `json_decode` would
     * have handed on as a list, and nothing else is refused.
     *
     * The empty object is deliberately NOT a list here: `{}` and `[]` already collapse into the
     * same value in PHP, and both languages accept an empty one where an object is declared.
     *
     * @param array<string, mixed> $members
     */
    private static function spellsAList(array $members): bool
    {
        if ($members === []) {
            return false;
        }

        // Compared as STRINGS, and that is not pedantry: `get_object_vars` hands back a PHP array,
        // and PHP silently casts a numeric string key to an int on the way in — so `"0"` arrives
        // here as `0` and a strict comparison against `"0"` answers "not a list" for exactly the
        // shape this class exists to catch. The first version of this method did that.
        $expected = 0;
        foreach (array_keys($members) as $key) {
            if ((string) $key !== (string) $expected) {
                return false;
            }
            $expected++;
        }

        return true;
    }

    private static function join(string $path, string $segment): string
    {
        return $path === '' ? $segment : $path . '.' . $segment;
    }
}
