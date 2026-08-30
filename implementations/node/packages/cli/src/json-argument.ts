import { readFileSync } from 'node:fs';
import { DomainError, rejectedValue } from '@superheld/summae-core';

/**
 * Reading `--params` / `--input` — the CLI's one door for caller-supplied JSON (IMPL-057).
 *
 * Every branch below used to end in a plausible default instead of a complaint. A JSON array, a
 * number, a string or `null` all fell through the object test and became `{}`, so
 * `report trialBalance --params '[1,2]'` answered `{"rows":[]}` with **exit 0** — a report for
 * input the CLI never read, which is the worst of the three possible outcomes because it looks like
 * an answer. A missing `@file` threw ENOENT and left as `E_UNEXPECTED`, which the contract reserves
 * for "summae failed to classify this" and is a bug report, not a mistyped path.
 *
 * All of it is `E_INPUT_INVALID` now, with the same message shape and the same exit code as PHP's
 * `JsonArgument` — the twin of this function, right down to accepting `{}` and refusing `[1,2]`.
 */
export function readJsonArgument(raw: string, option: string): Record<string, unknown> {
  let text = raw;

  if (raw.startsWith('@')) {
    const path = raw.slice(1);
    try {
      text = readFileSync(path, 'utf8');
    } catch {
      throw new DomainError('E_INPUT_INVALID', `--${option} points at a file that cannot be read: ${path}`, {
        option,
        path,
      });
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new DomainError('E_INPUT_INVALID', `--${option} is not valid JSON: ${(error as Error).message}`, {
      option,
    });
  }

  // An EMPTY array counts as the empty object, and only an empty one. `json_decode('{}', true)`
  // and `json_decode('[]', true)` both yield `[]` on the PHP side, so refusing it here would make
  // the two engines disagree about the emptiest possible input — the same harmonisation, and the
  // same sentence, as `Parameters::matchesType`'s `object` branch. A NON-empty array is a real
  // list and is refused on both sides.
  if (parsed === null || typeof parsed !== 'object' || (Array.isArray(parsed) && parsed.length > 0)) {
    throw new DomainError('E_INPUT_INVALID', `--${option} must be a JSON object`, {
      option,
      // `rejectedValue`, not `typeof`: a detail that differs by language is a detail that breaks
      // equivalence, and this one is compared byte for byte against PHP's twin.
      received: rejectedValue(parsed),
    });
  }

  // Normalised to a real object, so a caller that reads keys off the result cannot tell an empty
  // `[]` from an empty `{}` — which is the whole point of accepting it.
  return Array.isArray(parsed) ? {} : (parsed as Record<string, unknown>);
}
