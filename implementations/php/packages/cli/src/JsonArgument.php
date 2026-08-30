<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\DomainError;
use Summae\Core\Substrate\JsonInput;

/**
 * Reading `--params` / `--input` — the CLI's one door for caller-supplied JSON (IMPL-057).
 *
 * The two commands used to do this inline, three lines each, and the three lines got every one of
 * the three failure modes wrong in the same way: **they substituted a plausible default for a
 * problem the caller needs to hear about.**
 *
 * - `--input @typo.json` ran `file_get_contents` on a file that is not there, printed a PHP warning
 *   nobody can parse, fell back to `{}` and then ran the operation — so a mistyped filename came
 *   back as `E_ENTRY_TOO_FEW_LINES`, which describes a data problem the caller does not have.
 * - `--params '[1,2]'` decoded to a list, which PHP passed to `project()` as an array; Node's twin
 *   returned `{}` and answered `{"rows":[]}` with **exit 0** — a report for input it never read.
 * - `--params '5'` decoded to an int, which `project()` refuses at the type level, so a caller
 *   error left as `E_UNEXPECTED` plus a PHP `TypeError` message. `E_UNEXPECTED` means *summae
 *   failed to classify this*, and it is a bug report; a malformed argument is not that.
 *
 * All three are `E_INPUT_INVALID` now, in both languages, with the same exit code — which is what
 * the catalogue always meant by "ein **Aufruferfehler**".
 *
 * **Why `[]` is accepted.** `json_decode('{}', true)` and `json_decode('[]', true)` both yield `[]`
 * in PHP while Node keeps them apart, so an empty list has to count as an empty object here or the
 * two engines would disagree about the emptiest possible input. Same reasoning, and the same
 * sentence, as `Parameters::matchesType`.
 */
final class JsonArgument
{
    private function __construct()
    {
    }

    /**
     * The JSON object behind an option value, or `E_INPUT_INVALID` saying which part failed.
     *
     * @return array<string, mixed>
     */
    public static function read(mixed $raw, string $option): array
    {
        $text = is_string($raw) ? $raw : '{}';

        if (str_starts_with($text, '@')) {
            $text = self::fileContents(substr($text, 1), $option);
        }

        try {
            // Decoded through `JsonInput` rather than `json_decode(…, true)`: an object whose keys
            // spell 0, 1, 2, … is indistinguishable from a list once PHP has made an array of it,
            // and this side used to book a posting Node refused (IMPL-055).
            $decoded = JsonInput::decode($text, sprintf('--%s', $option));
        } catch (\JsonException $e) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                '--%s is not valid JSON: %s',
                $option,
                $e->getMessage(),
            ), ['option' => $option]);
        }

        if (!is_array($decoded) || ($decoded !== [] && array_is_list($decoded))) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                '--%s must be a JSON object',
                $option,
            ), ['option' => $option, 'received' => DomainError::rejectedValue($decoded)]);
        }

        /** @var array<string, mixed> $decoded */
        return $decoded;
    }

    /**
     * Checked before reading rather than after: `file_get_contents` on a missing path emits a PHP
     * warning to stderr, and a CLI whose output contract is "one line of JSON" must not print one.
     */
    private static function fileContents(string $path, string $option): string
    {
        if ($path === '' || !is_file($path) || !is_readable($path)) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                '--%s points at a file that cannot be read: %s',
                $option,
                $path,
            ), ['option' => $option, 'path' => $path]);
        }

        $contents = file_get_contents($path);

        if ($contents === false) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                '--%s could not read %s',
                $option,
                $path,
            ), ['option' => $option, 'path' => $path]);
        }

        return $contents;
    }
}
