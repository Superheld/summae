<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;
use Summae\Core\Substrate\Clock;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Tenant;

/**
 * Every operation is one act (IMPL-049): all of its writes, or none.
 *
 * The behaviour a fixture can pin — a refused `postVoucher` leaves no voucher — is one instance.
 * This asks the general question, and asks it of every state-changing operation there is: **break
 * it at each point where it draws an id, and compare the books before and after.** Every object an
 * operation creates and every audit record it writes draws one, so the breaks fall between its
 * writes rather than in front of them.
 *
 * The recipes and the list of operations are the audit contract's (`OperationRecipes`), which is
 * what makes this complete: a new operation has to be added there or the build fails, and once it
 * is there it is broken here too.
 *
 * `AtomicityPersistedTest` in the adapter suite inherits all of it, because rolling back in memory
 * and rolling back a database are two different mechanisms, and only one of them is what ships.
 *
 * Node twin: `packages/core/test/atomicity-cases.ts`.
 */
class AtomicityTest extends TestCase
{
    use OperationRecipes;

    /** @return iterable<string, array{string}> */
    public static function stateChangingOperations(): iterable
    {
        foreach (self::auditedOperations() as $name => $case) {
            yield $name => [$case[0]];
        }
    }

    protected function buildTenant(FixedClock $clock, IdGenerator $ids): Tenant
    {
        return Tenant::inMemory('Atomic GmbH', Currency::of('EUR'), $clock, $ids);
    }

    /**
     * What the ports hold — in memory the repositories themselves are the store, private indexes
     * and counters included. The persisted binding reads its tables instead.
     */
    protected function storedState(Tenant $tenant): mixed
    {
        return [
            $tenant->accounts,
            $tenant->fiscalYears,
            $tenant->vouchers,
            $tenant->journal,
            $tenant->openItems,
            $tenant->assets,
            $tenant->partners,
            $tenant->costingRuns,
            $tenant->inventoryValuations,
            $tenant->provisions,
            $tenant->deferrals,
            $tenant->audit,
        ];
    }

    #[DataProvider('stateChangingOperations')]
    public function testOperationIsAllOrNothing(string $op): void
    {
        $ids = null;
        $tenant = $this->freshTenant(static function (Clock $clock) use (&$ids): BreakableIds {
            return $ids = new BreakableIds($clock);
        });
        self::assertInstanceOf(BreakableIds::class, $ids);

        $books = fn (): string => $this->books($tenant);
        $broken = new class ($tenant, $op, $ids, $books) extends RecipeOperations {
            public int $breaks = 0;

            /** @param \Closure(): string $books */
            public function __construct(
                Tenant $tenant,
                private readonly string $target,
                private readonly BreakableIds $ids,
                private readonly \Closure $books,
            ) {
                parent::__construct($tenant);
            }

            // Everything the recipe needs beforehand runs untouched; the operation under test is
            // broken at its first id, then its second, and so on until it gets through. That it
            // does get through is half the proof: whatever a failed attempt left behind would be in
            // its way.
            public function execute(string $op, array $input): array
            {
                if ($op !== $this->target) {
                    return parent::execute($op, $input);
                }

                for ($at = 0; ; ++$at) {
                    $before = ($this->books)();
                    $this->ids->breakAfter($at);

                    try {
                        return parent::execute($op, $input);
                    } catch (InjectedFault) {
                        ++$this->breaks;
                        TestCase::assertSame(
                            $before,
                            ($this->books)(),
                            sprintf('%s, broken at id %d, must leave the books as they were', $op, $at + 1),
                        );
                    } finally {
                        $this->ids->breakAfter(null);
                    }
                }
            }
        };

        $this->runOperation($broken, $op);

        // Every one of these writes an audit record, so every one of them can be broken at least
        // once. Zero would mean the fault never fired and the comparison above never ran.
        self::assertGreaterThan(0, $broken->breaks, sprintf('%s was never interrupted', $op));
    }

    public function testABundleIsOneActAndAHandledInnerRefusalCostsOnlyItself(): void
    {
        $tenant = $this->freshTenant();
        $ops = new TenantOperations($tenant);
        $empty = $this->books($tenant);

        try {
            $tenant->atomically(static function () use ($ops): never {
                $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset']);
                $ops->execute('defineDimensionType', ['code' => 'costCenter']);
                throw new InjectedFault('the caller changed its mind');
            });
        } catch (InjectedFault) {
            self::assertSame($empty, $this->books($tenant));
        }

        $refused = $tenant->atomically(static function () use ($ops): bool {
            $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset']);
            $refused = false;
            try {
                $ops->execute('createAccount', ['number' => '1200', 'name' => 'Again', 'type' => 'asset']);
            } catch (DomainError) {
                $refused = true;
            }
            $ops->execute('createAccount', ['number' => '1210', 'name' => 'Bank 2', 'type' => 'asset']);

            return $refused;
        });

        self::assertTrue($refused);
        $accounts = $ops->project('accounts', [])['accounts'] ?? null;
        self::assertIsArray($accounts);
        self::assertSame(['1200', '1210'], array_column($accounts, 'number'));
        self::assertTrue($ops->project('auditTrailIntegrity', [])['intact'] ?? null);
    }

    /** The stored books and the configuration this process holds beside them, as comparable text. */
    private function books(Tenant $tenant): string
    {
        return print_r([
            $this->storedState($tenant),
            $tenant->tax->profile(),
            $tenant->ledger->dimensionRegistry(),
            $tenant->mappings,
            $tenant->legalForms,
            $tenant->costing->allocationScheme(),
            $tenant->costing->reconciliationRules(),
            $tenant->configStore?->record(),
        ], true);
    }
}
