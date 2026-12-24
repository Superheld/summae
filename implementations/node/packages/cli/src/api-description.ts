import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError, OPERATION_PARAMETERS, PROJECTION_PARAMETERS, type ParameterSpec } from '@superheld/summae-core';

interface Entry {
  summary: string;
  fields?: Record<string, string>;
  example: Record<string, unknown>;
}
interface Descriptions {
  fields: Record<string, string>;
  /** Fields below the top level without which the call is refused. */
  required: string[];
  operations: Record<string, Entry>;
  projections: Record<string, Entry>;
}

export interface DescribedField {
  name: string;
  type: string;
  required: boolean;
  description: string;
}
export interface Description {
  name: string;
  kind: 'operation' | 'projection';
  summary: string;
  fields: DescribedField[];
  example: Record<string, unknown>;
}

const here = dirname(fileURLToPath(import.meta.url));
// Beside the compiled code in the published package, in the test suite of a checkout: like the packs.
const shipped = join(here, 'api-descriptions.json');
const source = existsSync(shipped)
  ? shipped
  : resolve(here, '../../../../../testing/testsuite/schema/api-descriptions.json');

let loaded: Descriptions | null = null;
function descriptions(): Descriptions {
  loaded ??= JSON.parse(readFileSync(source, 'utf8')) as Descriptions;
  return loaded;
}

/** Every operation and every report with one sentence each. */
export function listApi(): Record<'operations' | 'projections', Array<{ name: string; summary: string }>> {
  const { operations, projections } = descriptions();
  const names = (entries: Record<string, Entry>) =>
    Object.entries(entries).map(([name, { summary }]) => ({ name, summary }));
  return { operations: names(operations), projections: names(projections) };
}

/**
 * One operation or report: its fields and an example. Names, types and `required` come from the table
 * the dispatcher checks the input against, the texts from `api-descriptions.json`.
 */
export function describeApi(name: string): Description {
  const { fields: shared, required, operations, projections } = descriptions();
  const isOperation = Object.hasOwn(OPERATION_PARAMETERS, name);
  if (!isOperation && !Object.hasOwn(PROJECTION_PARAMETERS, name)) {
    throw new DomainError('E_INPUT_INVALID', `describe: there is no operation or report "${name}" — see summae list`, {
      name,
    });
  }

  const entry = (isOperation ? operations : projections)[name];
  const declared = (isOperation ? OPERATION_PARAMETERS : PROJECTION_PARAMETERS)[name] ?? {};
  return {
    name,
    kind: isOperation ? 'operation' : 'projection',
    summary: entry?.summary ?? '',
    fields: describeFields(declared, entry?.fields ?? {}, shared, new Set(required)),
    example: entry?.example ?? {},
  };
}

function describeFields(
  specs: Readonly<Record<string, ParameterSpec>>,
  own: Record<string, string>,
  shared: Record<string, string>,
  requiredBelow: ReadonlySet<string>,
  prefix = '',
): DescribedField[] {
  return Object.entries(specs).flatMap(([key, spec]) => {
    const name = prefix + key;
    const nested = spec.fields ?? spec.element?.fields;
    return [
      {
        name,
        type: spec.element === undefined ? spec.type : `${spec.element.type}[]`,
        required: spec.required === true || endings(name).some((path) => path.includes('.') && requiredBelow.has(path)),
        description: own[name] ?? shared[endings(name).find((path) => Object.hasOwn(shared, path)) ?? ''] ?? '',
      },
      ...(nested === undefined
        ? []
        : describeFields(nested, own, shared, requiredBelow, `${name}${spec.element === undefined ? '' : '[]'}.`)),
    ];
  });
}

/** The path and its shorter endings: what is said about `lines[].side` also holds for `steps[].lines[].side`. */
function endings(path: string): string[] {
  const parts = path.split('.');
  return parts.map((_, index) => parts.slice(index).join('.'));
}
