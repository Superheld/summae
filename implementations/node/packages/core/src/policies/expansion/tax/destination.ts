import { DomainError } from '../../../domain-error.js';

/**
 * Where a supply is taxed when that is not at home, and at which rate (F-TAX-015).
 *
 * The caller says both. A pack knows its own jurisdiction's rates and their dates; it does not keep
 * those of every other one, because a table that is right for 27 of them today is wrong for one of
 * them next month, and nothing in the books would show it.
 */
export interface Destination {
  readonly country: string;
  /** Always two decimals, so that `20` and `20.00` are one rate in a report. */
  readonly rate: string;
}

export function parseDestination(raw: unknown): Destination {
  const { country, rate } = (raw ?? {}) as Record<string, unknown>;
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) {
    throw new DomainError('E_INPUT_INVALID', 'destination.country must be a country code of two capital letters', {
      country: typeof country === 'string' ? country : null,
    });
  }
  const match = typeof rate === 'string' ? /^(\d{1,2})(?:\.(\d{1,2}))?$/.exec(rate) : null;
  if (match === null) {
    throw new DomainError('E_INPUT_INVALID', 'destination.rate must be a percentage with at most two decimals', {
      rate: typeof rate === 'string' ? rate : null,
    });
  }
  return { country, rate: `${Number(match[1])}.${(match[2] ?? '').padEnd(2, '0')}` };
}
