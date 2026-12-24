import { DomainError } from '../../../domain-error.js';
import type { Money } from '../../../substrate/money.js';
import type { TaxCodeVersion } from './tax-code-version.js';

/**
 * Tax mechanism = the law-free strategy that turns one tax code's net base into tax line(s),
 * a base tag, and a gross delta. The repertoire used to be an inline switch in TaxService
 * (`reverse_charge` / `intra_community_supply` / else); it is now an addressable registry —
 * the "socket" the architecture calls for (substrate → policy kinds → pack). Each mechanism is
 * a small strategy here in the policy layer; the pack only *selects* one per tax code via
 * `version.mechanism`, it carries no code.
 *
 * The repertoire is CLOSED (decided 2026-08-16): mechanisms are registered here, inside the core,
 * in both languages — never from outside. A mechanism plugged in by the embedder would be
 * different code in PHP than in Node, and "same input → same result regardless of language" is the
 * project's top rule; the shared fixtures could not check such a mechanism at all. The reasoning
 * and what would reopen the question: `core/src/CLAUDE.md`.
 *
 * The unknown-mechanism fallback is still lenient (`mechanismFor` returns the standard mechanism
 * for any unrecognized name, exactly as the old `else` branch did), so a typo in a pack books
 * standard VAT silently. Tightening that to an error is a separate hardening, not done.
 */
export type EcSalesKind = 'supply' | 'service' | 'triangular';

export interface MechanismContext {
  readonly version: TaxCodeVersion;
  /** Tax already computed for this code (rounded once per voucher) — mechanisms only assemble. */
  readonly tax: Money;
  /** Posting side for an output/input voucher (`credit`/`debit`). */
  readonly outputSide: 'credit' | 'debit';
  /** A consideration reduction: everything a mechanism posts sits on the other side. */
  readonly reduction: boolean;
  /** May the tenant deduct input tax? Only a mechanism that books both halves has to ask. */
  readonly deductible: boolean;
  /** Builds a tax tag for this code/version/base with the given reporting key. */
  readonly tag: (reportingKey: string | null) => Record<string, unknown>;
  /** Zero in the base currency — the gross delta of a mechanism that does not raise gross. */
  readonly zero: Money;
}

export interface MechanismContribution {
  readonly taxLines: Array<Record<string, unknown>>;
  readonly baseTag: Record<string, unknown>;
  readonly grossDelta: Money;
}

export interface TaxMechanism {
  /** The resolver must check `inputTaxAccount` exists for this mechanism (reverse charge). */
  readonly requiresInputTaxAccount: boolean;
  /** What a posting of this mechanism is in the EC sales list; `null`: it does not belong there. */
  readonly ecSalesKind: EcSalesKind | null;
  /** Taxed elsewhere, at a rate the posting has to bring along (F-TAX-015). */
  readonly taxesAtDestination: boolean;
  /** Fixed VAT-return direction, or `null` to derive it from the tax account. */
  readonly vatReturnDirection: 'input' | null;
  contribute(ctx: MechanismContext): MechanismContribution;
}

/** Standard VAT: one tax line on the output/input side; gross = net + tax. */
class StandardMechanism implements TaxMechanism {
  readonly requiresInputTaxAccount = false;
  readonly ecSalesKind = null;
  readonly taxesAtDestination = false;
  readonly vatReturnDirection: 'input' | null = null;
  contribute({ version, tax, outputSide, tag }: MechanismContext): MechanismContribution {
    return {
      taxLines: [{ account: version.taxAccount, side: outputSide, money: tax.toJSON(), taxTag: tag(version.reportingKey) }],
      baseTag: tag(version.reportingKey),
      grossDelta: tax,
    };
  }
}

/**
 * Reverse charge: VAT and input tax at once (credit + debit), each its own key; payable = net. A
 * tenant without input-tax deduction still owes the first half.
 */
class ReverseChargeMechanism implements TaxMechanism {
  readonly requiresInputTaxAccount = true;
  readonly ecSalesKind = null;
  readonly taxesAtDestination = false;
  readonly vatReturnDirection: 'input' | null = 'input';
  contribute({ version, tax, reduction, deductible, tag, zero }: MechanismContext): MechanismContribution {
    const owed = {
      account: version.taxAccount,
      side: reduction ? 'debit' : 'credit',
      money: tax.toJSON(),
      taxTag: tag(version.reportingKey),
    };
    const deducted = {
      account: version.inputTaxAccount ?? version.taxAccount,
      side: reduction ? 'credit' : 'debit',
      money: tax.toJSON(),
      taxTag: tag(version.inputReportingKey),
    };
    return {
      taxLines: deductible ? [owed, deducted] : [owed],
      baseTag: tag(version.baseReportingKey ?? version.reportingKey),
      grossDelta: zero,
    };
  }
}

/**
 * Supply across a border inside the Union that the recipient accounts for: no tax line, just the
 * reporting-key tag on the base. Three kinds, because the list they are reported in tells them apart.
 */
class IntraCommunitySupplyMechanism implements TaxMechanism {
  readonly requiresInputTaxAccount = false;
  readonly taxesAtDestination = false;
  readonly vatReturnDirection: 'input' | null = null;
  constructor(readonly ecSalesKind: EcSalesKind) {}
  contribute({ version, tag, zero }: MechanismContext): MechanismContribution {
    return { taxLines: [], baseTag: tag(version.reportingKey), grossDelta: zero };
  }
}

/**
 * Exempt supply: tax-free — no tax line, base tagged for reporting. Mechanically like an
 * intra-community supply but a distinct mechanism, so projections that single out IC supplies
 * (the EC sales list) do not pick it up. Lets an exempt code post without a rejected 0.00 tax
 * line (the reason a plain rate-0 standard code could not — IMPL-004/SPEC-010).
 */
class ExemptMechanism implements TaxMechanism {
  readonly requiresInputTaxAccount = false;
  readonly ecSalesKind = null;
  readonly taxesAtDestination = false;
  readonly vatReturnDirection: 'input' | null = null;
  contribute({ version, tag, zero }: MechanismContext): MechanismContribution {
    return { taxLines: [], baseTag: tag(version.reportingKey), grossDelta: zero };
  }
}

/**
 * Taxed at the destination: the customer pays the tax of another jurisdiction, and the tenant owes it
 * there. The base is reported at home, as turnover that is not taxed there; the tax line carries no
 * reporting key, because it belongs to a return of its own.
 */
class DestinationMechanism implements TaxMechanism {
  readonly requiresInputTaxAccount = false;
  readonly ecSalesKind = null;
  readonly taxesAtDestination = true;
  readonly vatReturnDirection: 'input' | null = null;
  contribute({ version, tax, outputSide, tag }: MechanismContext): MechanismContribution {
    return {
      taxLines: [{ account: version.taxAccount, side: outputSide, money: tax.toJSON(), taxTag: tag(null) }],
      baseTag: tag(version.reportingKey),
      grossDelta: tax,
    };
  }
}

const REGISTRY: Record<string, TaxMechanism> = {
  standard: new StandardMechanism(),
  reverse_charge: new ReverseChargeMechanism(),
  intra_community_supply: new IntraCommunitySupplyMechanism('supply'),
  exempt: new ExemptMechanism(),
  intra_community_service: new IntraCommunitySupplyMechanism('service'),
  intra_community_triangular: new IntraCommunitySupplyMechanism('triangular'),
  destination: new DestinationMechanism(),
};

/**
 * An unregistered name is refused, not quietly standardised. The repertoire is closed (decided
 * 2026-08-16): a pack names one of these and carries no code, so a name that is not here is a
 * typo or a pack built against a newer core — and both used to book plain VAT without a word.
 * `reverse_charge` misspelled as `reverse-charge` produced a normal tax line, on the normal
 * account, in the normal VAT return box. Nothing about the output said the mechanism had been
 * dropped.
 *
 * `E_PACK_INCOHERENT` because that is what it is: the modules resolve, but the bundle asks for a
 * mechanism that does not exist. The resolver calls this too, so a composed pack fails at
 * `resolvePack`/`init` rather than at the first posting.
 */
/**
 * The registered repertoire, in registration order. Published because a *document* that names the
 * mechanisms — `docs/gobd-conformance.md` does — is making a checkable claim, and a claim nothing
 * checks is how that census came to describe a pack that had already moved on.
 */
export function allTaxMechanisms(): readonly string[] {
  return Object.keys(REGISTRY);
}

export function mechanismFor(name: string): TaxMechanism {
  const mechanism = REGISTRY[name];
  if (mechanism === undefined) {
    throw new DomainError('E_PACK_INCOHERENT', `Unknown tax mechanism: ${name}`, {
      mechanism: name,
      known: allTaxMechanisms(),
    });
  }

  return mechanism;
}
