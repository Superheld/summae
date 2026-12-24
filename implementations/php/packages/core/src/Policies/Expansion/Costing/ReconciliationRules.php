<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Costing;

use Summae\Core\DomainError;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\AccountType;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Exception\InvalidValue;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\Period;

/**
 * How the expenses in the books become costs (F-KLR-002, F-KLR-005).
 *
 * Without a rule an expense is a cost. A rule says otherwise, in one of three ways:
 *
 * - **`exclude`**: neutral. A loss from selling a machine is no cost of what was produced. Works for revenue
 *   accounts too.
 * - **`replace`**: a different amount. The books depreciate over the tax life, the costs over the real one.
 * - **`add`**: a cost the books do not have, such as the owner's own work.
 *
 * The amounts of `replace` and `add` hold per period and cost centre and are the caller's figures: how
 * interest on one's own capital is worked out is a decision and not arithmetic.
 *
 * **Nothing here reaches the journal.** The rules change what a costing run counts.
 *
 * @phpstan-type Rule array{
 *   kind: 'exclude'|'replace'|'add',
 *   costType: string,
 *   accounts: list<string>,
 *   amounts: list<array{costCenter: string, money: Money}>,
 *   validFrom: CalendarDate|null,
 *   validTo: CalendarDate|null,
 * }
 */
final readonly class ReconciliationRules
{
    /** @param list<Rule> $rules */
    private function __construct(private array $rules)
    {
    }

    public static function none(): self
    {
        return new self([]);
    }

    /** @param list<mixed> $data */
    public static function fromData(array $data, Currency $currency): self
    {
        $rules = [];
        foreach ($data as $index => $raw) {
            $rule = self::parseRule($raw, $index, $currency);
            foreach ($rules as $other) {
                $both = array_values(array_intersect($rule['accounts'], $other['accounts']));
                if ($both !== [] && self::overlap($rule, $other)) {
                    throw self::invalid($index, 'accounts', 'account ' . $both[0] . ' already has a rule at that time', $both[0]);
                }
            }
            $rules[] = $rule;
        }

        return new self($rules);
    }

    /** The accounts exist and are of a kind the rule can work with. Asked when the rules are set. */
    public function assertAccounts(AccountRepository $accounts): void
    {
        foreach ($this->rules as $index => $rule) {
            foreach ($rule['accounts'] as $number) {
                $account = $accounts->byNumber(AccountNumber::of($number));
                if ($account === null) {
                    throw new DomainError('E_ACCOUNT_UNKNOWN', sprintf('Account %s does not exist', $number), ['account' => $number]);
                }
                $revenueToo = $rule['kind'] === 'exclude' && $account->type === AccountType::Revenue;
                if ($account->type !== AccountType::Expense && !$revenueToo) {
                    throw self::invalid($index, 'accounts', sprintf('account %s is of type "%s"', $number, $account->type->value), $number);
                }
            }
        }
    }

    public function count(): int
    {
        return count($this->rules);
    }

    /** Those in force at the start of the period. A period that is not set up has none. */
    public function forPeriod(?Period $period, Currency $currency): PeriodReconciliation
    {
        return new PeriodReconciliation(
            $period === null ? [] : array_values(array_filter(
                $this->rules,
                static fn (array $rule): bool => !($rule['validFrom'] !== null && $period->start->isBefore($rule['validFrom']))
                    && !($rule['validTo'] !== null && $period->start->isAfter($rule['validTo'])),
            )),
            $currency,
        );
    }

    /**
     * @param Rule $a
     * @param Rule $b
     */
    private static function overlap(array $a, array $b): bool
    {
        $before = static fn (?CalendarDate $to, ?CalendarDate $from): bool => $to !== null && $from !== null && $to->isBefore($from);

        return !$before($a['validTo'], $b['validFrom']) && !$before($b['validTo'], $a['validFrom']);
    }

    private static function invalid(int $index, string $field, string $reason, mixed $value): DomainError
    {
        return new DomainError(
            'E_RECONCILIATION_RULE_INVALID',
            sprintf('setReconciliationRules: rules[%d].%s: %s', $index, $field, $reason),
            ['field' => sprintf('rules[%d].%s', $index, $field), 'value' => DomainError::rejectedValue($value)],
        );
    }

    /** @return Rule */
    private static function parseRule(mixed $raw, int $index, Currency $currency): array
    {
        /** @var array<string, mixed> $data */
        $data = is_array($raw) ? $raw : [];
        $kind = $data['kind'] ?? null;
        if ($kind !== 'exclude' && $kind !== 'replace' && $kind !== 'add') {
            throw self::invalid($index, 'kind', 'must be "exclude", "replace" or "add"', $kind);
        }
        $costType = $data['costType'] ?? null;
        if (!is_string($costType) || $costType === '') {
            throw self::invalid($index, 'costType', 'is required', $costType);
        }

        $given = is_array($data['accounts'] ?? null) ? array_values($data['accounts']) : [];
        $accounts = array_values(array_filter($given, is_string(...)));
        if (count($accounts) !== count($given) || count(array_unique($accounts)) !== count($accounts)) {
            throw self::invalid($index, 'accounts', 'must be account numbers, each once', $given);
        }
        if (($kind === 'add') !== ($accounts === [])) {
            throw self::invalid($index, 'accounts', $kind === 'add' ? 'an added cost has no account' : 'at least one is required', $accounts);
        }

        /** @var list<mixed> $rows */
        $rows = is_array($data['amounts'] ?? null) ? array_values($data['amounts']) : [];
        if (($kind === 'exclude') !== ($rows === [])) {
            throw self::invalid($index, 'amounts', $kind === 'exclude' ? 'an excluded account has none' : 'at least one is required', $rows);
        }
        $amounts = [];
        foreach ($rows as $position => $row) {
            $row = is_array($row) ? $row : [];
            $costCenter = $row['costCenter'] ?? null;
            if (!is_string($costCenter) || $costCenter === '') {
                throw self::invalid($index, sprintf('amounts[%d].costCenter', $position), 'is required', $costCenter);
            }
            $money = self::parseMoney($row['money'] ?? null, $currency);
            if ($money === null) {
                throw self::invalid($index, sprintf('amounts[%d].money', $position), 'must be a positive amount in ' . $currency->code, null);
            }
            $amounts[] = ['costCenter' => $costCenter, 'money' => $money];
        }

        $validFrom = self::parseDate($data['validFrom'] ?? null, $index, 'validFrom');
        $validTo = self::parseDate($data['validTo'] ?? null, $index, 'validTo');
        if ($validFrom !== null && $validTo?->isBefore($validFrom) === true) {
            throw self::invalid($index, 'validTo', 'is before validFrom', $validTo->iso);
        }

        return [
            'kind' => $kind,
            'costType' => $costType,
            'accounts' => $accounts,
            'amounts' => $amounts,
            'validFrom' => $validFrom,
            'validTo' => $validTo,
        ];
    }

    private static function parseDate(mixed $value, int $index, string $field): ?CalendarDate
    {
        if ($value === null) {
            return null;
        }
        try {
            return CalendarDate::of(is_string($value) ? $value : '');
        } catch (InvalidValue) {
            throw self::invalid($index, $field, 'is not a calendar date', $value);
        }
    }

    private static function parseMoney(mixed $raw, Currency $currency): ?Money
    {
        if (!is_array($raw) || !is_string($raw['amount'] ?? null) || ($raw['currency'] ?? $currency->code) !== $currency->code) {
            return null;
        }
        try {
            $money = Money::of($raw['amount'], $currency);
        } catch (InvalidValue) {
            return null;
        }

        return $money->isPositive() ? $money : null;
    }
}
