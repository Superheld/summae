import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { canonicalJson } from '@superheld/summae-core';
import { DatabaseTenantFactory, SyncDb, TABLE_PREFIX, installSchema } from '@superheld/summae-knex';
import { loadFixtures } from '../src/fixture-loader.js';
import { FixtureRunner } from '../src/fixture-runner.js';
import { answers, openBooks, questionsAbout } from '../src/cross-questions.js';
import { CoreSubject } from '../src/subject/core-subject.js';

/**
 * Cross-test, write side Node→PHP (SF-15, reverse direction): runs every fixture
 * with setup.tenant against a SQLite FILE (Knex adapter) and stores the
 * canonical journalExport as oracle. The PHP side (`cross-read.php`) opens
 * the same file and must come out byte-identical.
 *
 * It also asks these books every report there is and stores questions and answers (IMPL-081): what
 * `journalExport` does not carry was compared by nothing.
 */

const dirArg = process.argv.slice(2).find((a) => a.startsWith('--dir='));
const dir = dirArg ? dirArg.slice('--dir='.length) : join(process.cwd(), '../../.cross-dbs');
mkdirSync(dir, { recursive: true });

let written = 0;
let skipped = 0;

for (const fixture of loadFixtures()) {
  if (fixture.setup.tenant === undefined || typeof fixture.setup.tenant !== 'object') {
    skipped++;
    continue;
  }

  const dbPath = join(dir, `${fixture.name}.node.sqlite`);
  rmSync(dbPath, { force: true });

  const subject = new CoreSubject((name, baseCurrency, clock, ids, dimensions, taxCodes, taxProfile, mappings) => {
    const db = new SyncDb(dbPath);
    installSchema(db);
    return DatabaseTenantFactory.build(db, clock, ids, { name, baseCurrency, dimensions, taxCodes, taxProfile, mappings });
  });

  new FixtureRunner().run(fixture, subject);

  // Write oracle raw (full journalExport); the read side normalizes at comparison.
  writeFileSync(
    join(dir, `${fixture.name}.node.expected.json`),
    canonicalJson(subject.project('journalExport', { format: 'gobd-z3' })),
  );

  const db = new SyncDb(dbPath);
  try {
    const tenantId = db.first(db.table(`${TABLE_PREFIX}tenants`).select('id'))?.id;
    if (typeof tenantId === 'string') {
      const setup = fixture.setup.tenant as Record<string, unknown>;
      const tenant = {
        id: tenantId,
        name: typeof setup.name === 'string' ? setup.name : 'Tenant',
        currency: typeof setup.baseCurrency === 'string' ? setup.baseCurrency : 'EUR',
      };
      const books = openBooks(db, tenant.id, tenant.name, tenant.currency);
      const questions = questionsAbout(books);
      writeFileSync(join(dir, `${fixture.name}.questions.json`), JSON.stringify({ tenant, questions }));
      writeFileSync(join(dir, `${fixture.name}.node.answers.json`), JSON.stringify(answers(books, questions)));
    }
  } finally {
    db.close();
  }
  written++;
}

console.log(`Cross-write (Node): ${written} fixtures written, ${skipped} skipped (no setup.tenant) → ${dir}`);
