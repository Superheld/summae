<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Architecture;

use PHPUnit\Framework\TestCase;

/**
 * Every `json_encode` whose bytes a second engine can see must carry both parity flags
 * (`JSON_UNESCAPED_UNICODE` and `JSON_UNESCAPED_SLASHES`).
 *
 * **Why this is a guard and not a convention.** `JSON.stringify` escapes neither non-ASCII nor the
 * forward slash; PHP escapes both by default. Byte parity (SF-15) is a contract, so every flag here
 * is a parity flag rather than a preference — and until 2026-08-30 `JSON_UNESCAPED_SLASHES` was
 * present in exactly **two** of the ten encode sites (IMPL-052). The persistence hydrator was one of
 * the eight without it, so on a shared database a stored `reason` of "Versicherungsprämie 2026/2027"
 * came out as different bytes from the two engines; every CLI output path was another.
 *
 * It stayed invisible for the same reason IMPL-046 did: no fixture had ever put a slash inside a
 * stored string, so nothing compared the one byte that differed. The fixture that finally did was
 * written for an app finding about something else, and the cross-test caught it on its first run.
 * RFC 8785 does not escape the solidus, so Node was right and this side was wrong.
 *
 * There is no Node twin, and there should not be: `JSON.stringify` has no such flags. This guards
 * the side that can diverge.
 */
final class JsonEncodingParityTest extends TestCase
{
    /**
     * Encode sites whose bytes never leave the process, with the reason. An entry that stops
     * matching fails below rather than sitting here forever.
     */
    private const array EXCEPTIONS = [
        'packages/core/src/Composition/TenantOperations.php' =>
            'encode/decode round trip to turn a JsonSerializable into an array — the string is consumed one line later and never stored, sent or compared',
    ];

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

    /**
     * The flags may be spread over the following lines of a multi-line call, so the window is the
     * call site plus what follows it up to the closing paren — crude on purpose: a guard that needs
     * a parser to say "this line is fine" is a guard nobody will keep working.
     *
     * @return list<array{file: string, line: int}>
     */
    private static function encodeSites(string $file): array
    {
        $lines = explode("\n", (string) file_get_contents($file));
        $sites = [];

        foreach ($lines as $index => $line) {
            // The word inside a docblock is prose about this rule, not a call.
            if (!str_contains($line, 'json_encode(')) {
                continue;
            }
            if (preg_match('/^\s*(\*|\/\/)/', $line) === 1) {
                continue;
            }

            $window = implode("\n", array_slice($lines, $index, 12));
            $hasUnicode = str_contains($window, 'JSON_UNESCAPED_UNICODE');
            $hasSlashes = str_contains($window, 'JSON_UNESCAPED_SLASHES');

            if (!$hasUnicode || !$hasSlashes) {
                $sites[] = ['file' => $file, 'line' => $index + 1];
            }
        }

        return $sites;
    }

    private static function relative(string $file): string
    {
        $root = dirname(__DIR__, 4) . '/';

        return str_starts_with($file, $root) ? substr($file, strlen($root)) : $file;
    }

    public function testEveryEncodeThatLeavesTheProcessCarriesBothParityFlags(): void
    {
        $offenders = [];

        foreach (self::phpFiles() as $file) {
            $relative = self::relative($file);
            if (isset(self::EXCEPTIONS[$relative])) {
                continue;
            }
            foreach (self::encodeSites($file) as $site) {
                $offenders[] = sprintf('%s:%d', $relative, $site['line']);
            }
        }

        self::assertSame(
            [],
            $offenders,
            'json_encode without JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES — Node escapes neither, '
            . 'so these bytes cannot match (IMPL-052). If the string genuinely never leaves the process, '
            . 'add the file to EXCEPTIONS with the reason.',
        );
    }

    public function testEveryExceptionStillNeedsToBeOne(): void
    {
        $stale = [];

        foreach (self::EXCEPTIONS as $relative => $reason) {
            $file = dirname(__DIR__, 4) . '/' . $relative;
            if (!is_file($file)) {
                $stale[] = $relative . ' (file is gone)';
                continue;
            }
            if (self::encodeSites($file) === []) {
                $stale[] = $relative . ' (nothing there is missing the flags any more)';
            }
        }

        self::assertSame([], $stale, 'an exception outlived its reason — delete it rather than carrying it');
    }
}
