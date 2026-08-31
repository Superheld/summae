import { InvalidValue } from './errors.js';
import { compareStrings } from './string-order.js';

/**
 * Account number as a string — leading zeros significant (datenformat.md).
 * Ordered by `compareStrings`, never by locale collation: "10" < "9",
 * "0420" < "1200" < "8400" (determinismus.md §3).
 *
 * The rule is UTF-16 code units, which is what `<` already does here and what PHP has to compute
 * (IMPL-053) — the two only differ above the BMP, and the format allows a character up there.
 */
export class AccountNumber {
  private constructor(readonly value: string) {}

  static of(value: string): AccountNumber {
    if (value === '' || value.length > 64) {
      throw new InvalidValue('Account number must be 1-64 characters long');
    }
    if (!/^[^\s\p{C}]+$/u.test(value)) {
      throw new InvalidValue(`Account number contains whitespace or control characters: "${value}"`);
    }
    return new AccountNumber(value);
  }

  compareTo(other: AccountNumber): number {
    return compareStrings(this.value, other.value);
  }

  equals(other: AccountNumber): boolean {
    return this.value === other.value;
  }

  toJSON(): string {
    return this.value;
  }

  toString(): string {
    return this.value;
  }
}
