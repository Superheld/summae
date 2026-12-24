import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative as relativeTo } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * No raw string comparison may order a domain value — that is `compareStrings` (IMPL-053).
 *
 * **This guard is deliberately lighter than its PHP twin, and the asymmetry is the finding.** Over
 * there `strcmp` is UTF-8 **byte** order and a bare `sort()` is the same rule under another name, so
 * the wrong comparison is the one the language hands you and every occurrence has to be hunted. Here
 * `<` on a string already *is* the rule (UTF-16 code units), so the ways to get it wrong are ways of
 * reaching for something else:
 *
 * - **`localeCompare`**, which is locale collation. `assetSchedule` used it, and that one diverged
 *   from PHP on ordinary mixed-case account numbers — no astral character needed, because
 *   `'A100'.localeCompare('a050')` and `strcmp('A100', 'a050')` disagree on their own.
 * - **`Intl.Collator`**, the same mistake with a longer name.
 *
 * What this guard cannot do is tell a string comparison from a numeric one: `a < b ? -1 : ...` is
 * the correct rule over strings and also how `Money`, `Rational` and `PeriodRef` compare things that
 * are not strings at all. That distinction is not greppable, which is why the *positive* half below
 * matters more here than the prohibition — and why the strict half of the pair lives in PHP, on the
 * side that can actually diverge.
 *
 * PHP twin: `packages/core/tests/Architecture/StringOrderParityTest.php`.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const TREES = ['packages/core/src', 'packages/cli/src', 'packages/knex/src', 'runner/src'];

const FORBIDDEN: Array<{ re: RegExp; label: string }> = [
  { re: /\.localeCompare\s*\(/, label: 'localeCompare() is locale collation — use compareStrings()' },
  { re: /\bIntl\.Collator\b/, label: 'Intl.Collator is locale collation — use compareStrings()' },
  { re: /\.sort\s*\(\s*\)/, label: 'a comparator-less sort() hides which rule it uses — pass compareStrings' },
];

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...tsFiles(path));
    else if (entry.isFile() && entry.name.endsWith('.ts')) out.push(path);
  }
  return out;
}

function sources(): string[] {
  return TREES.flatMap((tree) => tsFiles(join(root, tree)));
}

describe('one ordering rule for domain strings', () => {
  it('reaches for no collation other than the rule', () => {
    const violations: string[] = [];

    for (const file of sources()) {
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, index) => {
          // The name inside a comment is prose about this rule, not a call.
          if (/^\s*(\*|\/\/)/.test(line)) return;
          for (const { re, label } of FORBIDDEN) {
            if (re.test(line)) {
              violations.push(`${relativeTo(root, file)}:${index + 1} — ${label}`);
            }
          }
        });
    }

    expect(violations).toEqual([]);
  });

  /**
   * The positive half: the rule is not merely unviolated, it is actually reached. A guard that only
   * forbids passes just as well over a tree where nobody sorts anything — and this half is what
   * would fail if someone replaced `compareStrings` with the bare operator again.
   */
  it('is reached from the core, the adapter and the serialiser', () => {
    const users = sources().filter((file) => readFileSync(file, 'utf8').includes('compareStrings'));
    const names = users.map((file) => relativeTo(root, file));

    expect(names.length).toBeGreaterThan(15);
    expect(names).toContain('packages/core/src/substrate/canonical-json.ts');
    expect(names.some((n) => n.startsWith('packages/knex/src'))).toBe(true);
  });
});
