/**
 * The one rule for ordering a domain string, in both languages (IMPL-053).
 *
 * **The rule is UTF-16 code-unit order**, and it is not a taste: RFC 8785 §3.2.3 already forces it
 * on the data format, so canonical JSON sorts its object keys that way. A second rule for the values
 * *inside* that JSON would mean summae orders by one convention and serialises by another.
 *
 * **This side gets the rule from the runtime** — `<` on a JS string compares UTF-16 code units — so
 * unlike its PHP twin there is nothing here to compute. The function exists anyway, for two reasons
 * that are worth more than the indirection costs:
 *
 * 1. **It is the greppable name.** PHP's `strcmp` is UTF-8 **byte** order, which is Unicode **code
 *    point** order; the two conventions agree across the whole BMP and disagree above it. A rule
 *    that is a bare operator on one side and a class on the other is a rule nobody can check both
 *    sides of at once. `StringOrderTest` / `string-order.test.ts` assert the same expectations
 *    against both.
 * 2. **`localeCompare` had already crept in.** `assetSchedule` ordered its account numbers by
 *    locale collation while PHP ordered the same numbers by bytes — so a chart mixing upper- and
 *    lower-case account numbers (which the format allows: anything but whitespace and control
 *    characters) came back in a different order from the two engines, with no astral character in
 *    sight. That one was reachable from ordinary data, and it is what a named rule prevents.
 *
 * PHP twin: `core/src/Substrate/StringOrder.php`, which carries the UTF-8 → UTF-16 conversion this
 * side does not need.
 */
export function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
