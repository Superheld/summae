import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

/**
 * IMPL-057/IMPL-060: the CLI's output contract holds for the ways an invocation can be wrong, not
 * only for the ways bookkeeping can be.
 *
 * `api.md` F-IO-003: *all output is JSON, exit codes are the error codes*. The adversarial pass of
 * 2026-08-30 walked out of that contract in five places, and each one failed differently in the two
 * languages — which is worse than failing, because an operator scripting against summae then has to
 * branch per engine:
 *
 * - an **unknown flag** printed commander's own `error: unknown option` line and exited 1 here,
 *   while PHP produced an uncaught Symfony stack trace and exit **255**;
 * - `--params '[1,2]'`, `'5'`, `'"x"'` and `'null'` all fell through the object test and became
 *   `{}`, so the CLI answered `{"rows":[]}` with **exit 0** — a report for input it never read,
 *   which is the worst outcome of the three because it looks like an answer;
 * - `--input @typo.json` threw ENOENT and left as `E_UNEXPECTED`, which the catalogue reserves for
 *   *summae failed to classify this* and is a bug report, not a mistyped path;
 * - `init --dir` on a directory that is not there was `E_UNEXPECTED: ENOENT`;
 * - a **missing workspace** was `E_UNEXPECTED` too.
 *
 * Driven as a real process rather than through an exported function, because the exit code is half
 * the contract and only a process has one.
 *
 * PHP twin: `packages/cli/tests/CliErrorContractTest.php`, case for case and exit code for exit code.
 */
const CLI = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'summae.ts');

/** `E_INPUT_INVALID` in `exit-codes.ts` — asserted rather than written as a bare 45. */
const INPUT_INVALID = 45;

let directory = '';

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'summae-cli-errors-'));
  const init = summae(['init', '--name', 'CLI GmbH', '--currency', 'EUR', '--dir', directory]);
  expect(init.exit, init.raw).toBe(0);
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function summae(args: string[]): { exit: number; raw: string; json: Record<string, unknown> } {
  let raw: string;
  let exit: number;

  try {
    raw = execFileSync('npx', ['tsx', CLI, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    exit = 0;
  } catch (error) {
    const failure = error as { status?: number; stdout?: string; stderr?: string };
    exit = failure.status ?? 1;
    raw = `${failure.stdout ?? ''}${failure.stderr ?? ''}`;
  }

  return { exit, raw, json: parseOrEmpty(raw) };
}

/** A stack trace or a commander line is not JSON — which is itself part of what these cases assert. */
function parseOrEmpty(raw: string): Record<string, unknown> {
  try {
    return JSON.parse(raw.trim() === '' ? '{}' : raw.trim()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

describe('the CLI error contract', () => {
  it('treats an unknown flag as a caller error and answers in JSON', () => {
    const result = summae(['report', 'trialBalance', '--dir', directory, '--bogus']);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
  });

  it('treats an unknown command as a caller error', () => {
    const result = summae(['nope', '--dir', directory]);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
  });

  it.each([['[1,2]'], ['5'], ['"x"'], ['null']])(
    'refuses --params %s rather than reporting on input it never read',
    (raw) => {
      const result = summae(['report', 'trialBalance', '--dir', directory, '--params', raw]);

      expect(result.exit, result.raw).toBe(INPUT_INVALID);
      expect(result.json.error).toBe('E_INPUT_INVALID');
    },
  );

  it('treats malformed JSON as a caller error rather than an unclassified one', () => {
    const result = summae(['report', 'trialBalance', '--dir', directory, '--params', '{"fiscalYear":']);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
  });

  /** The one that made a typo look like a data problem. */
  it('does not run the operation when the input file is not there', () => {
    const result = summae(['op', 'post', '--dir', directory, '--input', `@${join(directory, 'absent.json')}`]);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
    expect(String(result.json.message)).toContain('cannot be read');
  });

  it('names the directory when init points at one that is not there', () => {
    const result = summae(['init', '--name', 'X', '--currency', 'EUR', '--dir', join(directory, 'deeper', 'still')]);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
    expect(result.raw).not.toContain('ENOENT');
  });

  it('treats a missing workspace as a caller error and says what to do', () => {
    const result = summae([
      'report',
      'trialBalance',
      '--dir',
      join(directory, 'not-a-workspace'),
      '--params',
      '{"fiscalYear":2026}',
    ]);

    expect(result.exit, result.raw).toBe(INPUT_INVALID);
    expect(result.json.error).toBe('E_INPUT_INVALID');
    expect(String(result.json.message)).toContain('summae init');
  });

  /** Positive: none of the guards above forbids an ordinary call. */
  it('still answers an ordinary report', () => {
    const result = summae(['report', 'trialBalance', '--dir', directory, '--params', '{"fiscalYear":2026}']);

    expect(result.exit, result.raw).toBe(0);
    expect(result.json).toHaveProperty('rows');
  });
});
