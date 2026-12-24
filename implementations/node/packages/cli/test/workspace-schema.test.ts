import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SyncDb, schemaIsCurrent } from '@superheld/summae-knex';
import { Workspace } from '../src/workspace.js';

/**
 * Books made by an older version of the CLI gain what has been added since (IMPL-079). PHP twin:
 * WorkspaceSchemaTest.
 */
it('brings the database of an older version up to date when it is opened', () => {
  const dir = mkdtempSync(join(tmpdir(), 'summae-schema-'));
  Workspace.in(dir).initialize('Old Ltd', 'EUR', {});
  const db = new SyncDb(join(dir, 'summae.sqlite'));
  db.schema((schema) =>
    schema.raw('ALTER TABLE summae_journal_entries DROP COLUMN tax_period').dropTable('summae_provisions'),
  );
  expect(schemaIsCurrent(db)).toBe(false);

  Workspace.in(dir).tenant();

  expect(schemaIsCurrent(db)).toBe(true);
  db.close();
});
