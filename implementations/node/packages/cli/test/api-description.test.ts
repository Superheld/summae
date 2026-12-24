import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DomainError, OPERATION_PARAMETERS, PROJECTION_PARAMETERS } from '@superheld/summae-core';
import { describeApi, listApi } from '../src/api-description.js';

/**
 * What `summae describe` says is complete, and its examples have been run. PHP twin: ApiDescriptionTest.
 */
const testing = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../../testing');
const read = (file: string) => JSON.parse(readFileSync(resolve(testing, file), 'utf8'));
const document = read('testsuite/schema/api-descriptions.json');
const names = [...Object.keys(OPERATION_PARAMETERS), ...Object.keys(PROJECTION_PARAMETERS)];

describe('the descriptions of operations and reports', () => {
  it('lists every operation and every report, and nothing else', () => {
    const { operations, projections } = listApi();
    expect(operations.map(({ name }) => name).sort()).toEqual(Object.keys(OPERATION_PARAMETERS).sort());
    expect(projections.map(({ name }) => name).sort()).toEqual(Object.keys(PROJECTION_PARAMETERS).sort());
    expect([...operations, ...projections].filter(({ summary }) => summary === '')).toEqual([]);
  });

  it('describes every field', () => {
    const silent = names.flatMap((name) =>
      describeApi(name)
        .fields.filter(({ description }) => description === '')
        .map((field) => `${name}.${field.name}`),
    );
    expect(silent, 'add a text to testing/testsuite/schema/api-descriptions.json').toEqual([]);
  });

  it('describes no field that does not exist', () => {
    const existing = new Set<string>();
    for (const name of names) {
      const fields = describeApi(name).fields.map((field) => field.name);
      const own = Object.keys({ ...document.operations, ...document.projections }[name].fields ?? {});
      expect(own.filter((field) => !fields.includes(field)), name).toEqual([]);
      for (const field of fields) {
        const parts = field.split('.');
        parts.forEach((_, index) => existing.add(parts.slice(index).join('.')));
      }
    }
    expect([...Object.keys(document.fields), ...document.required].filter((path) => !existing.has(path))).toEqual([]);
  });

  it('gives examples the walkthrough runs', () => {
    const { steps } = read('scenarios/walkthrough/every-call.json') as {
      steps: Array<{ op?: string; report?: string; input?: unknown; params?: unknown }>;
    };
    for (const name of names) {
      const step = steps.find(({ op, report }) => (op ?? report) === name);
      expect(describeApi(name).example, name).toEqual(step?.input ?? step?.params);
    }
  });

  it('knows which fields are required, at every depth', () => {
    const required = describeApi('postVoucher')
      .fields.filter((field) => field.required)
      .map((field) => field.name);
    expect(required).toContain('voucher');
    expect(required).toContain('voucher.voucherDate');
    expect(required).toContain('lines[].account');
    expect(required).not.toContain('taxCode');
  });

  it('refuses a name that does not exist', () => {
    expect(() => describeApi('toString')).toThrow(DomainError);
  });
});
