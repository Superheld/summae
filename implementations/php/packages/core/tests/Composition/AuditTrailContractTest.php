<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\Ledger\AuditWriter;
use Summae\Core\Policies\Projection\SystemDescriptionProjection;
use Summae\Core\Records\AuditRecord;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Tenant;

/**
 * Contract test for audit-trail completeness (F-CORE-014, F-CORE-020; GoBD Rz. 107 ff.).
 *
 * The behavioural fixtures prove that individual operations produce the right numbers.
 * They do NOT prove that a *state-changing* operation leaves a trace: a fixture only sees
 * what it asserts, so an operation that silently mutates bookkeeping-relevant state and
 * writes no audit record passes every fixture in the suite. That is exactly how
 * `setTaxProfile`, `importMapping`, `setAllocationScheme` and all four period operations
 * went unlogged while F-CORE-014 counted as covered — the one fixture backing it
 * (`core/audit-trail.json`) exercises accounts only.
 *
 * So this test enumerates the operations instead of sampling them: every case below runs
 * for real and must add at least one audit record with the stated objectType and action.
 * An operation added later without a trace fails here, in the language it was added in.
 *
 * The SAME list lives in the Node audit-trail-contract.test.ts. Read-only operations
 * (projections, `expandTax`) are deliberately absent: they change nothing, so there is
 * nothing to log.
 */
class AuditTrailContractTest extends TestCase
{
    use OperationRecipes;

    /**
     * Operations that mutate but are not yet pinned here. The list is EMPTY, and keeping it
     * that way is the point: every state-changing operation in the dispatcher now writes a
     * record of its own kind, not merely the `journalEntry/created` its postings leave
     * behind. An entry here needs a reason in the commit that adds it.
     *
     * @var list<string>
     */
    private const UNCOVERED_KNOWN = [];

    /**
     * The tenant under test — the seam that lets the SAME enumeration run against real persistence.
     *
     * The completeness check used to exist only for `Tenant::inMemory`, and that is precisely the
     * construction summae does not ship. It could therefore not see the defect class that actually
     * occurred: `DatabaseTenantFactory` took the `AuditWriter` as an OPTIONAL argument and left it
     * off for three services, so the tax profile, the asset events and the costing runs wrote no
     * record at all behind a database while every in-memory test here stayed green (0.12.0). An
     * optional dependency makes that silent — nothing fails to compile, nothing warns, the trail is
     * merely thinner in the one setup that counts.
     *
     * `AuditTrailPersistedTest` in the adapter suite overrides this and inherits every case below.
     */
    protected function buildTenant(FixedClock $clock, IdGenerator $ids): Tenant
    {
        return Tenant::inMemory('Audit GmbH', Currency::of('EUR'), $clock, $ids);
    }

    private function freshOps(): RecipeOperations
    {
        return new RecipeOperations($this->freshTenant());
    }

    /** @return list<array<string, mixed>> */
    private function auditRecords(RecipeOperations $ops): array
    {
        /** @var array<string, mixed> $log */
        $log = $ops->project('auditLog', []);
        /** @var list<array<string, mixed>> $records */
        $records = is_array($log['records'] ?? null) ? $log['records'] : [];

        return $records;
    }

    #[DataProvider('auditedOperations')]
    public function testOperationLeavesAnAuditRecord(string $op, string $objectType, string $action): void
    {
        $ops = $this->freshOps();
        $this->runOperation($ops, $op);

        $matches = array_filter(
            $this->auditRecords($ops),
            static fn (array $r): bool => ($r['objectType'] ?? null) === $objectType && ($r['action'] ?? null) === $action,
        );

        self::assertNotEmpty($matches, sprintf(
            '%s must write an audit record %s/%s — a state change without a trace is a GoBD defect, '
            .'not a missing convenience',
            $op,
            $objectType,
            $action,
        ));
    }

    public function testRecordsCarryActorTimestampAndObjectIdentity(): void
    {
        $ops = $this->freshOps();
        $this->seed($ops);
        $ops->execute('closePeriod', ['fiscalYear' => 2026, 'period' => 1, 'actor' => 'bruce']);

        $closed = array_values(array_filter(
            $this->auditRecords($ops),
            static fn (array $r): bool => ($r['action'] ?? null) === 'closed',
        ));

        self::assertNotEmpty($closed, 'closePeriod must be in the log');
        self::assertSame('bruce', $closed[0]['actor'] ?? null);
        self::assertSame('2026-06-07T10:00:00.000Z', $closed[0]['at'] ?? null);
        self::assertIsString($closed[0]['objectId'] ?? null);
        self::assertIsArray($closed[0]['changes'] ?? null);
    }

    public function testAbsentActorIsRecordedAsSystem(): void
    {
        $ops = $this->freshOps();
        $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset', 'subtype' => 'bank']);

        self::assertSame('system', $this->auditRecords($ops)[0]['actor'] ?? null);
    }

    /**
     * Every audit record every recipe produces, from a fresh tenant each time.
     *
     * `reverseSettled` is in the list and is not an operation (nor are `reversePayment` and `reopenSettledProvision`):
     * `openItem/cancelled` is what `reverse` leaves behind when the entry it undoes had created an open item. It is a published
     * audited event that no case observed, which is exactly the kind of hole the two tests below
     * are for.
     *
     * @return list<array<string, mixed>>
     */
    private function allObservedRecords(): array
    {
        $recipes = ['reverseSettled', 'reversePayment', 'reopenSettledProvision'];
        foreach (self::auditedOperations() as $case) {
            $recipes[] = $case[0];
        }

        $records = [];
        foreach (array_unique($recipes) as $recipe) {
            $ops = $this->freshOps();
            $this->runOperation($ops, $recipe);
            $records = [...$records, ...$this->auditRecords($ops)];
        }

        // `pack/changed` belongs to no operation: opening books under another pack version writes it.
        $tenant = $this->freshTenant();
        $audit = new AuditWriter($tenant->audit, $tenant->clock, $tenant->ids);
        $tenant->configStore?->adoptPack(['id' => 'de', 'version' => '2026.1'], $audit, $tenant->id);

        return [...$records, ...$this->auditRecords(new RecipeOperations($tenant))];
    }

    /**
     * The (objectType, action) pair a record represents, or null for a **redacted shell**.
     *
     * The distinction is worth stating: a shell is not an event but the absence of one. An erasure
     * replaces a record with a shell that keeps only its two hashes, so the trail's chain still
     * resolves across it (F-CORE-040 + the 0.8 chain); calling that an "event" would put a line in
     * systemDescription promising an operation that writes it, and there is none. That shells can
     * appear at all is published in the description's auditTrail block instead.
     *
     * @param array<string, mixed> $record
     */
    private static function pairOf(array $record): ?string
    {
        $objectType = is_string($record['objectType'] ?? null) ? $record['objectType'] : '';
        $action = is_string($record['action'] ?? null) ? $record['action'] : '';
        if ($objectType === AuditRecord::REDACTED) {
            return null;
        }

        return $objectType . '/' . $action;
    }

    /**
     * The published event list is what an auditor reads as "this is what the trail records".
     * Nothing held it against reality, and it had already fallen behind once (0.11.0). Both
     * directions, like `capabilities`: under-reporting hides a recorded event, over-reporting
     * promises one that never appears — and a Verfahrensdokumentation that claims more than the
     * software does is worse than one that claims less.
     */
    public function testPublishedEventListMatchesWhatIsActuallyRecorded(): void
    {
        $published = [];
        foreach (SystemDescriptionProjection::AUDITED_EVENTS as $event) {
            foreach ($event['actions'] as $action) {
                $published[] = $event['objectType'] . '/' . $action;
            }
        }

        $observed = [];
        foreach ($this->allObservedRecords() as $record) {
            $pair = self::pairOf($record);
            if ($pair !== null) {
                $observed[] = $pair;
            }
        }

        $published = array_unique($published);
        $observed = array_unique($observed);
        sort($published);
        sort($observed);

        self::assertSame(
            [],
            array_values(array_diff($observed, $published)),
            'the trail writes these events and systemDescription does not publish them — '
            .'a description that under-reports lets a recorded event look like one that never happens',
        );
        self::assertSame(
            [],
            array_values(array_diff($published, $observed)),
            'systemDescription publishes these events and no operation produces them — '
            .'either the claim is stale or a recipe is missing above; both are findings',
        );
    }

    /**
     * The published invariant says a record carries "actor, timestamp, object and before/after
     * values". It was true of most records and not of all: accounts, postings and partners wrote an
     * empty diff while vouchers, fiscal years, dimensions and costing runs wrote `from: null`.
     * A creation is a change from nothing, and writing it as nothing is what made the claim false.
     */
    public function testEveryRecordCarriesABeforeAfterDiff(): void
    {
        $empty = [];
        foreach ($this->allObservedRecords() as $record) {
            $changes = $record['changes'] ?? null;
            $pair = self::pairOf($record);
            if ($pair !== null && (!is_array($changes) || $changes === [])) {
                $empty[] = $pair;
            }
        }

        self::assertSame(
            [],
            array_values(array_unique($empty)),
            'these events record no before/after values, which systemDescription promises they do',
        );
    }

    public function testEveryStateChangingOperationIsClaimedByThisList(): void
    {
        // The guard against the guard: a new mutating operation must be added above, or
        // this fails. `expandTax` is listed as read-only — it computes and changes nothing.
        // `allocate` distributes an amount by largest remainder and returns the parts —
        // pure computation, no journal effect (see the dispatcher). Nothing to log.
        // Taken from the PUBLISHED surface rather than from a list of its own. A hand-kept copy is
        // a third place to forget an operation, and it had already fallen behind by seven names:
        // the ones the dispatcher routed without publishing (F-14) were mutating, unlisted here,
        // and therefore exempt from the completeness check without anyone deciding that.
        $readOnly = ['expandTax', 'allocate'];
        $mutating = array_values(array_diff(SystemDescriptionProjection::API_OPERATIONS, $readOnly));

        $declared = [];
        foreach (self::auditedOperations() as $case) {
            $declared[] = $case[0];
        }

        $uncovered = array_values(array_diff($mutating, $declared));

        self::assertSame(
            self::UNCOVERED_KNOWN,
            $uncovered,
            'these operations change state but no audit-completeness case claims them — '
            .'add a case above, or move the operation to the read-only list with a reason',
        );
    }
}
