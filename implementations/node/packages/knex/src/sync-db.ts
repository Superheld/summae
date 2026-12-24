import Database from 'better-sqlite3';
import { DomainError } from '@superheld/summae-core';
import knexFactory from 'knex';
import type { Knex } from 'knex';

type Row = Record<string, unknown>;

/**
 * Synchronous bridge: **Knex builds the SQL** (dialect-correct, later pg-portable),
 * **better-sqlite3 runs it synchronously**. Needed because the core ports are
 * synchronous (`append(): void`, `byId(): … | null`) — Knex' Promise API would
 * break the contract. Knex runs here only as a builder (`.toSQL()`), without its own
 * connection; the connection is better-sqlite3 alone.
 */
export class SyncDb {
  private readonly db: Database.Database;
  /** Pure query/schema builder (no connection). */
  readonly knex: Knex;
  private depth = 0;

  /**
   * @param busyTimeoutMs how long a writer waits for another one to finish before it gives up with
   *   `E_WRITE_CONFLICT`. An operation takes milliseconds, so the default is a queue, not a hope.
   * @param readonly opens an existing file in a way that SQLite itself refuses every write.
   */
  constructor(filename = ':memory:', busyTimeoutMs = 5000, readonly = false) {
    this.db = new Database(filename, { timeout: busyTimeoutMs, readonly });
    this.db.pragma('foreign_keys = ON');
    this.knex = knexFactory({ client: 'better-sqlite3', useNullAsDefault: true });
  }

  /** Table as a Knex QueryBuilder (only for building, execution via run/all/first). */
  table(name: string): Knex.QueryBuilder {
    return this.knex(name);
  }

  /**
   * Does the table exist already?
   *
   * The one place that knows the store is SQLite — Knex' own `hasTable` is a Promise and the ports
   * here are synchronous, which is the whole reason this class exists. It is what makes the schema
   * install idempotent (SPEC-014): a workspace created before a table existed gains it on open
   * instead of having to be recreated.
   */
  hasTable(name: string): boolean {
    const row = this.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
      .get(name);
    return row !== undefined;
  }

  /**
   * Does the table already have this column?
   *
   * Same reason as `hasTable`: Knex' own is a Promise. It is what makes an ADDITIVE column change
   * reach a workspace that already exists — before it, `installSchema` only ever created missing
   * tables, so an upgraded library met an old table and failed on the next insert.
   */
  hasColumn(table: string, column: string): boolean {
    const rows = this.db.prepare(`PRAGMA table_info(${JSON.stringify(table)})`).all() as Array<{
      name?: unknown;
    }>;
    return rows.some((row) => row.name === column);
  }

  /** Run DDL (schema can produce several statements) synchronously. */
  schema(build: (s: Knex.SchemaBuilder) => Knex.SchemaBuilder): void {
    for (const stmt of build(this.knex.schema).toSQL()) {
      this.db.prepare(stmt.sql).run(...normalize(stmt.bindings));
    }
  }

  /**
   * Runs `work` in a transaction: all of its statements, or none (IMPL-049).
   *
   * `IMMEDIATE` is the load-bearing word. SQLite's default transaction takes the write lock at the
   * first *write*, which is too late here: an operation first reads the next sequence number and
   * the head of the audit trail and then builds on both, so two of them could read the same answer
   * before either had written. Taking the lock up front makes the second one wait its turn.
   *
   * Nested calls become savepoints, so an inner failure costs the inner work only.
   */
  transaction<T>(work: () => T): T {
    const savepoint = `summae_${this.depth}`;
    if (this.depth === 0) this.begin();
    else this.db.exec(`SAVEPOINT ${savepoint}`);
    this.depth += 1;

    try {
      const result = work();
      this.db.exec(this.depth === 1 ? 'COMMIT' : `RELEASE ${savepoint}`);
      return result;
    } catch (error) {
      // SQLite ends the transaction itself on some errors (a full disk, for one); a second
      // ROLLBACK would then throw and bury the error that matters.
      if (this.db.inTransaction) {
        this.db.exec(this.depth === 1 ? 'ROLLBACK' : `ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
      }
      throw error;
    } finally {
      this.depth -= 1;
    }
  }

  private begin(): void {
    try {
      this.db.exec('BEGIN IMMEDIATE');
    } catch (error) {
      if (String((error as { code?: unknown }).code).startsWith('SQLITE_BUSY')) {
        throw new DomainError(
          'E_WRITE_CONFLICT',
          'Another writer holds these books — nothing was written, the operation may be repeated',
        );
      }
      throw error;
    }
  }

  /** Write statement (insert/update/delete). */
  run(builder: Knex.QueryBuilder): void {
    const native = builder.toSQL().toNative();
    this.db.prepare(native.sql).run(...normalize(native.bindings));
  }

  /** All matches as raw rows. */
  all(builder: Knex.QueryBuilder): Row[] {
    const native = builder.toSQL().toNative();
    return this.db.prepare(native.sql).all(...normalize(native.bindings)) as Row[];
  }

  /** First match or null. */
  first(builder: Knex.QueryBuilder): Row | null {
    return this.all(builder.limit(1))[0] ?? null;
  }

  /** Writes a consistent copy of the whole database to a file that does not exist yet. */
  copyTo(filename: string): void {
    this.db.prepare('VACUUM INTO ?').run(filename);
  }

  close(): void {
    this.db.close();
    void this.knex.destroy();
  }
}

/** better-sqlite3 does not accept undefined/boolean as a binding. */
function normalize(bindings: readonly unknown[]): unknown[] {
  return bindings.map((b) => {
    if (b === undefined || b === null) return null;
    if (typeof b === 'boolean') return b ? 1 : 0;
    return b;
  });
}
