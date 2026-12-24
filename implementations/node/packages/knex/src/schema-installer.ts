import type { Knex } from 'knex';
import type { SyncDb } from './sync-db.js';

/** Like PHP's `SchemaInstaller::PREFIX`. */
export const TABLE_PREFIX = 'summae_';

/**
 * The `summae_*` tables — exactly the layout of the PHP reference
 * (`packages/laravel/src/Schema/SchemaInstaller.php`), so that both languages can work on the same
 * data set. Journal append-only; balances are projections — the database never computes, it holds
 * JSON documents on the aggregate.
 *
 * **The documents are `text`, never a native JSON column, and that is a format decision (IMPL-048).**
 * `t.json()` reads like the more precise type and on two of the three supported engines it is: on
 * SQLite and Postgres it is textual and hands back the bytes it was given. MySQL's `JSON` is
 * **binary** — it reorders object keys and strips insignificant whitespace on the way in — so a
 * document written there comes back canonicalised by the database rather than by us. Since format
 * 0.10 the cross-test compares the stored documents byte for byte between the two engines, and the
 * audit chain hashes the re-canonicalised record rather than the stored bytes; the first would then
 * be comparing MySQL's rewrite, and the second would hide it. A column that stores exactly what it
 * was handed is the only one that keeps "one database, several engines, one truth" true.
 */
const TABLES: ReadonlyArray<{ name: string; define: (t: Knex.TableBuilder) => void }> = [
  {
    name: 'accounts',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.string('number', 64);
      t.string('name');
      t.string('type', 16);
      t.string('subtype', 32).nullable();
      t.string('status', 16).defaultTo('active');
      // F-CORE-045: the window in which the account may be POSTED to. Both nullable, both unbounded
      // by default — every account that existed before the window did keeps behaving exactly as it
      // did.
      t.date('valid_from').nullable();
      t.date('valid_to').nullable();
      t.unique(['tenant_id', 'number']);
    },
  },
  {
    name: 'fiscal_years',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.integer('year');
      t.date('start');
      t.date('end');
      t.string('status', 16).defaultTo('open');
      t.text('periods');
      t.unique(['tenant_id', 'year']);
    },
  },
  {
    name: 'vouchers',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.text('payload');
    },
  },
  {
    name: 'journal_entries',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.integer('fiscal_year');
      t.integer('sequence_number');
      t.integer('period');
      t.string('status', 16);
      t.date('entry_date');
      t.date('voucher_date').nullable();
      t.string('recorded_at', 40);
      t.uuid('voucher_id');
      t.text('text');
      t.text('lines');
      t.uuid('reverses').nullable();
      t.uuid('reversed_by').nullable();
      // 'original' on a reversal whose tax belongs to the period of the entry it reverses.
      t.string('tax_period', 16).nullable();
      t.unique(['tenant_id', 'fiscal_year', 'sequence_number']);
    },
  },
  {
    name: 'open_items',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.string('kind', 16);
      t.uuid('origin_entry_id').index();
      t.integer('origin_line_index');
      t.string('amount', 32);
      t.string('currency', 3);
      t.uuid('voucher_id');
      t.date('opened_at');
      t.uuid('partner_id').nullable();
      t.text('settlements');
    },
  },
  {
    name: 'partners',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.text('payload');
    },
  },
  {
    name: 'assets',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.text('payload');
      t.text('state');
    },
  },
  {
    // The costing runs (F-KLR-001/004). Period, version and status are columns rather than payload
    // fields because they are what a run is *found* by — the next version of a period, and the
    // released runs an evaluation may read.
    name: 'costing_runs',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.integer('fiscal_year');
      t.integer('period');
      t.integer('version');
      t.string('status', 16);
      t.text('payload');
      t.unique(['tenant_id', 'fiscal_year', 'period', 'version']);
    },
  },
  {
    // Inventory valuations (F-CORE-050). Same shape and the same reasoning as costing_runs: period
    // and version are columns because they are what a valuation is FOUND by. No `status` — a
    // valuation has no draft state; repeating one is the next version, and its posting is the
    // difference.
    name: 'inventory_valuations',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.integer('fiscal_year');
      t.integer('period');
      t.integer('version');
      t.text('payload');
      t.unique(['tenant_id', 'fiscal_year', 'period', 'version']);
    },
  },
  {
    // Valuations of receivables (F-CORE-059), found by the day they were made for.
    name: 'receivables_valuations',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.date('valuation_date');
      t.integer('version');
      t.text('payload');
      t.unique(['tenant_id', 'valuation_date', 'version']);
    },
  },
  {
    // Provisions (F-CORE-051). Account and status are columns rather than payload fields because
    // they are what a provision is FOUND by — the open ones on a balance-sheet date, and the
    // account they sit on. Everything else, movements included, travels in the payload.
    name: 'provisions',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.string('account', 32);
      t.string('status', 16);
      t.text('payload');
    },
  },
  {
    // Prepaid and deferred items (F-CORE-053). Kind and status are columns because they are what a
    // deferral is FOUND by; the plan and, crucially, the instalments already released travel in the
    // payload.
    name: 'deferrals',
    define: (t) => {
      t.uuid('id').primary();
      t.uuid('tenant_id').index();
      t.string('kind', 32);
      t.string('status', 16);
      t.text('payload');
    },
  },
  {
    /**
     * The tenant itself (SPEC-015) — the one table that is not made of bookkeeping records.
     *
     * `tenant_id` is a column on every other table and used to point at nothing: a tenant existed
     * only in whatever the embedding remembered, so a wrong id opened an empty ledger that was
     * indistinguishable from a new one. It also carries the configuration — tax profile, dimension
     * master data, allocation scheme, imported mappings — which five operations changed and no
     * store kept.
     *
     * Name and currency are columns because they are what a tenant is *listed* by; the
     * configuration is a JSON document because it is only ever read whole.
     */
    name: 'tenants',
    define: (t) => {
      t.uuid('id').primary();
      t.string('name');
      t.string('base_currency', 3);
      t.string('pack_id').nullable();
      t.string('pack_version').nullable();
      t.text('config');
    },
  },
  {
    name: 'audit_log',
    define: (t) => {
      t.bigIncrements('seq');
      t.uuid('id').unique();
      t.uuid('tenant_id').index();
      t.text('payload');
    },
  },
];

/**
 * Installs what is missing, **per table** (SPEC-014).
 *
 * It used to create all of them unconditionally, exactly once, at workspace initialisation, and
 * nothing upgraded an existing database — so the first change that added a table (the costing runs)
 * had no path into a workspace that already existed except recreating it. Running this again now
 * creates only what is absent.
 *
 * What that covers and what it does not is worth stating plainly, because the honest limit is the
 * reason this shape was chosen over a migration runner: it covers **additive** changes — a new
 * table, and since 2026-08-28 a new **nullable column** on a table that already exists
 * (`ADDED_COLUMNS`) — and nothing else. A column that changes its type or a table that has to be
 * rewritten still needs a real migration, which neither language has. Until one exists, a change of
 * that kind means recreating the workspace, and saying so out loud is better than a runner that
 * only looks like one.
 *
 * The column half used to read "by hand", and the first change that needed it showed why that was
 * not good enough: an existing workspace kept the old table and failed on the next insert with an
 * unknown column, which is a loud failure but one nobody could fix from inside summae.
 */
const ADDED_COLUMNS: ReadonlyArray<{
  table: string;
  column: string;
  define: (t: Knex.TableBuilder) => void;
}> = [
  // F-CORE-045, the validity window. Twin of PHP's `SchemaInstaller::ensureColumn` calls.
  { table: 'accounts', column: 'valid_from', define: (t) => void t.date('valid_from').nullable() },
  { table: 'accounts', column: 'valid_to', define: (t) => void t.date('valid_to').nullable() },
  { table: 'journal_entries', column: 'tax_period', define: (t) => void t.string('tax_period', 16).nullable() },
];

export function installSchema(db: SyncDb): void {
  // Looked at first, so that opening books that are up to date takes no lock and queues behind nobody.
  // Installed in one piece, so that no other process meets a schema that is half there.
  if (!schemaIsCurrent(db)) db.transaction(() => installMissing(db));
}

/** Does this database have every table and column this version works with? */
export function schemaIsCurrent(db: SyncDb): boolean {
  return (
    TABLES.every((table) => db.hasTable(`${TABLE_PREFIX}${table.name}`)) &&
    ADDED_COLUMNS.every(({ table, column }) => db.hasColumn(`${TABLE_PREFIX}${table}`, column))
  );
}

function installMissing(db: SyncDb): void {
  for (const table of TABLES) {
    const name = `${TABLE_PREFIX}${table.name}`;
    if (db.hasTable(name)) continue;
    db.schema((schema) => schema.createTable(name, table.define));
  }

  for (const added of ADDED_COLUMNS) {
    const name = `${TABLE_PREFIX}${added.table}`;
    if (!db.hasTable(name) || db.hasColumn(name, added.column)) continue;
    db.schema((schema) => schema.alterTable(name, added.define));
  }
}

/**
 * Remove the whole set again — the twin of PHP's `SchemaInstaller::drop`, which this side simply
 * did not have (IMPL-036).
 *
 * **Idempotent on purpose.** A second run must not fail on tables that are already gone: teardown
 * runs in failure paths too, and a drop that throws there replaces the real error with its own.
 * Reverse creation order, so a future foreign key does not have to be discovered by a crash.
 *
 * It is a **test and teardown** tool, not a migration: everything the tables hold is the books, and
 * nothing in summae calls this on its own.
 */
export function dropSchema(db: SyncDb): void {
  for (const table of [...TABLES].reverse()) {
    const name = `${TABLE_PREFIX}${table.name}`;
    if (!db.hasTable(name)) continue;
    db.schema((schema) => schema.dropTable(name));
  }
}
