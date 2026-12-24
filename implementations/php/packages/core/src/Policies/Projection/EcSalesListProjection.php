<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Projection;

use Summae\Core\Substrate\EntryLine;
use Summae\Core\Substrate\Side;
use Summae\Core\Port\JournalRepository;
use Summae\Core\Port\PartnerRepository;
use Summae\Core\Port\VoucherRepository;
use Summae\Core\Substrate\Money;
use Summae\Core\Policies\Expansion\Tax\TaxCodeRegistry;
use Summae\Core\Policies\Expansion\Tax\TaxMechanisms;
use Summae\Core\Substrate\StringOrder;

/**
 * EC sales list basis (v0.4, SF-21): what was supplied per VAT ID,
 * kind (goods, services, triangular trade) and period — from reporting-key tags of the intra-community-supply codes,
 * partner assignment via the voucher.
 *
 * **A supply that cannot be reported is reported as unreportable** (F-IO-011). The list is keyed by
 * VAT ID, so a supply whose partner has none used to fall out of it silently: two postings, one
 * with a VAT ID and one without, and the answer was one row and nothing else. That is the dangerous
 * direction — in the jurisdictions that have this report, a supply without the recipient's
 * registration number is typically not exempt at all, so what dropped out was exactly the case
 * where something is wrong. Same shape as `vatReturn.gapWarnings`,
 * and for the same reason: the warning belongs at the figures, next to what is filed, rather than
 * in a projection of its own that whoever files may never open.
 *
 * Not a refusal. Whether a missing VAT ID makes a supply taxable is jurisdiction law and the
 * embedding's call; the library's job is to make sure the case is never invisible.
 */
final readonly class EcSalesListProjection
{
    public function __construct(
        private JournalRepository $journal,
        private VoucherRepository $vouchers,
        private PartnerRepository $partners,
        private TaxCodeRegistry $registry,
    ) {
    }

    /**
     * @param array<string, mixed> $params year, quarter?, month?
     *
     * @return array{rows: list<array<string, string>>, gapWarnings: list<array<string, mixed>>}
     */
    public function compute(array $params): array
    {
        $period = TaxPeriod::fromParams($params, 'ecSalesList');

        /** @var array<string, string> $kinds */
        $kinds = [];
        foreach ($this->registry->allVersions() as $version) {
            $kind = TaxMechanisms::mechanismFor($version->mechanism)->ecSalesKind();
            if ($kind !== null && $version->reportingKey !== null) {
                $kinds[$version->reportingKey] = $kind;
            }
        }

        /** @var array<string, array{vatId: string, kind: string, amount: Money}> $amounts per recipient and kind */
        $amounts = [];
        /** @var list<array<string, mixed>> $gapWarnings */
        $gapWarnings = [];

        $taxDates = new TaxDates($this->journal, $this->vouchers);
        foreach ($this->journal->all() as $entry) {
            // What is not an intra-community supply needs no voucher and no partner.
            $keys = array_map(static fn (EntryLine $line): mixed => $line->taxTag['reportingKey'] ?? null, $entry->lines());
            if (array_intersect_key($kinds, array_flip(array_filter($keys, static fn (mixed $k): bool => is_string($k) || is_int($k)))) === []) {
                continue;
            }
            if (!$period->includes($taxDates->of($entry))) {
                continue;
            }

            $voucher = $this->vouchers->byId($entry->voucherId);
            $partner = $voucher?->partnerId === null ? null : $this->partners->byId($voucher->partnerId);
            $vatId = $partner?->vatId();

            foreach ($entry->lines() as $line) {
                $key = $line->taxTag['reportingKey'] ?? null;
                if (!is_string($key) && !is_int($key)) {
                    continue;
                }

                $kind = $kinds[(string) $key] ?? null;
                if ($kind === null) {
                    continue;
                }

                // The line IS an intra-community supply — decided before the partner is looked at,
                // which is the whole change. Deciding it afterwards is what made a missing VAT ID
                // look like a posting that was never an intra-community supply to begin with.
                if ($vatId === null) {
                    $gapWarnings[] = [
                        'reason' => $partner === null
                            ? 'supply_without_partner'
                            : 'partner_without_vat_id',
                        'sequenceNumber' => $entry->sequenceNumber,
                        'entryDate' => $entry->entryDate->iso,
                        'reportingKey' => (string) $key,
                        'money' => $line->money->jsonSerialize(),
                        'partnerId' => $partner?->id->value,
                    ];

                    continue;
                }

                $signed = $line->side === Side::Credit ? $line->money : $line->money->negate();
                $row = $vatId . '/' . $kind;
                $amounts[$row] ??= ['vatId' => $vatId, 'kind' => $kind, 'amount' => $signed->subtract($signed)];
                $amounts[$row]['amount'] = $amounts[$row]['amount']->add($signed);
            }
        }

        // Journal order: the order the postings happened in is the order somebody checking them
        // will work through. Same rule as vatReturn's warnings.
        usort($gapWarnings, static fn (array $a, array $b): int => $a['sequenceNumber'] <=> $b['sequenceNumber']);

        uksort($amounts, StringOrder::compare(...));

        $rows = [];
        foreach ($amounts as ['vatId' => $vatId, 'kind' => $kind, 'amount' => $amount]) {
            if (!$amount->isZero()) {
                $rows[] = ['vatId' => $vatId, 'amount' => $amount->amountAsString(), 'kind' => $kind];
            }
        }

        return ['rows' => $rows, 'gapWarnings' => $gapWarnings];
    }
}
