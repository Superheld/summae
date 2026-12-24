<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\Substrate\Money;

/**
 * Reverse charge: VAT and input tax at once (credit + debit), each its own key; payable = net. A
 * tenant without input-tax deduction still owes the first half.
 */
final class ReverseChargeMechanism implements TaxMechanism
{
    public function requiresInputTaxAccount(): bool
    {
        return true;
    }

    public function ecSalesKind(): ?string
    {
        return null;
    }

    public function taxesAtDestination(): bool
    {
        return false;
    }

    public function vatReturnDirection(): string
    {
        return 'input';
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
        $owed = [
            'account' => $version->taxAccount,
            'side' => $reduction ? 'debit' : 'credit',
            'money' => $tax->jsonSerialize(),
            'taxTag' => $tag($version->reportingKey),
        ];
        $deducted = [
            'account' => $version->inputTaxAccount ?? $version->taxAccount,
            'side' => $reduction ? 'credit' : 'debit',
            'money' => $tax->jsonSerialize(),
            'taxTag' => $tag($version->inputReportingKey),
        ];

        return [
            'taxLines' => $deductible ? [$owed, $deducted] : [$owed],
            'baseTag' => $tag($version->baseReportingKey ?? $version->reportingKey),
            'grossDelta' => $zero,
        ];
    }
}
