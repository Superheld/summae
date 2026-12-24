<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;

use Summae\Core\Substrate\Side;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\StringOrder;

/**
 * Trial balance (SuSa) — columns binding (api.md v0.4):
 * - openingBalance: cumulative balance BEFORE the fiscal year
 *   (balance carryforward implicit; 0 for income accounts — Review G1)
 * - debitTotal/creditTotal: turnover figures OF the period (FY up to period)
 * - balance = openingBalance + debitTotal − creditTotal
 *
 * Balance convention: debit minus credit (debit balances positive).
 * Sorting: account number by codepoints (determinismus.md §3).
 */
final readonly class TrialBalanceProjection
{
    public function __construct(
        private Currency $baseCurrency,
        private AccountRepository $accounts,
        private JournalRepository $journal,
    ) {
    }

    /**
     * @param array<string, mixed> $params fiscalYear, throughPeriod, includeZeroBalances?
     *
     * @return array{rows: list<array<string, string>>}
     */
    public function compute(array $params): array
    {
        $fiscalYear = Parameters::integerOr($params['fiscalYear'] ?? null, 0);
        $throughPeriod = Parameters::integerOr($params['throughPeriod'] ?? null, PHP_INT_MAX);
        // A period number starts at 1, so `throughPeriod: 0` and `-1` name no period at all — and
        // they used to come back as a complete, empty, authoritative-looking trial balance
        // (IMPL-059). No upper bound: a fiscal year may have fewer or more than twelve periods, and
        // a number past the last one honestly means "all of them".
        if (array_key_exists('throughPeriod', $params) && $params['throughPeriod'] !== null && $throughPeriod < 1) {
            throw new DomainError(
                'E_INPUT_INVALID',
                'trialBalance: "throughPeriod" must be 1 or greater',
                ['throughPeriod' => DomainError::rejectedValue($params['throughPeriod'])],
            );
        }
        $includeZeroBalances = ($params['includeZeroBalances'] ?? false) === true;

        $zero = Money::zero($this->baseCurrency);

        /** @var array<string, array{opening: Money, debit: Money, credit: Money, touched: bool}> $totals */
        $totals = [];

        foreach ($this->journal->all() as $entry) {
            $entryYear = $entry->periodRef->fiscalYear;
            $entryPeriod = $entry->periodRef->period;

            $isPriorYear = $entryYear < $fiscalYear;
            $isCurrentScope = $entryYear === $fiscalYear && $entryPeriod <= $throughPeriod;

            if (!$isPriorYear && !$isCurrentScope) {
                continue;
            }

            foreach ($entry->lines() as $line) {
                $account = $this->accounts->byId($line->accountId);
                if ($account === null) {
                    continue;
                }

                // Income accounts start at zero each fiscal year (G1).
                if ($isPriorYear && !$account->type->isBalanceCarrying()) {
                    continue;
                }

                $key = $account->number->value;
                $totals[$key] ??= ['opening' => $zero, 'debit' => $zero, 'credit' => $zero, 'touched' => false];

                if ($isPriorYear) {
                    $totals[$key]['opening'] = $line->side === Side::Debit
                        ? $totals[$key]['opening']->add($line->money)
                        : $totals[$key]['opening']->subtract($line->money);
                    continue;
                }

                if ($line->side === Side::Debit) {
                    $totals[$key]['debit'] = $totals[$key]['debit']->add($line->money);
                } else {
                    $totals[$key]['credit'] = $totals[$key]['credit']->add($line->money);
                }

                $totals[$key]['touched'] = true;
            }
        }

        if ($includeZeroBalances) {
            foreach ($this->accounts->all() as $account) {
                $totals[$account->number->value] ??= [
                    'opening' => $zero,
                    'debit' => $zero,
                    'credit' => $zero,
                    'touched' => false,
                ];
            }
        }

        // PHP turns numeric string keys into ints — account numbers are strings!
        $numbers = array_map(strval(...), array_keys($totals));
        usort($numbers, StringOrder::compare(...));

        $rows = [];
        foreach ($numbers as $number) {
            $total = $totals[$number];
            $balance = $total['opening']->add($total['debit'])->subtract($total['credit']);

            if (!$includeZeroBalances && $balance->isZero() && !$total['touched']) {
                continue;
            }

            $rows[] = [
                'account' => $number,
                'openingBalance' => $total['opening']->amountAsString(),
                'debitTotal' => $total['debit']->amountAsString(),
                'creditTotal' => $total['credit']->amountAsString(),
                'balance' => $balance->amountAsString(),
            ];
        }

        return ['rows' => $rows];
    }
}
