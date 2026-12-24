<?php

declare(strict_types=1);

namespace Summae\Core\Tests\Composition;

use PHPUnit\Framework\TestCase;
use Summae\Core\Composition\TenantOperations;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\DeterministicIdGenerator;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Tenant;

/**
 * IMPL-054: `2026.0` is the same value as `2026`, and every operation has to agree.
 *
 * **Why this is a per-language test and not a fixture, which is the part worth reading.** The
 * conformance suite *cannot express this case at all.* A fixture's inputs travel through
 * `CanonicalJson`, which forbids floats outright ("amounts as string decimal") — so a fixture
 * carrying `2026.0` makes the PHP runner throw before any assertion runs. And in Node the case does
 * not survive being written down either: `JSON.parse('2026.0')` yields `2026`, `Number.isInteger`
 * says yes, and the distinction the test is about has already been erased by the parser. The same
 * is true of the CLI scenarios, whose params are re-serialised per language.
 *
 * That is not a gap in the suite so much as the *reason the defect lived*: the one shape both
 * shared test formats erase is the one shape the two languages disagreed about. Forty call sites
 * read a whole-valued float with `is_int()` and answered "no" to a number Node had accepted, and
 * the damage was never uniform — `closePeriod` moved one engine's books and not the other's,
 * `createVoucher` stored `economicYear` on one side of a shared database and dropped it on the
 * other, and `gdpduExport` fell back to *all years* here while Node exported the one asked for.
 *
 * So the values are constructed as PHP floats directly, below the JSON boundary, which is the only
 * place this side can be asked the question. `WholeNumberParityTest` guards the idiom; this guards
 * the behaviour. There is no Node twin, and there should not be: `Number.isInteger` is already the
 * rule over there.
 */
final class WholeNumberInputTest extends TestCase
{
    private function ops(): TenantOperations
    {
        $clock = FixedClock::at('2026-06-07T12:00:00+02:00');
        $tenant = Tenant::inMemory('Ganzzahl GmbH', Currency::of('EUR'), $clock, new DeterministicIdGenerator($clock));
        $ops = new TenantOperations($tenant);

        $ops->execute('createFiscalYear', ['year' => 2026, 'start' => '2026-01-01', 'end' => '2026-12-31']);
        $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset', 'subtype' => 'bank']);
        $ops->execute('createAccount', ['number' => '8400', 'name' => 'Erlöse', 'type' => 'revenue']);

        return $ops;
    }

    /** A posting, so the projections below have something to report on. */
    private function post(TenantOperations $ops, string $date = '2026-03-01'): void
    {
        /** @var array<string, mixed> $voucher */
        $voucher = $ops->execute('createVoucher', [
            'voucher' => ['voucherNumber' => 'AR-' . $date, 'voucherDate' => $date],
        ]);

        $ops->execute('post', [
            'entryDate' => $date,
            'voucherId' => $voucher['id'],
            'text' => 'Erlösbuchung',
            'lines' => [
                ['account' => '1200', 'side' => 'debit', 'money' => ['amount' => '119.00', 'currency' => 'EUR']],
                ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => '119.00', 'currency' => 'EUR']],
            ],
        ]);
    }

    /** The worst of the family: a WRITE that happened in one engine and not the other. */
    public function testAWholeValuedFloatClosesAndReopensThePeriod(): void
    {
        $ops = $this->ops();
        $this->post($ops);

        // Periods close in order, so this is period 1 rather than the posting's period 3.
        /** @var array<string, mixed> $closed */
        $closed = $ops->execute('closePeriod', ['fiscalYear' => 2026.0, 'period' => 1.0]);
        self::assertSame('closed', $closed['status'] ?? null);

        /** @var array<string, mixed> $reopened */
        $reopened = $ops->execute('reopenPeriod', ['fiscalYear' => 2026.0, 'period' => 1.0]);
        self::assertSame('open', $reopened['status'] ?? null);
    }

    public function testAWholeValuedFloatYearReportsItsPeriodCount(): void
    {
        /** @var array<string, mixed> $result */
        $result = $this->ops()->execute('createFiscalYear', [
            'year' => 2027.0,
            'start' => '2027-01-01',
            'end' => '2027-12-31',
        ]);

        self::assertSame(2027, $result['year'] ?? null);
        // The year itself was normalised already; the count beside it was read with is_int one line
        // later and came back 0 — a fiscal year reporting that it had no periods.
        self::assertSame(12, $result['periodCount'] ?? null);
    }

    /** Master data on a shared database: stored here, dropped there, and no oracle compared them. */
    public function testAWholeValuedFloatSurvivesIntoStoredMasterData(): void
    {
        $ops = $this->ops();

        /** @var array<string, mixed> $partner */
        $partner = $ops->execute('createPartner', [
            'name' => 'Kunde Meier',
            'kind' => 'customer',
            'paymentTermsDays' => 30.0,
        ]);
        self::assertSame(30, $partner['paymentTermsDays'] ?? null);

        /** @var array<string, mixed> $updated */
        $updated = $ops->execute('updatePartner', [
            'partnerId' => $partner['id'],
            'paymentTermsDays' => 14.0,
        ]);
        self::assertSame(14, $updated['paymentTermsDays'] ?? null);
    }

    public function testAWholeValuedFloatEconomicYearIsKeptOnTheVoucher(): void
    {
        $ops = $this->ops();
        $ops->execute('createVoucher', [
            'voucher' => ['voucherNumber' => 'AR-9', 'voucherDate' => '2026-03-01', 'economicYear' => 2026.0],
        ]);

        /** @var array<string, mixed> $export */
        $export = $ops->project('journalExport', ['fiscalYear' => 2026]);
        /** @var array<string, mixed> $data */
        $data = $export['data'] ?? [];
        /** @var list<array<string, mixed>> $vouchers */
        $vouchers = $data['vouchers'] ?? [];

        self::assertCount(1, $vouchers);
        self::assertSame(2026, $vouchers[0]['economicYear'] ?? null);
    }

    /**
     * The over-disclosure case, and the reason this whole family was worth a release delay: `null`
     * means the whole ledger, so a request for one year handed a tax auditor every year.
     */
    public function testAWholeValuedFloatFiscalYearScopesTheZ3DataCarrier(): void
    {
        $ops = $this->ops();
        $ops->execute('createFiscalYear', ['year' => 2027, 'start' => '2027-01-01', 'end' => '2027-12-31']);
        $this->post($ops, '2026-03-01');
        $this->post($ops, '2027-03-01');

        /** @var array<string, mixed> $scoped */
        $scoped = $ops->project('gdpduExport', ['fiscalYear' => 2026.0]);
        /** @var array<string, mixed> $whole */
        $whole = $ops->project('gdpduExport', ['fiscalYear' => 2026]);

        self::assertSame(
            self::journalRowCount($whole),
            self::journalRowCount($scoped),
            'the float scoped the export differently from the integer',
        );
        self::assertSame(2, self::journalRowCount($scoped), 'one year is two journal rows, not four');
    }

    /** The one case where this side REFUSED input the contract declares valid. */
    public function testAWholeValuedFloatIsAcceptedByEveryProjectionThatDeclaresAnInteger(): void
    {
        $ops = $this->ops();
        $this->post($ops);

        $cash = $ops->project('cashJournal', ['fiscalYear' => 2026.0]);
        self::assertSame(2026, $cash['fiscalYear'] ?? null, 'the float was refused outright here');

        // The threshold silently became 0, so every entry counted as older than the window.
        $unfinalized = $ops->project('unfinalizedEntries', ['fiscalYear' => 2026.0, 'olderThanDays' => 3650.0]);
        self::assertSame(3650, $unfinalized['olderThanDays'] ?? null);
        self::assertSame([], $unfinalized['entries'] ?? null);
    }

    /** The boundary, and it must not move: a fractional value is not a year to be rounded into shape. */
    public function testAFractionalFloatIsStillRefused(): void
    {
        $ops = $this->ops();

        foreach ([2027.4, 2027.5, -2027.0] as $year) {
            try {
                $ops->execute('createFiscalYear', [
                    'year' => $year,
                    'start' => '2027-01-01',
                    'end' => '2027-12-31',
                ]);
                self::fail(sprintf('%s was accepted as a year', var_export($year, true)));
            } catch (\Summae\Core\DomainError $e) {
                self::assertSame('E_INPUT_INVALID', $e->errorCode);
            }
        }
    }

    /** @param array<string, mixed> $export */
    private static function journalRowCount(array $export): int
    {
        /** @var list<array<string, mixed>> $tables */
        $tables = $export['tables'] ?? [];

        foreach ($tables as $table) {
            if (($table['name'] ?? null) === 'Journal') {
                $count = $table['rowCount'] ?? 0;

                return is_int($count) ? $count : 0;
            }
        }

        return 0;
    }
}
