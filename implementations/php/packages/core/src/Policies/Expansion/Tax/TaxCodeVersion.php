<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\Substrate\CalendarDate;

/**
 * Rule version of a tax code with validity period (NF-5.1).
 * Contents are rule-module data — code cites no statute.
 * mechanism `reverse_charge`: VAT and input-tax line at once,
 * each with its own reporting key; payable = net.
 */
final readonly class TaxCodeVersion
{
    public function __construct(
        public CalendarDate $validFrom,
        public ?CalendarDate $validTo,
        public string $rate,
        public string $taxAccount,
        public ?string $reportingKey,
        public string $mechanism = 'standard',
        public ?string $inputTaxAccount = null,
        public ?string $inputReportingKey = null,
        public ?string $baseReportingKey = null,
        /**
         * How the amount handed in splits into base and tax (F-TAX-010) — the expansion's second
         * seam. `net` is the default and what every shipped pack means today: the amount IS the
         * base. A pack that quotes prices with the tax already inside says `inclusive`, and nothing
         * else about the code changes. See TaxBases for why this is a socket of its own rather than
         * a fifth mechanism.
         */
        public string $taxBase = TaxBases::NET,
        /** Which event decides the tax period. */
        public ?TaxPoints $taxPoints = null,
        /** Set on a posting's own copy only (`taxedAt`); a pack never says it. */
        public ?Destination $destination = null,
    ) {
    }

    /** The same version at the rate of the place where the supply is taxed. */
    public function taxedAt(Destination $destination): self
    {
        return new self(
            $this->validFrom,
            $this->validTo,
            $destination->rate,
            $this->taxAccount,
            $this->reportingKey,
            $this->mechanism,
            taxBase: $this->taxBase,
            taxPoints: $this->taxPoints,
            destination: $destination,
        );
    }

    public function coversDate(CalendarDate $date): bool
    {
        if ($date->isBefore($this->validFrom)) {
            return false;
        }

        return $this->validTo === null || !$date->isAfter($this->validTo);
    }
}
