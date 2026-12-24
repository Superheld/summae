<?php

declare(strict_types=1);

namespace Summae\Cli;

/**
 * An answer as text for a person: single values as `name: value`, lists as tables. For reading, not for
 * parsing; JSON is for that. Node twin: `table.ts`, character for character the same.
 *
 * Works on decoded JSON (objects as `stdClass`), because that tells an object from a list.
 */
final class Table
{
    private function __construct()
    {
    }

    public static function of(mixed $answer): string
    {
        $answer = json_decode(json_encode($answer, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), false, 512, JSON_THROW_ON_ERROR);
        if (!$answer instanceof \stdClass) {
            return self::cell($answer);
        }

        $single = '';
        $blocks = [];
        foreach (self::flattened($answer) as [$name, $value]) {
            $rows = self::rows($value);
            if ($rows !== null) {
                $blocks[] = $name . "\n" . self::table(array_merge(...array_map(self::unfolded(...), $rows))) . "\n";
            } else {
                $single .= $name . ': ' . ($value === [] ? '(none)' : self::cell($value)) . "\n";
            }
        }

        return rtrim(implode("\n", $single === '' ? $blocks : [$single, ...$blocks]));
    }

    /**
     * Objects inside the answer become dotted names; `{ "81": {…}, "66": {…} }` becomes rows named by their key.
     *
     * @return list<array{string, mixed}>
     */
    private static function flattened(\stdClass $value, string $prefix = ''): array
    {
        $flat = [];
        foreach (get_object_vars($value) as $key => $item) {
            $name = $prefix . $key;
            if (!$item instanceof \stdClass || self::isMoney($item)) {
                $flat[] = [$name, $item];
                continue;
            }

            $items = get_object_vars($item);
            $rows = [];
            foreach ($items as $row => $cells) {
                if ($cells instanceof \stdClass && !self::isMoney($cells)) {
                    $rows[] = (object) (['key' => (string) $row] + get_object_vars($cells));
                }
            }
            if (count($rows) === count($items)) {
                $flat[] = [$name, $rows];
            } else {
                array_push($flat, ...self::flattened($item, $name . '.'));
            }
        }

        return $flat;
    }

    /** @return non-empty-list<\stdClass>|null */
    private static function rows(mixed $value): ?array
    {
        if (!is_array($value) || $value === []) {
            return null;
        }
        $rows = array_values(array_filter($value, static fn (mixed $row): bool => $row instanceof \stdClass));

        return $rows !== [] && count($rows) === count($value) ? $rows : null;
    }

    /**
     * One line per inner row where a row has a list of rows (an entry and its lines); the outer cells stand once.
     *
     * @return non-empty-list<array<array-key, string>>
     */
    private static function unfolded(\stdClass $row): array
    {
        $outer = [];
        $name = null;
        $inner = [];
        foreach (get_object_vars($row) as $key => $value) {
            $rows = $name === null ? self::rows($value) : null;
            if ($rows !== null) {
                [$name, $inner] = [(string) $key, $rows];
            } else {
                $outer[$key] = self::cell($value);
            }
        }
        if ($inner === []) {
            return [$outer];
        }

        $lines = [];
        foreach ($inner as $line) {
            $cells = $lines === [] ? $outer : [];
            foreach (get_object_vars($line) as $key => $value) {
                $cells[$name . '.' . $key] = self::cell($value);
            }
            $lines[] = $cells;
        }

        return $lines;
    }

    /** @param non-empty-list<array<array-key, string>> $rows */
    private static function table(array $rows): string
    {
        $names = [];
        foreach ($rows as $row) {
            $names += array_fill_keys(array_keys($row), true);
        }

        $lines = array_fill(0, count($rows) + 2, []);
        foreach (array_keys($names) as $name) {
            $cells = array_map(static fn (array $row): string => $row[$name] ?? '', $rows);
            $filled = array_filter($cells, static fn (string $text): bool => $text !== '');
            $amounts = $filled !== [] && count(preg_grep('/^-?\d+\.\d+( [A-Z]{3})?$/D', $filled) ?: []) === count($filled);
            $width = max(array_map(mb_strlen(...), [(string) $name, ...$cells]));

            foreach ([(string) $name, str_repeat('-', $width), ...$cells] as $index => $text) {
                $space = str_repeat(' ', $width - mb_strlen($text));
                $lines[$index][] = $amounts ? $space . $text : $text . $space;
            }
        }

        return implode("\n", array_map(static fn (array $line): string => rtrim(implode('  ', $line), ' '), $lines));
    }

    private static function cell(mixed $value): string
    {
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }
        if ($value instanceof \stdClass) {
            return self::isMoney($value)
                ? self::cell($value->amount ?? null) . ' ' . self::cell($value->currency ?? null)
                : json_encode($value, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
        if (is_array($value)) {
            $nested = array_filter($value, static fn (mixed $item): bool => $item === null || is_array($item) || is_object($item));

            return $nested === [] ? implode(', ', array_map(self::cell(...), $value)) : sprintf('(%d)', count($value));
        }

        return is_scalar($value) ? (string) preg_replace('/\p{Cc}+/u', ' ', (string) $value) : '';
    }

    private static function isMoney(mixed $value): bool
    {
        return $value instanceof \stdClass
            && count(get_object_vars($value)) === 2
            && property_exists($value, 'amount')
            && property_exists($value, 'currency');
    }
}
