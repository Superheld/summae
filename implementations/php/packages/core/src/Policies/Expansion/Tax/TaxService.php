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
         * @var list<array{account: string, money: Money, code: string, dimensions: list<mixed>}> $allLines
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
            ];
        }

        // Reference check fully before computation: an unknown code fails
        // before a missing version, independent of line order.
        foreach ($allLines as $line) {
            $this->registry->get($line['code']);
        }

        /** @var array<string, TaxCodeVersion> $versions */
        $versions = [];
        /** @var array<string, Money> $bases */
        $bases = [];
        $taxOnly = [];
        $netLines = [];
        foreach ($allLines as $line) {
            $versions[$line['code']] ??= $this->registry->versionFor($line['code'], $date);
            // Where the amount IS the tax there is no net line to build and nothing to round: these
            // lines become tax lines as they are, and join the result at the end.
            if ($versions[$line['code']]->taxBase === TaxBases::NONE) {
                $taxOnly[] = $line;
                continue;
            }
            $netLines[] = $line;
            $bases[$line['code']] = ($bases[$line['code']] ?? Money::zero($this->baseCurrency))->add($line['money']);
        }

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

        $smallBusiness = $this->profile->smallBusinessAt($date);
        $taxOnlyLines = [];
        $taxOnlyTotal = Money::zero($this->baseCurrency);
        foreach ($taxOnly as $line) {
            $version = $versions[$line['code']];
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

        $sideFor = $lineSide;

        // perLine (pack parameter): round tax per line, one tax line per
        // line. Standard mechanism only (perLine not combined with RC/IC).
        if ($this->taxRoundingGranularity === 'perLine' && !$smallBusiness) {
            $taxLines = [];
            $grossTotal = $netTotal;
            $resultNetLines = [];
            foreach ($netLines as $line) {
                $version = $versions[$line['code']];
                // With an inclusive base the amount handed in is the gross, so the NET LINE moves
                // too — the split is what the caller could not do themselves, and returning their
                // gross as a net line would post the tax twice.
                $split = TaxBases::split($version->taxBase, $line['money'], $version->rate, $this->baseCurrency);
                $tag = $this->tag($line['code'], $version, $version->reportingKey, $tagBase($split['base']));
                $tax = $split['tax'];
                $taxLines[] = [
                    'account' => $version->taxAccount,
                    'side' => $sideFor,
                    'money' => $tax->jsonSerialize(),
                    'taxTag' => $tag,
                ];
                $grossTotal = $grossTotal->add($tax);
                // An inclusive base already contained its tax, so the gross must not gain it twice.
                if ($version->taxBase === TaxBases::INCLUSIVE) {
                    $grossTotal = $grossTotal->subtract($line['money'])->add($split['base']);
                }
                $resultNetLines[] = [
                    'account' => $line['account'],
                    'side' => $sideFor,
                    'money' => $split['base']->jsonSerialize(),
                    'taxTag' => $tag,
                    'dimensions' => $line['dimensions'],
                ];
            }

            return [
                'netLines' => $resultNetLines,
                'taxLines' => [...$this->withoutZeroTaxLines($taxLines), ...$taxOnlyLines],
                'grossTotal' => $grossTotal->add($taxOnlyTotal)->jsonSerialize(),
            ];
        }

        // Sort groups deterministically by tax account (codepoints).
        $codes = array_map(strval(...), array_keys($bases));
        usort($codes, static fn (string $a, string $b): int =>
            StringOrder::compare($versions[$a]->taxAccount, $versions[$b]->taxAccount));

        $taxLines = [];
        $costLines = [];
        $grossTotal = $netTotal;
        /** @var array<string, array<string, mixed>> $baseTags tag per code for the net lines */
        $baseTags = [];
        /** @var array<int, Money> $inclusiveNet */
        $inclusiveNet = [];

        foreach ($codes as $code) {
            $version = $versions[$code];
            $mechanism = TaxMechanisms::mechanismFor($version->mechanism);
            // What a small business is relieved of is the tax on what it SUPPLIES. Tax it owes as
            // the recipient stays owed.
            if ($smallBusiness && !$mechanism->requiresInputTaxAccount()) {
                continue;
            }

            // Per voucher per tax rate: compute once, round once (half-up). The split is the
            // expansion's second seam (F-TAX-010) — for a net base it is the same arithmetic this
            // line always did.
            $split = TaxBases::split($version->taxBase, $bases[$code], $version->rate, $this->baseCurrency);
            $base = $split['base'];
            $tax = $split['tax'];

            $mainSide = $lineSide;
            $tag = fn (?string $reportingKey): array => $this->tag($code, $version, $reportingKey, $tagBase($base));
            $contribution = $mechanism->contribute(
                $version,
                $tax,
                $mainSide,
                $tag,
                Money::zero($this->baseCurrency),
                $reduction,
                !$smallBusiness,
            );
            foreach ($contribution['taxLines'] as $line) {
                $taxLines[] = $line;
            }
            $baseTags[$code] = $contribution['baseTag'];
            $grossTotal = $grossTotal->add($contribution['grossDelta']);

            // Owed and not deductible, so it is part of the cost: the same account, on a line of its
            // own, which keeps the base readable on the net line.
            if ($smallBusiness) {
                $members = array_values(array_filter($netLines, static fn (array $line): bool => $line['code'] === $code));
                $parts = $tax->allocate(...array_map(static fn (array $line): string => $line['money']->amountAsString(), $members));
                foreach ($members as $index => $line) {
                    $costLines[] = [
                        'account' => $line['account'],
                        'side' => $lineSide,
                        'money' => $parts[$index]->jsonSerialize(),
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
                $weights = [];
                foreach ($netLines as $index => $line) {
                    if ($line['code'] === $code) {
                        $weights[$index] = $line['money']->amountAsString();
                    }
                }
                $parts = $base->allocate(...array_values($weights));
                foreach (array_keys($weights) as $position => $index) {
                    $inclusiveNet[$index] = $parts[$position];
                }
                $grossTotal = $grossTotal->subtract($bases[$code])->add($base);
            }
        }

        $resultNetLines = [];
        foreach ($netLines as $index => $line) {
            $resultNetLines[] = [
                'account' => $line['account'],
                'side' => $lineSide,
                'money' => ($inclusiveNet[$index] ?? $line['money'])->jsonSerialize(),
                'taxTag' => $baseTags[$line['code']] ?? null,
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
        return [
            'code' => $code,
            'appliedVersion' => $version->validFrom->iso,
            'reportingKey' => $reportingKey,
            'baseMoney' => $base->jsonSerialize(),
        ];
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
