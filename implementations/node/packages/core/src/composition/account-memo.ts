import type { AccountRepository } from '../port.js';
import type { Account } from '../substrate/account.js';
import type { AccountNumber } from '../substrate/account-number.js';
import type { Uuid } from '../substrate/uuid.js';

/**
 * Asks the store for each account once per call (IMPL-076).
 *
 * Every posting line names its account by id, so a report over a year asks for the same few dozen
 * accounts hundreds of thousands of times. Over a database that was most of what a report took.
 *
 * It remembers for the length of one operation or projection and no longer: between two calls another
 * process may have changed an account, and this library keeps no state that could then be stale.
 * Outside `during` it passes everything through.
 */
export class AccountMemo implements AccountRepository {
  private byIds: Map<string, Account> | null = null;
  private byNumbers: Map<string, Account> | null = null;

  constructor(private readonly store: AccountRepository) {}

  during<T>(work: () => T): T {
    const [outerIds, outerNumbers] = [this.byIds, this.byNumbers];
    this.byIds = new Map();
    this.byNumbers = new Map();
    try {
      return work();
    } finally {
      this.byIds = outerIds;
      this.byNumbers = outerNumbers;
    }
  }

  add(account: Account): void {
    this.store.add(account);
  }

  save(account: Account): void {
    this.store.save(account);
    // What was remembered may be another object with the old name or status.
    this.byIds?.clear();
    this.byNumbers?.clear();
  }

  byNumber(number: AccountNumber): Account | null {
    return this.byNumbers?.get(number.value) ?? this.remember(this.store.byNumber(number));
  }

  byId(id: Uuid): Account | null {
    return this.byIds?.get(id.value) ?? this.remember(this.store.byId(id));
  }

  all(): Account[] {
    return this.store.all();
  }

  private remember(account: Account | null): Account | null {
    if (account !== null) {
      this.byIds?.set(account.id.value, account);
      this.byNumbers?.set(account.number.value, account);
    }
    return account;
  }
}
