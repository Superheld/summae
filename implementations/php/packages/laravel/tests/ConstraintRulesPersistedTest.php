<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use Summae\Core\Composition\TenantOperations;
use Summae\Core\Policies\Constraint\AccountCombinationRegistry;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Substrate\UuidV7IdGenerator;
use Summae\Laravel\DatabaseTenantFactory;

/**
 * The constraint socket's second and third predicates, run against **real persistence**
 * (F-CORE-042/047).
 *
 * **Why this exists, and it is the same reason AuditTrailPersistedTest does.** The socket was built
 * in 0.16.0 and the German pack shipped three rules for it in 0.18.0 — § 17 UStG, § 19, and no
 * private withdrawal on a capital company's `2400`. None of them was in force behind a database and
 * none of them could be: this factory built its Ledger without the registry and did not even accept
 * one. Nothing failed to compile. Every fixture exercising those rules runs the pack path, which
 * builds an in-memory tenant, so the whole gate stayed green while the one setup a product actually
 * ships in refused nothing.
 *
 * It was found from outside, by an application that read `tenantConfiguration` back and compared it
 * against the rules the pack declares (app finding F-34). That comparison is what this test is: the
 * registry goes in, and the tenant must both REPORT it and ENFORCE it.
 *
 * Third instance of one mechanism in this factory — the optional AuditWriter left off for three
 * services, `taxRoundingGranularity` not accepted at all, and now this — so the test is written
 * against the mechanism rather than against the bug: pack data that goes in has to come out.
 *
 * Node twin: `packages/knex/test/constraint-rules-persisted.test.ts`.
 */
final class ConstraintRulesPersistedTest extends AdapterTestCase
{
    private const string TENANT_R = '0195f000-0000-7000-8000-0000000000c1';

    /** The shipped `de-entgeltminderung` rule, verbatim: a granted discount must carry its VAT correction. */
    private const array REDUCTION_RULE = [
        'whenAccountIn' => ['from' => '4020', 'to' => '4020'],
        'requireAccountIn' => ['from' => '3100', 'to' => '3110'],
    ];

    /** The shipped `de-kapitalgesellschaft` shape: an account this tenant may not post at all. */
    private const array USAGE_RULE = ['forbidAccountIn' => ['from' => '2400', 'to' => '2400']];

    public function testReportsThePacksRulesThroughTenantConfiguration(): void
    {
        $config = $this->configurationOf(AccountCombinationRegistry::fromData(
            [self::REDUCTION_RULE],
            [self::USAGE_RULE],
        ));

        self::assertSame([self::REDUCTION_RULE], $config['accountCombinationRules']);
        self::assertSame([self::USAGE_RULE], $config['accountUsageRules']);
    }

    public function testReportsEmptyListsWhenThePackDeclaresNone(): void
    {
        $config = $this->configurationOf(null);

        self::assertSame([], $config['accountCombinationRules']);
        self::assertSame([], $config['accountUsageRules']);
    }

    /** @return array<string, mixed> */
    private function configurationOf(?AccountCombinationRegistry $combinations): array
    {
        $clock = FixedClock::at('2026-06-07T12:00:00+02:00');

        $tenant = (new DatabaseTenantFactory($this->connection))->build(
            'Constraint GmbH',
            Currency::of('EUR'),
            $clock,
            new UuidV7IdGenerator($clock),
            null,
            null,
            null,
            null,
            Uuid::fromString(self::TENANT_R),
            'perVoucher',
            null,
            null,
            $combinations,
        );

        return (new TenantOperations($tenant))->project('tenantConfiguration', []);
    }
}
