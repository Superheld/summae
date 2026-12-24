<?php

declare(strict_types=1);

namespace Summae\Cli\Tests;

use PHPUnit\Framework\TestCase;
use Summae\Cli\Cli;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;

/**
 * `summae pack show|upgrade` — moving existing books to another version of their pack.
 *
 * With a pack of its own: a shipped pack gains versions whenever the product does, and a test that
 * pinned one would stop it from moving. The SAME cases live in the Node pack-upgrade.test.ts.
 */
final class PackUpgradeTest extends TestCase
{
    private string $dir;

    private string $library;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/summae-pack-' . bin2hex(random_bytes(4));
        $this->library = $this->dir . '/library';
        mkdir($this->library, recursive: true);

        $this->publish('1', [['1200', 'Bank', 'asset'], ['4900', 'Alt', 'revenue']]);
        $this->cli('init', [
            '--name' => 'T', '--pack' => 'tiny', '--pack-library' => $this->library, '--first-fiscal-year' => '2026',
        ]);
        $this->publish('2', [['1200', 'Bank', 'asset'], ['4900', 'Neu', 'revenue'], ['6300', 'Beratung', 'expense']]);
    }

    public function testSaysWhichVersionTheBooksAreOnAndChangesNothing(): void
    {
        $before = $this->file();

        self::assertSame(
            ['pack' => ['id' => 'tiny', 'version' => '1'], 'available' => '2', 'upgradable' => true],
            $this->pack('show'),
        );
        self::assertSame($before, $this->file());
        self::assertSame(['id' => 'tiny', 'version' => '1'], $this->report('systemDescription')['pack'] ?? null);
    }

    public function testAddsWhatIsNewLeavesWhatIsThereAndRecordsTheChange(): void
    {
        self::assertSame([
            'pack' => 'tiny',
            'from' => '1',
            'to' => '2',
            'upgraded' => true,
            'accountsAdded' => ['6300'],
            'accountsDiffering' => [['number' => '4900', 'name' => ['books' => 'Alt', 'pack' => 'Neu']]],
        ], $this->pack('upgrade'));

        self::assertSame(['id' => 'tiny', 'version' => '2'], $this->report('systemDescription')['pack'] ?? null);
        $log = $this->report('auditLog', ['objectType' => 'pack']);
        self::assertSame(1, $log['count'] ?? null);
        self::assertIsArray($log['records'] ?? null);
        self::assertIsArray($log['records'][0] ?? null);
        self::assertSame(
            ['id' => ['from' => 'tiny', 'to' => 'tiny'], 'version' => ['from' => '1', 'to' => '2']],
            $log['records'][0]['changes'] ?? null,
        );

        // The fiscal year was the tenant's, not the pack's: posting still works, on the new account.
        $posted = $this->cli('op', ['operation' => 'postVoucher', '--input' => json_encode([
            'voucher' => ['voucherNumber' => '1', 'voucherDate' => '2026-02-01'],
            'entryDate' => '2026-02-01',
            'text' => 'Beratung',
            'lines' => [
                ['account' => '6300', 'side' => 'debit', 'money' => ['amount' => '10.00', 'currency' => 'EUR']],
                ['account' => '1200', 'side' => 'credit', 'money' => ['amount' => '10.00', 'currency' => 'EUR']],
            ],
        ], JSON_THROW_ON_ERROR)]);
        self::assertArrayHasKey('entry', $posted);
        self::assertFileExists($this->dir . '/summae.json.1.bak');
    }

    public function testDoesNothingTwice(): void
    {
        $this->pack('upgrade');

        $second = $this->pack('upgrade');
        self::assertFalse($second['upgraded'] ?? null);
        self::assertSame('2', $second['from'] ?? null);
        self::assertSame(1, $this->report('auditLog', ['objectType' => 'pack'])['count'] ?? null);
    }

    public function testRecordsTheVersionOfBooksThatNeverNamedIt(): void
    {
        // What 0.18.0 and earlier left behind: the record without a pack, the bundle without one.
        /** @var array{rules: array{pack: array<string, string>, ruleModules: array<string, mixed>}} $config */
        $config = json_decode($this->file(), true, 512, JSON_THROW_ON_ERROR);
        $config['rules']['pack'] = ['id' => 'tiny'];
        unset($config['rules']['ruleModules']['pack']);
        file_put_contents($this->dir . '/summae.json', json_encode($config, JSON_THROW_ON_ERROR));

        self::assertSame(['id' => 'tiny', 'version' => null], $this->pack('show')['pack'] ?? null);
        $upgraded = $this->pack('upgrade');
        self::assertNull($upgraded['from'] ?? null);
        self::assertSame('2', $upgraded['to'] ?? null);
        self::assertTrue($upgraded['upgraded'] ?? null);
    }

    public function testRefusesWhatItCannotServeAndLeavesTheFileAlone(): void
    {
        $before = $this->file();

        $unknown = $this->pack('upgrade', ['--to' => '9']);
        self::assertSame('E_INPUT_INVALID', $unknown['error'] ?? null);
        self::assertSame(['pack' => 'tiny@9', 'available' => ['1', '2']], $unknown['details'] ?? null);
        self::assertSame('E_INPUT_INVALID', $this->pack('downgrade')['error'] ?? null);
        self::assertSame($before, $this->file());

        mkdir($this->dir . '/plain');
        $this->cli('init', ['--name' => 'T', '--dir' => $this->dir . '/plain']);
        self::assertSame('E_INPUT_INVALID', $this->pack('show', ['--dir' => $this->dir . '/plain'])['error'] ?? null);
    }

    public function testPutsTheOldRulesBackWhenTheNewOnesCannotBeOpened(): void
    {
        $before = $this->file();
        // Resolves, and then an account in it cannot be created: the number is empty.
        $this->publish('3', [['1200', 'Bank', 'asset'], ['', 'Kaputt', 'expense']]);

        self::assertArrayHasKey('error', $this->pack('upgrade'));
        self::assertSame($before, $this->file());
        self::assertArrayHasKey('rows', $this->report('trialBalance', ['fiscalYear' => 2026]));
    }

    /**
     * One version of the pack: a manifest and the chart it references.
     *
     * @param list<array{string, string, string}> $accounts
     */
    private function publish(string $version, array $accounts): void
    {
        $write = fn (string $name, mixed $data) => file_put_contents(
            $this->library . '/' . $name,
            json_encode($data, JSON_THROW_ON_ERROR),
        );
        $write("accounts-{$version}.json", [
            'formatVersion' => '0.11', 'id' => 'tiny-accounts', 'kind' => 'accounts', 'version' => $version,
            'contributes' => ['accounts'], 'dependsOn' => [],
            'data' => ['accounts' => array_map(
                static fn (array $a): array => ['number' => $a[0], 'name' => $a[1], 'type' => $a[2]],
                $accounts,
            )],
        ]);
        $write("tiny-{$version}.json", [
            'formatVersion' => '0.11', 'id' => 'tiny', 'name' => 'Tiny', 'version' => $version,
            'modules' => [['kind' => 'accounts', 'id' => 'tiny-accounts', 'version' => $version]],
            'overrides' => [], 'defaults' => new \stdClass(),
            'packPolicy' => [
                'roundingMode' => 'halfUpAwayFromZero', 'taxRoundingGranularity' => 'perVoucher', 'currencyScale' => 2,
            ],
        ]);
    }

    private function file(): string
    {
        return (string) file_get_contents($this->dir . '/summae.json');
    }

    /**
     * @param array<string, string> $options
     *
     * @return array<string, mixed>
     */
    private function pack(string $action, array $options = []): array
    {
        return $this->cli('pack', ['action' => $action, '--pack-library' => $this->library, ...$options]);
    }

    /**
     * @param array<string, mixed> $params
     *
     * @return array<string, mixed>
     */
    private function report(string $projection, array $params = []): array
    {
        return $this->cli('report', [
            'projection' => $projection,
            '--params' => json_encode($params, JSON_THROW_ON_ERROR | JSON_FORCE_OBJECT),
        ]);
    }

    /**
     * @param array<string, string> $arguments
     *
     * @return array<string, mixed>
     */
    private function cli(string $command, array $arguments): array
    {
        $output = new BufferedOutput();
        Cli::run(new ArrayInput(['command' => $command, '--dir' => $this->dir, ...$arguments]), $output);
        /** @var array<string, mixed> $json */
        $json = json_decode(trim($output->fetch()), true, 512, JSON_THROW_ON_ERROR);

        return $json;
    }
}
