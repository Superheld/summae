import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Currency, SystemClock, type Tenant, TenantOperations, UuidV7IdGenerator } from '@superheld/summae-core';
import { DatabaseTenantFactory } from '../src/database-tenant-factory.js';
import { installSchema } from '../src/schema-installer.js';
import { SyncDb } from '../src/sync-db.js';

/**
 * NF-6 where it can actually fail: several operating-system processes, one set of books (IMPL-062).
 *
 * The core's own NF-6 test posts a thousand entries from a single thread and proves that numbers
 * are handed out without gaps. It says nothing about two writers reading the same next number, and
 * nothing at all about the audit trail, whose head has the identical problem — twenty-four parallel
 * CLI calls used to refuse five postings with `E_UNEXPECTED` and leave a trail that reported
 * manipulation for ever after, because an append-only chain cannot be repaired.
 *
 * PHP twin: `ConcurrentWritersTest`.
 */
const run = promisify(execFile);
const writer = fileURLToPath(new URL('./support/concurrent-writer.ts', import.meta.url));

let directory: string;
let file: string;
let tenant: Tenant;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'summae-concurrent-'));
  file = join(directory, 'books.sqlite');
  const db = new SyncDb(file);
  installSchema(db);
  const clock = new SystemClock();
  tenant = DatabaseTenantFactory.build(db, clock, new UuidV7IdGenerator(clock), {
    name: 'Concurrent GmbH',
    baseCurrency: Currency.of('EUR'),
  });
  const ops = new TenantOperations(tenant);
  ops.execute('createFiscalYear', { year: 2026, start: '2026-01-01', end: '2026-12-31' });
  ops.execute('createAccount', { number: '1200', name: 'Bank', type: 'asset' });
  ops.execute('createAccount', { number: '8400', name: 'Revenue', type: 'revenue' });
});

afterEach(() => rmSync(directory, { recursive: true, force: true }));

describe('NF-6 — several processes post into one tenant', () => {
  it('every posting arrives, numbered without gaps, on an unbroken trail', async () => {
    const processes = 6;
    const each = 10;
    await Promise.all(
      Array.from({ length: processes }, (_, i) =>
        run(process.execPath, ['--import', 'tsx', writer, file, tenant.id.value, `P${i}`, String(each)]),
      ),
    );

    const ops = new TenantOperations(tenant);
    const sequence = [...tenant.journal.all()].map((entry) => entry.sequenceNumber);
    expect(sequence).toEqual(Array.from({ length: processes * each }, (_, i) => i + 1));
    expect([...tenant.vouchers.all()]).toHaveLength(processes * each);
    expect(ops.project('auditTrailIntegrity', {})).toMatchObject({ intact: true, breaks: [] });
  }, 60_000);

  it('a writer that cannot get its turn is told so, and has written nothing', () => {
    const impatient = new SyncDb(file, 0);
    const clock = new SystemClock();
    const ops = new TenantOperations(
      DatabaseTenantFactory.build(impatient, clock, new UuidV7IdGenerator(clock), { tenantId: tenant.id }),
    );
    const post = () => ops.execute('createPartner', { name: 'Kunde AG', kind: 'customer' });

    tenant.atomically(() => {
      expect(post).toThrow(expect.objectContaining({ errorCode: 'E_WRITE_CONFLICT' }));
    });
    expect(tenant.partners.all()).toEqual([]);

    // Nothing is stuck: the same call goes through once the other writer is done.
    post();
    expect(tenant.partners.all()).toHaveLength(1);
    impatient.close();
  });

  /** The six configuration blocks share one row; each used to be written back from memory, whole. */
  it('configuration set by one process survives a change made by another', () => {
    const clock = new SystemClock();
    const other = DatabaseTenantFactory.build(new SyncDb(file), clock, new UuidV7IdGenerator(clock), {
      tenantId: tenant.id,
    });

    new TenantOperations(other).execute('defineDimensionType', { code: 'project' });
    new TenantOperations(tenant).execute('defineDimensionType', { code: 'costCenter' });
    new TenantOperations(other).execute('defineDimensionValue', { type: 'project', code: 'P1' });

    const reopened = DatabaseTenantFactory.build(new SyncDb(file), clock, new UuidV7IdGenerator(clock), {
      tenantId: tenant.id,
    });
    expect(reopened.ledger.dimensionRegistry().toData()).toEqual({
      types: [{ code: 'costCenter' }, { code: 'project' }],
      values: [{ typeCode: 'project', code: 'P1' }],
    });
  });
});
