import type { AuditWriter } from '../../../ledger/audit-writer.js';
import type { TenantConfigStore } from '../../../composition/tenant-config-store.js';
import { DomainError } from '../../../domain-error.js';
import type { JournalRepository } from '../../../port.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';
import type { Currency } from '../../../substrate/currency.js';
import { InvalidValue } from '../../../substrate/errors.js';
import { Money } from '../../../substrate/money.js';
import type { Uuid } from '../../../substrate/uuid.js';
import type { TaxCodeRegistry } from './tax-code-registry.js';
import type { TaxCodeVersion } from './tax-code-version.js';
import type { TaxProfile } from './tax-profile.js';
import { splitByBase } from './tax-bases.js';
import { mechanismFor } from './tax-mechanisms.js';
import { compareStrings } from '../../../substrate/string-order.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

interface NetLine {
  account: string;
  money: Money;
  code: string;
  /**
   * Carried through untouched, never interpreted here (F-CORE-006).
   *
   * The expansion used to rebuild each input line as `{account, money, code}`, so everything else
   * on it — `dimensions` above all — was gone before the line reached the ledger. The posting
   * succeeded, the figures were right, and the cost centre had disappeared. Validating the values
   * is the ledger's job (they are a constraint, not an expansion), so this is a passthrough: an
   * unknown cost centre is still refused, now that the line arrives whole.
   */
  dimensions: unknown[];
}

/**
 * Tax expansion (tax-modell.md): side-effect-free. Determinism (§2):
 * VAT per voucher per tax rate — sum net per code, compute tax, round
 * half-up ONCE. Version selection by service/voucher date.
 * Small-business exemption: no tax lines, gross = net.
 */

/**
 * A tax line of 0.00 is dropped rather than forced through.
 *
 * The substrate forbids zero amounts, and rightly so — but a 1-cent invoice at 19 % legitimately
 * rounds to no tax at all, and the caller was told `E_ENTRY_INVALID_AMOUNT` on a line they never
 * wrote. Below 0.03 net nothing could be booked, which is a boundary nobody would predict and
 * that does not exist in the subject matter. The base stays on the net line's taxTag, so the VAT
 * return still reports it; only the tax is zero, which it is.
 */
function withoutZeroTaxLines(
  lines: Array<Record<string, unknown>>,
  currency: Currency,
): Array<Record<string, unknown>> {
  return lines.filter((line) => {
    const money = line.money;
    if (typeof money !== 'object' || money === null) return true;
    const amount = (money as Record<string, unknown>).amount;
    return typeof amount !== 'string' || !Money.of(amount, currency).isZero();
  });
}

export class TaxService {
  constructor(
    private readonly baseCurrency: Currency,
    private readonly registry: TaxCodeRegistry,
    private readonly profileValue: TaxProfile,
    private readonly journal: JournalRepository,
    // Pack parameter: 'perVoucher' (tax once per code) | 'perLine' (per line).
    private readonly taxRoundingGranularity: string = 'perVoucher',
    // The tax profile is a tenant-level singleton: it has no identity of its own, so the
    // audit record names the tenant as the object it belongs to (F-CORE-014 "Steuerschlüssel").
    private readonly tenantId: Uuid | null = null,
    private readonly audit: AuditWriter | null = null,
    /** Where a profile change is kept, so it outlives this object (SPEC-015). */
    private readonly configStore: TenantConfigStore | null = null,
  ) {}

  profile(): TaxProfile {
    return this.profileValue;
  }

  registryHandle(): TaxCodeRegistry {
    return this.registry;
  }

  expand(input: Record<string, unknown>): Record<string, unknown> {
    // v0.4: rule version follows the service date, fallback voucher date.
    const date =
      typeof input.serviceDate === 'string'
        ? this.parseDate(input.serviceDate)
        : this.parseDate(input.date);
    // A silent default here booked an incoming invoice fully inverted: `"Input"` with a
    // capital I (or any typo) fell through to "output", so the expense was credited and the
    // payable debited — a valid-looking, mirror-image posting that nothing downstream flags.
    // Absent stays "output" (the documented default); a WRONG value is a caller mistake.
    const rawDirection = input.direction;
    if (rawDirection !== undefined && rawDirection !== null && rawDirection !== 'input' && rawDirection !== 'output') {
      throw new DomainError('E_INPUT_INVALID', `direction must be "input" or "output"`, {
        direction: String(rawDirection),
      });
    }
    const direction = rawDirection === 'input' ? 'input' : 'output';

    /**
     * A consideration reduction after the fact (F-TAX-014).
     *
     * `true` books the **mirror** of the posting `direction` describes and tags it so the reporting
     * key goes *down*: the net line and the tax line swap sides, and the tag carries a negative
     * base. Nothing else changes — same code, same version, same reporting key, because a reduction
     * of a taxed supply belongs in the key the supply was reported under.
     *
     * Law-free, which is why it is a flag here and not a mechanism in the closed repertoire:
     * *whether* a discount, a credit note or a price reduction changes the taxable base is
     * jurisdiction law and the caller's decision — the DE pack answers it one way, another pack may
     * answer it differently; *mirroring a taxed
     * posting* is mechanism and identical everywhere.
     *
     * It was reachable before, and only this way: a plain `post` with a hand-written `taxTag`
     * carrying a negative `baseMoney` — see the fixture `core/settlement-discount`, which has
     * pinned exactly that since v0.4. That path asks the caller to know the tag shape, the applied
     * rule version and the reporting key, which is library-internal knowledge and a German form
     * number on an application's screen. An embedding reported the case as unbuildable for
     * precisely that reason.
     */
    const reduction = input.reduction === true;
    const defaultCode = asString(input.taxCode);

    const rawLines = Array.isArray(input.netLines) ? input.netLines : [];
    if (rawLines.length === 0) {
      throw new DomainError('E_ENTRY_TOO_FEW_LINES', 'expandTax without net lines');
    }

    const allLines: NetLine[] = rawLines.map((rawLine) => {
      if (!isRecord(rawLine)) {
        throw new DomainError('E_ENTRY_INVALID_AMOUNT', 'net line is not a structure');
      }
      const code = asString(rawLine.taxCode) ?? defaultCode;
      if (code === null) {
        throw new DomainError('E_TAXCODE_UNKNOWN', 'line without tax code (no default set)');
      }
      return {
        account: asString(rawLine.account) ?? '',
        money: this.parseMoney(rawLine.money),
        code,
        dimensions: Array.isArray(rawLine.dimensions) ? rawLine.dimensions : [],
      };
    });

    // Reference check fully before computation (order-independent).
    for (const line of allLines) this.registry.get(line.code);

    const versions = new Map<string, TaxCodeVersion>();
    const bases = new Map<string, Money>();
    for (const line of allLines) {
      if (!versions.has(line.code)) versions.set(line.code, this.registry.versionFor(line.code, date));
    }
    // Where the amount IS the tax there is no net line to build and nothing to round: these lines
    // become tax lines as they are, and join the result at the end.
    const taxOnly = allLines.filter((line) => versions.get(line.code)!.taxBase === 'none');
    const netLines = allLines.filter((line) => versions.get(line.code)!.taxBase !== 'none');
    for (const line of netLines) {
      bases.set(line.code, (bases.get(line.code) ?? Money.zero(this.baseCurrency)).add(line.money));
    }

    let netTotal = Money.zero(this.baseCurrency);
    for (const line of netLines) netTotal = netTotal.add(line.money);

    // The side every line of this expansion sits on. One place, because a reduction flips ALL of
    // them together — a mirror with one line left standing is an unbalanced entry at best and a
    // wrong VAT return at worst.
    const plainSide = direction === 'output' ? 'credit' : 'debit';
    const sideFor = reduction ? (plainSide === 'credit' ? 'debit' : 'credit') : plainSide;

    // The tag's base is what `vatReturn` adds to the reporting key, and it is signed there by the
    // tag rather than by the line's side. So a reduction carries a negative base — the same
    // convention `core/settlement-discount` has pinned by hand since v0.4.
    const tagBase = (base: Money): Money => (reduction ? base.negate() : base);

    const smallBusiness = this.profileValue.smallBusinessAt(date);
    const taxOnlyLines = taxOnly.map((line) => {
      const version = versions.get(line.code)!;
      if (line.account !== '' && line.account !== version.taxAccount) {
        throw new DomainError(
          'E_INPUT_INVALID',
          `the amount of a "${line.code}" line is the tax itself and goes to account ${version.taxAccount}`,
          { account: line.account, taxAccount: version.taxAccount, taxCode: line.code },
        );
      }
      if (smallBusiness && direction === 'input') {
        throw new DomainError(
          'E_INPUT_INVALID',
          `a small business does not deduct input tax: post the amount of "${line.code}" as a cost`,
          { taxCode: line.code },
        );
      }
      return {
        account: version.taxAccount,
        side: sideFor,
        money: line.money.toJSON(),
        taxTag: this.tag(line.code, version, version.reportingKey, Money.zero(this.baseCurrency)),
        dimensions: line.dimensions,
      };
    });
    const taxOnlyTotal = taxOnly.reduce((sum, line) => sum.add(line.money), Money.zero(this.baseCurrency));

    // perLine (pack parameter): round tax per line, one tax line per
    // line. Standard mechanism only (perLine not combined with RC/IC).
    if (this.taxRoundingGranularity === 'perLine' && !smallBusiness) {
      const taxLines: Array<Record<string, unknown>> = [];
      let grossTotal = netTotal;
      // With an inclusive base the amount handed in is the gross, so the NET LINE moves too — the
      // split is what the caller could not do themselves, and returning their gross as a net line
      // would post the tax twice. Collected per line and used for the output below.
      const netAmounts: Money[] = [];
      const lineTags = netLines.map((line) => {
        const version = versions.get(line.code)!;
        const split = splitByBase(version.taxBase, line.money, version.rate, this.baseCurrency);
        netAmounts.push(split.base);
        const tag = this.tag(line.code, version, version.reportingKey, tagBase(split.base));
        taxLines.push({ account: version.taxAccount, side: sideFor, money: split.tax.toJSON(), taxTag: tag });
        grossTotal = grossTotal.add(split.tax);
        return tag;
      });
      // An inclusive base already contained its tax, so the gross must not gain it a second time.
      for (const [index, line] of netLines.entries()) {
        if (versions.get(line.code)!.taxBase === 'inclusive') {
          grossTotal = grossTotal.subtract(line.money).add(netAmounts[index]!);
        }
      }
      return {
        netLines: netLines.map((line, index) => ({
          account: line.account,
          side: sideFor,
          money: (netAmounts[index] ?? line.money).toJSON(),
          taxTag: lineTags[index] ?? null,
          dimensions: line.dimensions,
        })),
        taxLines: [...withoutZeroTaxLines(taxLines, this.baseCurrency), ...taxOnlyLines],
        grossTotal: grossTotal.add(taxOnlyTotal).toJSON(),
      };
    }

    // Sort groups deterministically by tax account (codepoints).
    const codes = [...bases.keys()].sort((a, b) => {
      const aa = versions.get(a)!.taxAccount;
      const bb = versions.get(b)!.taxAccount;
      return compareStrings(aa, bb);
    });

    const taxLines: Array<Record<string, unknown>> = [];
    let grossTotal = netTotal;
    const baseTags = new Map<string, Record<string, unknown>>();
    const costLines: Array<Record<string, unknown>> = [];
    const inclusiveNet = new Map<(typeof netLines)[number], Money>();

    for (const code of codes) {
      const version = versions.get(code)!;
      const mechanism = mechanismFor(version.mechanism);
      // What a small business is relieved of is the tax on what it SUPPLIES. Tax it owes as the
      // recipient stays owed.
      if (smallBusiness && !mechanism.requiresInputTaxAccount) continue;
      const split = splitByBase(version.taxBase, bases.get(code)!, version.rate, this.baseCurrency);
      const base = split.base;
      const tax = split.tax;

      const contribution = mechanism.contribute({
        version,
        tax,
        outputSide: sideFor,
        reduction,
        deductible: !smallBusiness,
        tag: (reportingKey) => this.tag(code, version, reportingKey, tagBase(base)),
        zero: Money.zero(this.baseCurrency),
      });
      for (const line of contribution.taxLines) taxLines.push(line);
      baseTags.set(code, contribution.baseTag);
      grossTotal = grossTotal.add(contribution.grossDelta);

      // Owed and not deductible, so it is part of the cost: the same account, on a line of its own,
      // which keeps the base readable on the net line.
      if (smallBusiness) {
        const members = netLines.filter((line) => line.code === code);
        const parts = tax.allocate(...members.map((line) => line.money.amountAsString()));
        members.forEach((line, index) =>
          costLines.push({
            account: line.account,
            side: sideFor,
            money: parts[index]!.toJSON(),
            taxTag: null,
            dimensions: line.dimensions,
          }),
        );
      }

      // With an inclusive base the group's amount was the gross, so the NET LINES have to shrink to
      // the base — and by the shared rule, not by a second rounding. `allocate` distributes the
      // group base over its lines by largest remainder weighted with the amounts they came in with,
      // which is the same mechanism `allocate` the operation offers and the only one that
      // guarantees the parts add up to the whole. A per-line recomputation would not: two lines
      // each rounding half a cent up produce a group that is a cent too large.
      if (version.taxBase === 'inclusive') {
        const members = netLines.filter((line) => line.code === code);
        const parts = base.allocate(...members.map((line) => line.money.amountAsString()));
        members.forEach((line, index) => inclusiveNet.set(line, parts[index]!));
        grossTotal = grossTotal.subtract(bases.get(code)!).add(base);
      }
    }

    return {
      netLines: netLines.map((line) => ({
        account: line.account,
        side: sideFor,
        money: (inclusiveNet.get(line) ?? line.money).toJSON(),
        taxTag: baseTags.get(line.code) ?? null,
        dimensions: line.dimensions,
      })),
      taxLines: [...withoutZeroTaxLines([...taxLines, ...costLines], this.baseCurrency), ...taxOnlyLines],
      grossTotal: grossTotal.add(taxOnlyTotal).toJSON(),
    };
  }

  setProfile(input: Record<string, unknown>): TaxProfile {
    const smallBusiness = input.smallBusiness;
    if (!isRecord(smallBusiness) || typeof smallBusiness.validFrom !== 'string') {
      throw new DomainError('E_PROFILE_RETROACTIVE_CONFLICT', 'setTaxProfile requires smallBusiness.validFrom');
    }
    const validFrom = this.parseDate(smallBusiness.validFrom);

    for (const entry of this.journal.all()) {
      if (entry.isFinalized() && !entry.entryDate.isBefore(validFrom)) {
        throw new DomainError(
          'E_PROFILE_RETROACTIVE_CONFLICT',
          `period from ${validFrom.iso} contains finalized entries (e.g. no. ${entry.sequenceNumber})`,
          { validFrom: validFrom.iso, sequenceNumber: entry.sequenceNumber },
        );
      }
    }

    const before = this.profileValue.smallBusinessAt(validFrom);
    this.profileValue.setSmallBusiness(validFrom, smallBusiness.value === true);
    if (this.audit !== null && this.tenantId !== null) {
      this.audit.record(this.audit.actorOf(input), 'taxProfile', this.tenantId, 'changed', {
        smallBusiness: { from: before, to: smallBusiness.value === true },
        validFrom: { from: null, to: validFrom.iso },
      });
    }
    // Only here, after the retroactivity guard has let the change through.
    this.configStore?.rememberTaxProfile(this.profileValue.toJSON());
    return this.profileValue;
  }

  private tag(
    code: string,
    version: TaxCodeVersion,
    reportingKey: string | null,
    base: Money,
  ): Record<string, unknown> {
    return {
      code,
      appliedVersion: version.validFrom.iso,
      reportingKey,
      baseMoney: base.toJSON(),
    };
  }

  private parseDate(date: unknown): CalendarDate {
    try {
      return CalendarDate.of(typeof date === 'string' ? date : '');
    } catch (error) {
      if (error instanceof InvalidValue) {
        throw new DomainError('E_TAXCODE_NO_VALID_VERSION', 'voucher date missing or invalid');
      }
      throw error;
    }
  }

  private parseMoney(raw: unknown): Money {
    const amount = isRecord(raw) ? asString(raw.amount) : null;
    if (amount === null) {
      throw new DomainError('E_ENTRY_INVALID_AMOUNT', 'net line without amount');
    }
    try {
      return Money.of(amount, this.baseCurrency);
    } catch (error) {
      if (error instanceof InvalidValue) {
        throw new DomainError('E_ENTRY_INVALID_AMOUNT', `invalid amount "${amount}"`);
      }
      throw error;
    }
  }
}
