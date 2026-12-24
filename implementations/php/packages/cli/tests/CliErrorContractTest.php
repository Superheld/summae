<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\TestCase;
use Summae\Cli\Cli;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;

/**
 * IMPL-057/IMPL-060: the CLI's output contract holds for the ways an invocation can be wrong, not
 * only for the ways bookkeeping can be.
 *
 * `api.md` F-IO-003: *all output is JSON, exit codes are the error codes*. The adversarial pass of
 * 2026-08-30 walked out of that contract in five places, and each one failed differently in the two
 * languages — which is worse than failing, because an operator scripting against summae has to
 * branch per engine:
 *
 * - an **unknown flag** left as an uncaught Symfony `RuntimeException` with a ten-frame stack trace
 *   and exit **255** here, while Node printed commander's own line and exited 1;
 * - `--params '[1,2]'` was refused here and answered `{"rows":[]}` with **exit 0** in Node — a
 *   report for input the CLI never read, which is the worst outcome of the three because it looks
 *   like an answer;
 * - `--input @typo.json` fell back to `{}` and *ran the operation*, so a mistyped filename came
 *   back as `E_ENTRY_TOO_FEW_LINES` — a data error the caller does not have;
 * - `init --dir` on a directory that is not there printed two raw PHP warnings and then
 *   `Call to undefined method Illuminate\Container\Container::basePath()`, a Laravel internal;
 * - a **missing workspace** was `E_UNEXPECTED`, which the catalogue reserves for *summae failed to
 *   classify this* and is a bug report, not a mistyped path.
 *
 * Every case here is a caller error with the caller's code. Node twin:
 * `packages/cli/test/cli-error-contract.test.ts`, case for case and exit code for exit code.
 */
final class CliErrorContractTest extends TestCase
{
    /** `E_INPUT_INVALID` in `ExitCodes` — asserted rather than written as a bare 45. */
    private const int INPUT_INVALID = 45;

    private string $dir = '';

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/summae-cli-errors-' . bin2hex(random_bytes(4));
        mkdir($this->dir);
        $init = $this->invoke(['command' => 'init', '--name' => 'CLI GmbH', '--currency' => 'EUR', '--dir' => $this->dir]);
        self::assertSame(0, $init['exit'], $init['raw']);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir . '/*') ?: [] as $file) {
            unlink($file);
        }
        rmdir($this->dir);
    }

    public function testAnUnknownFlagIsACallerErrorAndNotAStackTrace(): void
    {
        $result = $this->invoke([
            'command' => 'report',
            'projection' => 'trialBalance',
            '--dir' => $this->dir,
            '--bogus' => 'x',
        ]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
        self::assertStringNotContainsString('Stack trace', $result['raw']);
    }

    public function testAnUnknownCommandIsACallerError(): void
    {
        $result = $this->invoke(['command' => 'nope', '--dir' => $this->dir]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
    }

    public function testParamsThatAreNotAJsonObjectAreRefusedRatherThanReportedOn(): void
    {
        foreach (['[1,2]', '5', '"x"', 'null'] as $raw) {
            $result = $this->invoke([
                'command' => 'report',
                'projection' => 'trialBalance',
                '--dir' => $this->dir,
                '--params' => $raw,
            ]);

            self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
            self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null, $raw);
        }
    }

    public function testMalformedJsonIsACallerErrorRatherThanAnUnclassifiedOne(): void
    {
        $result = $this->invoke([
            'command' => 'report',
            'projection' => 'trialBalance',
            '--dir' => $this->dir,
            '--params' => '{"fiscalYear":',
        ]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
    }

    /** The one that made a typo look like a data problem. */
    public function testAnInputFileThatIsNotThereDoesNotRunTheOperation(): void
    {
        $result = $this->invoke([
            'command' => 'op',
            'operation' => 'post',
            '--dir' => $this->dir,
            '--input' => '@' . $this->dir . '/absent.json',
        ]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
        $message = $result['json']['message'] ?? '';
        self::assertIsString($message);
        self::assertStringContainsString('cannot be read', $message);
    }

    public function testInitIntoADirectoryThatIsNotThereNamesTheDirectory(): void
    {
        $result = $this->invoke([
            'command' => 'init',
            '--name' => 'X',
            '--currency' => 'EUR',
            '--dir' => $this->dir . '/deeper/still',
        ]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
        self::assertStringNotContainsString('basePath', $result['raw'], 'a Laravel internal reached the caller');
        self::assertStringNotContainsString('Warning:', $result['raw'], 'a raw PHP warning reached stdout');
    }

    public function testAMissingWorkspaceIsACallerErrorAndSaysWhatToDo(): void
    {
        $result = $this->invoke([
            'command' => 'report',
            'projection' => 'trialBalance',
            '--dir' => $this->dir . '/not-a-workspace',
            '--params' => '{"fiscalYear":2026}',
        ]);

        self::assertSame(self::INPUT_INVALID, $result['exit'], $result['raw']);
        self::assertSame('E_INPUT_INVALID', $result['json']['error'] ?? null);
        $message = $result['json']['message'] ?? '';
        self::assertIsString($message);
        self::assertStringContainsString('summae init', $message);
    }

    /** Positive: none of the guards above forbids an ordinary call. */
    public function testAnOrdinaryReportStillAnswers(): void
    {
        $result = $this->invoke([
            'command' => 'report',
            'projection' => 'trialBalance',
            '--dir' => $this->dir,
            '--params' => '{"fiscalYear":2026}',
        ]);

        self::assertSame(0, $result['exit'], $result['raw']);
        self::assertArrayHasKey('rows', $result['json']);
    }

    /**
     * Through `Cli::run()`, not `Cli::application()->run()`: the argument parser's own failures
     * happen *before* a command executes, so the older helper in `CliSmokeTest` cannot see them.
     *
     * @param array<string, mixed> $input
     *
     * @return array{exit: int, json: array<string, mixed>, raw: string}
     */
    private function invoke(array $input): array
    {
        $output = new BufferedOutput();
        $exit = Cli::run(new ArrayInput($input), $output);
        $raw = $output->fetch();
        $decoded = json_decode(trim($raw) === '' ? '{}' : trim($raw), true);

        /** @var array<string, mixed> $json */
        $json = is_array($decoded) ? $decoded : [];

        return ['exit' => $exit, 'json' => $json, 'raw' => $raw];
    }
}
