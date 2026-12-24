<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Brick\Math\BigDecimal;
use Summae\Core\DomainError;
use Summae\Core\Composition\TenantConfigStore;
use Summae\Core\Ledger\AuditWriter;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\Currency;
use Summae\Core\Substrate\Exception\InvalidValue;
use Summae\Core\Substrate\Money;
use Summae\Core\Substrate\StringOrder;
use Summae\Core\Substrate\Uuid;

/**
 * Tax expansion (tax-modell.md): side-effect-free — pure function.
 *
 * Determinism (determinismus.md §2): VAT computed per voucher per tax
 * rate — sum net per code, compute tax, round half-up ONCE. Version
 * selection by voucher date.
 *
 * Small-business exemption (SF-11): active at voucher date -> no tax
 * lines, gross = net.
 */
final readonly class TaxService
{
    public function __construct(
        private Currency $baseCurrency,
        private TaxCodeRegistry $registry,
        private TaxProfile $profile,
        private JournalRepository $journal,
        // Pack parameter: 'perVoucher' (tax once per code) | 'perLine' (per line).
        private string $taxRoundingGranularity = 'perVoucher',
        // The tax profile is a tenant-level singleton: it has no identity of its own, so the
        // audit record names the tenant as the object it belongs to (F-CORE-014 "Steuerschlüssel").
        private ?Uuid $tenantId = null,
        private ?AuditWriter $audit = null,
        /** Where a profile change is kept, so it outlives this object (SPEC-015). */
        private ?TenantConfigStore $configStore = null,
    ) {
    }

    public function profile(): TaxProfile
    {
        return $this->profile;
    }

    public function registry(): TaxCodeRegistry
    {
        return $this->registry;
    }

    /**
     * @param array<string, mixed> $input date, taxCode?, direction, netLines[]
     *
     * @return array<string, mixed> netLines (tagged), taxLines, grossTotal
     */
    public function expand(array $input): array
    {
        // v0.4: rule version follows the service date, fallback voucher date.
        $date = is_string($input['serviceDate'] ?? null)
            ? $this->parseDate($input['serviceDate'])
            : $this->parseDate($input['date'] ?? null);
        // A silent default here booked an incoming invoice fully inverted: "Input" with a
        // capital I (or any typo) fell through to "output", so the expense was credited and the
        // payable debited — a valid-looking, mirror-image posting that nothing downstream flags.
        // Absent stays "output" (the documented default); a WRONG value is a caller mistake.
        $rawDirection = $input['direction'] ?? null;
        if ($rawDirection !== null && $rawDirection !== 'input' && $rawDirection !== 'output') {
            throw new DomainError(
                'E_INPUT_INVALID',
                'direction must be "input" or "output"',
                ['direction' => is_scalar($rawDirection) ? (string) $rawDirection : 'non-scalar'],
            );
        }
        $direction = $rawDirection === 'input' ? 'input' : 'output';

        /**
         * A consideration reduction after the fact (F-TAX-014).
         *
         * `true` books the **mirror** of the posting `direction` describes and tags it so the
         * reporting key goes *down*: the net line and the tax line swap sides, and the tag carries a
         * negative base. Nothing else changes — same code, same version, same reporting key, because
         * a reduction of a taxed supply belongs in the key the supply was reported under.
         *
         * Law-free, which is why it is a flag here and not a mechanism in the closed repertoire:
         * *whether* a discount, a credit note or a price reduction changes the taxable base is
         * jurisdiction law and the caller's decision — the DE pack answers it one way, another pack may
         * answer it differently; *mirroring a taxed posting* is mechanism and identical everywhere.
         *
         * It was reachable before, and only this way: a plain `post` with a hand-written `taxTag`
         * carrying a negative `baseMoney` — see the fixture `core/settlement-discount`, which has
         * pinned exactly that since v0.4. That path asks the caller to know the tag shape, the
         * applied rule version and the reporting key, which is library-internal knowledge and a
         * German form number on an application's screen. An embedding reported the case as
         * unbuildable for precisely that reason.
         */
        $reduction = ($input['reduction'] ?? false) === true;
        $defaultCode = is_string($input['taxCode'] ?? null) ? $input['taxCode'] : null;

        $rawLines = is_array($input['netLines'] ?? null) ? array_values($input['netLines']) : [];
        if ($rawLines === []) {
            throw new DomainError('E_ENTRY_TOO_FEW_LINES', 'expandTax without net lines');
        }

        /**
         * `dimensions` is carried through untouched, never interpreted here (F-CORE-006).
         *
         * The expansion used to rebuild each input line as account/money/code, so everything else
         * on it — `dimensions` above all — was gone before the line reached the ledger. The posting
         * succeeded, the figures were right, and the cost centre had disappeared. Validating the
         * values is the ledger's job (they are a constraint, not an expansion), so this is a
         * passthrough: an unknown cost centre is still refused, now that the line arrives whole.
         *
         * @var list<array{account: string, money: Money, code: string, dimensions: list<mixed>, destination: mixed}> $allLines
         */
        $allLines = [];
        foreach ($rawLines as $rawLine) {
            if (!is_array($rawLine)) {
                throw new DomainError('E_ENTRY_INVALID_AMOUNT', 'net line is not a structure');
            }

            $code = is_string($rawLine['taxCode'] ?? null) ? $rawLine['taxCode'] : $defaultCode;
            if ($code === null) {
                throw new DomainError('E_TAXCODE_UNKNOWN', 'line without tax code (no default set)');
            }

            $allLines[] = [
                'account' => is_string($rawLine['account'] ?? null) ? $rawLine['account'] : '',
                'money' => $this->parseMoney($rawLine['money'] ?? null),
                'code' => $code,
                'dimensions' => is_array($rawLine['dimensions'] ?? null) ? array_values($rawLine['dimensions']) : [],
                'destination' => $rawLine['destination'] ?? null,
            ];
        }

        // Reference check fully before computation: an unknown code fails
        // before a missing version, independent of line order.
        foreach ($allLines as $line) {
            $this->registry->get($line['code']);
        }

        $smallBusiness = $this->profile->smallBusinessAt($date);
        [$groups, $groupOf] = $this->groupsOf($allLines, $input['destination'] ?? null, $date);
        // Where the amount IS the tax there is no net line to build and nothing to round: these
        // lines become tax lines as they are, and join the result at the end.
        $isTaxOnly = static fn (int $index): bool => $groups[$groupOf[$index]]['version']->taxBase === TaxBases::NONE;
        $taxOnly = array_filter($allLines, $isTaxOnly, ARRAY_FILTER_USE_KEY);
        $netLines = array_diff_key($allLines, $taxOnly);

        $netTotal = Money::zero($this->baseCurrency);
        foreach ($netLines as $line) {
            $netTotal = $netTotal->add($line['money']);
        }

        // The side every line of this expansion sits on. One place, because a reduction flips ALL
        // of them together — a mirror with one line left standing is an unbalanced entry at best
        // and a wrong VAT return at worst.
        $lineSide = $direction === 'output' ? 'credit' : 'debit';
        if ($reduction) {
            $lineSide = $lineSide === 'credit' ? 'debit' : 'credit';
        }

        // The tag's base is what `vatReturn` adds to the reporting key, and it is signed there by
        // the tag rather than by the line's side. So a reduction carries a negative base — the same
        // convention `core/settlement-discount` has pinned by hand since v0.4.
        $tagBase = fn (Money $base): Money => $reduction ? $base->negate() : $base;

        $taxOnlyLines = [];
        $taxOnlyTotal = Money::zero($this->baseCurrency);
        foreach ($taxOnly as $line) {
            $version = $this->registry->versionFor($line['code'], $date);
            if ($line['account'] !== '' && $line['account'] !== $version->taxAccount) {
                throw new DomainError('E_INPUT_INVALID', sprintf(
                    'the amount of a "%s" line is the tax itself and goes to account %s',
                    $line['code'],
                    $version->taxAccount,
                ), ['account' => $line['account'], 'taxAccount' => $version->taxAccount, 'taxCode' => $line['code']]);
            }
            if ($smallBusiness && $direction === 'input') {
                throw new DomainError('E_INPUT_INVALID', sprintf(
                    'a small business does not deduct input tax: post the amount of "%s" as a cost',
                    $line['code'],
                ), ['taxCode' => $line['code']]);
            }
            $taxOnlyLines[] = [
                'account' => $version->taxAccount,
                'side' => $lineSide,
                'money' => $line['money']->jsonSerialize(),
                'taxTag' => $this->tag($line['code'], $version, $version->reportingKey, Money::zero($this->baseCurrency)),
                'dimensions' => $line['dimensions'],
            ];
            $taxOnlyTotal = $taxOnlyTotal->add($line['money']);
        }

        // Tax lines in the order of their accounts (code units); rounded per line, in the order of the
        // lines, because each then belongs to one.
        $ordered = array_values(array_unique(array_intersect_key($groupOf, $netLines)));
        if ($this->taxRoundingGranularity !== 'perLine') {
            usort($ordered, static fn (string $a, string $b): int =>
                StringOrder::compare($groups[$a]['version']->taxAccount, $groups[$b]['version']->taxAccount));
        }

        $taxLines = [];
        $costLines = [];
        $grossTotal = $netTotal;
        /** @var array<string, array<string, mixed>> $baseTags tag per group for the net lines */
        $baseTags = [];
        /** @var array<int, Money> $inclusiveNet */
        $inclusiveNet = [];

        foreach ($ordered as $key) {
            ['code' => $code, 'version' => $version, 'lines' => $members, 'base' => $groupBase] = $groups[$key];
            $mechanism = TaxMechanisms::mechanismFor($version->mechanism);
            // What a small business is relieved of is its own jurisdiction's tax on what it SUPPLIES.
            // Tax it owes as the recipient stays owed, and so does tax it owes elsewhere.
            if ($smallBusiness && !$mechanism->requiresInputTaxAccount() && !$mechanism->taxesAtDestination()) {
                continue;
            }

            // Compute once, round once (half-up). The split is the expansion's second seam
            // (F-TAX-010) — for a net base it is the same arithmetic this line always did.
            ['base' => $base, 'tax' => $tax] = TaxBases::split($version->taxBase, $groupBase, $version->rate, $this->baseCurrency);

            $tag = fn (?string $reportingKey): array => $this->tag($code, $version, $reportingKey, $tagBase($base));
            $contribution = $mechanism->contribute(
                $version,
                $tax,
                $lineSide,
                $tag,
                Money::zero($this->baseCurrency),
                $reduction,
                !$smallBusiness,
            );
            foreach ($contribution['taxLines'] as $line) {
                $taxLines[] = $line;
            }
            $baseTags[$key] = $contribution['baseTag'];
            $grossTotal = $grossTotal->add($contribution['grossDelta']);
            $weights = array_map(static fn (int $index): string => $allLines[$index]['money']->amountAsString(), $members);

            // Owed and not deductible, so it is part of the cost: the same account, on a line of its
            // own, which keeps the base readable on the net line.
            if ($smallBusiness && $mechanism->requiresInputTaxAccount()) {
                foreach ($tax->allocate(...$weights) as $position => $part) {
                    $line = $allLines[$members[$position]];
                    $costLines[] = [
                        'account' => $line['account'],
                        'side' => $lineSide,
                        'money' => $part->jsonSerialize(),
                        'taxTag' => null,
                        'dimensions' => $line['dimensions'],
                    ];
                }
            }

            // With an inclusive base the group's amount was the gross, so the NET LINES have to
            // shrink to the base — and by the shared rule, not by a second rounding. allocate()
            // distributes the group base over its lines by largest remainder weighted with the
            // amounts they came in with, which is the only way the parts are guaranteed to add up
            // to the whole: two lines each rounding half a cent up produce a group a cent too large.
            if ($version->taxBase === TaxBases::INCLUSIVE) {
                foreach ($base->allocate(...$weights) as $position => $part) {
                    $inclusiveNet[$members[$position]] = $part;
                }
                $grossTotal = $grossTotal->subtract($groupBase)->add($base);
            }
        }

        $resultNetLines = [];
        foreach ($netLines as $index => $line) {
            $resultNetLines[] = [
                'account' => $line['account'],
                'side' => $lineSide,
                'money' => ($inclusiveNet[$index] ?? $line['money'])->jsonSerialize(),
                'taxTag' => $baseTags[$groupOf[$index]] ?? null,
                'dimensions' => $line['dimensions'],
            ];
        }

        return [
            'netLines' => $resultNetLines,
            'taxLines' => [...$this->withoutZeroTaxLines([...$taxLines, ...$costLines]), ...$taxOnlyLines],
            'grossTotal' => $grossTotal->add($taxOnlyTotal)->jsonSerialize(),
        ];
    }

    /**
     * Which lines are taxed together: those of one code, and of one destination where the code has
     * one. A pack that rounds per line makes a group of every line, and the mechanisms do the rest as
     * usual. They used to be skipped there, so reverse charge posted ordinary input tax (IMPL-087).
     *
     * @param list<array{account: string, money: Money, code: string, dimensions: list<mixed>, destination: mixed}> $lines
     *
     * @return array{array<string, array{code: string, version: TaxCodeVersion, lines: list<int>, base: Money}>, list<string>}
     *         the groups by key, and the key of each line
     */
    private function groupsOf(array $lines, mixed $defaultDestination, CalendarDate $date): array
    {
        $groups = [];
        $groupOf = [];
        $destinationUsed = false;

        foreach ($lines as $index => $line) {
            $version = $this->registry->versionFor($line['code'], $date);
            if (TaxMechanisms::mechanismFor($version->mechanism)->taxesAtDestination()) {
                $version = $version->taxedAt(Destination::parse($line['destination'] ?? $defaultDestination));
                $destinationUsed = true;
            } elseif ($line['destination'] !== null) {
                throw new DomainError(
                    'E_INPUT_INVALID',
                    sprintf('tax code "%s" is not taxed at a destination', $line['code']),
                    ['taxCode' => $line['code']],
                );
            }

            $key = $this->taxRoundingGranularity === 'perLine'
                ? 'line ' . $index
                : sprintf('code %s/%s/%s', $line['code'], $version->destination->country ?? '', $version->destination->rate ?? '');
            $groups[$key] ??= ['code' => $line['code'], 'version' => $version, 'lines' => [], 'base' => Money::zero($this->baseCurrency)];
            $groups[$key]['lines'][] = $index;
            $groups[$key]['base'] = $groups[$key]['base']->add($line['money']);
            $groupOf[] = $key;
        }

        if ($defaultDestination !== null && !$destinationUsed) {
            throw new DomainError('E_INPUT_INVALID', 'destination given, but no line has a tax code that is taxed there');
        }

        return [$groups, $groupOf];
    }

    /**
     * Profile change at cutoff date — never retroactive into finalized
     * periods (E_PROFILE_RETROACTIVE_CONFLICT).
     *
     * @param array<string, mixed> $input
     */
    public function setProfile(array $input): TaxProfile
    {
        $smallBusiness = $input['smallBusiness'] ?? null;
        if (!is_array($smallBusiness) || !is_string($smallBusiness['validFrom'] ?? null)) {
            throw new DomainError('E_PROFILE_RETROACTIVE_CONFLICT', 'setTaxProfile requires smallBusiness.validFrom');
        }

        $validFrom = $this->parseDate($smallBusiness['validFrom']);

        foreach ($this->journal->all() as $entry) {
            if ($entry->isFinalized() && !$entry->entryDate->isBefore($validFrom)) {
                throw new DomainError('E_PROFILE_RETROACTIVE_CONFLICT', sprintf(
                    'period from %s contains finalized entries (e.g. no. %d)',
                    $validFrom->iso,
                    $entry->sequenceNumber,
                ), ['validFrom' => $validFrom->iso, 'sequenceNumber' => $entry->sequenceNumber]);
            }
        }

        $before = $this->profile->smallBusinessAt($validFrom);
        $this->profile->setSmallBusiness($validFrom, (bool) ($smallBusiness['value'] ?? false));
        if ($this->audit !== null && $this->tenantId !== null) {
            $this->audit->record($this->audit->actorOf($input), 'taxProfile', $this->tenantId, 'changed', [
                'smallBusiness' => ['from' => $before, 'to' => (bool) ($smallBusiness['value'] ?? false)],
                'validFrom' => ['from' => null, 'to' => $validFrom->iso],
            ]);
        }
        // Only here, after the retroactivity guard has let the change through.
        $this->configStore?->rememberTaxProfile($this->profile->jsonSerialize());

        return $this->profile;
    }

    /**
     * @return array<string, mixed>
     */
    private function tag(string $code, TaxCodeVersion $version, ?string $reportingKey, Money $base): array
    {
        $tag = [
            'code' => $code,
            'appliedVersion' => $version->validFrom->iso,
            'reportingKey' => $reportingKey,
            'baseMoney' => $base->jsonSerialize(),
        ];
        if ($version->destination === null) {
            return $tag;
        }
        if ($reportingKey === null) {
            // Without a key of the return at home the tag has no such field: it belongs to another return.
            unset($tag['reportingKey']);
        }

        return [...$tag, 'destination' => $version->destination->toArray()];
    }

    private function parseDate(mixed $date): CalendarDate
    {
        try {
            return CalendarDate::of(is_string($date) ? $date : '');
        } catch (InvalidValue) {
            throw new DomainError('E_TAXCODE_NO_VALID_VERSION', 'voucher date missing or invalid');
        }
    }

    private function parseMoney(mixed $raw): Money
    {
        $amount = is_array($raw) && is_string($raw['amount'] ?? null) ? $raw['amount'] : null;

        if ($amount === null) {
            throw new DomainError('E_ENTRY_INVALID_AMOUNT', 'net line without amount');
        }

        try {
            return Money::of($amount, $this->baseCurrency);
        } catch (InvalidValue) {
            throw new DomainError('E_ENTRY_INVALID_AMOUNT', sprintf('invalid amount "%s"', $amount));
        }
    }

    /**
     * A tax line of 0.00 is dropped rather than forced through.
     *
     * The substrate forbids zero amounts, and rightly so — but a 1-cent invoice at 19 % legitimately
     * rounds to no tax at all, and the caller was told E_ENTRY_INVALID_AMOUNT on a line they never
     * wrote. Below 0.03 net nothing could be booked, which is a boundary nobody would predict and
     * that does not exist in the subject matter. The base stays on the net line's taxTag, so the VAT
     * return still reports it; only the tax is zero, which it is.
     *
     * @param list<array<string, mixed>> $lines
     *
     * @return list<array<string, mixed>>
     */
    private function withoutZeroTaxLines(array $lines): array
    {
        $kept = [];
        foreach ($lines as $line) {
            $money = $line['money'] ?? null;
            $amount = is_array($money) ? ($money['amount'] ?? null) : null;
            if (is_string($amount) && Money::of($amount, $this->baseCurrency)->isZero()) {
                continue;
            }

            $kept[] = $line;
        }

        return $kept;
    }

}
