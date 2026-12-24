import type { CalendarDate } from '../../substrate/calendar-date.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';
import type { JournalRepository, VoucherRepository } from '../../port.js';

/**
 * The date that decides which tax period an entry belongs to. One answer for every return: a
 * recapitulative statement that puts a reversal into another quarter than the return beside it
 * contradicts it, and each of the two looks right on its own.
 *
 * An ordinary entry follows its voucher (supply date, or voucher date). **A reversal follows its own
 * posting date** (SPEC-011): it inherits the original's voucher, but what it corrects happened when
 * it was posted. Unless the original was wrong from the start (`taxPeriod: "original"`) — then it
 * goes wherever that one went, through as many reversals as there are.
 */
export class TaxDates {
  constructor(
    private readonly journal: JournalRepository,
    private readonly vouchers: VoucherRepository,
  ) {}

  of(entry: JournalEntry): CalendarDate {
    const deciding = this.deciding(entry);
    if (deciding.reverses !== null) return deciding.entryDate;
    return this.vouchers.byId(deciding.voucherId)?.taxDate() ?? deciding.entryDate;
  }

  /** The same question where tax follows the money: an entry without open items is the payment. */
  ofPayment(entry: JournalEntry): CalendarDate {
    return this.deciding(entry).entryDate;
  }

  private deciding(entry: JournalEntry): JournalEntry {
    let current = entry;
    while (current.taxInOriginalPeriod && current.reverses !== null) {
      const original = this.journal.byId(current.reverses);
      if (original === null) break;
      current = original;
    }
    return current;
  }
}
