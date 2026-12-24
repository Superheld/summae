<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Summae\Core\DomainError;
use Summae\Core\Substrate\Account;
use Summae\Core\Substrate\AccountType;
use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Side;
use Summae\Core\Policies\Projection\Mapping\Mapping;
use Summae\Core\Policies\Projection\Mapping\MappingRegistry;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\FiscalYearRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\StringOrder;

/**
 * Cash-basis accounting as a projection over the double-entry journal — rules R1–R7
 * (euer-projektions-beweis.md, validated by the prototype):
 *
 * R1 Cash effect via money accounts; categories on open-item settlement
 *    via the OP link from the origin voucher (proportional on partial payment).
 * R2 10-day rule: recurring, paid AND due within the window
 *    22.12.–10.01. -> year of economic allocation.
 * R3 VAT/input tax cash-effective and income-relevant.
 * R4 Asset payment not deductible (depreciation comes via R7).
 * R5 Loans/private/pass-through items neutral.
 * R6 Category = mapping label, otherwise account name.
 * R7 includeNonCash positions count in the posting year without cash flow.
 *
 * Cash-basis accounting is bound to the calendar year: a deviating fiscal year ->
 * E_CASHBASIS_DEVIATING_FISCAL_YEAR.
 */
final readonly class CashBasisProjection
{
    public function __construct(
        private Currency $baseCurrency,
        private AccountRepository $accounts,
        private JournalRepository $journal,
        private OpenItemRepository $openItems,
        private VoucherRepository $vouchers,
        private FiscalYearRepository $fiscalYears,
        private MappingRegistry $mappings,
    ) {
    }

    /**
     * @param array<string, mixed> $params year, asOf?, mapping?
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        // `year` is required. Defaulting it to 0 built the date "0000-01-01": in Node that used to
        // throw an uncaught InvalidValue, here it returned an empty report (IMPL-006/IMPL-009). Both
        // were wrong in the same place — a missing required parameter must say so.
        if (Parameters::asInteger($params['year'] ?? null) === null) {
            throw new DomainError('E_INPUT_INVALID', 'cashBasisReport requires the parameter "year"');
        }
        $year = Parameters::integerOr($params['year'], 0);
        $asOf = is_string($params['asOf'] ?? null) ? CalendarDate::of($params['asOf']) : null;
        // An unknown mapping used to be ignored here while incomeStatement/balanceSheet threw on
        // the same value — same parameter, same registry, two behaviours.
        $mapping = null;
        if (($params['mapping'] ?? null) !== null) {
            $mappingId = is_string($params['mapping']) ? $params['mapping'] : '';
            $mapping = $this->mappings->byId($mappingId);
            if ($mapping === null) {
                throw new DomainError(
                    'E_INPUT_INVALID',
                    sprintf('mapping "%s" is not loaded', $mappingId),
                    ['mapping' => $mappingId],
                );
            }
        }

        $this->assertCalendarYearFiscalYears($year);

        /** @var array<string, Money> $income */
        $income = [];
        /** @var array<string, Money> $expenses */
        $expenses = [];
        // Accounts that fell back to their own name because the mapping assigns them no position.
        /** @var array<string, string> $gapAccounts number -> category it fell back to */
        $gapAccounts = [];


        foreach ($this->journal->all() as $entry) {
            if ($asOf !== null && $entry->entryDate->isAfter($asOf)) {
                continue;
            }

            $bankFlow = $this->bankFlow($entry);

            if ($bankFlow->isZero()) {
                // R7: non-cash mandatory categories (posting year).
                if ($mapping === null || $entry->entryDate->year() !== $year) {
                    continue;
                }

                foreach ($entry->lines() as $line) {
                    $account = $this->accounts->byId($line->accountId);
                    if ($account === null) {
                        continue;
                    }

                    $leaf = $mapping->leafFor($account->number->value);
                    if ($leaf === null || !$leaf['includeNonCash']) {
                        continue;
                    }

                    if ($account->type === AccountType::Revenue || $account->subtype === 'tax_out') {
                        $signed = $line->side === Side::Credit ? $line->money : $line->money->negate();
                        $income = self::addTo($income, $leaf['label'], $signed);
                    } elseif ($account->type === AccountType::Expense || $account->subtype === 'tax_in') {
                        $signed = $line->side === Side::Debit ? $line->money : $line->money->negate();
                        $expenses = self::addTo($expenses, $leaf['label'], $signed);
                    }
                }

                continue;
            }

            // R1: cash-effective — target year (R2), source possibly via OP link.
            if ($this->assignYear($entry) !== $year) {
                continue;
            }

            $inflow = $bankFlow->isPositive();

            foreach ($this->sourceLines($entry) as $sourced) {
                $line = $sourced['line'];
                $ratio = $sourced['ratio'];
                $account = $this->accounts->byId($line->accountId);
                if ($account === null || in_array($account->subtype, ['bank', 'cash', 'transit', 'ar', 'ap'], true)) {
                    continue;
                }

                $amount = $this->proportional($line->money, $ratio);

                if ($account->subtype === 'tax_out' || $account->subtype === 'tax_in') {
                    // Tax flows through the cash-basis result only where the pack's category
                    // mapping maps the tax account (and provides its label). The German EÜR maps
                    // its VAT accounts → VAT becomes income/expense; an unmapped tax account is a
                    // neutral pass-through (e.g. US sales tax). No jurisdiction text in the core.
                    $taxLeaf = $mapping !== null ? $mapping->leafFor($account->number->value) : null;
                    if ($taxLeaf === null) {
                        continue;
                    }
                    if ($account->subtype === 'tax_out') {
                        $income = $inflow ? self::addTo($income, $taxLeaf['label'], $amount) : $income;
                        $expenses = $inflow ? $expenses : self::addTo($expenses, $taxLeaf['label'], $amount);
                    } else {
                        $expenses = self::addTo($expenses, $taxLeaf['label'], $amount);
                    }
                } elseif ($account->type === AccountType::Revenue) {
                    $income = self::addTo($income, $this->label($mapping, $account, $gapAccounts), $amount);
                } elseif ($account->type === AccountType::Expense) {
                    $expenses = self::addTo($expenses, $this->label($mapping, $account, $gapAccounts), $amount);
                }
                // R4/R5: assets, loans, private, pass-through items — neutral.
            }
        }

        // Sorted by account number (code points) for determinism; only accounts that actually
        // contributed are named, which is what a reader of THIS report needs. The cast back to
        // string is not cosmetic — PHP turns a numeric string used as an array key into an int.
        $gaps = array_map(strval(...), array_keys($gapAccounts));
        usort($gaps, StringOrder::compare(...));

        $gapWarnings = [];
        foreach ($gaps as $account) {
            $gapWarnings[] = ['account' => $account, 'assignedTo' => $gapAccounts[$account]];
        }

        // The result the statement exists to produce (F-IO-003).
        //
        // It used to publish every figure it is built from and not the figure itself, and the caller
        // could not fill the gap: subtracting one bucket from the other is arithmetic across a
        // projection's own fields, which this library tells embeddings not to do. Meanwhile
        // incomeStatement hands out netIncome and balanceSheet both totals — three statements of one
        // family, and the third published neither. All of it is a sum over lines already held here.
        $incomeRows = $this->serializeBucket($income);
        $expenseRows = $this->serializeBucket($expenses);
        $totalIncome = $this->total($incomeRows);
        $totalExpenses = $this->total($expenseRows);

        return [
            'income' => $incomeRows,
            'expenses' => $expenseRows,
            'totalIncome' => $totalIncome->amountAsString(),
            'totalExpenses' => $totalExpenses->amountAsString(),
            'surplus' => $totalIncome->subtract($totalExpenses)->amountAsString(),
            'gapWarnings' => $gapWarnings,
        ];
    }


    /**
     * Summed from the serialized rows, not from the map: what is reported and what is totalled agree.
     *
     * @param list<array{category: string, amount: string}> $rows
     */
    private function total(array $rows): Money
    {
        $sum = Money::zero($this->baseCurrency);
        foreach ($rows as $row) {
            $sum = $sum->add(Money::of($row['amount'], $this->baseCurrency));
        }

        return $sum;
    }

    /**
     * @param array<string, Money> $bucket
     *
     * @return array<string, Money>
     */
    private static function addTo(array $bucket, string $label, Money $amount): array
    {
        $bucket[$label] = isset($bucket[$label]) ? $bucket[$label]->add($amount) : $amount;

        return $bucket;
    }

    /** Cash-basis accounting is bound to the calendar year. */
    private function assertCalendarYearFiscalYears(int $year): void
    {
        $start = CalendarDate::of(sprintf('%04d-01-01', $year));
        $end = CalendarDate::of(sprintf('%04d-12-31', $year));

        foreach ($this->fiscalYears->all() as $fiscalYear) {
            $overlaps = !$fiscalYear->end->isBefore($start) && !$fiscalYear->start->isAfter($end);

            if (!$overlaps) {
                continue;
            }

            $isCalendarYear = substr($fiscalYear->start->iso, 5) === '01-01'
                && substr($fiscalYear->end->iso, 5) === '12-31';

            if (!$isCalendarYear) {
                throw new DomainError('E_CASHBASIS_DEVIATING_FISCAL_YEAR', sprintf(
                    'Fiscal year %d (%s to %s) deviates from the calendar year — cash-basis accounting is bound to the calendar year',
                    $fiscalYear->year,
                    $fiscalYear->start->iso,
                    $fiscalYear->end->iso,
                ), ['fiscalYear' => $fiscalYear->year]);
            }
        }
    }

    private function bankFlow(JournalEntry $entry): Money
    {
        $flow = Money::zero($this->baseCurrency);

        foreach ($entry->lines() as $line) {
            $account = $this->accounts->byId($line->accountId);
            // Money account := {bank, cash} (datenformat.md v0.4)
            if (!in_array($account?->subtype, ['bank', 'cash'], true)) {
                continue;
            }

            $flow = $line->side === Side::Debit ? $flow->add($line->money) : $flow->subtract($line->money);
        }

        return $flow;
    }

    /**
     * R2: payment year, unless the 10-day rule applies (paid AND due within
     * the window) — then the year of economic allocation.
     */
    private function assignYear(JournalEntry $entry): int
    {
        $voucher = $this->vouchers->byId($entry->voucherId);

        if (
            $voucher !== null
            && $voucher->recurring
            && $voucher->economicYear !== null
            && $voucher->due !== null
            && $this->inTenDayWindow($entry->entryDate)
            && $this->inTenDayWindow($voucher->due)
        ) {
            return $voucher->economicYear;
        }

        return $entry->entryDate->year();
    }

    private function inTenDayWindow(CalendarDate $date): bool
    {
        $month = $date->month();
        $day = (int) substr($date->iso, 8, 2);

        return ($month === 12 && $day >= 22) || ($month === 1 && $day <= 10);
    }

    /**
     * R1: source lines of the payment — on open-item settlement the lines of the
     * origin voucher, proportional to the settlement ratio; otherwise its own.
     *
     * @return list<array{line: EntryLine, ratio: BigDecimal}>
     */
    private function sourceLines(JournalEntry $entry): array
    {
        $sourced = [];

        foreach ($this->openItems->all() as $item) {
            foreach ($item->settlements() as $settlement) {
                if (!$settlement->entryId->equals($entry->id)) {
                    continue;
                }

                $origin = $this->journal->byId($item->originEntryId);
                if ($origin === null || $item->money->isZero()) {
                    continue;
                }

                $ratio = BigDecimal::of($settlement->money->amountAsString())
                    ->dividedBy(BigDecimal::of($item->money->amountAsString()), 10, RoundingMode::HalfUp);

                foreach ($origin->lines() as $line) {
                    $sourced[] = ['line' => $line, 'ratio' => $ratio];
                }
            }
        }

        if ($sourced !== []) {
            return $sourced;
        }

        $one = BigDecimal::one();
        foreach ($entry->lines() as $line) {
            $sourced[] = ['line' => $line, 'ratio' => $one];
        }

        return $sourced;
    }

    private function proportional(Money $amount, BigDecimal $ratio): Money
    {
        if ($ratio->compareTo(BigDecimal::one()) === 0) {
            return $amount->abs();
        }

        return Money::fromCalculation(
            BigDecimal::of($amount->abs()->amountAsString())->multipliedBy($ratio),
            $this->baseCurrency,
        );
    }

    /** R6: Mapping-Label, sonst Kontoname. */
    /**
     * R6: category = mapping label, otherwise the account's own name.
     *
     * The fallback keeps the money visible, and that is the important half — but on its own it is
     * also silent, and this report is the one that gets copied onto an official form. An account
     * that falls back appears under a name that matches no line of that form, and nothing said so.
     * The income statement has warned about its gaps since it gained the catch-all; this one did
     * not, which is the wrong way round: the statement WITHOUT diagnostics was the statement that
     * goes to the tax office. So a fallback is recorded here, and the caller gets `gapWarnings`.
     *
     * Only when a mapping was requested at all — without one every account "falls back" by
     * definition, and warning about all of them would be noise, not information.
     *
     * @param array<string, string> $gapAccounts account number -> category it fell back to
     */
    private function label(?Mapping $mapping, Account $account, array &$gapAccounts): string
    {
        if ($mapping !== null) {
            $leaf = $mapping->leafFor($account->number->value);

            if ($leaf !== null) {
                return $leaf['label'];
            }

            $gapAccounts[$account->number->value] = $account->name;
        }

        return $account->name;
    }

    /**
     * @param array<string, Money> $bucket
     *
     * @return list<array{category: string, amount: string}>
     */
    private function serializeBucket(array $bucket): array
    {
        $labels = array_map(strval(...), array_keys($bucket));
        usort($labels, StringOrder::compare(...));

        $rows = [];
        foreach ($labels as $label) {
            if ($bucket[$label]->isZero()) {
                continue;
            }

            $rows[] = ['category' => $label, 'amount' => $bucket[$label]->amountAsString()];
        }

        return $rows;
    }
}
