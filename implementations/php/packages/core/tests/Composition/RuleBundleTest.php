<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use PHPUnit\Framework\TestCase;
use Summae\Core\Composition\RuleBundle;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\DeterministicIdGenerator;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Tenant;

/**
 * One place knows what a rule bundle holds (IMPL-064). These two checks are what keeps it that way:
 * every service that reads a bundle gets one, and no composition root hands it out by itself again.
 *
 * The SAME checks live in the Node rule-bundle.test.ts. That every service is reached is asked of
 * the source here rather than of spies: the services are final, and a double of one would be a test
 * of the double.
 */
final class RuleBundleTest extends TestCase
{
    private const string PACKAGES = __DIR__ . '/../../..';

    public function testReachesEveryServiceOfATenantThatTakesARuleModule(): void
    {
        $clock = FixedClock::at('2026-06-07T12:00:00+02:00');
        $tenant = Tenant::inMemory('T', Currency::of('EUR'), $clock, new DeterministicIdGenerator($clock));
        $source = (string) file_get_contents(self::PACKAGES . '/core/src/Composition/RuleBundle.php');

        $services = array_keys(array_filter(
            get_object_vars($tenant),
            static fn (mixed $value): bool => is_object($value) && method_exists($value, 'setRuleModule'),
        ));
        self::assertGreaterThan(7, count($services));

        $missed = array_values(array_filter(
            $services,
            static fn (string $name): bool => preg_match('/\$tenant->' . $name . '\??->setRuleModule\(/', $source) !== 1,
        ));
        self::assertSame([], $missed);
    }

    public function testTakesThePolicyOfThePackAndTheDefaultWhereItHasNone(): void
    {
        $silent = new RuleBundle([]);
        self::assertNull($silent->packIdentity());
        self::assertNull($silent->taxRoundingGranularity());
        self::assertSame(2, $silent->currency('EUR')->scale);

        $speaking = new RuleBundle([
            'pack' => ['id' => 'xx', 'version' => '1'],
            'packPolicy' => ['currencyScale' => 3, 'taxRoundingGranularity' => 'perLine', 'vatPeriods' => ['weekly']],
        ]);
        self::assertSame(['id' => 'xx', 'version' => '1'], $speaking->packIdentity());
        self::assertSame('perLine', $speaking->taxRoundingGranularity());
        self::assertSame(3, $speaking->currency('EUR')->scale);
        self::assertSame('weekly', $speaking->taxProfile(['vatPeriod' => 'weekly'])->jsonSerialize()['vatPeriod']);
    }

    public function testIsTheOnlyOneThatHandsABundleOut(): void
    {
        $offenders = [];
        foreach (['core', 'laravel', 'cli'] as $package) {
            $files = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(
                self::PACKAGES . '/' . $package . '/src',
                \FilesystemIterator::SKIP_DOTS,
            ));
            foreach ($files as $file) {
                if (!$file instanceof \SplFileInfo || $file->getBasename() === 'RuleBundle.php') {
                    continue;
                }
                if (str_contains((string) file_get_contents($file->getPathname()), '->setRuleModule(')) {
                    $offenders[] = $package . '/' . $file->getBasename();
                }
            }
        }

        self::assertSame([], $offenders);
    }
}
