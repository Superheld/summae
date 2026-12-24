import type { CalendarDate } from '../../../substrate/calendar-date.js';
import type { Money } from '../../../substrate/money.js';
import type { Uuid } from '../../../substrate/uuid.js';

/** One receivable that was open on the day. `rate` is null where the general rate applied. */
export interface ValuedReceivable {
  openItemId: string;
  remaining: string;
  net: string;
  rate: string | null;
  allowance: string | null;
  reason: string | null;
}

/** One of the two allowances: what the account carried before, what it carries now. */
export interface AllowanceRow {
  account: string;
  opening: string;
  closing: string;
  change: string;
}

/**
 * One act of valuing the receivables, recorded (F-CORE-059).
 *
 * Never changed. Valuing the same day again gives the next version, and its entry is the difference to
 * what the allowance accounts carry by then, so an unchanged second one books nothing.
 */
export class ReceivablesValuation {
  constructor(
    readonly id: Uuid,
    readonly valuationDate: CalendarDate,
    readonly version: number,
    readonly items: ValuedReceivable[],
    readonly generalRate: string,
    readonly generalBase: Money,
    readonly specific: AllowanceRow,
    readonly general: AllowanceRow,
    readonly change: Money,
    readonly entryId: Uuid | null,
  ) {}

  toJSON(): Record<string, unknown> {
    return {
      id: this.id.value,
      valuationDate: this.valuationDate.iso,
      version: this.version,
      items: this.items,
      generalRate: this.generalRate,
      generalBase: this.generalBase.toJSON(),
      specific: this.specific,
      general: this.general,
      change: this.change.toJSON(),
      entryId: this.entryId?.value ?? null,
    };
  }
}
