<?php

declare(strict_types=1);

namespace Summae\Runner;

use Summae\Core\Substrate\JsonInput;

final readonly class Fixture
{
    /**
     * @param array<string, mixed> $setup
     * @param list<array<string, mixed>> $steps
     * @param list<array<string, mixed>> $projections
     */
    private function __construct(
        public string $name,
        public string $file,
        public array $setup,
        public array $steps,
        public array $projections,
    ) {
    }

    /**
     * Like fromFile, but returns `null` for files without a "fixture" key
     * (module/pack data files under pack/**, not fixtures).
     */
    public static function tryFromFile(string $path): ?self
    {
        $raw = file_get_contents($path);
        if ($raw === false) {
            throw new \RuntimeException(sprintf('Fixture not readable: %s', $path));
        }

        /** @var mixed $data */
        $data = JsonInput::decode($raw, 'fixture');
        if (!is_array($data) || !is_string($data['fixture'] ?? null)) {
            return null;
        }

        return self::fromFile($path);
    }

    public static function fromFile(string $path): self
    {
        $raw = file_get_contents($path);
        if ($raw === false) {
            throw new \RuntimeException(sprintf('Fixture not readable: %s', $path));
        }

        /** @var array<string, mixed> $data */
        $data = JsonInput::decode($raw, 'fixture');

        $name = $data['fixture'] ?? basename($path, '.json');
        $setup = $data['setup'] ?? [];
        $steps = $data['steps'] ?? [];
        $projections = $data['projections'] ?? [];

        if (!is_string($name) || !is_array($setup) || !is_array($steps) || !is_array($projections)) {
            throw new \RuntimeException(sprintf('Fixture has unexpected structure: %s', $path));
        }

        /**
         * @var array<string, mixed> $setup
         * @var list<array<string, mixed>> $steps
         * @var list<array<string, mixed>> $projections
         */
        return new self($name, $path, $setup, $steps, $projections);
    }
}
