<?php

declare(strict_types=1);

namespace Summae\Core\Substrate;

/**
 * Reading a JSON number the way JSON means it — a PHP-only helper, and the asymmetry is the point.
 *
 * **JSON has no int/float split.** `2026` and `2026.0` are the same value, and the parameter
 * contract (`testing/testsuite/schema/api-parameters.json`, `types.integer`) says so out loud:
 * both are accepted. Node gets that for free, because `JSON.parse` has already merged them and
 * `Number.isInteger(2026.0)` is true. PHP does not: `json_decode('2026.0')` yields a float, and
 * `is_int()` answers "no" to a number the other engine accepted an hour ago.
 *
 * That is why there is no Node twin of this file, and why its absence is not drift. It is the same
 * shape as `CanonicalJson::utf16SortKey`, which also exists only here: work PHP has to do to reach
 * the behaviour Node's runtime already has. The *behaviour* mirrors 1:1; the code cannot.
 *
 * **Why it lives in the substrate rather than beside the parameter readers.** It is needed in
 * `Records\AuditFilter` and `Partner\PartnerService` as much as in a projection, and `Records` may
 * not import `Policies` (`SubstrateBoundaryTest`). One rule, one place, importable from every layer
 * — `Policies\Projection\Parameters::asInteger` delegates here rather than carrying a second copy.
 *
 * **The bound is Node's, not PHP's.** Beyond 2^53-1 a JS number is no longer an exact integer while
 * a PHP int still is, so an integer this side could hold and the other side could not represent
 * would be accepted here and rounded there — same input, different answer, which is the one thing
 * the equivalence policy forbids.
 *
 * A *fractional* float is not a whole number in either language and is never rounded into shape: a
 * year is not something to be rounded (IMPL-054).
 */
final class JsonNumber
{
    /** Beyond 2^53-1 a JS number is no longer an exact integer while a PHP int still is. */
    public const int MAX_SAFE_INTEGER = 9007199254740991;

    /** The whole number this JSON value spells, or null if it does not spell one. */
    public static function asInteger(mixed $value): ?int
    {
        if (is_int($value)) {
            return abs($value) <= self::MAX_SAFE_INTEGER ? $value : null;
        }

        if (is_float($value) && $value === floor($value) && abs($value) <= (float) self::MAX_SAFE_INTEGER) {
            return (int) $value;
        }

        return null;
    }

    /** The whole number this JSON value spells, or the caller's documented default. */
    public static function integerOr(mixed $value, int $fallback): int
    {
        return self::asInteger($value) ?? $fallback;
    }
}
