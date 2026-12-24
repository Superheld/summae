<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use PHPUnit\Framework\Attributes\DataProvider;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\Records\OpenItem;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Tenant;

/**
 * What a hundred thousand entries need (IMPL-076, NF-7.2): the journal is read in portions, and what
 * a report asks the store does not grow with the number of entries.
 *
 * The second one is counted rather than timed. A slow query is a matter of the machine; a query per
 * posting line is a defect on every machine, and on a fast one nobody sees it.
 *
 * Node twin: `reading-in-portions.test.ts`.
 */
final class ReadingInPortionsTest extends AdapterTestCase
{
    private Tenant $tenant;

    private TenantOperations $ops;

    protected function setUp(): void
    {
        parent::setUp();

        $this->tenant = $this->tenantOn(Uuid::fromString('0195f000-0000-7000-8000-0000000000a1'));
        $this->ops = new TenantOperations($this->tenant);
        $this->ops->execute('createFiscalYear', ['year' => 2026, 'start' => '2026-01-01', 'end' => '2026-12-31']);
        $this->ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset', 'subtype' => 'bank']);
        $this->ops->execute('createAccount', ['number' => '1400', 'name' => 'Receivables', 'type' => 'asset', 'subtype' => 'ar']);
        $this->ops->execute('createAccount', ['number' => '8400', 'name' => 'Revenue', 'type' => 'revenue']);
    }

    public function testAnswersWithEveryEntryOnceAndInOrderAcrossTheEdgeOfAPortion(): void
    {
        for ($i = 1; $i <= 1001; ++$i) {
            $this->sale('S-' . $i);
        }

        $numbers = static fn (iterable $entries): array => array_map(
            static fn (mixed $entry): int => $entry instanceof JournalEntry ? $entry->sequenceNumber : 0,
            [...$entries],
        );
        self::assertSame(range(1, 1001), $numbers($this->tenant->journal->all()));
        self::assertSame(range(1, 1001), $numbers($this->tenant->journal->forFiscalYear(2026)));

        $trail = $this->ops->project('auditTrailIntegrity', []);
        self::assertTrue($trail['intact'] ?? null);
        self::assertSame([], $trail['breaks'] ?? null);
    }

    public function testAnswersWithNothingForATenantThatHasNothingYet(): void
    {
        $empty = $this->tenantOn(Uuid::fromString('0195f000-0000-7000-8000-0000000000b2'));

        self::assertSame([], [...$empty->journal->all()]);
        self::assertSame([], [...$empty->journal->forFiscalYear(2026)]);
        self::assertSame([], [...$empty->vouchers->all()]);
        self::assertSame([], [...$empty->audit->all()]);
    }

    public function testLeavesOutWhatIsPostedWhileSomebodyReads(): void
    {
        $this->sale('S-1');
        $this->sale('S-2');

        $read = 0;
        foreach ($this->tenant->journal->all() as $ignored) {
            ++$read;
            $this->sale('during-' . $read);
        }
        self::assertSame(2, $read);
    }

    public function testNamesTheItemsAnEntryHasSettledAndOnlyThose(): void
    {
        [$first, $second] = [$this->sale('S-1'), $this->sale('S-2')];
        $this->sale('S-3');
        $payment = $this->payment('P-1', '20.00');
        $this->ops->execute('settle', ['entryId' => $payment['entry'], 'allocations' => [
            ['openItemId' => $first['item'], 'money' => self::eur('10.00')],
            ['openItemId' => $second['item'], 'money' => self::eur('10.00')],
        ]]);

        $settled = fn (string $entry): array => array_map(
            static fn (OpenItem $item): string => $item->id->value,
            $this->tenant->openItems->settledBy(Uuid::fromString($entry)),
        );
        $expected = [$first['item'], $second['item']];
        sort($expected);
        self::assertSame($expected, $settled($payment['entry']));
        self::assertSame([], $settled($first['entry']));
    }

    /** @param array<string, mixed> $params */
    #[DataProvider('projections')]
    public function testAsksTheStoreAsOftenForFortyEntriesAsForFour(string $projection, array $params): void
    {
        $queries = function () use ($projection, $params): int {
            $this->connection->flushQueryLog();
            $this->connection->enableQueryLog();
            $this->ops->project($projection, $params);

            return count($this->connection->getQueryLog());
        };

        $this->settledSale(1);
        $this->settledSale(2);
        $few = $queries();
        for ($n = 3; $n <= 20; ++$n) {
            $this->settledSale($n);
        }
        self::assertSame($few, $queries());
    }

    /** @return iterable<string, array{string, array<string, mixed>}> */
    public static function projections(): iterable
    {
        yield 'trialBalance' => ['trialBalance', ['fiscalYear' => 2026]];
        yield 'vatReturn' => ['vatReturn', ['year' => 2026]];
        yield 'openItems' => ['openItems', []];
    }

    private function settledSale(int $n): void
    {
        $sale = $this->sale('S-' . $n);
        $payment = $this->payment('P-' . $n, '10.00');
        $this->ops->execute('settle', ['entryId' => $payment['entry'], 'allocations' => [
            ['openItemId' => $sale['item'], 'money' => self::eur('10.00')],
        ]]);
    }

    /** @return array{entry: string, item: string} */
    private function sale(string $number): array
    {
        return $this->post($number, '1400', '8400', '10.00');
    }

    /** @return array{entry: string, item: string} */
    private function payment(string $number, string $amount): array
    {
        return $this->post($number, '1200', '1400', $amount);
    }

    /** @return array{entry: string, item: string} */
    private function post(string $number, string $debit, string $credit, string $amount): array
    {
        $result = $this->ops->execute('postVoucher', [
            'voucher' => ['voucherNumber' => $number, 'voucherDate' => '2026-03-01'],
            'entryDate' => '2026-03-01',
            'text' => $number,
            'lines' => [
                ['account' => $debit, 'side' => 'debit', 'money' => self::eur($amount)],
                ['account' => $credit, 'side' => 'credit', 'money' => self::eur($amount)],
            ],
        ]);
        $entry = is_array($result['entry'] ?? null) ? $result['entry']['id'] ?? null : null;
        $items = is_array($result['openItemsCreated'] ?? null) ? $result['openItemsCreated'] : [];
        $item = is_array($items[0] ?? null) ? $items[0]['id'] ?? null : null;

        return ['entry' => is_string($entry) ? $entry : '', 'item' => is_string($item) ? $item : ''];
    }

    /** @return array{amount: string, currency: string} */
    private static function eur(string $amount): array
    {
        return ['amount' => $amount, 'currency' => 'EUR'];
    }
}
