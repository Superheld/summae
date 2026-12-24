import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { API_PROJECTIONS } from '@superheld/summae-core';
import { DatabaseTenantFactory, installSchema, SyncDb, TABLE_PREFIX } from '@superheld/summae-knex';
import { answers, openBooks, questionsAbout } from '../src/cross-questions.js';
import { loadFixtures } from '../src/fixture-loader.js';
import { FixtureRunner } from '../src/fixture-runner.js';
import { CoreSubject } from '../src/subject/core-subject.js';

/** The cross-test is only as good as its questions: a report nobody asks for agrees with everything. */
describe('cross-questions', () => {
  it('asks every report, across the fixtures, and gets answers', () => {
    const asked = new Set<string>();
    const answered = new Set<string>();

    for (const name of ['mapping-import', 'production-cost']) {
      const fixture = loadFixtures().find((candidate) => candidate.name === name);
      if (fixture === undefined) throw new Error(`no fixture ${name}`);
      const db = new SyncDb(join(mkdtempSync(join(tmpdir(), 'summae-questions-')), 'books.sqlite'));
      installSchema(db);
      new FixtureRunner().run(
        fixture,
        new CoreSubject((tenant, baseCurrency, clock, ids, dimensions, taxCodes, taxProfile, mappings) =>
          DatabaseTenantFactory.build(db, clock, ids, { name: tenant, baseCurrency, dimensions, taxCodes, taxProfile, mappings }),
        ),
      );

      const tenantId = String(db.first(db.table(`${TABLE_PREFIX}tenants`).select('id'))?.id);
      const books = openBooks(db, tenantId, 'T', 'EUR');
      const questions = questionsAbout(books);
      const replies = answers(books, questions);
      expect(replies).toHaveLength(questions.length);
      questions.forEach(([report], index) => {
        asked.add(report);
        if (!replies[index]?.startsWith('{"details"')) answered.add(report);
      });
      db.close();
    }

    expect([...asked].sort()).toEqual([...API_PROJECTIONS].sort());
    // Refusals are compared as well, but a report that only ever refuses compares nothing.
    expect(API_PROJECTIONS.filter((report) => !answered.has(report))).toEqual([]);
  });
});
