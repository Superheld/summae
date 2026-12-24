import { DomainError } from '../../../domain-error.js';
import { isTaxBaseKind, type TaxBaseKind } from './tax-bases.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';
import { TaxCode } from './tax-code.js';
import { TaxCodeVersion } from './tax-code-version.js';
import { compareStrings } from '../../../substrate/string-order.js';
import { TaxPoints, type TaxPointKind } from './tax-points.js';

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/** Loaded, validated form of the tax-code rule-module data. */
function parseTaxBase(value: unknown, version: Record<string, unknown>): TaxBaseKind {
  if (value === undefined || value === null) return 'net';
  if (value === 'none' && ((version.mechanism ?? 'standard') !== 'standard' || (asString(version.taxAccount) ?? '') === '')) {
    // The amount IS the tax: without an account it has nowhere to go, and every other mechanism
    // either drops the tax or books it twice.
    throw new DomainError('E_TAXCODE_INVALID', 'taxBase "none" needs a tax account and the standard mechanism', {
      taxBase: value,
    });
  }
  if (isTaxBaseKind(value)) return value;
  throw new DomainError('E_TAXCODE_INVALID', `unknown taxBase "${String(value)}"`, { taxBase: String(value) });
}

export class TaxCodeRegistry {
  private constructor(private readonly codes: ReadonlyMap<string, TaxCode>) {}

  static empty(): TaxCodeRegistry {
    return new TaxCodeRegistry(new Map());
  }

  static fromData(data: Array<Record<string, unknown>>): TaxCodeRegistry {
    const codes = new Map<string, TaxCode>();

    for (const codeData of data) {
      const code = asString(codeData.code) ?? '';
      const rawVersions = Array.isArray(codeData.versions) ? codeData.versions : [];
      const versions: TaxCodeVersion[] = [];

      for (const versionData of rawVersions) {
        if (versionData === null || typeof versionData !== 'object') continue;
        const v = versionData as Record<string, unknown>;
        if (v.mechanism === 'destination' && (!asString(v.taxAccount) || !asString(v.reportingKey))) {
          // The tax has to be owed somewhere, and its base is told from it by the key it carries.
          throw new DomainError('E_TAXCODE_INVALID', 'mechanism "destination" needs a tax account and a reporting key', {
            code,
          });
        }
        versions.push(
          new TaxCodeVersion(
            CalendarDate.of(asString(v.validFrom) ?? ''),
            typeof v.validTo === 'string' ? CalendarDate.of(v.validTo) : null,
            asString(v.rate) ?? '0',
            asString(v.taxAccount) ?? '',
            asString(v.reportingKey),
            asString(v.mechanism) ?? 'standard',
            asString(v.inputTaxAccount),
            asString(v.inputReportingKey),
            asString(v.baseReportingKey),
            // Unknown values are refused rather than defaulted: a pack that misspells its base kind
            // would otherwise silently get `net`, which is a wrong number in the books rather than a
            // missing feature.
            parseTaxBase(v.taxBase, v),
            TaxPoints.fromData(v.taxPoint),
          ),
        );
      }

      codes.set(code, new TaxCode(code, versions, asString(codeData.datevBu)));
    }

    return new TaxCodeRegistry(codes);
  }

  allVersions(): TaxCodeVersion[] {
    const versions: TaxCodeVersion[] = [];
    for (const code of this.codes.values()) versions.push(...code.versions);
    return versions;
  }

  datevBuFor(code: string): string | null {
    return this.codes.get(code)?.datevBu ?? null;
  }

  /** The codes a caller may use, sorted, with the rate each one stands for and since when. */
  summaries(): Array<Record<string, unknown>> {
    return [...this.codes.values()]
      .sort((a, b) => compareStrings(a.code, b.code))
      .map(({ code, versions }) => ({
        code,
        versions: versions.map((version) => ({
          validFrom: version.validFrom.iso,
          validTo: version.validTo?.iso ?? null,
          rate: version.rate,
          mechanism: version.mechanism,
          taxBase: version.taxBase,
        })),
      }));
  }

  get(code: string): TaxCode {
    const found = this.codes.get(code);
    if (found === undefined) {
      throw new DomainError('E_TAXCODE_UNKNOWN', `tax code "${code}" is not defined`, { code });
    }
    return found;
  }

  /** For an entry already posted: the version it was posted with decides, not today's. */
  taxPointOf(code: string, appliedVersion: string, voucherDate: CalendarDate): TaxPointKind {
    const version = this.codes.get(code)?.versions.find((v) => v.validFrom.iso === appliedVersion);
    return (version?.taxPoints ?? TaxPoints.DEFAULT).at(voucherDate);
  }

  versionFor(code: string, date: CalendarDate): TaxCodeVersion {
    return this.get(code).versionFor(date);
  }
}
