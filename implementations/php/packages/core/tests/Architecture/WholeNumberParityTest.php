<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Architecture;

use PHPUnit\Framework\TestCase;

/**
 * No `is_int()` may decide whether a JSON value is a whole number — that is `JsonNumber::asInteger`.
 *
 * **Why this is a guard and not a convention** (IMPL-054). JSON has no int/float split: `2026` and
 * `2026.0` are the same value, and `api-parameters.json` says under `types.integer` that both are
 * accepted. Node gets that for free — `JSON.parse` has already merged them and
 * `Number.isInteger(2026.0)` is true. PHP does not: `json_decode('2026.0')` yields a float and
 * `is_int()` answers "no" to a number the other engine took without blinking.
 *
 * `Parameters::asInteger` was built to end that, and its own docblock said the old idiom
 * `is_int($params['x'] ?? null) ? $params['x'] : <default>` was what it replaced. The replacement
 * reached eighteen call sites and stopped; **forty more kept the old idiom**, in both directions of
 * damage. `closePeriod {fiscalYear: 2026.0}` closed the period in Node and raised
 * `E_PERIOD_UNKNOWN` in PHP, so one engine's books moved and the other's did not. `createVoucher`
 * stored `economicYear` on one side and dropped it on the other, into a shared database. And
 * `gdpduExport {fiscalYear: 2026.0}` fell back to "all years" here while Node exported the one
 * asked for — over-disclosure on the data carrier handed to a tax auditor.
 *
 * None of it was visible to a green gate, because no fixture had ever written a whole-valued float.
 * That is the recurring shape and the reason for this file: **a helper published with a docblock
 * claiming it replaced an idiom, and nothing checking the claim** — the same failure as IMPL-050's
 * `ACCOUNT_SUBTYPES` ("a claim nothing checks goes stale") and IMPL-052's parity flags.
 *
 * There is no Node twin, and there should not be: `Number.isInteger` is already the rule. This
 * guards the side that can diverge, exactly like `JsonEncodingParityTest` next to it.
 */
final class WholeNumberParityTest extends TestCase
{
    /**
     * The `is_int()` calls that are NOT asking "is this JSON value a whole number", with the reason
     * each one is different. An entry that stops matching fails below rather than sitting here
     * forever.
     */
    private const array EXCEPTIONS = [
        'packages/core/src/Substrate/JsonNumber.php' =>
            'the rule itself — this is where the int branch of "is this a whole number" is written',
        'packages/core/src/Substrate/CanonicalJson.php' =>
            'RFC 8785 type dispatch: an int and a float serialise differently, so telling them apart is the point rather than the bug',
        'packages/core/src/DomainError.php' =>
            'echoing a rejected value back into the error payload — it reports what arrived, it does not interpret it',
        'packages/core/src/Policies/Projection/VatReturnProjection.php' =>
            'is_int($key) on an ARRAY KEY, not on a JSON value — PHP array keys really are int or string',
        'packages/core/src/Policies/Projection/EcSalesListProjection.php' =>
            'is_int($key) on an array key, same as VatReturnProjection',
        'packages/core/src/Policies/Projection/GdpduExportProjection.php' =>
            'is_int($value) || is_float($value) — formatting a number for the CSV, which accepts both and therefore asks about neither',
        'packages/laravel/src/Repository/DatabaseJournalRepository.php' =>
            'the result of a SQL MAX(), not a decoded JSON value — a driver may hand back a string and 0 is the documented start',
    ];

    public function testNoIsIntDecidesWhetherAJsonValueIsAWholeNumber(): void
    {
        $offenders = [];

        foreach (self::phpFiles() as $file) {
            $relative = self::relative($file);
            $lines = explode("\n", (string) file_get_contents($file));

            foreach ($lines as $index => $line) {
                if (!str_contains($line, 'is_int(')) {
                    continue;
                }
                // The word inside a docblock is prose about this rule, not a call.
                if (preg_match('/^\s*(\*|\/\/)/', $line) === 1) {
                    continue;
                }
                if (isset(self::EXCEPTIONS[$relative])) {
                    continue;
                }

                $offenders[] = sprintf('%s:%d  %s', $relative, $index + 1, trim($line));
            }
        }

        self::assertSame([], $offenders, sprintf(
            "is_int() must not decide whether a JSON value is a whole number — use JsonNumber::asInteger()\n%s",
            implode("\n", $offenders),
        ));
    }

    /**
     * An exception that no longer matches anything is a stale exception, and a stale exception is
     * how an allowlist quietly turns into a blanket.
     */
    public function testEveryExceptionStillHasAnIsIntInIt(): void
    {
        $root = dirname(__DIR__, 4);

        foreach (self::EXCEPTIONS as $relative => $reason) {
            $path = $root . '/' . $relative;
            self::assertFileExists($path, sprintf('exception names a file that is gone: %s', $relative));
            self::assertStringContainsString('is_int(', (string) file_get_contents($path), sprintf(
                'exception "%s" has no is_int() left — delete the entry (%s)',
                $relative,
                $reason,
            ));
        }
    }

    /** @return list<string> */
    private static function phpFiles(): array
    {
        $root = dirname(__DIR__, 4);
        $files = [];

        foreach (['packages/core/src', 'packages/cli/src', 'packages/laravel/src', 'runner/src'] as $dir) {
            $path = $root . '/' . $dir;
            if (!is_dir($path)) {
                continue;
            }
            $iterator = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator($path));
            foreach ($iterator as $file) {
                if ($file instanceof \SplFileInfo && $file->isFile() && $file->getExtension() === 'php') {
                    $files[] = $file->getPathname();
                }
            }
        }

        sort($files);
        self::assertNotEmpty($files, 'no PHP sources found — the paths above have moved');

        return $files;
    }

    private static function relative(string $file): string
    {
        $root = dirname(__DIR__, 4) . '/';

        return str_starts_with($file, $root) ? substr($file, strlen($root)) : $file;
    }
}
