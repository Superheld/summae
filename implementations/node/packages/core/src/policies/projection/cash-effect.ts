import Big from 'big.js';
import type { AccountRepository, JournalRepository, OpenItemRepository } from '../../port.js';
import type { OpenItem } from '../../records/open-item.js';
import type { Currency } from '../../substrate/currency.js';
import type { EntryLine } from '../../substrate/entry-line.js';
import type { JournalEntry } from '../../substrate/journal-entry.js';
import { Money } from '../../substrate/money.js';
import type { Settlement } from '../expansion/settlement.js';

/**
 * What the owner holds. The private account is among them: an expense paid out of the owner's pocket
 * is paid, and what the owner takes out for private use has left the business.
 */
const MONEY_SUBTYPES = new Set(['bank', 'cash', 'private']);
const COUNTERPARTY_SUBTYPES = new Set(['ar', 'ap']);

interface SettlementOf {
  item: OpenItem;
  settlement: Settlement;
  position: number;
}

/** A line of the journal and the part of it that a movement of money has realised, debit positive. */
export interface RealisedLine {
  line: EntryLine;
  amount: Money;
}

/**
 * When is an entry paid? One answer for every projection that follows the money (IMPL-073): the
 * cash-basis statement and the cash-basis VAT return used to have one each, and both were wrong in
 * places the other was not.
 *
 * An entry is realised in shares. Whatever it moved in money itself is realised when it is posted;
 * what it left open is realised by the settlements of its open items. The shares of an entry always
 * add up to the entry, whatever the order and the number of payments.
 *
 * Built for one evaluation: it indexes the open items once.
 */
export class CashEffect {
  private readonly bySettlingEntry = new Map<string, SettlementOf[]>();
  private readonly byOrigin = new Map<string, OpenItem[]>();

  constructor(
    private readonly baseCurrency: Currency,
    private readonly accounts: AccountRepository,
    private readonly journal: JournalRepository,
    openItems: OpenItemRepository,
  ) {
    for (const item of openItems.all()) {
      CashEffect.push(this.byOrigin, item.originEntryId.value, item);
      item.settlements().forEach((settlement, position) => {
        CashEffect.push(this.bySettlingEntry, settlement.entryId.value, { item, settlement, position });
      });
    }
  }

  /** Money in is positive, money out negative. */
  moneyFlow(entry: JournalEntry): Money {
    return this.movement(entry, MONEY_SUBTYPES);
  }

  /** Does the entry realise anything, its own lines or those of what it settles? */
  moves(entry: JournalEntry): boolean {
    return !this.moneyFlow(entry).isZero() || this.isOffset(this.reversed(entry) ?? entry);
  }

  /** The lines this entry realises: its own share, plus the share of everything it settles. */
  realisedBy(entry: JournalEntry): RealisedLine[] {
    const original = this.reversed(entry);
    if (original !== null) {
      // Takes back exactly what the original did, including what it had settled.
      return this.realisedBy(original).map(({ line, amount }) => ({ line, amount: amount.negate() }));
    }
    if (!this.moves(entry)) return [];

    const realised = this.ownLines(entry);
    for (const { item, settlement, position } of this.bySettlingEntry.get(entry.id.value) ?? []) {
      if (settlement.cause !== 'payment') continue;
      const origin = this.journal.byId(item.originEntryId);
      if (origin === null) continue;
      const itemIndex = this.itemsOf(origin).indexOf(item);
      for (const line of origin.lines()) {
        const due = this.split(origin, CashEffect.signed(line))[itemIndex + 1]!;
        realised.push({ line, amount: this.perSettlement(item, due)[position]! });
      }
    }
    return [...realised, ...this.settledByCreditNote(entry)];
  }

  /**
   * An amount of the entry, split into the part realised at posting (first) and the part each of its
   * open items carries (in their order). Adds up to the amount.
   */
  split(entry: JournalEntry, amount: Money): Money[] {
    const original = this.reversed(entry);
    if (original !== null) return this.split(original, amount);

    const items = this.itemsOf(entry);
    const zero = Money.zero(this.baseCurrency);
    if (items.length === 0) return [amount];

    const flow = this.moneyFlow(entry);
    // Money and item on opposite sides: the item is not the unpaid rest of this entry but something
    // else (a refund paid out, say), and the entry itself is paid.
    const weights = items.map((item) => {
      const opposed = !flow.isZero() && flow.isPositive() !== (item.kind === 'receivable');
      return opposed ? zero : item.money.abs();
    });
    const all = [flow.abs(), ...weights];
    if (all.every((weight) => weight.isZero())) return [amount, ...items.map(() => zero)];
    return amount.allocate(...all.map((weight) => weight.amountAsString()));
  }

  /**
   * What each settlement of an item realises of an amount, in their order. Half-up per payment, and
   * the one that closes the item takes the rest, so the parts add up.
   */
  perSettlement(item: OpenItem, amount: Money): Money[] {
    const zero = Money.zero(this.baseCurrency);
    const parts: Money[] = [];
    let remaining = item.money;
    let allocated = zero;

    for (const settlement of item.settlements()) {
      let part = zero;
      // A cancellation closes the item without any money moving (IMPL-008).
      if (settlement.cause !== 'cancellation') {
        remaining = remaining.subtract(settlement.money);
        if (settlement.cause === 'payment_reversed') {
          const reversed = this.journal.byId(settlement.entryId)?.reverses ?? null;
          item.settlements().forEach((other, index) => {
            if (index < parts.length && reversed !== null && other.entryId.equals(reversed)) {
              part = part.subtract(parts[index]!);
            }
          });
        } else if (remaining.isZero()) {
          part = amount.subtract(allocated);
        } else {
          part = Money.fromCalculation(
            new Big(amount.amountAsString())
              .times(new Big(settlement.money.amountAsString()))
              .div(new Big(item.money.amountAsString())),
            this.baseCurrency,
          );
        }
      }
      allocated = allocated.add(part);
      parts.push(part);
    }
    return parts;
  }

  /** Debit positive, credit negative. */
  static signed(line: EntryLine): Money {
    return line.side === 'debit' ? line.money : line.money.negate();
  }

  private ownLines(entry: JournalEntry): RealisedLine[] {
    return entry.lines().map((line) => ({ line, amount: this.split(entry, CashEffect.signed(line))[0]! }));
  }

  /**
   * Money paid back after a credit note. The payment is what opens the item here (it debits the
   * customer), and the credit note settles it: the link runs the other way round, and the credit
   * note is what has been paid.
   */
  private settledByCreditNote(entry: JournalEntry): RealisedLine[] {
    const realised: RealisedLine[] = [];
    const flow = this.moneyFlow(entry);
    for (const item of this.itemsOf(entry)) {
      if (flow.isZero() || flow.isPositive() === (item.kind === 'receivable')) continue;
      for (const settlement of item.settlements()) {
        if (settlement.cause !== 'payment') continue;
        const note = this.journal.byId(settlement.entryId);
        if (note === null || note.reversedBy() !== null || this.moves(note)) continue;
        const total = this.movement(note, COUNTERPARTY_SUBTYPES).abs();
        if (total.isZero()) continue;
        for (const line of note.lines()) {
          const share = new Big(CashEffect.signed(line).amountAsString())
            .times(new Big(settlement.money.amountAsString()))
            .div(new Big(total.amountAsString()));
          realised.push({ line, amount: Money.fromCalculation(share, this.baseCurrency) });
        }
      }
    }
    return realised;
  }

  /** Receivable set off against payable: both are paid, and no money account shows it. */
  private isOffset(entry: JournalEntry): boolean {
    return (
      this.bySettlingEntry.has(entry.id.value) &&
      entry.lines().every((line) => this.hasSubtype(line, COUNTERPARTY_SUBTYPES))
    );
  }

  private reversed(entry: JournalEntry): JournalEntry | null {
    return entry.reverses === null ? null : this.journal.byId(entry.reverses);
  }

  /** The items an entry opened, in the order `split` cuts it. */
  itemsOf(entry: JournalEntry): OpenItem[] {
    return this.byOrigin.get(entry.id.value) ?? [];
  }

  private movement(entry: JournalEntry, subtypes: ReadonlySet<string>): Money {
    return entry
      .lines()
      .filter((line) => this.hasSubtype(line, subtypes))
      .reduce((sum, line) => sum.add(CashEffect.signed(line)), Money.zero(this.baseCurrency));
  }

  private hasSubtype(line: EntryLine, subtypes: ReadonlySet<string>): boolean {
    return subtypes.has(this.accounts.byId(line.accountId)?.subtype ?? '');
  }

  private static push<T>(map: Map<string, T[]>, key: string, value: T): void {
    const list = map.get(key);
    if (list === undefined) map.set(key, [value]);
    else list.push(value);
  }
}
