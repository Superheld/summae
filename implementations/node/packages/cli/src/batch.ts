import { DomainError, type TenantOperations } from '@superheld/summae-core';

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * Several operations in one go: `{ "steps": [ { "op": "postVoucher", "input": {…}, "as": "invoice" }, … ] }`.
 * The caller puts it into one transaction, so either all of it is booked or nothing.
 *
 * A string `$invoice.entry.id` in a later input stands for that part of the answer to the step called
 * `invoice`. PHP twin: `Batch.php`.
 */
export function runBatch(operations: TenantOperations, input: Json): { count: number; results: unknown[] } {
  if (!Array.isArray(input.steps) || Object.keys(input).length !== 1) {
    throw new DomainError('E_INPUT_INVALID', 'batch requires an object with "steps", a list, and nothing else', { field: 'steps' });
  }

  const answers = new Map<string, unknown>();
  const results = input.steps.map((step: unknown, index) => {
    const known = isRecord(step) && Object.keys(step).every((key) => ['op', 'input', 'as'].includes(key));
    if (!known || typeof step.op !== 'string' || !isRecord(step.input ?? {}) || typeof (step.as ?? '') !== 'string') {
      throw new DomainError('E_INPUT_INVALID', `step ${index + 1}: a step is { "op", "input", "as" } with a name, an object and a name`, {
        step: index + 1,
      });
    }

    try {
      const result = operations.execute(step.op, resolved(step.input ?? {}, answers) as Json);
      if (typeof step.as === 'string') answers.set(step.as, result);
      return result;
    } catch (error) {
      const message = `step ${index + 1} (${step.op}): ${error instanceof Error ? error.message : String(error)}`;
      if (!(error instanceof DomainError)) throw new Error(message, { cause: error });
      throw new DomainError(error.errorCode, message, { ...error.details, step: index + 1 });
    }
  });

  return { count: results.length, results };
}

function resolved(value: unknown, answers: ReadonlyMap<string, unknown>): unknown {
  if (Array.isArray(value)) return value.map((item) => resolved(item, answers));
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolved(item, answers)]));

  const [, name = '', path = ''] = (typeof value === 'string' ? /^\$([A-Za-z]\w*)\.(\S+)$/.exec(value) : null) ?? [];
  if (!answers.has(name)) return value; // an ordinary text that begins with a dollar sign

  let found: unknown = answers.get(name);
  for (const key of path.replace(/\[(\d+)\]/g, '.$1').split('.')) {
    found = found !== null && typeof found === 'object' && Object.hasOwn(found, key) ? (found as Json)[key] : undefined;
  }
  if (found === undefined || found === null) {
    throw new DomainError('E_INPUT_INVALID', `the answer of "${name}" has no "${path}"`, { reference: String(value) });
  }
  return found;
}
