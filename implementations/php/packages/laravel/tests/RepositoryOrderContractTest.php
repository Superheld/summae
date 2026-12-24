<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use Summae\Core\Composition\TenantOperations;
use Summae\Core\Partner\Partner;
use Summae\Core\Policies\Expansion\Assets\Asset;
use Summae\Core\Policies\Expansion\Costing\CostingRun;
use Summae\Core\Policies\Expansion\Deferrals\Deferral;
use Summae\Core\Policies\Expansion\Inventory\InventoryValuation;
use Summae\Core\Policies\Expansion\Provisions\Provision;
use Summae\Core\Policies\Expansion\Receivables\ReceivablesValuation;
use Summae\Core\Records\OpenItem;
use Summae\Core\Records\Voucher;
use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\FiscalYear;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Tenant;

/**
 * IMPL-048: the order of a repository read is a contract, not a property of SQLite.
 *
 * The two adapters used to agree by coincidence. Node ordered nine reads by `ORDER BY rowid`, a
 * column no other engine has; PHP ordered three of the same reads by nothing at all and got scan
 * order back. `journalExport` emits its `vouchers` and `partners` streams in repository order and
 * sorts nothing itself, so byte identity of the normative export rested on two adapters having
 * independently picked the same sort — which they had, because UUIDv7 is time-ordered and id order
 * therefore equalled insertion order.
 *
 * The contract is on the ports (`Summae\Core\Port\AccountRepository` carries the block). This test
 * is the part a document cannot do: it makes the store adversarial. Every `summae_*` table is
 * emptied and re-inserted **backwards**, so SQLite's scan order is the exact opposite of the
 * documented one, and then every read has to come back exactly as it did before. A repository that
 * lets its order come out of the query fails here and only here — `--subject=database` and the
 * cross-test would both stay green, because they never ask the store to answer in a different
 * order than it happens to.
 *
 * The ids make it sharp by accident of the setup, and it is worth naming: `AdapterTestCase` builds
 * its tenants on a `FixedClock`, so every UUIDv7 in these books shares a timestamp and differs only
 * in its random tail. Insertion order and id order genuinely diverge here, which is the one place
 * in the suite where they do.
 *
 * Node twin: `packages/knex/test/repository-order-contract.test.ts`.
 */
final class RepositoryOrderContractTest extends AdapterTestCase
{
    private const string TENANT = '0195f000-0000-7000-8000-0000000048aa';

    public function testEveryReadKeepsItsOrderWhenTheStoreHandsRowsBackBackwards(): void
    {
        $this->writeBooks($this->tenant());

        $before = $this->readEverything($this->tenant());
        $this->reversePhysicalRowOrder();
        $after = $this->readEverything($this->tenant());

        foreach ($before as $repository => $keys) {
            self::assertSame(
                $keys,
                $after[$repository] ?? [],
                sprintf('%s changed its order when the store returned rows backwards', $repository),
            );
        }
    }

    public function testEveryReadIsInItsDocumentedOrder(): void
    {
        $this->writeBooks($this->tenant());

        foreach ($this->readEverything($this->tenant()) as $repository => $keys) {
            self::assertGreaterThan(
                1,
                count($keys),
                sprintf('%s has fewer than two records — the order assertion would be vacuous', $repository),
            );

            $sorted = $keys;
            sort($sorted, SORT_STRING);
            self::assertSame($sorted, $keys, sprintf('%s is not in its documented order', $repository));
        }
    }

    /**
     * The audit trail's order is its hash chain, which is a stronger statement than "sorted": every
     * record names its predecessor, so a trail read out of order does not merely look wrong, it
     * stops verifying.
     */
    public function testTheAuditTrailComesBackAsAChainAfterTheRowsAreReversed(): void
    {
        $this->writeBooks($this->tenant());
        $this->reversePhysicalRowOrder();

        $records = [...$this->tenant()->audit->all()];
        self::assertGreaterThan(1, count($records));

        $previous = null;
        foreach ($records as $index => $record) {
            self::assertSame(
                $previous,
                $record->previousRecordHash,
                sprintf('audit record %d is not linked behind its predecessor', $index),
            );
            $previous = $record->recordHash;
        }
    }

    private function tenant(): Tenant
    {
        return $this->tenantOn(Uuid::fromString(self::TENANT));
    }

    /**
     * The sort key of every multi-record read, per repository — strings throughout, so one `sort()`
     * decides them all. Integers are zero-padded for exactly that reason; the padding is the test's,
     * never the contract's.
     *
     * @return array<string, list<string>>
     */
    private function readEverything(Tenant $tenant): array
    {
        $keys = [];

        $keys['accounts'] = array_map(
            static fn (Account $account): string => $account->number->value,
            $tenant->accounts->all(),
        );
        $keys['fiscalYears'] = array_map(
            static fn (FiscalYear $year): string => sprintf('%04d', $year->year),
            $tenant->fiscalYears->all(),
        );
        $keys['journal'] = array_map(
            static fn (JournalEntry $entry): string => sprintf(
                '%04d-%06d',
                $entry->periodRef->fiscalYear,
                $entry->sequenceNumber,
            ),
            [...$tenant->journal->all()],
        );
        $keys['journal.forFiscalYear'] = array_map(
            static fn (JournalEntry $entry): string => sprintf('%06d', $entry->sequenceNumber),
            [...$tenant->journal->forFiscalYear(2026)],
        );
        $keys['vouchers'] = array_map(
            static fn (Voucher $voucher): string => $voucher->id->value,
            [...$tenant->vouchers->all()],
        );
        $keys['openItems'] = array_map(
            static fn (OpenItem $item): string => $item->id->value,
            $tenant->openItems->all(),
        );
        $keys['partners'] = array_map(
            static fn (Partner $partner): string => $partner->name() . "\x00" . $partner->id->value,
            $tenant->partners->all(),
        );
        $keys['assets'] = array_map(
            static fn (Asset $asset): string => $asset->id->value,
            $tenant->assets->all(),
        );
        $keys['provisions'] = array_map(
            static fn (Provision $provision): string => $provision->id->value,
            $tenant->provisions?->all() ?? [],
        );
        $keys['deferrals'] = array_map(
            static fn (Deferral $deferral): string => $deferral->id->value,
            $tenant->deferrals?->all() ?? [],
        );
        $keys['costingRuns'] = array_map(
            static fn (CostingRun $run): string => sprintf(
                '%04d-%02d-%03d',
                $run->period->fiscalYear,
                $run->period->period,
                $run->version,
            ),
            $tenant->costingRuns->all(),
        );
        $keys['inventoryValuations'] = array_map(
            static fn (InventoryValuation $valuation): string => sprintf(
                '%04d-%02d-%03d',
                $valuation->period->fiscalYear,
                $valuation->period->period,
                $valuation->version,
            ),
            $tenant->inventoryValuations?->all() ?? [],
        );

        $keys['receivablesValuations'] = array_map(
            static fn (ReceivablesValuation $valuation): string => sprintf('%s-%03d', $valuation->valuationDate->iso, $valuation->version),
            $tenant->receivablesValuations?->all() ?? [],
        );

        // The one read that is not an `all()`: the open items of a single posting, whose order is
        // the line index the receivables arose from. Taken from the posting that produced the most
        // of them, so the assertion has something to compare.
        $keys['openItems.byOriginEntry'] = array_map(
            static fn (OpenItem $item): string => sprintf('%04d', $item->originLineIndex),
            $tenant->openItems->byOriginEntry($this->busiestOrigin($tenant)),
        );

        return $keys;
    }

    /** The posting that opened the most items — the only one whose `byOriginEntry` can be out of order. */
    private function busiestOrigin(Tenant $tenant): Uuid
    {
        $counts = [];
        $byValue = [];
        foreach ($tenant->openItems->all() as $item) {
            $value = $item->originEntryId->value;
            $counts[$value] = ($counts[$value] ?? 0) + 1;
            $byValue[$value] = $item->originEntryId;
        }

        self::assertNotSame([], $counts, 'the books opened no items at all');
        arsort($counts);
        $winner = (string) array_key_first($counts);

        return $byValue[$winner];
    }

    /**
     * Empty every `summae_*` table and put the rows back in reverse — so the physical order SQLite
     * scans is the opposite of the documented one. Column values are preserved verbatim, which
     * matters for `audit_log`: its `seq` is the order the trail is defined by, and rewriting it
     * would be changing the answer rather than the question.
     */
    private function reversePhysicalRowOrder(): void
    {
        $tables = [];
        /** @var list<object{name: string}> $rows */
        $rows = $this->connection->select("select name from sqlite_master where type = 'table' and name like 'summae_%'");
        foreach ($rows as $row) {
            $tables[] = $row->name;
        }

        self::assertGreaterThanOrEqual(13, count($tables), 'expected the full summae_* schema');

        foreach ($tables as $table) {
            $stored = array_map(
                static fn (object $row): array => (array) $row,
                $this->connection->table($table)->get()->all(),
            );
            if ($stored === []) {
                continue;
            }

            $this->connection->table($table)->delete();
            foreach (array_reverse($stored) as $row) {
                $this->connection->table($table)->insert($row);
            }
        }
    }

    /**
     * Books that reach every repository — two of everything, because a single record is in order
     * whatever the adapter does.
     */
    private function writeBooks(Tenant $tenant): void
    {
        $ops = new TenantOperations($tenant);

        $ops->execute('createFiscalYear', ['year' => 2026, 'start' => '2026-01-01', 'end' => '2026-12-31']);
        $ops->execute('createFiscalYear', ['year' => 2027, 'start' => '2027-01-01', 'end' => '2027-12-31']);

        foreach ([
            ['number' => '1200', 'name' => 'Bank', 'type' => 'asset', 'subtype' => 'bank'],
            ['number' => '1400', 'name' => 'Forderungen', 'type' => 'asset', 'subtype' => 'ar'],
            ['number' => '0480', 'name' => 'Anlagen', 'type' => 'asset', 'subtype' => 'fixed_asset'],
            ['number' => '1120', 'name' => 'Fertige Erzeugnisse', 'type' => 'asset', 'subtype' => 'inventory'],
            ['number' => '1900', 'name' => 'Aktive RAP', 'type' => 'asset'],
            ['number' => '3600', 'name' => 'Rückstellungen', 'type' => 'liability', 'subtype' => 'provision'],
            ['number' => '4100', 'name' => 'Bestandsveränderungen', 'type' => 'revenue'],
            ['number' => '1480', 'name' => 'Einzelwertberichtigungen', 'type' => 'asset'],
            ['number' => '1490', 'name' => 'Pauschalwertberichtigung', 'type' => 'asset'],
            ['number' => '4830', 'name' => 'AfA', 'type' => 'expense'],
            ['number' => '4855', 'name' => 'GWG', 'type' => 'expense'],
            ['number' => '4900', 'name' => 'Erträge', 'type' => 'revenue'],
            ['number' => '6000', 'name' => 'Aufwand', 'type' => 'expense'],
            ['number' => '6080', 'name' => 'Versicherungen', 'type' => 'expense'],
            ['number' => '6800', 'name' => 'Zuführung', 'type' => 'expense'],
            ['number' => '8400', 'name' => 'Erlöse', 'type' => 'revenue'],
        ] as $account) {
            $ops->execute('createAccount', $account);
        }

        // Created in the order that is NOT the documented one, so the sort has something to do.
        foreach (['Zeta Handel GmbH', 'Alpha Bau AG'] as $partnerName) {
            $ops->execute('createPartner', ['name' => $partnerName, 'kind' => 'customer']);
        }

        // Two receivables from one posting: `byOriginEntry` is ordered by line index, and the two
        // lines are written the other way round on purpose.
        $invoiceVoucher = $this->voucher($ops, 'AR-1', '2026-03-01');
        $ops->execute('post', [
            'entryDate' => '2026-03-01',
            'voucherId' => $invoiceVoucher,
            'text' => 'Ausgangsrechnung, zwei Positionen',
            'lines' => [
                ['account' => '1400', 'side' => 'debit', 'money' => ['amount' => '600.00', 'currency' => 'EUR']],
                ['account' => '1400', 'side' => 'debit', 'money' => ['amount' => '400.00', 'currency' => 'EUR']],
                ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => '1000.00', 'currency' => 'EUR']],
            ],
        ]);

        $secondVoucher = $this->voucher($ops, 'AR-2', '2026-04-02');
        $ops->execute('post', [
            'entryDate' => '2026-04-02',
            'voucherId' => $secondVoucher,
            'text' => 'Zweite Ausgangsrechnung',
            'lines' => [
                ['account' => '1400', 'side' => 'debit', 'money' => ['amount' => '250.00', 'currency' => 'EUR']],
                ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => '250.00', 'currency' => 'EUR']],
            ],
        ]);

        // A second fiscal year, so `journal.all()` has something to order across years.
        $nextYearVoucher = $this->voucher($ops, 'AR-3', '2027-01-05');
        $ops->execute('post', [
            'entryDate' => '2027-01-05',
            'voucherId' => $nextYearVoucher,
            'text' => 'Ausgangsrechnung im Folgejahr',
            'lines' => [
                ['account' => '1400', 'side' => 'debit', 'money' => ['amount' => '100.00', 'currency' => 'EUR']],
                ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => '100.00', 'currency' => 'EUR']],
            ],
        ]);

        $this->writeAssets($tenant, $ops);
        $this->writeProvisions($tenant, $ops);
        $this->writeDeferrals($tenant, $ops);
        $this->writeCostingAndInventory($tenant, $ops);
    }

    private function writeAssets(Tenant $tenant, TenantOperations $ops): void
    {
        $tenant->assetService->setRuleModule([
            'gwgThresholds' => [[
                'validFrom' => '2018-01-01', 'validTo' => null, 'immediateMax' => '800.00',
                'poolMin' => '250.01', 'poolMax' => '1000.00', 'poolYears' => 5,
            ]],
            'usefulLife' => [['assetClass' => 'it-hardware', 'months' => 36]],
            'assetAccounts' => [
                'acquisitionCounterAccount' => '1200',
                'depreciationExpenseAccount' => '4830',
                'disposalLossAccount' => '4855',
                'disposalProceedsAccount' => '4855',
                'gwgExpenseAccount' => '4855',
            ],
        ]);

        foreach ([['Laptop', '3000.00'], ['Server', '9000.00']] as [$name, $cost]) {
            $ops->execute('acquireAsset', [
                'name' => $name,
                'assetClass' => 'it-hardware',
                'assetAccount' => '0480',
                'acquisitionCost' => ['amount' => $cost, 'currency' => 'EUR'],
                'acquiredOn' => '2026-04-01',
                'voucherId' => $this->voucher($ops, 'ER-' . $name, '2026-04-01'),
                'gwgChoice' => 'auto',
            ]);
        }
    }

    private function writeProvisions(Tenant $tenant, TenantOperations $ops): void
    {
        $tenant->provisionService?->setRuleModule([
            'provisions' => [
                'accounts' => [['account' => '3600', 'expenseAccount' => '6800', 'releaseAccount' => '4900']],
                'discounting' => ['fromMonths' => 12, 'basis' => 'test'],
            ],
        ]);

        foreach ([['Prozessrisiko', '5000.00'], ['Gewährleistung', '1500.00']] as [$reason, $amount]) {
            $ops->execute('recognizeProvision', [
                'account' => '3600',
                'reason' => $reason,
                'amount' => ['amount' => $amount, 'currency' => 'EUR'],
                'recognizedOn' => '2026-06-30',
            ]);
        }
    }

    private function writeDeferrals(Tenant $tenant, TenantOperations $ops): void
    {
        $tenant->deferralService?->setRuleModule([
            'deferrals' => ['kinds' => [['kind' => 'prepaidExpense', 'account' => '1900']]],
        ]);

        foreach ([['Versicherung', '1200.00'], ['Wartung', '600.00']] as [$reason, $amount]) {
            $ops->execute('recognizeDeferral', [
                'kind' => 'prepaidExpense',
                'reason' => $reason,
                'counterAccount' => '6080',
                'amount' => ['amount' => $amount, 'currency' => 'EUR'],
                'recognizedOn' => '2026-01-01',
                'firstFiscalYear' => 2026,
                'firstPeriod' => 1,
                'periods' => 12,
            ]);
        }
    }

    private function writeCostingAndInventory(Tenant $tenant, TenantOperations $ops): void
    {
        $ops->execute('defineDimensionType', ['code' => 'costCenter']);
        $ops->execute('defineDimensionValue', ['type' => 'costCenter', 'code' => 'K100']);
        $ops->execute('setAllocationScheme', ['method' => 'step_ladder', 'steps' => []]);

        $ops->execute('post', [
            'entryDate' => '2026-01-20',
            'voucherId' => $this->voucher($ops, 'ER-K100', '2026-01-20'),
            'text' => 'Kosten der Stelle K100',
            'lines' => [
                [
                    'account' => '6000',
                    'side' => 'debit',
                    'money' => ['amount' => '240.00', 'currency' => 'EUR'],
                    'dimensions' => [['type' => 'costCenter', 'code' => 'K100']],
                ],
                ['account' => '1200', 'side' => 'credit', 'money' => ['amount' => '240.00', 'currency' => 'EUR']],
            ],
        ]);

        // Two runs of the same period: version 1 and version 2, which is what the order is over.
        $ops->execute('runCosting', ['fiscalYear' => 2026, 'period' => 1]);
        $ops->execute('runCosting', ['fiscalYear' => 2026, 'period' => 1]);

        $tenant->inventory?->setRuleModule([
            'inventory' => ['categories' => [['account' => '1120', 'changeAccount' => '4100']]],
        ]);
        foreach (['400', '450'] as $quantity) {
            $ops->execute('valuateInventory', [
                'fiscalYear' => 2026,
                'period' => 12,
                'valuationDate' => '2026-12-31',
                'categories' => [['account' => '1120', 'quantity' => $quantity, 'unitCost' => '12.50']],
            ]);
        }

        $tenant->receivables?->setRuleModule([
            'receivables' => [
                'specificAllowanceAccount' => '1480',
                'generalAllowanceAccount' => '1490',
                'expenseAccount' => '6000',
                'incomeAccount' => '4900',
            ],
        ]);
        // Not in the order of their days, and one day twice.
        foreach (['2026-12-31', '2026-06-30', '2026-12-31'] as $valuationDate) {
            $ops->execute('valuateReceivables', ['valuationDate' => $valuationDate, 'generalRate' => '1']);
        }
    }

    private function voucher(TenantOperations $ops, string $number, string $date): string
    {
        /** @var array<string, mixed> $voucher */
        $voucher = $ops->execute('createVoucher', [
            'voucher' => ['voucherNumber' => $number, 'voucherDate' => $date],
        ]);
        $id = $voucher['id'] ?? null;
        self::assertIsString($id);

        return $id;
    }
}
