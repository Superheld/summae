<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\Ledger\FiscalCalendar;
use Summae\Core\Policies\Expansion\Assets\Asset;
use Summae\Core\Policies\Expansion\Assets\AssetRoute;
use Summae\Core\Port\AssetRepository;
use Summae\Core\Substrate\AccountNumber;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\StringOrder;

/**
 * The fixed-asset movement schedule (F-CORE-055).
 *
 * **The register answers a different question, and that is the whole reason this exists.**
 * `assetRegister` reports the *stock*: what an asset cost, what has been written off it, what it is
 * worth, at a cutoff date. A movement schedule reports the *year*: what was there at the start, what
 * came in, what went out, what was written off during it, and what is left. Every figure below is
 * already in the journal and in the asset records — the projection that shapes them was simply
 * never written, which is why the row sat in the census as "a projection over data that is all
 * present".
 *
 * **Grouped by asset account, because that is what the statement wants.** A schedule is read
 * alongside the balance sheet, position by position, not asset by asset. Both are reported: the
 * per-asset rows because that is where a figure is checked, and the per-account totals because that
 * is where it is filed.
 *
 * **An asset that moved to another account has a row on each** (F-CORE-058): cost and accumulated
 * depreciation leave the one and arrive on the other under `transfers` and `depreciationOnTransfers`,
 * so both columns add up to zero over all accounts.
 *
 * **It explains the asset accounts, so it holds what is on them** (IMPL-082). An asset expensed at once
 * never was. A pooled one that was sold still is, where the pack keeps the pool whole until its term ends.
 *
 * **What a disposal does to the year.** The whole accumulated depreciation of a disposed asset
 * leaves with it: it is reported under `onDisposals` and the closing accumulated depreciation is
 * zero. Netting it into the year's depreciation instead would show a year that wrote off less than
 * it did.
 *
 * @phpstan-type Stay array{asset: Asset, position: int, account: AccountNumber, from: CalendarDate, until: ?CalendarDate,
 *     endsWithTransfer: bool, firstDepreciation: int, endOfDepreciations: int}
 */
final readonly class AssetScheduleProjection
{
    /** @param \Closure(Asset): ?CalendarDate $leavesAccountOn */
    public function __construct(
        private Currency $baseCurrency,
        private AssetRepository $assets,
        private FiscalCalendar $calendar,
        private \Closure $leavesAccountOn,
    ) {
    }

    /**
     * @param array<string, mixed> $params fiscalYear (required)
     *
     * @return array<string, mixed>
     */
    public function compute(array $params): array
    {
        $fiscalYear = Parameters::integerOr($params['fiscalYear'] ?? null, 0);
        $yearStart = $this->calendar->startOf($fiscalYear);
        $yearEnd = $this->calendar->endOf($fiscalYear);

        $stays = [];
        foreach ($this->assets->all() as $asset) {
            foreach ($asset->route === AssetRoute::ImmediateExpense ? [] : $this->staysOf($asset) as $stay) {
                // Not there yet, or gone before the year began: both would show a row of zeros.
                if (!$stay['from']->isAfter($yearEnd) && $stay['until']?->isBefore($yearStart) !== true) {
                    $stays[] = $stay;
                }
            }
        }
        usort(
            $stays,
            static fn (array $a, array $b): int => $a['account']->compareTo($b['account'])
                ?: $a['asset']->acquiredOn->compareTo($b['asset']->acquiredOn)
                ?: $a['asset']->id->compareTo($b['asset']->id)
                ?: $a['position'] <=> $b['position'],
        );

        $rows = [];
        /** @var array<string, array<string, Money>> $byAccount */
        $byAccount = [];

        foreach ($stays as $stay) {
            $figures = $this->scheduleFor($stay, $yearStart, $yearEnd);
            $account = $stay['account']->value;
            $rows[] = [
                'assetId' => $stay['asset']->id->value,
                'name' => $stay['asset']->name,
                'account' => $account,
                ...array_map(static fn (Money $figure): string => $figure->amountAsString(), $figures),
            ];

            $byAccount[$account] ??= $this->zeroFigures();
            foreach ($figures as $key => $figure) {
                $byAccount[$account][$key] = $byAccount[$account][$key]->add($figure);
            }
        }

        // A string again: "1500" is an int as soon as it is an array key.
        $accounts = array_map(strval(...), array_keys($byAccount));
        usort($accounts, StringOrder::compare(...));

        $groups = [];
        $totals = $this->zeroFigures();
        foreach ($accounts as $account) {
            $group = ['account' => $account];
            foreach ($byAccount[$account] as $key => $value) {
                $group[$key] = $value->amountAsString();
                $totals[$key] = $totals[$key]->add($value);
            }
            $groups[] = $group;
        }

        $totalsOut = [];
        foreach ($totals as $key => $value) {
            $totalsOut[$key] = $value->amountAsString();
        }

        return [
            'fiscalYear' => $fiscalYear,
            'assets' => $rows,
            'byAccount' => $groups,
            'totals' => $totalsOut,
        ];
    }

    /**
     * @return array<string, Money>
     */
    private function zeroFigures(): array
    {
        $zero = Money::zero($this->baseCurrency);

        return [
            'openingCost' => $zero,
            'additions' => $zero,
            'disposals' => $zero,
            'transfers' => $zero,
            'closingCost' => $zero,
            'openingDepreciation' => $zero,
            'depreciationOfYear' => $zero,
            'writeUpsOfYear' => $zero,
            'depreciationOnDisposals' => $zero,
            'depreciationOnTransfers' => $zero,
            'closingDepreciation' => $zero,
            'openingBookValue' => $zero,
            'closingBookValue' => $zero,
        ];
    }

    /**
     * An asset's time on each account it was on. All but the last end with a transfer.
     * `firstDepreciation` and `endOfDepreciations` are the part of its history booked on that account.
     *
     * @return list<Stay>
     */
    private function staysOf(Asset $asset): array
    {
        $transfers = $asset->transfers();
        $stays = [];
        foreach ([...$transfers, null] as $position => $next) {
            $previous = $transfers[$position - 1] ?? null;
            $stays[] = [
                'asset' => $asset,
                'position' => $position,
                'account' => $next['from'] ?? $asset->assetAccount,
                'from' => $previous['date'] ?? $asset->acquiredOn,
                'until' => $next['date'] ?? ($this->leavesAccountOn)($asset),
                'endsWithTransfer' => $next !== null,
                'firstDepreciation' => $previous['depreciationsBefore'] ?? 0,
                'endOfDepreciations' => $next['depreciationsBefore'] ?? PHP_INT_MAX,
            ];
        }

        return $stays;
    }

    /**
     * @param Stay $stay
     *
     * @return array<string, Money>
     */
    private function scheduleFor(array $stay, CalendarDate $yearStart, CalendarDate $yearEnd): array
    {
        $asset = $stay['asset'];
        $zero = Money::zero($this->baseCurrency);
        $cost = $asset->acquisitionCost;
        $heldAtStart = $stay['from']->isBefore($yearStart);
        $arrivedByTransfer = !$heldAtStart && $stay['position'] > 0;
        $left = $stay['until'] !== null && !$stay['until']->isAfter($yearEnd);

        $openingDepreciation = $heldAtStart ? $asset->accumulatedDepreciationAt($this->dayBefore($yearStart)) : $zero;
        $arrivedDepreciation = $zero;
        $depreciationOfYear = $zero;
        $writeUpsOfYear = $zero;
        foreach ($asset->depreciationsForPersistence() as $index => $booking) {
            if ($index >= $stay['endOfDepreciations']) {
                break;
            }

            /** @var array<string, mixed> $amountData */
            $amountData = is_array($booking['amount'] ?? null) ? $booking['amount'] : [];
            $amount = Money::of(is_string($amountData['amount'] ?? null) ? $amountData['amount'] : '0', $this->baseCurrency);
            if ($index < $stay['firstDepreciation']) {
                $arrivedDepreciation = $arrivedByTransfer ? $arrivedDepreciation->add($amount) : $zero;
                continue;
            }

            $date = CalendarDate::of(is_string($booking['date'] ?? null) ? $booking['date'] : '1970-01-01');
            if ($date->isBefore($yearStart) || $date->isAfter($yearEnd)) {
                continue;
            }

            if (($booking['kind'] ?? null) === 'writeUp') {
                // A write-up is stored as a negative depreciation so every existing reader picks it
                // up; here it is reported positive under its own name, because a schedule that
                // showed it as "less depreciation" would hide a legally distinct event.
                $writeUpsOfYear = $writeUpsOfYear->add($amount->negate());
                continue;
            }

            $depreciationOfYear = $depreciationOfYear->add($amount);
        }

        // Whatever leaves the account takes all of its accumulated depreciation with it.
        $accumulated = $openingDepreciation->add($arrivedDepreciation)->add($depreciationOfYear)->subtract($writeUpsOfYear);
        $disposed = $left && !$stay['endsWithTransfer'];
        $movedOn = $left && $stay['endsWithTransfer'];

        $openingCost = $heldAtStart ? $cost : $zero;
        $additions = $heldAtStart || $arrivedByTransfer ? $zero : $cost;
        $disposals = $disposed ? $cost : $zero;
        $transfers = ($arrivedByTransfer ? $cost : $zero)->subtract($movedOn ? $cost : $zero);
        $closingCost = $openingCost->add($additions)->subtract($disposals)->add($transfers);
        $closingDepreciation = $left ? $zero : $accumulated;

        return [
            'openingCost' => $openingCost,
            'additions' => $additions,
            'disposals' => $disposals,
            'transfers' => $transfers,
            'closingCost' => $closingCost,
            'openingDepreciation' => $openingDepreciation,
            'depreciationOfYear' => $depreciationOfYear,
            'writeUpsOfYear' => $writeUpsOfYear,
            'depreciationOnDisposals' => $disposed ? $accumulated : $zero,
            'depreciationOnTransfers' => $arrivedDepreciation->subtract($movedOn ? $accumulated : $zero),
            'closingDepreciation' => $closingDepreciation,
            'openingBookValue' => $openingCost->subtract($openingDepreciation),
            'closingBookValue' => $closingCost->subtract($closingDepreciation),
        ];
    }

    /**
     * The last day before a fiscal year starts — `accumulatedDepreciationAt` is inclusive, and a
     * schedule's opening figure is what stood there *before* the year, not on its first day.
     */
    private function dayBefore(CalendarDate $date): CalendarDate
    {
        return CalendarDate::of(
            (new \DateTimeImmutable($date->iso))->modify('-1 day')->format('Y-m-d'),
        );
    }
}
