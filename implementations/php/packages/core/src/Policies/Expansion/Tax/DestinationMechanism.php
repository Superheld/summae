<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\Substrate\Money;

/**
 * Taxed at the destination: the customer pays the tax of another jurisdiction, and the tenant owes it
 * there. The base is reported at home, as turnover that is not taxed there; the tax line carries no
 * reporting key, because it belongs to a return of its own.
 */
final class DestinationMechanism implements TaxMechanism
{
    public function requiresInputTaxAccount(): bool
    {
        return false;
    }

    public function ecSalesKind(): ?string
    {
        return null;
    }

    public function taxesAtDestination(): bool
    {
        return true;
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
            'taxLines' => [[
                'account' => $version->taxAccount,
                'side' => $outputSide,
                'money' => $tax->jsonSerialize(),
                'taxTag' => $tag(null),
            ]],
            'baseTag' => $tag($version->reportingKey),
            'grossDelta' => $tax,
        ];
    }
}
