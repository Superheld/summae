<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;
use Summae\Core\Policies\Expansion\Tax\Destination;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\Side;
use Summae\Core\Substrate\StringOrder;

/**
 * What a quarter owes to other jurisdictions (F-TAX-015), from the postings of the codes that tax a
 * supply at its destination: base and tax per code, country and rate.
 *
 * It follows the supply, never the payment: this tax is not the tenant's own, so the method the
 * tenant is taxed by at home does not reach it.
 *
 * A supply counts in its own quarter, also when it was posted later. What takes a supply back, a
 * reversal or a reduction, may come when that quarter is filed. Posted in a later quarter, it is a
 * correction there, with the quarter it corrects, and leaves the figures of that one as they were.
 */
final readonly class DestinationTaxReturnProjection
{
    public function __construct(
        private Currency $baseCurrency,
        private JournalRepository $journal,
        private VoucherRepository $vouchers,
    ) {
    }

    /**
     * @param array<string, mixed> $params year, quarter
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        if (($params['quarter'] ?? null) === null) {
            throw new DomainError('E_INPUT_INVALID', 'destinationTaxReturn requires the parameter "quarter"');
        }
        $period = TaxPeriod::fromParams($params, 'destinationTaxReturn');
        $zero = Money::zero($this->baseCurrency);
        /** @var array<string, array{code: string, country: string, rate: string, base: Money, tax: Money}> $rows */
        $rows = [];
        /** @var array<string, array{year: int, quarter: int, country: string, tax: Money}> $corrections */
        $corrections = [];
        $taxDates = new TaxDates($this->journal, $this->vouchers);

        foreach ($this->journal->all() as $entry) {
            $lines = array_filter($entry->lines(), static fn (EntryLine $line): bool => isset($line->taxTag['destination']));
            if ($lines === []) {
                continue;
            }

            $supplied = $taxDates->ofSupply($entry);
            $later = $entry->entryDate->year() * 4 + TaxPeriod::quarterOf($entry->entryDate)
                > $supplied->year() * 4 + TaxPeriod::quarterOf($supplied);

            foreach ($lines as $line) {
                $tag = $line->taxTag ?? [];
                $destination = Destination::parse($tag['destination'] ?? null);
                $country = $destination->country;
                $amount = $line->side === Side::Credit ? $line->money : $line->money->negate();
                // The base carries the reporting key of the return at home, the tax belongs to none there.
                $isBase = isset($tag['reportingKey']);

                if ($later && ($entry->reverses !== null || $amount->isNegative())) {
                    if ($isBase || !$period->includes($entry->entryDate)) {
                        continue;
                    }
                    [$year, $quarter] = [$supplied->year(), TaxPeriod::quarterOf($supplied)];
                    $key = sprintf('%04d/%d/%s', $year, $quarter, $country);
                    $corrections[$key] ??= ['year' => $year, 'quarter' => $quarter, 'country' => $country, 'tax' => $zero];
                    $corrections[$key]['tax'] = $corrections[$key]['tax']->add($amount);
                    continue;
                }

                if (!$period->includes($supplied)) {
                    continue;
                }
                $code = is_scalar($tag['code'] ?? null) ? (string) $tag['code'] : '';
                $key = $country . '/' . str_pad($destination->rate, 5, '0', STR_PAD_LEFT) . '/' . $code;
                $rows[$key] ??= ['code' => $code, 'country' => $country, 'rate' => $destination->rate, 'base' => $zero, 'tax' => $zero];
                $part = $isBase ? 'base' : 'tax';
                $rows[$key][$part] = $rows[$key][$part]->add($amount);
            }
        }

        uksort($rows, StringOrder::compare(...));
        uksort($corrections, StringOrder::compare(...));

        $payable = $zero;
        $reported = [];
        foreach ($rows as $row) {
            if ($row['base']->isZero() && $row['tax']->isZero()) {
                continue;
            }
            $payable = $payable->add($row['tax']);
            $reported[] = [...$row, 'base' => $row['base']->amountAsString(), 'tax' => $row['tax']->amountAsString()];
        }
        $corrected = [];
        foreach ($corrections as $row) {
            if ($row['tax']->isZero()) {
                continue;
            }
            $payable = $payable->add($row['tax']);
            $corrected[] = [...$row, 'tax' => $row['tax']->amountAsString()];
        }

        return [
            'year' => $period->year,
            'quarter' => Parameters::integerOr($params['quarter'], 0),
            'rows' => $reported,
            'corrections' => $corrected,
            'payable' => $payable->jsonSerialize(),
        ];
    }
}
