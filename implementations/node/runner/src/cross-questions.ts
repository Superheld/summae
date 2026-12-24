import {
  canonicalJson,
  Currency,
  DeterministicIdGenerator,
  DomainError,
  FixedClock,
  PROJECTION_PARAMETERS,
  TenantOperations,
  Uuid,
} from '@superheld/summae-core';
import { DatabaseTenantFactory, type SyncDb } from '@superheld/summae-knex';

type Json = Record<string, unknown>;
export type Question = readonly [report: string, params: Json];

/** The books behind a connection, opened the way a process does that did not write them. */
export function openBooks(db: SyncDb, tenantId: string, name: string, currency: string): TenantOperations {
  const clock = FixedClock.at('2026-06-07T12:00:00+02:00');
  return new TenantOperations(
    DatabaseTenantFactory.build(db, clock, new DeterministicIdGenerator(clock), {
      tenantId: Uuid.fromString(tenantId),
      name,
      baseCurrency: Currency.of(currency),
    }),
  );
}

/**
 * What both engines are asked about the same books: every report of the parameter contract, with values
 * that occur in these books. A new report is asked on its own; a new *required* parameter without a
 * value here throws, because a question that is never asked looks the same as an answer that agrees.
 */
export function questionsAbout(books: TenantOperations): Question[] {
  const ask = (report: string, params: Json = {}): Json => books.project(report, params) as Json;
  const list = (value: unknown): Json[] => value as Json[];

  const years = list(ask('fiscalYears').fiscalYears).map((year) => ({ year: year.year, end: year.end }));
  const accounts = list(ask('accounts').accounts).map((account) => account.number);
  const moved = new Set(
    years.flatMap(({ year }) => list(ask('journal', { fiscalYear: year }).entries).flatMap((entry) => list(entry.lines).map((line) => line.account))),
  );
  const values: Readonly<Record<string, readonly unknown[]>> = {
    account: accounts.filter((number) => moved.has(number)).slice(0, 8),
    mapping: list(ask('tenantConfiguration').mappings).map((mapping) => mapping.id),
    quarter: [1, 2, 3, 4],
    runId: list(ask('costingRuns').runs).map((run) => run.runId),
  };

  const actors = [...new Set(list(ask('auditLog').records).map((record) => record.actor))];
  // Its parameters are all optional, and it wants one of them.
  const persons: Question[] = [
    ...list(ask('partners').partners).slice(0, 5).map(({ id, name }): Question => ['personalData', { partnerId: id, text: name }]),
    ...actors.slice(0, 3).map((actor): Question => ['personalData', { actor }]),
  ];

  return Object.entries(PROJECTION_PARAMETERS).flatMap(([report, parameters]) => {
    if (report === 'personalData') return persons;
    const required = Object.keys(parameters).filter((name) => parameters[name]?.required === true);
    const yearName = ['fiscalYear', 'year'].find((name) => name in parameters);
    const own = required.filter((name) => name !== yearName);
    const unknown = own.filter((name) => !(name in values));
    if (own.length > 1 || unknown.length > 0) throw new Error(`cross-questions: no values for ${report}(${own.join(', ')})`);

    const [name] = own;
    const bases: Json[] = name === undefined ? [{}] : (values[name] ?? []).map((value) => ({ [name]: value }));
    return bases.flatMap((base): Question[] => {
      const dated = 'asOf' in parameters ? years.map(({ year, end }) => ({ ...base, ...(yearName ? { [yearName]: year } : {}), asOf: end })) : [];
      const yearly = yearName === undefined ? [] : years.map(({ year }) => ({ ...base, [yearName]: year }));
      const plain = yearName !== undefined && required.includes(yearName) ? [] : [base];
      return [...plain, ...yearly, ...dated].map((params) => [report, params] as const);
    });
  });
}

/** One text per question: the canonical answer, or the refusal, which has to agree as well. */
export function answers(books: TenantOperations, questions: readonly Question[]): string[] {
  return questions.map(([report, params]) => {
    try {
      return canonicalJson(books.project(report, params));
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      return canonicalJson({ error: error.errorCode, details: error.details });
    }
  });
}
