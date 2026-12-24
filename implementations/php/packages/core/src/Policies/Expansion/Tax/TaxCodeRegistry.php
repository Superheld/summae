<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\DomainError;
use Summae\Core\Substrate\CalendarDate;
use Summae\Core\Substrate\StringOrder;

/**
 * Loaded, validated form of the tax-code rule-module data.
 */
final readonly class TaxCodeRegistry
{
    /**
     * @param array<string, TaxCode> $codes
     */
    private function __construct(
        private array $codes,
    ) {
    }

    public static function empty(): self
    {
        return new self([]);
    }

    /**
     * @param list<array<mixed>> $data rule-module data (setup.taxCodes)
     */
    public static function fromData(array $data): self
    {
        $codes = [];

        foreach ($data as $codeData) {
            $code = is_string($codeData['code'] ?? null) ? $codeData['code'] : '';
            $versions = [];

            foreach (is_array($codeData['versions'] ?? null) ? $codeData['versions'] : [] as $versionData) {
                if (!is_array($versionData)) {
                    continue;
                }

                if (
                    ($versionData['mechanism'] ?? null) === 'destination'
                    && (($versionData['taxAccount'] ?? '') === '' || ($versionData['reportingKey'] ?? '') === '')
                ) {
                    // The tax has to be owed somewhere, and its base is told from it by the key it carries.
                    throw new DomainError(
                        'E_TAXCODE_INVALID',
                        'mechanism "destination" needs a tax account and a reporting key',
                        ['code' => $code],
                    );
                }

                $versions[] = new TaxCodeVersion(
                    CalendarDate::of(is_string($versionData['validFrom'] ?? null) ? $versionData['validFrom'] : ''),
                    is_string($versionData['validTo'] ?? null) ? CalendarDate::of($versionData['validTo']) : null,
                    is_string($versionData['rate'] ?? null) ? $versionData['rate'] : '0',
                    is_string($versionData['taxAccount'] ?? null) ? $versionData['taxAccount'] : '',
                    is_string($versionData['reportingKey'] ?? null) ? $versionData['reportingKey'] : null,
                    is_string($versionData['mechanism'] ?? null) ? $versionData['mechanism'] : 'standard',
                    is_string($versionData['inputTaxAccount'] ?? null) ? $versionData['inputTaxAccount'] : null,
                    is_string($versionData['inputReportingKey'] ?? null) ? $versionData['inputReportingKey'] : null,
                    is_string($versionData['baseReportingKey'] ?? null) ? $versionData['baseReportingKey'] : null,
                    // Unknown values are refused rather than defaulted: a pack that misspells its
                    // base kind would otherwise silently get `net`, which is a wrong number in the
                    // books rather than a missing feature.
                    self::parseTaxBase($versionData['taxBase'] ?? null, $versionData),
                    TaxPoints::fromData($versionData['taxPoint'] ?? null),
                );
            }

            $codes[$code] = new TaxCode(
                $code,
                $versions,
                is_string($codeData['datevBu'] ?? null) ? $codeData['datevBu'] : null,
            );
        }

        return new self($codes);
    }

    /**
     * A pack that misspells its base kind must not silently get `net` — that is a wrong number in
     * the books rather than a missing feature.
     *
     * @param array<mixed> $version
     */
    private static function parseTaxBase(mixed $value, array $version): string
    {
        if ($value === null) {
            return TaxBases::NET;
        }
        if ($value === TaxBases::NONE
            && (($version['mechanism'] ?? 'standard') !== 'standard' || ($version['taxAccount'] ?? '') === '')) {
            // The amount IS the tax: without an account it has nowhere to go, and every other
            // mechanism either drops the tax or books it twice.
            throw new DomainError(
                'E_TAXCODE_INVALID',
                'taxBase "none" needs a tax account and the standard mechanism',
                ['taxBase' => $value],
            );
        }
        if (!is_string($value) || !TaxBases::isKind($value)) {
            throw new DomainError(
                'E_TAXCODE_INVALID',
                sprintf('unknown taxBase "%s"', is_string($value) ? $value : gettype($value)),
                ['taxBase' => is_string($value) ? $value : gettype($value)],
            );
        }

        return $value;
    }

    /** For an entry already posted: the version it was posted with decides, not today's. */
    public function taxPointOf(string $code, string $appliedVersion, CalendarDate $voucherDate): TaxPoint
    {
        foreach (($this->codes[$code] ?? null)->versions ?? [] as $version) {
            if ($version->validFrom->iso === $appliedVersion) {
                return $version->taxPoints?->at($voucherDate) ?? TaxPoint::TaxationMethod;
            }
        }

        return TaxPoint::TaxationMethod;
    }

    /** @return list<TaxCodeVersion> all versions of all codes */
    public function allVersions(): array
    {
        $versions = [];

        foreach ($this->codes as $code) {
            foreach ($code->versions as $version) {
                $versions[] = $version;
            }
        }

        return $versions;
    }

    /** DATEV BU alias of a code (own codes stay authoritative). */
    public function datevBuFor(string $code): ?string
    {
        return ($this->codes[$code] ?? null)?->datevBu;
    }

    /**
     * The codes a caller may use, sorted, with the rate each one stands for and since when.
     *
     * @return list<array<string, mixed>>
     */
    public function summaries(): array
    {
        $codes = array_values($this->codes);
        usort($codes, static fn (TaxCode $a, TaxCode $b): int => StringOrder::compare($a->code, $b->code));

        return array_map(static fn (TaxCode $code): array => [
            'code' => $code->code,
            'versions' => array_map(static fn (TaxCodeVersion $version): array => [
                'validFrom' => $version->validFrom->iso,
                'validTo' => $version->validTo?->iso,
                'rate' => $version->rate,
                'mechanism' => $version->mechanism,
                'taxBase' => $version->taxBase,
            ], $code->versions),
        ], $codes);
    }

    public function get(string $code): TaxCode
    {
        return $this->codes[$code] ?? throw new DomainError('E_TAXCODE_UNKNOWN', sprintf(
            'tax code "%s" is not defined',
            $code,
        ), ['code' => $code]);
    }

    public function versionFor(string $code, CalendarDate $date): TaxCodeVersion
    {
        return $this->get($code)->versionFor($date);
    }
}
