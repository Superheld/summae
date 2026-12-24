import type { JournalRepository, VoucherRepository } from '../../port.js';
import type { CalendarDate } from '../../substrate/calendar-date.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';

interface Supply {
  taxDate: CalendarDate;
  voucherDate: CalendarDate;
  supplierTaxedOnPayment: boolean;
}

/**
 * The date that decides which tax period an entry belongs to. One answer for every return: a
 * recapitulative statement that puts a reversal into another quarter than the return beside it
 * contradicts it, and each of the two looks right on its own.
 *
 * An ordinary entry follows its voucher (supply date, or voucher date). **A reversal follows its own
 * posting date** (SPEC-011): it inherits the original's voucher, but what it corrects happened when
 * it was posted. Unless the original was wrong from the start (`taxPeriod: "original"`) — then it
 * goes wherever that one went, through as many reversals as there are.
 *
 * Built for one evaluation: it reads the vouchers once and keeps the three facts a return needs.
 */
export class TaxDates {
  private supplies: Map<string, Supply> | null = null;

  constructor(
    private readonly journal: JournalRepository,
    private readonly vouchers: VoucherRepository,
  ) {}

  of(entry: JournalEntry): CalendarDate {
    const deciding = this.deciding(entry);
    if (deciding.reverses !== null) return deciding.entryDate;
    return this.supply(deciding)?.taxDate ?? deciding.entryDate;
  }

  /** The same question where tax follows the money: an entry without open items is the payment. */
  ofPayment(entry: JournalEntry): CalendarDate {
    return this.deciding(entry).entryDate;
  }

  /**
   * When the supply was invoiced, and whether its supplier is taxed on payment. A reversal may carry
   * its own voucher; whose supply it was, and when, stands on the original's.
   */
  supplyOf(entry: JournalEntry): { voucherDate: CalendarDate; supplierTaxedOnPayment: boolean } {
    const supply = this.originalOf(entry);
    return this.supply(supply) ?? { voucherDate: supply.entryDate, supplierTaxedOnPayment: false };
  }

  /** The date of the supply itself, also for what takes it back. */
  ofSupply(entry: JournalEntry): CalendarDate {
    const supply = this.originalOf(entry);
    return this.supply(supply)?.taxDate ?? supply.entryDate;
  }

  private originalOf(entry: JournalEntry): JournalEntry {
    let supply = entry;
    while (supply.reverses !== null) {
      const original = this.journal.byId(supply.reverses);
      if (original === null) break;
      supply = original;
    }
    return supply;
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

  private supply(entry: JournalEntry): Supply | undefined {
    if (this.supplies === null) {
      this.supplies = new Map();
      for (const voucher of this.vouchers.all()) {
        this.supplies.set(voucher.id.value, {
          taxDate: voucher.taxDate(),
          voucherDate: voucher.voucherDate,
          supplierTaxedOnPayment: voucher.supplierTaxationMethod === 'cash',
        });
      }
    }
    return this.supplies.get(entry.voucherId.value);
  }
}
