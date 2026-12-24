<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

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
 * R1 What is paid when is CashEffect's answer: money accounts, and the origin voucher
 *    via the OP link on open-item settlement (proportional on partial payment).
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
        $notPaid = [];
        $cashEffect = new CashEffect($this->baseCurrency, $this->accounts, $this->journal, $this->openItems);

        // `$amount` is signed, debit positive. The bucket follows the account and the sign follows the
        // side: what comes back reduces what went out (IMPL-073).
        $add = static function (Account $account, EntryLine $line, Money $amount, string $label) use (&$income, &$expenses): void {
            /** @var array<string, Money> $income */
            /** @var array<string, Money> $expenses */
            $isIncome = $account->type === AccountType::Revenue
                // Tax on a turnover belongs to the income, also when it is given back. An untagged
                // line on the same account is a payment to the tax office or a refund from it.
                || ($account->subtype === 'tax_out' && ($line->taxTag !== null || $line->side === Side::Credit))
                || ($account->type === AccountType::Liability && $account->subtype !== 'tax_out');
            if ($isIncome) {
                $income = self::addTo($income, $label, $amount->negate());
            } else {
                $expenses = self::addTo($expenses, $label, $amount);
            }
        };

        foreach ($this->journal->all() as $entry) {
            if ($asOf !== null && $entry->entryDate->isAfter($asOf)) {
                continue;
            }

            // R7: categories that need no payment count when they are posted, whatever the entry moves.
            if ($mapping !== null && $entry->entryDate->year() === $year) {
                foreach ($entry->lines() as $line) {
                    $account = $this->accounts->byId($line->accountId);
                    $leaf = $account === null ? null : $mapping->leafFor($account->number->value);
                    if ($account !== null && $leaf !== null && $leaf['includeNonCash']) {
                        $add($account, $line, CashEffect::signed($line), $leaf['label']);
                    }
                }
            }

            if (!$cashEffect->moves($entry)) {
                if ($entry->entryDate->year() === $year) {
                    array_push($notPaid, ...$this->withoutOpenItem($entry, $mapping));
                }
                continue;
            }

            // R1: cash-effective — target year (R2), source possibly via OP link.
            if ($this->assignYear($entry) !== $year) {
                continue;
            }

            foreach ($cashEffect->realisedBy($entry) as ['line' => $line, 'amount' => $amount]) {
                $account = $this->accounts->byId($line->accountId);
                if ($account === null || in_array($account->subtype, ['bank', 'cash', 'transit', 'ar', 'ap'], true)) {
                    continue;
                }

                $leaf = $mapping?->leafFor($account->number->value);
                if ($leaf !== null && $leaf['includeNonCash']) {
                    continue;
                }
                if ($account->type === AccountType::Revenue || $account->type === AccountType::Expense) {
                    $add($account, $line, $amount, $this->label($mapping, $account, $gapAccounts));
                } elseif ($leaf !== null) {
                    // R4/R5: assets, loans, private, pass-through items are neutral, unless the
                    // pack's mapping names the account. The German EÜR names its VAT accounts and
                    // advances received; US sales tax is unmapped and stays a pass-through. No
                    // jurisdiction text in the core.
                    $add($account, $line, $amount, $leaf['label']);
                }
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
        array_push($gapWarnings, ...$notPaid);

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

    /**
     * Income or expense this statement will never see. It waits for money, and what ties the money to
     * it is an open item; against a liability account that opens none (wages payable, say) the
     * payment is only a payment, and the expense is missing without a trace. So it is named.
     *
     * @return list<array<string, mixed>>
     */
    private function withoutOpenItem(JournalEntry $entry, ?Mapping $mapping): array
    {
        if ($entry->reverses !== null || $entry->reversedBy() !== null) {
            return [];
        }

        $unlinked = false;
        $warnings = [];
        foreach ($entry->lines() as $line) {
            $account = $this->accounts->byId($line->accountId);
            if ($account === null) {
                continue;
            }
            if ($account->subtype === 'ar' || $account->subtype === 'ap') {
                return [];
            }
            $unlinked = $unlinked || ($account->type === AccountType::Liability && $account->subtype === null);
            if ($account->type !== AccountType::Revenue && $account->type !== AccountType::Expense) {
                continue;
            }
            $leaf = $mapping?->leafFor($account->number->value);
            if ($leaf !== null && $leaf['includeNonCash']) {
                continue;
            }
            $warnings[] = [
                'reason' => 'no_open_item',
                'sequenceNumber' => $entry->sequenceNumber,
                'entryDate' => $entry->entryDate->iso,
                'account' => $account->number->value,
                'side' => $line->side->value,
                'money' => $line->money->jsonSerialize(),
            ];
        }

        return $unlinked ? $warnings : [];
    }

    /**
     * R2: payment year, unless the 10-day rule applies (paid AND due within
     * the window) — then the year of economic allocation.
     */
    private function assignYear(JournalEntry $entry): int
    {
        // The date first: outside the window the voucher cannot change the answer, so it is not fetched.
        if (!$this->inTenDayWindow($entry->entryDate)) {
            return $entry->entryDate->year();
        }

        $voucher = $this->vouchers->byId($entry->voucherId);

        if (
            $voucher !== null
            && $voucher->recurring
            && $voucher->economicYear !== null
            && $voucher->due !== null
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
