<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Summae\Cli\JsonArgument;
use Summae\Core\DomainError;

/**
 * The CLI's one door for caller-supplied JSON (IMPL-057) — every way through it that is not an
 * object has to be a *caller* error.
 *
 * The three inline copies this class replaced each answered a broken argument with a plausible
 * default, which is the failure shape this suite exists to keep out: a missing `@file` ran the
 * operation on `{}` and reported `E_ENTRY_TOO_FEW_LINES`, a JSON array became `{}` on the Node side
 * and produced a report with **exit 0**, and a bare number left as `E_UNEXPECTED` with a PHP
 * `TypeError` in the message. `E_UNEXPECTED` is reserved for "summae failed to classify this" — a
 * mistyped argument is not that.
 *
 * Node twin: `packages/cli/test/json-argument.test.ts`, case for case.
 */
final class JsonArgumentTest extends TestCase
{
    private string $directory = '';

    protected function setUp(): void
    {
        $directory = sys_get_temp_dir() . '/summae-json-argument-' . bin2hex(random_bytes(6));
        mkdir($directory);
        $this->directory = $directory;
    }

    protected function tearDown(): void
    {
        foreach (glob($this->directory . '/*') ?: [] as $file) {
            unlink($file);
        }
        rmdir($this->directory);
    }

    public function testReadsAJsonObject(): void
    {
        self::assertSame(['fiscalYear' => 2026], JsonArgument::read('{"fiscalYear":2026}', 'params'));
    }

    /**
     * `json_decode('{}', true)` and `json_decode('[]', true)` both yield `[]` here while Node keeps
     * them apart, so the emptiest possible input has to be accepted on both sides or the two
     * engines would disagree about nothing at all.
     */
    public function testReadsTheEmptyObject(): void
    {
        self::assertSame([], JsonArgument::read('{}', 'params'));
        self::assertSame([], JsonArgument::read('[]', 'params'));
    }

    public function testAnAbsentOptionIsTheEmptyObject(): void
    {
        self::assertSame([], JsonArgument::read(null, 'params'));
    }

    /**
     * @return list<array{0: string}>
     */
    public static function nonObjects(): array
    {
        return [['[1,2]'], ['5'], ['"x"'], ['null'], ['true'], ['[{"a":1}]']];
    }

    #[DataProvider('nonObjects')]
    public function testRefusesAnythingThatIsNotAJsonObject(string $raw): void
    {
        $this->assertRejects($raw, 'params', '--params must be a JSON object');
    }

    public function testRefusesMalformedJsonAsACallerErrorRatherThanAnUnclassifiedOne(): void
    {
        $this->assertRejects('{"a":', 'input', '--input is not valid JSON');
    }

    public function testReadsAFileBehindAnAtSign(): void
    {
        $path = $this->directory . '/payload.json';
        file_put_contents($path, '{"text":"from a file"}');

        self::assertSame(['text' => 'from a file'], JsonArgument::read('@' . $path, 'input'));
    }

    /**
     * The one that made a typo look like a data problem: the operation used to run on `{}` and come
     * back with whatever the empty payload violated first.
     */
    public function testRefusesAFileThatIsNotThere(): void
    {
        $this->assertRejects('@' . $this->directory . '/absent.json', 'input', 'points at a file that cannot be read');
    }

    public function testRefusesADirectoryBehindAnAtSign(): void
    {
        $this->assertRejects('@' . $this->directory, 'input', 'points at a file that cannot be read');
    }

    public function testRefusesAnEmptyPathBehindAnAtSign(): void
    {
        $this->assertRejects('@', 'input', 'points at a file that cannot be read');
    }

    public function testRefusesAFileWhoseContentIsNotAnObject(): void
    {
        $path = $this->directory . '/list.json';
        file_put_contents($path, '[1,2]');

        $this->assertRejects('@' . $path, 'input', '--input must be a JSON object');
    }

    /** The detail field is compared against Node's byte for byte, so it is asserted rather than assumed. */
    public function testEchoesTheRejectedValueTheWayNodeDoes(): void
    {
        try {
            JsonArgument::read('5', 'params');
            self::fail('a bare number was accepted');
        } catch (DomainError $e) {
            self::assertSame(['option' => 'params', 'received' => '5'], $e->details);
        }

        try {
            JsonArgument::read('[1,2]', 'params');
            self::fail('a JSON array was accepted');
        } catch (DomainError $e) {
            self::assertSame(['option' => 'params', 'received' => null], $e->details);
        }
    }

    /**
     * Caught rather than `expectException`, because the **error code** is the part that is a
     * contract — the message helps a human, the code is what a caller branches on and what the
     * exit-code table maps.
     */
    private function assertRejects(string $raw, string $option, string $messageFragment): void
    {
        try {
            JsonArgument::read($raw, $option);
            self::fail(sprintf('%s was accepted for --%s', $raw, $option));
        } catch (DomainError $e) {
            self::assertSame('E_INPUT_INVALID', $e->errorCode);
            self::assertStringContainsString($messageFragment, $e->getMessage());
        }
    }
}
