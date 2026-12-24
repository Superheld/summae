<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\Composition\OperationParameters;
use Summae\Core\Composition\ProjectionParameters;
use Summae\Core\DomainError;

/**
 * What `summae list` and `summae describe` print. Names, types and `required` come from the table the
 * dispatcher checks the input against, the texts from `api-descriptions.json`. Counterpart to Node
 * `packages/cli/src/api-description.ts`.
 */
final class ApiDescription
{
    private static ?\stdClass $loaded = null;

    /**
     * Every operation and every report with one sentence each.
     *
     * @return array{operations: list<array{name: string, summary: string}>, projections: list<array{name: string, summary: string}>}
     */
    public static function list(): array
    {
        return ['operations' => self::summaries('operations'), 'projections' => self::summaries('projections')];
    }

    /**
     * One operation or report: its fields and an example.
     *
     * @return array{name: string, kind: string, summary: string, fields: list<array{name: string, type: string, required: bool, description: string}>, example: \stdClass}
     */
    public static function describe(string $name): array
    {
        $isOperation = array_key_exists($name, OperationParameters::OPERATIONS);
        $declared = $isOperation ? OperationParameters::OPERATIONS[$name] : ProjectionParameters::PARAMETERS[$name] ?? null;
        if ($declared === null) {
            throw new DomainError(
                'E_INPUT_INVALID',
                sprintf('describe: there is no operation or report "%s" — see summae list', $name),
                ['name' => $name],
            );
        }

        $entry = self::section($isOperation ? 'operations' : 'projections')[$name] ?? null;
        $entry = $entry instanceof \stdClass ? $entry : new \stdClass();
        $example = $entry->example ?? null;

        return [
            'name' => $name,
            'kind' => $isOperation ? 'operation' : 'projection',
            'summary' => self::text($entry->summary ?? null),
            'fields' => self::fields($declared, (array) ($entry->fields ?? []), self::section('fields')),
            'example' => $example instanceof \stdClass ? $example : new \stdClass(),
        ];
    }

    /**
     * @param array<array-key, mixed> $specs
     * @param array<array-key, mixed> $own
     * @param array<array-key, mixed> $shared
     *
     * @return list<array{name: string, type: string, required: bool, description: string}>
     */
    private static function fields(array $specs, array $own, array $shared, string $prefix = ''): array
    {
        $described = [];

        foreach ($specs as $key => $spec) {
            $spec = is_array($spec) ? $spec : [];
            $element = is_array($spec['element'] ?? null) ? $spec['element'] : null;
            $name = $prefix . $key;

            $described[] = [
                'name' => $name,
                'type' => $element === null ? self::text($spec['type'] ?? null) : self::text($element['type'] ?? null) . '[]',
                'required' => ($spec['required'] ?? false) === true || self::isRequiredBelow($name),
                'description' => self::text($own[$name] ?? self::sharedText($name, $shared)),
            ];

            $nested = $spec['fields'] ?? $element['fields'] ?? null;
            if (is_array($nested)) {
                array_push($described, ...self::fields($nested, $own, $shared, $name . ($element === null ? '.' : '[].')));
            }
        }

        return $described;
    }

    /**
     * The path and its shorter endings: what is said about `lines[].side` also holds for `steps[].lines[].side`.
     *
     * @return list<string>
     */
    private static function endings(string $path): array
    {
        $parts = explode('.', $path);

        return array_map(static fn (int $index): string => implode('.', array_slice($parts, $index)), array_keys($parts));
    }

    /** @param array<array-key, mixed> $shared */
    private static function sharedText(string $path, array $shared): mixed
    {
        foreach (self::endings($path) as $ending) {
            if (array_key_exists($ending, $shared)) {
                return $shared[$ending];
            }
        }

        return null;
    }

    /** Fields below the top level without which the call is refused; the parameter contract does not cover them. */
    private static function isRequiredBelow(string $path): bool
    {
        foreach (self::endings($path) as $ending) {
            if (str_contains($ending, '.') && in_array($ending, self::section('required'), true)) {
                return true;
            }
        }

        return false;
    }

    /** @return list<array{name: string, summary: string}> */
    private static function summaries(string $section): array
    {
        $rows = [];
        foreach (self::section($section) as $name => $entry) {
            $rows[] = ['name' => (string) $name, 'summary' => self::text($entry instanceof \stdClass ? $entry->summary ?? null : null)];
        }

        return $rows;
    }

    /** @return array<array-key, mixed> */
    private static function section(string $name): array
    {
        return (array) (self::load()->{$name} ?? []);
    }

    private static function text(mixed $value): string
    {
        return is_string($value) ? $value : '';
    }

    /** Decoded into objects, so that an example without parameters stays `{}`. */
    private static function load(): \stdClass
    {
        if (self::$loaded === null) {
            // Beside `src/` in the published package, in the test suite of a checkout: like the packs.
            $shipped = dirname(__DIR__) . '/api-descriptions.json';
            $file = is_file($shipped) ? $shipped : dirname(__DIR__, 5) . '/testing/testsuite/schema/api-descriptions.json';
            $document = json_decode((string) file_get_contents($file), false, 512, JSON_THROW_ON_ERROR);
            self::$loaded = $document instanceof \stdClass ? $document : new \stdClass();
        }

        return self::$loaded;
    }
}
