<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Summae\Cli\Cli;
use Summae\Cli\Table;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;

/** Dry run, batch, backup and the table output. The SAME cases live in the Node cli-comfort.test.ts. */
final class CliComfortTest extends TestCase
{
    private string $dir;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/summae-comfort-' . bin2hex(random_bytes(4));
        mkdir($this->dir);
        $this->cli('init', ['--name' => 'T', '--pack' => 'de', '--first-fiscal-year' => '2026']);
    }

    public function testADryRunAnswersLikeTheRealThingAndLeavesNothingBehind(): void
    {
        $before = $this->everything();

        [$dry, $exit] = $this->op('postVoucher', self::invoice('R-1'), ['--dry-run' => true]);
        self::assertSame(0, $exit);
        self::assertTrue($dry['dryRun'] ?? null);
        self::assertSame(1, self::at($dry, 'result', 'entry', 'sequenceNumber'));
        self::assertSame($before, $this->everything());

        $refused = $this->op('postVoucher', self::invoice('R-1', '2031-01-01'), ['--dry-run' => true]);
        self::assertSame($this->op('postVoucher', self::invoice('R-1', '2031-01-01')), $refused);
        self::assertNotSame(0, $refused[1]);
    }

    public function testABatchHandsOnWhatEarlierStepsAnswered(): void
    {
        [$done, $exit] = $this->batch(['steps' => [
            ['op' => 'postVoucher', 'input' => self::invoice('R-1'), 'as' => 'invoice'],
            ['op' => 'reverse', 'input' => ['entryId' => '$invoice.entry.id', 'text' => '$5 too much', 'entryDate' => '2026-02-11']],
            ['op' => 'finalize', 'input' => ['entryId' => '$invoice.entry.id']],
        ]]);

        self::assertSame(0, $exit);
        self::assertSame(3, $done['count'] ?? null);
        $journal = $this->journal();
        self::assertSame('finalized', self::at($journal, 'entries', 0, 'status'));
        self::assertSame('entered', self::at($journal, 'entries', 1, 'status'));
        self::assertSame('$5 too much', self::at($journal, 'entries', 1, 'text'));
        self::assertSame(self::at($journal, 'entries', 0, 'entryId'), self::at($journal, 'entries', 1, 'reverses'));
    }

    public function testABatchThatFailsBooksNothingAndNamesTheStep(): void
    {
        $before = $this->everything();
        $steps = [
            ['op' => 'postVoucher', 'input' => self::invoice('R-1'), 'as' => 'invoice'],
            ['op' => 'postVoucher', 'input' => self::invoice('R-2', '2031-01-01')],
        ];

        [$failed, $exit] = $this->batch(['steps' => $steps]);
        [$alone, $aloneExit] = $this->op('postVoucher', self::invoice('R-2', '2031-01-01'));
        self::assertSame($alone['error'] ?? null, $failed['error'] ?? null);
        self::assertSame($aloneExit, $exit);
        self::assertSame(2, self::at($failed, 'details', 'step'));
        self::assertIsString($alone['message'] ?? null);
        self::assertSame('step 2 (postVoucher): ' . $alone['message'], $failed['message'] ?? null);
        self::assertSame($before, $this->everything());

        [$dry] = $this->batch(['steps' => [$steps[0]]], ['--dry-run' => true]);
        self::assertSame([true, 1], [$dry['dryRun'] ?? null, $dry['count'] ?? null]);
        self::assertSame($before, $this->everything());
    }

    /** @param array<string, mixed> $input */
    #[DataProvider('refusedBatches')]
    public function testABatchRefuses(array $input): void
    {
        [$refused, $exit] = $this->batch($input);
        self::assertSame('E_INPUT_INVALID', $refused['error'] ?? null);
        self::assertNotSame(0, $exit);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function refusedBatches(): iterable
    {
        yield 'no steps' => [[]];
        yield 'steps that are no list' => [['steps' => ['op' => 'finalize']]];
        yield 'a key nobody reads' => [['steps' => [], 'dryRun' => true]];
        yield 'a misspelled key in a step' => [['steps' => [['op' => 'finalize', 'imput' => new \stdClass()]]]];
        yield 'a step without an operation' => [['steps' => [['input' => new \stdClass()]]]];
        yield 'a part the answer does not have' => [['steps' => [
            ['op' => 'createPartner', 'input' => ['name' => 'A'], 'as' => 'a'],
            ['op' => 'deactivatePartner', 'input' => ['partnerId' => '$a.partner.id']],
        ]]];
    }

    public function testABackupIsAWorkspaceWithTheSameBooksAndNeverOverwritesOne(): void
    {
        $this->op('postVoucher', self::invoice('R-1'));
        $copy = $this->dir . '/backups/1';

        self::assertSame(
            [['backup' => $copy, 'files' => ['summae.json', 'summae.sqlite']], 0],
            $this->cli('backup', ['--to' => $copy]),
        );
        self::assertSame($this->everything(), $this->everything($copy));

        $this->op('postVoucher', self::invoice('R-2'));
        self::assertSame('E_INPUT_INVALID', $this->cli('backup', ['--to' => $copy])[0]['error'] ?? null);
        self::assertSame(1, $this->journal($copy)['count'] ?? null);

        self::assertNotSame(0, $this->cli('backup', ['--to' => $this->dir . '/x', '--dir' => $this->dir . '/nobody'])[1]);
        self::assertSame('E_INPUT_INVALID', $this->cli('backup', [])[0]['error'] ?? null);
    }

    public function testAReportAsATableAndOnlyTheTwoFormats(): void
    {
        $this->op('postVoucher', self::invoice('R-1'));
        $report = ['projection' => 'trialBalance', '--params' => '{"fiscalYear":2026}'];

        [$text] = $this->raw('report', [...$report, '--format' => 'table']);
        self::assertStringEndsWith("\n4000               0.00        0.00       100.00  -100.00", $text);
        self::assertSame('E_INPUT_INVALID', $this->cli('report', [...$report, '--format' => 'csv'])[0]['error'] ?? null);
    }

    #[DataProvider('tables')]
    public function testTable(mixed $answer, string $text): void
    {
        self::assertSame($text, Table::of($answer));
    }

    /** @return iterable<string, array{mixed, string}> */
    public static function tables(): iterable
    {
        $file = (string) file_get_contents(dirname(__DIR__, 5) . '/testing/scenarios/table/cases.json');
        /** @var list<object{name: string, answer: mixed, text: string}> $cases */
        $cases = json_decode($file, false, 512, JSON_THROW_ON_ERROR);
        foreach ($cases as $case) {
            yield $case->name => [$case->answer, $case->text];
        }
    }

    /** Symfony takes `<info>` and the like out of what it prints unless told not to. */
    public function testTextThatLooksLikeConsoleMarkupComesOutAsItWentIn(): void
    {
        $name = '<info>Info</info> & <fg=red>Red</> <error> GmbH';
        self::assertSame($name, $this->op('createPartner', ['name' => $name])[0]['name'] ?? null);
        [$text] = $this->raw('report', ['projection' => 'auditLog', '--params' => '{"objectType":"partner"}', '--format' => 'table']);
        self::assertStringContainsString($name, $text);

        [$refused] = $this->op($name, []);
        self::assertIsString($refused['message'] ?? null);
        self::assertStringContainsString($name, $refused['message']);
    }

    /** Whoever writes to the output directly brings the defect back. */
    public function testOnlyTwoPlacesWriteToTheOutput(): void
    {
        $writers = [];
        foreach ([...(glob(dirname(__DIR__) . '/src/*.php') ?: []), ...(glob(dirname(__DIR__) . '/src/Command/*.php') ?: [])] as $file) {
            if (str_contains((string) file_get_contents($file), '$output->write')) {
                $writers[] = basename($file);
            }
        }
        sort($writers);
        self::assertSame(['JsonLine.php', 'ReportCommand.php'], $writers);
    }

    /** @return array<string, mixed> */
    private static function invoice(string $number, string $date = '2026-02-10'): array
    {
        $money = ['amount' => '100.00', 'currency' => 'EUR'];

        return [
            'voucher' => ['voucherNumber' => $number, 'voucherDate' => $date],
            'entryDate' => $date,
            'text' => $number,
            'lines' => [
                ['account' => '1400', 'side' => 'debit', 'money' => $money],
                ['account' => '4000', 'side' => 'credit', 'money' => $money],
            ],
        ];
    }

    /**
     * Everything the books hold, except when it was asked.
     *
     * @return list<mixed>
     */
    private function everything(?string $dir = null): array
    {
        $dir ??= $this->dir;

        return [
            $this->journal($dir),
            $this->cli('report', ['projection' => 'openItems', '--dir' => $dir]),
            $this->cli('report', ['projection' => 'auditTrailIntegrity', '--dir' => $dir]),
        ];
    }

    /** @return array<mixed> */
    private function journal(?string $dir = null): array
    {
        return $this->cli('report', ['projection' => 'journal', '--params' => '{"fiscalYear":2026}', '--dir' => $dir ?? $this->dir])[0];
    }

    /**
     * @param array<string, mixed> $input
     * @param array<string, mixed> $options
     *
     * @return array{array<mixed>, int}
     */
    private function op(string $operation, array $input, array $options = []): array
    {
        return $this->cli('op', ['operation' => $operation, '--input' => json_encode((object) $input, JSON_THROW_ON_ERROR), ...$options]);
    }

    /**
     * @param array<string, mixed> $input
     * @param array<string, mixed> $options
     *
     * @return array{array<mixed>, int}
     */
    private function batch(array $input, array $options = []): array
    {
        return $this->cli('batch', ['--input' => json_encode((object) $input, JSON_THROW_ON_ERROR), ...$options]);
    }

    /**
     * @param array<string, mixed> $arguments
     *
     * @return array{array<mixed>, int}
     */
    private function cli(string $command, array $arguments): array
    {
        [$text, $exit] = $this->raw($command, $arguments);
        $json = json_decode($text, true, 512, JSON_THROW_ON_ERROR);
        self::assertIsArray($json);

        return [$json, $exit];
    }

    /**
     * @param array<string, mixed> $arguments
     *
     * @return array{string, int}
     */
    private function raw(string $command, array $arguments): array
    {
        $application = Cli::application();
        $application->setAutoExit(false);
        $output = new BufferedOutput();
        $exit = $application->run(new ArrayInput(['command' => $command, '--dir' => $this->dir, ...$arguments]), $output);

        return [rtrim($output->fetch(), "\n"), $exit];
    }

    private static function at(mixed $value, string|int ...$path): mixed
    {
        foreach ($path as $key) {
            $value = is_array($value) ? $value[$key] ?? null : null;
        }

        return $value;
    }
}
