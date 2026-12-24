<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Architecture;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/**
 * No raw string comparison may order a domain value — that is `StringOrder::compare` (IMPL-053).
 *
 * **Why this side carries the strict guard and Node's twin carries a lighter one.** PHP's `strcmp`
 * is UTF-8 **byte** order, which is Unicode **code point** order; `sort($x, SORT_STRING)` and a bare
 * `sort($x)` over strings are the same rule under other names. Node's `<` is UTF-16 **code unit**
 * order. The two agree across the whole BMP and disagree above it, so a `strcmp` that creeps back in
 * is a silent cross-language divergence on `journalExport`'s `accounts` and `partners` streams —
 * whose bytes are hashed into the manifest. Over there, the wrong thing has to be *reached for*
 * (`localeCompare`); here it is what the language hands you.
 *
 * The project had already solved this once and forgotten: `CanonicalJson` carried a private
 * `utf16SortKey`, written because `strcmp` would answer differently from Node, and used in exactly
 * one method while every other comparator kept the plain call. **A rule with one user is a rule with
 * one exception**, which is the shape this guard exists to prevent — the same failure as
 * `WholeNumberParityTest` next to it (a helper published with a docblock claiming it replaced an
 * idiom, and nothing checking the claim).
 */
final class StringOrderParityTest extends TestCase
{
    /**
     * The raw comparisons that are NOT ordering a domain string, with the reason each is different.
     * An entry that stops matching fails below rather than sitting here forever.
     */
    private const array EXCEPTIONS = [
        'packages/core/src/Substrate/StringOrder.php' =>
            'the rule itself — the byte comparison of two converted UTF-16 keys is what the rule IS',
        'packages/core/src/Substrate/CanonicalJson.php' =>
            'compares keys already converted by StringOrder::sortKey, so the bytes it sees are UTF-16 and byte order is the correct order',
    ];

    /** @return array<string, array{string, string}> */
    public static function forbidden(): array
    {
        return [
            'strcmp' => ['/\bstrcmp\s*\(/', 'strcmp() is UTF-8 byte order — use StringOrder::compare()'],
            'SORT_STRING' => ['/\bSORT_STRING\b/', 'SORT_STRING is strcmp under another name — usort() with StringOrder::compare(...)'],
            'bare sort' => ['/(?<![a-z])sort\s*\(\s*\$[A-Za-z_][A-Za-z0-9_]*\s*\)\s*;/', 'a bare sort() over strings is strcmp — usort() with StringOrder::compare(...)'],
        ];
    }

    #[DataProvider('forbidden')]
    public function testNoRawStringComparisonOrdersADomainValue(string $pattern, string $why): void
    {
        $offenders = [];

        foreach (self::phpFiles() as $file) {
            $relative = self::relative($file);
            if (isset(self::EXCEPTIONS[$relative])) {
                continue;
            }

            foreach (explode("\n", (string) file_get_contents($file)) as $index => $line) {
                // The name inside a docblock is prose about this rule, not a call.
                if (preg_match('/^\s*(\*|\/\/)/', $line) === 1) {
                    continue;
                }
                if (preg_match($pattern, $line) === 1) {
                    $offenders[] = sprintf('%s:%d  %s', $relative, $index + 1, trim($line));
                }
            }
        }

        self::assertSame([], $offenders, $why . "\n" . implode("\n", $offenders));
    }

    /** An exception that no longer matches anything is how an allowlist quietly turns into a blanket. */
    public function testEveryExceptionStillNeedsToBeOne(): void
    {
        $root = dirname(__DIR__, 4);

        foreach (self::EXCEPTIONS as $relative => $reason) {
            $path = $root . '/' . $relative;
            self::assertFileExists($path, sprintf('exception names a file that is gone: %s', $relative));
            self::assertStringContainsString('strcmp(', (string) file_get_contents($path), sprintf(
                'exception "%s" has no raw comparison left — delete the entry (%s)',
                $relative,
                $reason,
            ));
        }
    }

    /**
     * The positive half: the rule is not merely unviolated, it is actually reached. A guard that
     * only forbids passes just as well over a tree where nobody sorts anything.
     */
    public function testTheRuleIsUsedAcrossTheStack(): void
    {
        $users = [];

        foreach (self::phpFiles() as $file) {
            if (str_contains((string) file_get_contents($file), 'StringOrder::')) {
                $users[] = self::relative($file);
            }
        }

        self::assertGreaterThan(20, count($users), 'the rule reaches almost nothing — was it swept out?');

        foreach (['packages/core/src', 'packages/laravel/src', 'runner/src'] as $tree) {
            $inTree = array_filter($users, static fn (string $u): bool => str_starts_with($u, $tree));
            self::assertNotEmpty($inTree, sprintf('%s orders no domain string through the rule', $tree));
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

        sort($files, SORT_REGULAR);
        self::assertNotEmpty($files, 'no PHP sources found — the paths above have moved');

        return $files;
    }

    private static function relative(string $file): string
    {
        $root = dirname(__DIR__, 4) . '/';

        return str_starts_with($file, $root) ? substr($file, strlen($root)) : $file;
    }
}
