import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DomainError } from '@superheld/summae-core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readJsonArgument } from '../src/json-argument.js';

/**
 * The CLI's one door for caller-supplied JSON (IMPL-057) — every way through it that is not an
 * object has to be a *caller* error.
 *
 * The inline version this module replaced answered a broken argument with a plausible default,
 * which is the failure shape this suite exists to keep out. `report trialBalance --params '[1,2]'`
 * came back as `{"rows":[]}` with **exit 0** — a report for input the CLI never read, which is the
 * worst of the three possible outcomes because it looks like an answer. A missing `@file` left as
 * `E_UNEXPECTED`, which the contract reserves for "summae failed to classify this".
 *
 * PHP twin: `packages/cli/tests/JsonArgumentTest.php`, case for case — including the `details`
 * assertions, because that payload is compared between the two engines.
 */
let directory = '';

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'summae-json-argument-'));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function rejects(raw: string, option: string, messageFragment: string): void {
  // Caught rather than `toThrow`, because the **error code** is the part that is a contract — the
  // message helps a human, the code is what a caller branches on and what the exit-code table maps.
  try {
    readJsonArgument(raw, option);
    expect.unreachable(`${raw} was accepted for --${option}`);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).errorCode).toBe('E_INPUT_INVALID');
    expect((error as DomainError).message).toContain(messageFragment);
  }
}

describe('readJsonArgument', () => {
  it('reads a JSON object', () => {
    expect(readJsonArgument('{"fiscalYear":2026}', 'params')).toEqual({ fiscalYear: 2026 });
  });

  /**
   * `json_decode('{}', true)` and `json_decode('[]', true)` both yield `[]` on the PHP side while
   * this side keeps them apart, so the emptiest possible input has to be accepted on both or the
   * two engines would disagree about nothing at all.
   */
  it('reads the empty object', () => {
    expect(readJsonArgument('{}', 'params')).toEqual({});
    expect(readJsonArgument('[]', 'params')).toEqual({});
  });

  it.each([['[1,2]'], ['5'], ['"x"'], ['null'], ['true'], ['[{"a":1}]']])(
    'refuses %s, which is not a JSON object',
    (raw) => {
      rejects(raw, 'params', '--params must be a JSON object');
    },
  );

  it('refuses malformed JSON as a caller error rather than an unclassified one', () => {
    rejects('{"a":', 'input', '--input is not valid JSON');
  });

  it('reads a file behind an at sign', () => {
    const path = join(directory, 'payload.json');
    writeFileSync(path, '{"text":"from a file"}');

    expect(readJsonArgument(`@${path}`, 'input')).toEqual({ text: 'from a file' });
  });

  /**
   * The one that made a typo look like a data problem: the operation used to run on `{}` and come
   * back with whatever the empty payload violated first.
   */
  it('refuses a file that is not there', () => {
    rejects(`@${join(directory, 'absent.json')}`, 'input', 'points at a file that cannot be read');
  });

  it('refuses a directory behind an at sign', () => {
    rejects(`@${directory}`, 'input', 'points at a file that cannot be read');
  });

  it('refuses an empty path behind an at sign', () => {
    rejects('@', 'input', 'points at a file that cannot be read');
  });

  it('refuses a file whose content is not an object', () => {
    const path = join(directory, 'list.json');
    writeFileSync(path, '[1,2]');

    rejects(`@${path}`, 'input', '--input must be a JSON object');
  });

  /** The detail field is compared against PHP's byte for byte, so it is asserted rather than assumed. */
  it('echoes the rejected value the way PHP does', () => {
    try {
      readJsonArgument('5', 'params');
      expect.unreachable('a bare number was accepted');
    } catch (error) {
      expect((error as DomainError).details).toEqual({ option: 'params', received: '5' });
    }

    try {
      readJsonArgument('[1,2]', 'params');
      expect.unreachable('a JSON array was accepted');
    } catch (error) {
      expect((error as DomainError).details).toEqual({ option: 'params', received: null });
    }
  });
});
