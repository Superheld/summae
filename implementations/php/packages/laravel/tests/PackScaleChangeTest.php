<?php

declare(strict_types=1);

namespace Summae\Laravel\Tests;

use Summae\Core\Composition\TenantOperations;
use Summae\Core\DomainError;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\FixedClock;
use Summae\Core\Substrate\Uuid;
use Summae\Core\Substrate\UuidV7IdGenerator;
use Summae\Laravel\DatabaseTenantFactory;

/**
 * A pack that changes the decimal places of books that exist (`datenformat.md`, `packPolicy.currencyScale`).
 *
 * The amounts in the books cannot follow: they are append-only. Reading them refused already
 * (`E_AMOUNT_SCALE_MISMATCH`, `AmountScaleTest`), but only reading did, so a posting at the new scale went
 * into the books first and the trouble came with the next report.
 *
 * Node twin: pack-scale-change.test.ts.
 */
final class PackScaleChangeTest extends AdapterTestCase
{
    private function open(int $scale, string $tenant = '0195f000-0000-7000-8000-00000000cccc'): TenantOperations
    {
        $clock = FixedClock::at('2026-06-07T12:00:00+02:00');

        return new TenantOperations((new DatabaseTenantFactory($this->connection))->build(
            'Skalen GmbH',
            Currency::of('EUR', $scale),
            $clock,
            new UuidV7IdGenerator($clock),
            tenantId: Uuid::fromString($tenant),
        ));
    }

    private function setUpBooks(TenantOperations $ops): void
    {
        $ops->execute('createFiscalYear', ['year' => 2026, 'start' => '2026-01-01', 'end' => '2026-12-31']);
        $ops->execute('createAccount', ['number' => '1200', 'name' => 'Bank', 'type' => 'asset']);
        $ops->execute('createAccount', ['number' => '8400', 'name' => 'Erlöse', 'type' => 'revenue']);
    }

    private function post(TenantOperations $ops, string $amount): void
    {
        $voucher = $ops->execute('createVoucher', ['voucher' => ['voucherNumber' => 'B-1', 'voucherDate' => '2026-03-01']]);
        $ops->execute('post', [
            'entryDate' => '2026-03-01',
            'voucherId' => $voucher['id'] ?? null,
            'text' => 'Erlös',
            'lines' => [
                ['account' => '1200', 'side' => 'debit', 'money' => ['amount' => $amount, 'currency' => 'EUR']],
                ['account' => '8400', 'side' => 'credit', 'money' => ['amount' => $amount, 'currency' => 'EUR']],
            ],
        ]);
    }

    public function testDoesNotOpenBooksThatHavePostingsAtAnotherScale(): void
    {
        $ops = $this->open(2);
        $this->setUpBooks($ops);
        $this->post($ops, '100.00');

        foreach ([3, 0] as $scale) {
            try {
                $this->open($scale);
                self::fail('the next posting would go into the books at another scale');
            } catch (DomainError $error) {
                self::assertSame('E_POLICY_INVALID', $error->errorCode);
                self::assertSame(['stored' => 2, 'currencyScale' => $scale], $error->details);
            }
        }
        self::assertNotEmpty($this->open(2)->project('trialBalance', ['fiscalYear' => 2026]));
    }

    public function testMayChangeAsLongAsNothingIsPostedAndOnlyLooksAtItsOwnBooks(): void
    {
        $other = $this->open(2, '0195f000-0000-7000-8000-00000000dddd');
        $this->setUpBooks($other);
        $this->post($other, '100.00');

        $this->setUpBooks($this->open(2));
        $this->post($this->open(0), '1234');
        self::assertNotEmpty($this->open(0)->project('trialBalance', ['fiscalYear' => 2026]));
    }
}
