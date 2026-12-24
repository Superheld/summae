<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Brick\Math\BigDecimal;
use Brick\Math\RoundingMode;
use Summae\Core\Policies\Expansion\Settlement;
use Summae\Core\Port\AccountRepository;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\OpenItemRepository;
use Summae\Core\Records\OpenItem;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\JournalEntry;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\OpenItemKind;
use Summae\Core\Substrate\SettlementCause;
use Summae\Core\Substrate\Side;

/**
 * When is an entry paid? One answer for every projection that follows the money (IMPL-073): the
 * cash-basis statement and the cash-basis VAT return used to have one each, and both were wrong in
 * places the other was not.
 *
 * An entry is realised in shares. Whatever it moved in money itself is realised when it is posted;
 * what it left open is realised by the settlements of its open items. The shares of an entry always
 * add up to the entry, whatever the order and the number of payments.
 *
 * Built for one evaluation: it indexes the open items once.
 */
final class CashEffect
{
    /**
     * What the owner holds. The private account is among them: an expense paid out of the owner's
     * pocket is paid, and what the owner takes out for private use has left the business.
     */
    private const array MONEY_SUBTYPES = ['bank', 'cash', 'private'];
    private const array COUNTERPARTY_SUBTYPES = ['ar', 'ap'];

    /** @var array<string, list<array{item: OpenItem, settlement: Settlement, position: int}>> */
    private array $bySettlingEntry = [];

    /** @var array<string, list<OpenItem>> */
    private array $byOrigin = [];

    public function __construct(
        private readonly Currency $baseCurrency,
        private readonly AccountRepository $accounts,
        private readonly JournalRepository $journal,
        OpenItemRepository $openItems,
    ) {
        foreach ($openItems->all() as $item) {
            $this->byOrigin[$item->originEntryId->value][] = $item;
            foreach ($item->settlements() as $position => $settlement) {
                $this->bySettlingEntry[$settlement->entryId->value][] = [
                    'item' => $item,
                    'settlement' => $settlement,
                    'position' => $position,
                ];
            }
        }
    }

    /** Money in is positive, money out negative. */
    public function moneyFlow(JournalEntry $entry): Money
    {
        return $this->movement($entry, self::MONEY_SUBTYPES);
    }

    /** Does the entry realise anything, its own lines or those of what it settles? */
    public function moves(JournalEntry $entry): bool
    {
        return !$this->moneyFlow($entry)->isZero() || $this->isOffset($this->reversed($entry) ?? $entry);
    }

    /**
     * The lines this entry realises: its own share, plus the share of everything it settles. The
     * amounts are debit positive.
     *
     * @return list<array{line: EntryLine, amount: Money}>
     */
    public function realisedBy(JournalEntry $entry): array
    {
        $original = $this->reversed($entry);
        if ($original !== null) {
            // Takes back exactly what the original did, including what it had settled.
            return array_map(
                static fn (array $r): array => ['line' => $r['line'], 'amount' => $r['amount']->negate()],
                $this->realisedBy($original),
            );
        }
        if (!$this->moves($entry)) {
            return [];
        }

        $realised = [];
        foreach ($entry->lines() as $line) {
            $realised[] = ['line' => $line, 'amount' => $this->split($entry, self::signed($line))[0]];
        }

        foreach ($this->bySettlingEntry[$entry->id->value] ?? [] as ['item' => $item, 'settlement' => $settlement, 'position' => $position]) {
            $origin = $this->journal->byId($item->originEntryId);
            if ($settlement->cause !== SettlementCause::Payment || $origin === null) {
                continue;
            }
            $itemIndex = (int) array_search($item, $this->itemsOf($origin), true);
            foreach ($origin->lines() as $line) {
                $due = $this->split($origin, self::signed($line))[$itemIndex + 1];
                $realised[] = ['line' => $line, 'amount' => $this->perSettlement($item, $due)[$position]];
            }
        }

        return [...$realised, ...$this->settledByCreditNote($entry)];
    }

    /**
     * An amount of the entry, split into the part realised at posting (first) and the part each of
     * its open items carries (in their order). Adds up to the amount.
     *
     * @return list<Money>
     */
    public function split(JournalEntry $entry, Money $amount): array
    {
        $original = $this->reversed($entry);
        if ($original !== null) {
            return $this->split($original, $amount);
        }

        $items = $this->itemsOf($entry);
        if ($items === []) {
            return [$amount];
        }

        $zero = Money::zero($this->baseCurrency);
        $flow = $this->moneyFlow($entry);
        $weights = [$flow->abs()];
        foreach ($items as $item) {
            // Money and item on opposite sides: the item is not the unpaid rest of this entry but
            // something else (a refund paid out, say), and the entry itself is paid.
            $opposed = !$flow->isZero() && $flow->isPositive() !== ($item->kind === OpenItemKind::Receivable);
            $weights[] = $opposed ? $zero : $item->money->abs();
        }
        if (array_filter($weights, static fn (Money $weight): bool => !$weight->isZero()) === []) {
            return [$amount, ...array_map(static fn (): Money => $zero, $items)];
        }

        return $amount->allocate(...array_map(static fn (Money $weight): string => $weight->amountAsString(), $weights));
    }

    /**
     * What each settlement of an item realises of an amount, in their order. Half-up per payment,
     * and the one that closes the item takes the rest, so the parts add up.
     *
     * @return list<Money>
     */
    public function perSettlement(OpenItem $item, Money $amount): array
    {
        $zero = Money::zero($this->baseCurrency);
        $parts = [];
        $remaining = $item->money;
        $allocated = $zero;

        foreach ($item->settlements() as $settlement) {
            $part = $zero;
            // A cancellation closes the item without any money moving (IMPL-008).
            if ($settlement->cause !== SettlementCause::Cancellation) {
                $remaining = $remaining->subtract($settlement->money);
                if ($settlement->cause === SettlementCause::PaymentReversed) {
                    $reversed = $this->journal->byId($settlement->entryId)?->reverses;
                    foreach ($item->settlements() as $index => $other) {
                        if (isset($parts[$index]) && $reversed !== null && $other->entryId->equals($reversed)) {
                            $part = $part->subtract($parts[$index]);
                        }
                    }
                } elseif ($remaining->isZero()) {
                    $part = $amount->subtract($allocated);
                } else {
                    $part = $this->share($amount, $settlement->money, $item->money);
                }
            }
            $allocated = $allocated->add($part);
            $parts[] = $part;
        }

        return $parts;
    }

    /** Debit positive, credit negative. */
    public static function signed(EntryLine $line): Money
    {
        return $line->side === Side::Debit ? $line->money : $line->money->negate();
    }

    /**
     * Money paid back after a credit note. The payment is what opens the item here (it debits the
     * customer), and the credit note settles it: the link runs the other way round, and the credit
     * note is what has been paid.
     *
     * @return list<array{line: EntryLine, amount: Money}>
     */
    private function settledByCreditNote(JournalEntry $entry): array
    {
        $realised = [];
        $flow = $this->moneyFlow($entry);
        foreach ($this->itemsOf($entry) as $item) {
            if ($flow->isZero() || $flow->isPositive() === ($item->kind === OpenItemKind::Receivable)) {
                continue;
            }
            foreach ($item->settlements() as $settlement) {
                $note = $this->journal->byId($settlement->entryId);
                if ($settlement->cause !== SettlementCause::Payment
                    || $note === null || $note->reversedBy() !== null || $this->moves($note)) {
                    continue;
                }
                $total = $this->movement($note, self::COUNTERPARTY_SUBTYPES)->abs();
                if ($total->isZero()) {
                    continue;
                }
                foreach ($note->lines() as $line) {
                    $realised[] = ['line' => $line, 'amount' => $this->share(self::signed($line), $settlement->money, $total)];
                }
            }
        }

        return $realised;
    }

    /** Receivable set off against payable: both are paid, and no money account shows it. */
    private function isOffset(JournalEntry $entry): bool
    {
        if (!isset($this->bySettlingEntry[$entry->id->value])) {
            return false;
        }
        foreach ($entry->lines() as $line) {
            if (!$this->hasSubtype($line, self::COUNTERPARTY_SUBTYPES)) {
                return false;
            }
        }

        return true;
    }

    private function reversed(JournalEntry $entry): ?JournalEntry
    {
        return $entry->reverses === null ? null : $this->journal->byId($entry->reverses);
    }

    /** @return list<OpenItem> the items an entry opened, in the order `split` cuts it */
    public function itemsOf(JournalEntry $entry): array
    {
        return $this->byOrigin[$entry->id->value] ?? [];
    }

    /** @param list<string> $subtypes */
    private function movement(JournalEntry $entry, array $subtypes): Money
    {
        $sum = Money::zero($this->baseCurrency);
        foreach ($entry->lines() as $line) {
            if ($this->hasSubtype($line, $subtypes)) {
                $sum = $sum->add(self::signed($line));
            }
        }

        return $sum;
    }

    /** @param list<string> $subtypes */
    private function hasSubtype(EntryLine $line, array $subtypes): bool
    {
        return in_array($this->accounts->byId($line->accountId)?->subtype, $subtypes, true);
    }

    /** Scale 20 is what big.js divides at; rounding twice at the same scales keeps the last cent equal. */
    private function share(Money $amount, Money $part, Money $whole): Money
    {
        return Money::fromCalculation(
            BigDecimal::of($amount->amountAsString())
                ->multipliedBy($part->amountAsString())
                ->dividedBy($whole->amountAsString(), 20, RoundingMode::HalfUp),
            $this->baseCurrency,
        );
    }
}
