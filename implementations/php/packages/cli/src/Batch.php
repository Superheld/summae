<?php

declare(strict_types=1);

namespace Summae\Cli;

use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;

/**
 * Several operations in one go: `{ "steps": [ { "op": "postVoucher", "input": {…}, "as": "invoice" }, … ] }`.
 * The caller puts it into one transaction, so either all of it is booked or nothing.
 *
 * A string `$invoice.entry.id` in a later input stands for that part of the answer to the step called
 * `invoice`. Node twin: `batch.ts`.
 */
final class Batch
{
    /** @var array<array-key, mixed> */
    private array $answers = [];

    private function __construct(private readonly TenantOperations $operations)
    {
    }

    /**
     * @param array<string, mixed> $input
     *
     * @return array{count: int, results: list<mixed>}
     */
    public static function run(TenantOperations $operations, array $input): array
    {
        $steps = $input['steps'] ?? null;
        if (!is_array($steps) || !array_is_list($steps) || count($input) !== 1) {
            throw new DomainError('E_INPUT_INVALID', 'batch requires an object with "steps", a list, and nothing else', ['field' => 'steps']);
        }

        $batch = new self($operations);
        $results = [];
        foreach ($steps as $index => $step) {
            $results[] = $batch->step($index + 1, $step);
        }

        return ['count' => count($results), 'results' => $results];
    }

    private function step(int $number, mixed $step): mixed
    {
        $known = is_array($step) && array_diff(array_keys($step), ['op', 'input', 'as']) === [];
        $name = $known ? $step['op'] ?? null : null;
        $input = $known ? $step['input'] ?? [] : null;
        $as = $known ? $step['as'] ?? '' : null;
        if (!is_string($name) || !is_array($input) || ($input !== [] && array_is_list($input)) || !is_string($as)) {
            throw new DomainError(
                'E_INPUT_INVALID',
                sprintf('step %d: a step is { "op", "input", "as" } with a name, an object and a name', $number),
                ['step' => $number],
            );
        }

        try {
            /** @var array<string, mixed> $payload */
            $payload = $this->resolved($input);
            $result = $this->operations->execute($name, $payload);
        } catch (DomainError $error) {
            throw new DomainError(
                $error->errorCode,
                sprintf('step %d (%s): %s', $number, $name, $error->getMessage()),
                [...$error->details, 'step' => $number],
            );
        } catch (\Throwable $error) {
            throw new \RuntimeException(sprintf('step %d (%s): %s', $number, $name, $error->getMessage()), previous: $error);
        }

        if (array_key_exists('as', $step)) {
            // Through JSON, because that is what the caller sees and names the parts of.
            $this->answers[$as] = json_decode(json_encode($result, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), true, 512, JSON_THROW_ON_ERROR);
        }

        return $result;
    }

    private function resolved(mixed $value): mixed
    {
        if (is_array($value)) {
            return array_map($this->resolved(...), $value);
        }
        if (!is_string($value) || preg_match('/^\$([A-Za-z]\w*)\.(\S+)$/D', $value, $parts) !== 1 || !array_key_exists($parts[1], $this->answers)) {
            return $value; // among others: an ordinary text that begins with a dollar sign
        }

        $found = $this->answers[$parts[1]];
        foreach (explode('.', (string) preg_replace('/\[(\d+)\]/', '.$1', $parts[2])) as $key) {
            $found = is_array($found) ? $found[$key] ?? null : null;
        }
        if ($found === null) {
            throw new DomainError('E_INPUT_INVALID', sprintf('the answer of "%s" has no "%s"', $parts[1], $parts[2]), ['reference' => $value]);
        }

        return $found;
    }
}
