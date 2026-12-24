<?php

declare(strict_types=1);

namespace Summae\Core\Policies\Expansion\Tax;

use Summae\Core\Substrate\Money;

/**
 * Tax mechanism = the law-free strategy that turns one tax code's net base into tax line(s),
 * a base tag, and a gross delta. The repertoire used to be an inline switch in TaxService
 * (`reverse_charge` / `intra_community_supply` / else); it is now an addressable registry —
 * the "socket" the architecture calls for (substrate -> policy kinds -> pack). Each mechanism is
 * a small strategy here in the policy layer; the pack only *selects* one per tax code via
 * `version->mechanism`, it carries no code.
 *
 * The repertoire is CLOSED (decided 2026-08-16): mechanisms are registered in TaxMechanisms,
 * inside the core, in both languages — never from outside, because a mechanism plugged in by the
 * embedder would be different code in PHP than in Node and could not be checked by the shared
 * fixtures. Reasoning and what would reopen it: `packages/core/src/CLAUDE.md`.
 *
 * The unknown-mechanism fallback stays lenient (TaxMechanisms::mechanismFor returns the standard
 * mechanism for any unrecognized name, exactly as the old `else` branch did); tightening that to
 * an error is a separate hardening, not done.
 */
interface TaxMechanism
{
    /** The resolver must check `inputTaxAccount` exists for this mechanism (reverse charge). */
    public function requiresInputTaxAccount(): bool;

    /**
     * What a posting of this mechanism is in the EC sales list; `null`: it does not belong there.
     *
     * @return 'supply'|'service'|'triangular'|null
     */
    public function ecSalesKind(): ?string;

    /** Taxed elsewhere, at a rate the posting has to bring along (F-TAX-015). */
    public function taxesAtDestination(): bool;

    /** Fixed VAT-return direction, or `null` to derive it from the tax account. */
    public function vatReturnDirection(): ?string;

    /**
     * @param bool $reduction  a consideration reduction: everything a mechanism posts sits on the
     *                         other side
     * @param bool $deductible may the tenant deduct input tax? Only a mechanism that books both
     *                         halves has to ask
     * @param \Closure(string|null): array<string, mixed> $tag builds a tax tag for this
     *                                                          code/version/base with the given key
     *
     * @return array{taxLines: list<array<string, mixed>>, baseTag: array<string, mixed>, grossDelta: Money}
     */
    public function contribute(
        TaxCodeVersion $version,
        Money $tax,
        string $outputSide,
        \Closure $tag,
        Money $zero,
        bool $reduction,
        bool $deductible,
    ): array;
}
