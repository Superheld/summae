import { DomainError } from '../../../domain-error.js';
import { CalendarDate } from '../../../substrate/calendar-date.js';

/**
 * Which event decides the tax period of a code (IMPL-075).
 *
 * The tenant's taxation method answers it for the tax on its own turnover, and for that only: a
 * business that owes tax when it is paid may still deduct on the invoice, and may owe tax as a
 * recipient whether it has paid or not. Which code is which is the pack's to say.
 *
 * - `taxationMethod`: the tenant's own method, invoice or payment. The default.
 * - `voucher`: the supply or its voucher, whatever the method.
 * - `supplier`: the payment if the voucher says the supplier is taxed on payment, else the voucher.
 */
export type TaxPointKind = 'taxationMethod' | 'voucher' | 'supplier';

const KINDS: readonly unknown[] = ['taxationMethod', 'voucher', 'supplier'];

/**
 * The tax point of a code version, which may change over time.
 *
 * It has dates of its own because it does not change with the rate: a rate follows the supply, and a
 * change of the tax point may follow the date of the invoice instead. So the date asked for here is the
 * voucher's, and a supply of December invoiced in January can have the old rate and the new tax point.
 */
export class TaxPoints {
  static readonly DEFAULT = new TaxPoints([]);

  private constructor(private readonly segments: ReadonlyArray<{ validFrom: CalendarDate; value: TaxPointKind }>) {}

  /** @param data one kind for all time, or a list of `{ validFrom, value }` */
  static fromData(data: unknown): TaxPoints {
    if (data === undefined || data === null) return TaxPoints.DEFAULT;
    const list = Array.isArray(data) ? data : [{ validFrom: '0001-01-01', value: data }];
    const segments = list.map((segment: unknown) => {
      const { validFrom, value } = (segment ?? {}) as Record<string, unknown>;
      if (typeof validFrom !== 'string' || !isTaxPointKind(value)) {
        throw new DomainError('E_TAXCODE_INVALID', 'taxPoint must be a known kind, or a list of { validFrom, value }', {
          taxPoint: typeof value === 'string' ? value : null,
        });
      }
      return { validFrom: CalendarDate.of(validFrom), value };
    });
    return new TaxPoints(segments.sort((a, b) => a.validFrom.compareTo(b.validFrom)));
  }

  at(voucherDate: CalendarDate): TaxPointKind {
    let current: TaxPointKind = 'taxationMethod';
    for (const segment of this.segments) {
      if (segment.validFrom.isAfter(voucherDate)) break;
      current = segment.value;
    }
    return current;
  }
}

function isTaxPointKind(value: unknown): value is TaxPointKind {
  return KINDS.includes(value);
}
