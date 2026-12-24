<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Receivables;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Summae\Core\DomainError;
use Summae\Core\Ledger\AuditWriter;
use Summae\Core\Ledger\FiscalCalendar;
use Summae\Core\Ledger\Ledger;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Port\ReceivablesValuationRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Records\OpenItem;
use Summae\Core\Records\Voucher;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\AccountSubtype;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Exception\InvalidValue;
use Summae\Core\Substrate\IdGenerator;
use Summae\Core\Substrate\JsonNumber;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\OpenItemKind;
use Summae\Core\Substrate\Side;
use Summae\Core\Substrate\Text;
use Summae\Core\Substrate\Uuid;

/**
 * Receivables carried at what is expected to come in (F-CORE-059).
 *
 * **Two allowances, and a receivable is in one of them.** The caller assesses single receivables and says
 * which share will be lost and why. All others get the general rate. One assessed at 0 per cent was looked
 * at and found sound, and the general rate does not apply to it either.
 *
 * **On the net amount.** Output tax on an unpaid invoice is not lost with it; it is taken back when the
 * receivable is written off. The tax share comes from the entry the receivable arose from. One that came
 * in with the opening balances says nothing about tax and counts in full.
 *
 * **The receivables themselves are not touched.** They stay open in full, because that is what is owed. The
 * allowance is on accounts of its own, and only its difference to what they carry is booked. So a
 * receivable that has been paid or written off gives its allowance back with the next valuation.
 *
 * Which accounts is the pack's `receivables` module.
 *
 * @phpstan-import-type AllowanceRow from ReceivablesValuation
 *
 * @phpstan-type Accounts array{specificAllowance: string, generalAllowance: string, expense: string, income: string}
 */
final class ReceivablesService
{
    /** Per cent, 0 to 100, as plain digits: `1e1` and `+5` are numbers to one language and not to the other. */
    private const string RATE = '/^\d{1,3}(\.\d{1,6})?$/D';

    /** @var array<string, mixed> */
    private array $ruleModule = [];

    public function __construct(
        private readonly Currency $baseCurrency,
        private readonly AccountRepository $accounts,
        private readonly JournalRepository $journal,
        private readonly OpenItemRepository $openItems,
        private readonly VoucherRepository $vouchers,
        private readonly ReceivablesValuationRepository $valuations,
        private readonly FiscalCalendar $calendar,
        private readonly Ledger $ledger,
        private readonly IdGenerator $ids,
        private readonly AuditWriter $audit,
    ) {
    }

    /** @param array<string, mixed> $ruleModule */
    public function setRuleModule(array $ruleModule): void
    {
        $this->ruleModule = $ruleModule;
    }

    /**
     * Value the receivables open on a day and book the change (`valuateReceivables`).
     *
     * @param array<string, mixed> $input
     *
     * @return array<string, mixed>
     */
    public function valuate(array $input): array
    {
        $accounts = $this->packAccounts();
        $date = CalendarDate::of(is_string($input['valuationDate'] ?? null) ? $input['valuationDate'] : '');
        $generalRate = $this->requireRate($input['generalRate'] ?? null, 'generalRate');
        $assessments = $this->parseAssessments($input['items'] ?? null, $date);

        $items = [];
        $generalBase = Money::zero($this->baseCurrency);
        $specificTotal = Money::zero($this->baseCurrency);
        foreach ($this->openItems->all() as $item) {
            if ($item->kind !== OpenItemKind::Receivable || $item->openedAt->isAfter($date) || $item->remainingAt($date)->isZero()) {
                continue;
            }

            $remaining = $item->remainingAt($date);
            $net = $this->netOf($item, $remaining);
            $assessment = $assessments[$item->id->value] ?? null;
            $allowance = $assessment === null ? null : $this->share($net, $assessment['rate']);
            if ($allowance === null) {
                $generalBase = $generalBase->add($net);
            } else {
                $specificTotal = $specificTotal->add($allowance);
            }

            $items[] = [
                'openItemId' => $item->id->value,
                'remaining' => $remaining->amountAsString(),
                'net' => $net->amountAsString(),
                'rate' => $assessment['rate'] ?? null,
                'allowance' => $allowance?->amountAsString(),
                'reason' => $assessment['reason'] ?? null,
            ];
        }

        // More credits than receivables is a debt, and a debt has no allowance.
        $generalTotal = $generalBase->isPositive() ? $this->share($generalBase, $generalRate) : Money::zero($this->baseCurrency);
        $carried = $this->carried($accounts, $date);
        $specific = $this->allowanceRow($accounts['specificAllowance'], $carried[$accounts['specificAllowance']], $specificTotal);
        $general = $this->allowanceRow($accounts['generalAllowance'], $carried[$accounts['generalAllowance']], $generalTotal);

        $lines = [...$this->linesFor($specific, $accounts), ...$this->linesFor($general, $accounts)];
        $version = 1;
        foreach ($this->valuations->all() as $earlier) {
            if ($earlier->valuationDate->equals($date)) {
                $version = $earlier->version + 1;
            }
        }
        $entryId = $lines === [] ? null : $this->post($date, $version, $lines);

        $valuation = new ReceivablesValuation(
            $this->ids->next(),
            $date,
            $version,
            $items,
            $generalRate,
            $generalBase,
            $specific,
            $general,
            Money::of($specific['change'], $this->baseCurrency)->add(Money::of($general['change'], $this->baseCurrency)),
            $entryId,
        );
        $this->valuations->add($valuation);

        $this->audit->record($this->audit->actorOf($input), 'receivablesValuation', $valuation->id, 'valued', [
            'valuationDate' => ['from' => null, 'to' => $date->iso],
            'specificAllowance' => ['from' => $specific['opening'], 'to' => $specific['closing']],
            'generalAllowance' => ['from' => $general['opening'], 'to' => $general['closing']],
            'generalRate' => ['from' => null, 'to' => $generalRate],
        ]);

        return $this->report($valuation);
    }

    /**
     * What was valued, and how each figure came about (`receivablesValuation`).
     *
     * @param array<string, mixed> $params
     *
     * @return array<string, mixed>
     */
    public function valuationReport(array $params): array
    {
        $fiscalYear = JsonNumber::asInteger($params['fiscalYear'] ?? null);

        $valuations = [];
        foreach ($this->valuations->all() as $valuation) {
            if ($fiscalYear === null || $this->calendar->yearOf($valuation->valuationDate) === $fiscalYear) {
                $valuations[] = $this->report($valuation);
            }
        }

        return ['valuations' => $valuations];
    }

    /** @return array<string, mixed> */
    private function report(ReceivablesValuation $valuation): array
    {
        $allowance = Money::of($valuation->specific['closing'], $this->baseCurrency)
            ->add(Money::of($valuation->general['closing'], $this->baseCurrency));

        return [
            'valuationId' => $valuation->id->value,
            'valuationDate' => $valuation->valuationDate->iso,
            'version' => $valuation->version,
            'items' => $valuation->items,
            'generalRate' => $valuation->generalRate,
            'generalBase' => $valuation->generalBase->amountAsString(),
            'specific' => $valuation->specific,
            'general' => $valuation->general,
            'allowanceTotal' => $allowance->amountAsString(),
            'change' => $valuation->change->amountAsString(),
            'entryId' => $valuation->entryId?->value,
        ];
    }

    /** @return array<string, array{rate: string, reason: string}> */
    private function parseAssessments(mixed $raw, CalendarDate $date): array
    {
        $assessments = [];
        foreach (is_array($raw) ? array_values($raw) : [] as $index => $item) {
            $fields = is_array($item) ? $item : [];
            $id = is_string($fields['openItemId'] ?? null) ? $fields['openItemId'] : '';
            $openItem = $this->openItem($id);
            if ($openItem === null) {
                throw new DomainError('E_OPENITEM_UNKNOWN', sprintf('open item %s does not exist', $id), ['openItemId' => $id]);
            }
            if ($openItem->kind !== OpenItemKind::Receivable || $openItem->openedAt->isAfter($date) || $openItem->remainingAt($date)->isZero()) {
                throw new DomainError('E_INPUT_INVALID', sprintf(
                    'valuateReceivables: %s is not a receivable open on %s',
                    $id,
                    $date->iso,
                ), ['openItemId' => $id, 'valuationDate' => $date->iso]);
            }
            if (isset($assessments[$openItem->id->value])) {
                throw new DomainError('E_INPUT_INVALID', sprintf('valuateReceivables: %s is given twice', $id), ['openItemId' => $id]);
            }
            $reason = is_string($fields['reason'] ?? null) ? Text::trim($fields['reason']) : '';
            if ($reason === '') {
                throw new DomainError('E_INPUT_INVALID', sprintf('valuateReceivables: items[%d] requires "reason"', $index), [
                    'field' => sprintf('items[%d].reason', $index),
                ]);
            }
            $assessments[$openItem->id->value] = [
                'rate' => $this->requireRate($fields['rate'] ?? null, sprintf('items[%d].rate', $index)),
                'reason' => $reason,
            ];
        }

        return $assessments;
    }

    private function openItem(string $id): ?OpenItem
    {
        try {
            return $this->openItems->byId(Uuid::fromString($id));
        } catch (InvalidValue) {
            return null;
        }
    }

    private function requireRate(mixed $raw, string $field): string
    {
        if (!is_string($raw) || preg_match(self::RATE, $raw) !== 1 || BigDecimal::of($raw)->isGreaterThan(100)) {
            throw new DomainError('E_INPUT_INVALID', sprintf(
                'valuateReceivables: %s must be a percentage from "0" to "100"',
                $field,
            ), ['field' => $field, 'value' => DomainError::rejectedValue($raw)]);
        }

        return $raw;
    }

    private function share(Money $amount, string $rate): Money
    {
        return Money::fromCalculation(
            $amount->amount->multipliedBy($rate)->dividedBy(100, 20, RoundingMode::HalfUp),
            $this->baseCurrency,
        );
    }

    /** What is left of the receivable without the tax its entry contained. */
    private function netOf(OpenItem $item, Money $remaining): Money
    {
        $tax = Money::zero($this->baseCurrency);
        $net = Money::zero($this->baseCurrency);
        foreach ($this->journal->byId($item->originEntryId)?->lines() ?? [] as $line) {
            if ($this->accounts->byId($line->accountId)?->subtype === AccountSubtype::TaxOut->value) {
                $tax = $line->side === Side::Credit ? $tax->add($line->money) : $tax->subtract($line->money);
            } elseif ($line->side === Side::Credit) {
                $net = $net->add($line->money);
            }
        }
        $gross = $net->add($tax);

        return $tax->isZero() || $gross->isZero()
            ? $remaining
            : Money::fromCalculation(
                $remaining->amount->multipliedBy($net->amount)->dividedBy($gross->amount, 20, RoundingMode::HalfUp),
                $this->baseCurrency,
            );
    }

    /**
     * What the allowance accounts carry at the end of the day. Never stored.
     *
     * @param Accounts $accounts
     *
     * @return array<string, Money>
     */
    private function carried(array $accounts, CalendarDate $date): array
    {
        $balances = [];
        $numbers = [];
        foreach ([$accounts['specificAllowance'], $accounts['generalAllowance']] as $number) {
            $balances[$number] = Money::zero($this->baseCurrency);
            $account = $this->accounts->byNumber(AccountNumber::of($number));
            if ($account !== null) {
                $numbers[$account->id->value] = $number;
            }
        }

        foreach ($this->journal->all() as $entry) {
            if ($entry->entryDate->isAfter($date)) {
                continue;
            }
            foreach ($entry->lines() as $line) {
                $number = $numbers[$line->accountId->value] ?? null;
                if ($number !== null) {
                    $balances[$number] = $line->side === Side::Credit
                        ? $balances[$number]->add($line->money)
                        : $balances[$number]->subtract($line->money);
                }
            }
        }

        return $balances;
    }

    /** @return AllowanceRow */
    private function allowanceRow(string $account, Money $opening, Money $closing): array
    {
        return [
            'account' => $account,
            'opening' => $opening->amountAsString(),
            'closing' => $closing->amountAsString(),
            'change' => $closing->subtract($opening)->amountAsString(),
        ];
    }

    /**
     * @param AllowanceRow $row
     * @param Accounts $accounts
     *
     * @return list<array<string, mixed>>
     */
    private function linesFor(array $row, array $accounts): array
    {
        $change = Money::of($row['change'], $this->baseCurrency);
        if ($change->isZero()) {
            return [];
        }
        $money = $change->abs()->jsonSerialize();

        return $change->isPositive()
            ? [
                ['account' => $accounts['expense'], 'side' => 'debit', 'money' => $money],
                ['account' => $row['account'], 'side' => 'credit', 'money' => $money],
            ]
            : [
                ['account' => $row['account'], 'side' => 'debit', 'money' => $money],
                ['account' => $accounts['income'], 'side' => 'credit', 'money' => $money],
            ];
    }

    /** @param list<array<string, mixed>> $lines */
    private function post(CalendarDate $date, int $version, array $lines): Uuid
    {
        $voucher = new Voucher(
            $this->ids->next(),
            sprintf('REC-%s-%d', str_replace('-', '', $date->iso), $version),
            $date,
            kind: 'internal',
        );
        $this->vouchers->add($voucher);

        $entry = $this->ledger->post([
            'entryDate' => $date->iso,
            'voucherId' => $voucher->id->value,
            'text' => sprintf('Valuation of receivables %s', $date->iso),
            'lines' => $lines,
        ])->entry;
        // Final at once, like every entry a run makes: corrected by valuing again, not by hand.
        $this->ledger->finalize(['entryId' => $entry->id->value]);

        return $entry->id;
    }

    /** @return Accounts */
    private function packAccounts(): array
    {
        $module = is_array($this->ruleModule['receivables'] ?? null) ? $this->ruleModule['receivables'] : [];
        $account = static fn (string $key): string => is_string($module[$key] ?? null) ? $module[$key] : '';
        $accounts = [
            'specificAllowance' => $account('specificAllowanceAccount'),
            'generalAllowance' => $account('generalAllowanceAccount'),
            'expense' => $account('expenseAccount'),
            'income' => $account('incomeAccount'),
        ];
        if (in_array('', $accounts, true) || $accounts['specificAllowance'] === $accounts['generalAllowance']) {
            throw new DomainError('E_PACK_INCOHERENT', 'the pack does not say how an allowance on receivables is booked', [
                'field' => 'receivables',
            ]);
        }

        return $accounts;
    }
}
