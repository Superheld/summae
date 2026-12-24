<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Costing;

use Summae\Core\Substrate\AccountType;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\StringOrder;

/**
 * Collects one period, line by line. Node twin: `PeriodReconciliation` in `reconciliation-rules.ts`.
 *
 * @phpstan-import-type Rule from ReconciliationRules
 *
 * @phpstan-type Reconciliation array{
 *   financial: array{revenue: string, expense: string, result: string},
 *   adjustments: list<array{kind: string, costType: string, accounts: list<string>, financial: string, imputed: string, effect: string}>,
 *   costing: array{revenue: string, costs: string, result: string},
 *   costCenters: list<array{costCenter: string, financial: string, imputed: string}>,
 * }
 */
final class PeriodReconciliation
{
    /** @var array<string, Money> what the books say about the costs of a cost centre, without what is excluded */
    private array $bookCosts = [];
    /** @var array<string, Money> what the costing run distributes: replaced expenses with their other amount, and what was added */
    private array $costs = [];
    /** @var array<string, Money> */
    private array $adopted = [];
    /** @var array<string, Money> */
    private array $imputed = [];
    /** @var array<int, Money> */
    private array $booked = [];
    /** @var array<string, int> */
    private array $ruleOf = [];
    private Money $revenue;
    private Money $expense;
    private Money $adoptedRevenue;
    private Money $adoptedExpense;

    /** @param list<Rule> $rules */
    public function __construct(private readonly array $rules, private readonly Currency $currency)
    {
        $zero = Money::zero($currency);
        $this->revenue = $zero;
        $this->expense = $zero;
        $this->adoptedRevenue = $zero;
        $this->adoptedExpense = $zero;
        foreach ($rules as $index => $rule) {
            $this->booked[$index] = $zero;
            foreach ($rule['accounts'] as $number) {
                $this->ruleOf[$number] = $index;
            }
            foreach ($rule['amounts'] as $amount) {
                $this->add($this->costs, $amount['costCenter'], $amount['money']);
                $this->add($this->imputed, $amount['costCenter'], $amount['money']);
            }
        }
    }

    /** `$signed`: debit positive, as everything about costs is. */
    public function take(string $account, AccountType $type, EntryLine $line, Money $signed): void
    {
        if ($type !== AccountType::Expense && $type !== AccountType::Revenue) {
            return;
        }
        $index = $this->ruleOf[$account] ?? null;
        if ($index !== null) {
            $this->booked[$index] = $this->booked[$index]->add($signed);
        }
        if ($type === AccountType::Revenue) {
            $this->revenue = $this->revenue->subtract($signed);
            if ($index === null) {
                $this->adoptedRevenue = $this->adoptedRevenue->subtract($signed);
            }

            return;
        }

        $this->expense = $this->expense->add($signed);
        if ($index === null) {
            $this->adoptedExpense = $this->adoptedExpense->add($signed);
        } elseif ($this->rules[$index]['kind'] === 'exclude') {
            return;
        }
        foreach ($line->dimensions as $dimension) {
            if ($dimension->type !== 'costCenter') {
                continue;
            }
            $this->add($this->bookCosts, $dimension->code, $signed);
            if ($index === null) {
                $this->add($this->costs, $dimension->code, $signed);
                $this->add($this->adopted, $dimension->code, $signed);
            }
        }
    }

    /** @return array<string, Money> */
    public function costs(): array
    {
        return $this->costs;
    }

    /** @return array<string, Money> */
    public function bookCosts(): array
    {
        return $this->bookCosts;
    }

    /** Whether the costs differ from what the books say, so that production cost needs its own allocation. */
    public function departsFromTheBooks(): bool
    {
        foreach ($this->rules as $rule) {
            if ($rule['kind'] !== 'exclude') {
                return true;
            }
        }

        return false;
    }

    /** @return Reconciliation */
    public function toArray(): array
    {
        $zero = Money::zero($this->currency);
        $costs = $this->adoptedExpense;
        $adjustments = [];
        foreach ($this->rules as $index => $rule) {
            $imputed = $zero;
            foreach ($rule['amounts'] as $amount) {
                $imputed = $imputed->add($amount['money']);
            }
            $costs = $costs->add($imputed);
            $adjustments[] = [
                'kind' => $rule['kind'],
                'costType' => $rule['costType'],
                'accounts' => $rule['accounts'],
                'financial' => $this->booked[$index]->amountAsString(),
                'imputed' => $imputed->amountAsString(),
                // What it does to the result: an expense not counted raises it, a cost added lowers it.
                'effect' => $this->booked[$index]->subtract($imputed)->amountAsString(),
            ];
        }
        $centers = array_map(strval(...), array_keys($this->adopted + $this->imputed));
        usort($centers, StringOrder::compare(...));

        return [
            'financial' => [
                'revenue' => $this->revenue->amountAsString(),
                'expense' => $this->expense->amountAsString(),
                'result' => $this->revenue->subtract($this->expense)->amountAsString(),
            ],
            'adjustments' => $adjustments,
            'costing' => [
                'revenue' => $this->adoptedRevenue->amountAsString(),
                'costs' => $costs->amountAsString(),
                'result' => $this->adoptedRevenue->subtract($costs)->amountAsString(),
            ],
            'costCenters' => array_map(fn (string $code): array => [
                'costCenter' => $code,
                'financial' => ($this->adopted[$code] ?? $zero)->amountAsString(),
                'imputed' => ($this->imputed[$code] ?? $zero)->amountAsString(),
            ], $centers),
        ];
    }

    /** @param array<string, Money> $totals */
    private function add(array &$totals, string $code, Money $money): void
    {
        $totals[$code] = ($totals[$code] ?? Money::zero($this->currency))->add($money);
    }
}
