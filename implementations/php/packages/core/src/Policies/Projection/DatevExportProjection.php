<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\DomainError;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\Side;
use Summae\Core\Partner\Partner;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\PartnerRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;

/**
 * DATEV export (F-IO-005, v0.4 both directions): posting batch,
 * account labels, business-partner master data.
 *
 * Batch lines: tax lines arise on the DATEV side from the BU key
 * (alias column of the tax-code module — own codes stay
 * authoritative) and are therefore folded into the base line where there is one.
 * Exact EXTF header format: to be verified against current DATEV docs.
 */
final readonly class DatevExportProjection
{
    private const KINDS = ['entries', 'accounts', 'partners'];

    public function __construct(
        private JournalRepository $journal,
        private AccountRepository $accounts,
        private VoucherRepository $vouchers,
        private PartnerRepository $partners,
        private TaxCodeRegistry $registry,
    ) {
    }

    /**
     * @param array<string, mixed> $params kind?, fiscalYear?, fromPeriod?, throughPeriod?
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        // Every unknown kind fell through to the postings export but was echoed back under the
        // label the caller sent: asking for "accounts" and typing "account" produced a file that
        // announced itself as accounts and contained postings. Absent still means "entries".
        $rawKind = $params['kind'] ?? null;
        $kind = 'entries';

        if ($rawKind !== null) {
            if (!is_string($rawKind) || !in_array($rawKind, self::KINDS, true)) {
                throw new DomainError(
                    'E_INPUT_INVALID',
                    'datevExport: "kind" must be entries, accounts or partners',
                    ['kind' => DomainError::rejectedValue($rawKind)],
                );
            }

            $kind = $rawKind;
        }

        $rows = match ($kind) {
            'accounts' => $this->accountRows(),
            'partners' => $this->partnerRows(),
            default => $this->entryRows($params),
        };

        return [
            'kind' => $kind,
            'rows' => $rows,
            'rowCount' => count($rows),
        ];
    }

    /**
     * @param array<string, mixed> $params
     *
     * @return list<array<string, mixed>>
     */
    private function entryRows(array $params): array
    {
        $fiscalYear = Parameters::integerOrNull($params['fiscalYear'] ?? null);
        $fromPeriod = Parameters::integerOr($params['fromPeriod'] ?? null, 1);
        $throughPeriod = Parameters::integerOr($params['throughPeriod'] ?? null, PHP_INT_MAX);

        $entries = $fiscalYear === null ? $this->journal->all() : $this->journal->forFiscalYear($fiscalYear);
        $rows = [];

        foreach ($entries as $entry) {
            $period = $entry->periodRef->period;
            if ($period < $fromPeriod || $period > $throughPeriod) {
                continue;
            }

            foreach ($this->splitEntry($entry) as $row) {
                $rows[] = $row;
            }
        }

        return $rows;
    }

    /**
     * A batch row knows two accounts, one amount and one key. So an entry is taken apart in two
     * steps: the tax goes back into the line it belongs to wherever a key will recreate it, and what
     * is left is matched, debits against credits, in the order it was posted.
     *
     * **The rows of an entry move every account by exactly what the entry did** (IMPL-070). It used
     * to put the first line without a tag against each of the others whatever side they were on: an
     * entry with two debits and one credit reached the recipient with one of its expenses CREDITED.
     *
     * @return list<array<string, mixed>>
     */
    private function splitEntry(JournalEntry $entry): array
    {
        $voucher = $this->vouchers->byId($entry->voucherId);
        // A reversal negates every amount and keeps the sides. The batch wants the original once
        // more, marked as Generalumkehr — unmarked it would double the turnover instead of clearing
        // it.
        $generalReversal = $entry->reverses !== null;

        $debits = [];
        $credits = [];
        foreach ($this->foldTax($entry) as $posting) {
            $amount = $generalReversal ? $posting['amount']->negate() : $posting['amount'];
            if ($amount->isPositive()) {
                $debits[] = [...$posting, 'amount' => $amount];
            } elseif ($amount->isNegative()) {
                $credits[] = [...$posting, 'amount' => $amount->negate()];
            }
        }

        $rows = [];
        while ($debits !== [] && $credits !== []) {
            $debit = $debits[0];
            $credit = $credits[0];
            $amount = $debit['amount']->subtract($credit['amount'])->isPositive() ? $credit['amount'] : $debit['amount'];
            // The key works on the contra account, so the line that carries one goes there.
            $debitIsContra = $debit['tagged'] === $credit['tagged']
                ? $debit['index'] > $credit['index']
                : $debit['tagged'];
            [$account, $contra] = $debitIsContra ? [$credit, $debit] : [$debit, $credit];
            $rows[] = [
                'generalReversal' => $generalReversal,
                'amount' => $amount->amountAsString(),
                'debitCredit' => $debitIsContra ? 'H' : 'S',
                'account' => $account['account'],
                'contraAccount' => $contra['account'],
                'buKey' => $contra['buKey'],
                'documentField1' => $voucher === null ? '' : $voucher->voucherNumber,
                'date' => sprintf('%02d%02d', $entry->entryDate->month(), (int) substr($entry->entryDate->iso, 8, 2)),
                'text' => $entry->text(),
                'finalized' => $entry->isFinalized(),
            ];
            $debits[0]['amount'] = $debit['amount']->subtract($amount);
            $credits[0]['amount'] = $credit['amount']->subtract($amount);
            if ($debits[0]['amount']->isZero()) {
                array_shift($debits);
            }
            if ($credits[0]['amount']->isZero()) {
                array_shift($credits);
            }
        }

        return $rows;
    }

    /**
     * The lines of an entry as signed movements (debit positive), tax folded in where a key exists.
     *
     * @return array<int, array{index: int, code: string|null, isTax: bool, tagged: bool, account: string, amount: Money, buKey: string|null}>
     */
    private function foldTax(JournalEntry $entry): array
    {
        $lines = [];
        $codes = [];
        foreach ($entry->lines() as $index => $line) {
            $code = $line->taxTag['code'] ?? null;
            $code = is_string($code) ? $code : null;
            $isTax = $line->taxTag !== null
                && in_array($this->accounts->byId($line->accountId)?->subtype, ['tax_in', 'tax_out'], true);
            $lines[$index] = [
                'index' => $index,
                'code' => $code,
                'isTax' => $isTax,
                'tagged' => $code !== null && !$isTax,
                'account' => $line->account->value,
                'amount' => $line->side === Side::Debit ? $line->money : $line->money->negate(),
                'buKey' => null,
            ];
            if ($code !== null && !in_array($code, $codes, true)) {
                $codes[] = $code;
            }
        }

        $keyedSide = null;
        foreach ($codes as $code) {
            $buKey = $this->registry->datevBuFor($code);
            $base = array_values(array_filter($lines, static fn (array $l): bool => $l['code'] === $code && !$l['isTax']));
            $tax = array_values(array_filter($lines, static fn (array $l): bool => $l['code'] === $code && $l['isTax']));
            if ($buKey === null || $base === []) {
                continue;
            }

            $onDebit = $base[0]['amount']->isPositive();
            $owed = $base[0]['amount']->subtract($base[0]['amount']);
            foreach ($tax as $line) {
                $owed = $owed->add($line['amount']);
            }
            // Without a key, or where the lines are not what the key would recreate, everything
            // stays visible: the recipient then sees the tax posted instead of a gross amount
            // without any. The same goes for a second key facing the first, because a row has room
            // for one.
            $oneSide = array_filter($base, static fn (array $l): bool => $l['amount']->isPositive() !== $onDebit) === [];
            if (!$oneSide
                || (!$owed->isZero() && $owed->isPositive() !== $onDebit)
                || ($keyedSide !== null && $keyedSide !== $onDebit)) {
                continue;
            }

            $keyedSide = $onDebit;
            $shares = $owed->allocate(...array_map(
                static fn (array $l): string => $l['amount']->abs()->amountAsString(),
                $base,
            ));
            foreach ($base as $position => $line) {
                $lines[$line['index']] = [...$line, 'amount' => $line['amount']->add($shares[$position]), 'buKey' => $buKey];
            }
            foreach ($tax as $line) {
                unset($lines[$line['index']]);
            }
        }

        return $lines;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function accountRows(): array
    {
        $rows = [];

        foreach ($this->accounts->all() as $account) {
            $rows[] = [
                'number' => $account->number->value,
                'name' => $account->name,
                'type' => $account->type->value,
            ];
        }

        return $rows;
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function partnerRows(): array
    {
        return array_map(
            static fn (Partner $partner): array => $partner->jsonSerialize(),
            $this->partners->all(),
        );
    }
}
