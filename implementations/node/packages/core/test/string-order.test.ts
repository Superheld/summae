import { describe, expect, it } from 'vitest';
import { AccountNumber, canonicalJson, compareStrings } from '../src/index.js';

/**
 * IMPL-053: the one ordering rule, asserted against the same expectations as its PHP twin.
 *
 * Every case here also stands in `StringOrderTest.php` with the same answer. That is the whole
 * point: the defect was two comparators that were each individually documented and correct —
 * `strcmp` said "code point", `<` said "code unit" — and no test in either tree that asked them the
 * same question. This side gets the rule from the runtime, so what these cases really guard is that
 * nobody replaces it with `localeCompare` again (`assetSchedule` had, and that one diverged on
 * ordinary mixed-case account numbers, no astral character required).
 */
describe('compareStrings', () => {
  it('orders ASCII byte-wise', () => {
    expect(compareStrings('0420', '1200')).toBe(-1);
    expect(compareStrings('1200', '8400')).toBe(-1);
    expect(compareStrings('8400', '8400')).toBe(0);
    expect(compareStrings('9', '10')).toBe(1);
    // Case matters and upper case wins, because this is code units and not a locale.
    expect(compareStrings('A100', 'a050')).toBe(-1);
    expect('A100'.localeCompare('a050')).not.toBe(-1);
  });

  /**
   * The divergence itself. U+1F600 is a surrogate pair `D83D DE00` in UTF-16 and the four bytes
   * `F0 9F 98 80` in UTF-8, so it sorts before U+FF01 by code unit and after it by byte. PHP's
   * `strcmp` answered the second until this rule existed.
   */
  it('sorts astral characters before the top of the BMP', () => {
    expect(compareStrings('\u{1F600}', '！')).toBe(-1);
    expect(compareStrings('！', '\u{1F600}')).toBe(1);
  });

  it('agrees with the other convention across the whole BMP', () => {
    // Written out rather than derived, so the PHP twin can assert the identical numbers — and note
    // they are not alphabetical: this is code-unit order, so 'Ä' (U+00C4) follows 'B' (U+0042).
    const pairs: Array<[string, string, number]> = [
      ['Ä', 'B', 1],
      ['ß', 'z', 1],
      ['é', 'f', 1],
      ['中', '！', -1],
    ];
    for (const [left, right, expected] of pairs) {
      expect(compareStrings(left, right)).toBe(expected);
    }
  });

  it('is total and antisymmetric', () => {
    const values = ['', '0', '00', '1200', 'Ä', 'z', '！', '\u{1F600}', '\u{1F600}a'];
    for (const a of values) {
      expect(compareStrings(a, a)).toBe(0);
      for (const b of values) {
        // Summed rather than negated: JS has a -0, and `toBe` can tell it from 0.
        expect(compareStrings(a, b) + compareStrings(b, a)).toBe(0);
      }
    }
  });

  it('sorts a prefix first', () => {
    expect(compareStrings('12', '120')).toBe(-1);
    expect(compareStrings('\u{1F600}', '\u{1F600}a')).toBe(-1);
  });

  /** The reason the rule is UTF-16 and not code points: the serialiser already is. */
  it('is the rule the serialiser uses', () => {
    expect(canonicalJson({ '！': 1, '\u{1F600}': 2 })).toMatch(/^\{"\u{1F600}"/u);
  });

  it('orders an account number by the rule', () => {
    expect(AccountNumber.of('\u{1F600}00').compareTo(AccountNumber.of('！00'))).toBe(-1);
    expect(AccountNumber.of('！00').compareTo(AccountNumber.of('\u{1F600}00'))).toBe(1);
  });
});
