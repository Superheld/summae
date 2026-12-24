<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\Substrate\Money;

/**
 * Supply across a border inside the Union that the recipient accounts for: no tax line, just the
 * reporting-key tag on the base. Three kinds, because the list they are reported in tells them apart.
 */
final readonly class IntraCommunitySupplyMechanism implements TaxMechanism
{
    /** @param 'supply'|'service'|'triangular' $ecSalesKind */
    public function __construct(private string $ecSalesKind)
    {
    }

    public function requiresInputTaxAccount(): bool
    {
        return false;
    }

    public function ecSalesKind(): string
    {
        return $this->ecSalesKind;
    }

    public function taxesAtDestination(): bool
    {
        return false;
    }

    public function vatReturnDirection(): ?string
    {
        return null;
    }

    public function contribute(
        TaxCodeVersion $version,
        Money $tax,
        string $outputSide,
        \Closure $tag,
        Money $zero,
        bool $reduction,
        bool $deductible,
    ): array {
        return [
            'taxLines' => [],
            'baseTag' => $tag($version->reportingKey),
            'grossDelta' => $zero,
        ];
    }
}
