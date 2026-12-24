import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DomainError,
  type DimensionTypeData,
  type DimensionValueData,
  RuleBundle,
  SystemClock,
  TaxCodeRegistry,
  type Tenant,
  Uuid,
  UuidV7IdGenerator,
} from '@superheld/summae-core';
import { DatabaseTenantFactory, SyncDb, installSchema, schemaIsCurrent } from '@superheld/summae-knex';

const CONFIG_FILE = 'summae.json';
const DB_FILE = 'summae.sqlite';

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}
function recordList(v: unknown): Record<string, unknown>[] {
  return Array.isArray(v) ? v.filter(isRecord) : [];
}

/**
 * CLI workspace: `summae.json` (tenant meta + pack data,
 * app layer) + `summae.sqlite` (persistence via @superheld/summae-knex).
 * Each invocation loads the tenant, runs, the database persists.
 * Counterpart to PHP's `Summae\Cli\Workspace`.
 */

/**
 * A workspace file is a contract, not a suggestion: a missing or unusable field is reported rather
 * than replaced by something plausible.
 */
function requireString(config: Record<string, unknown>, field: string): string {
  const value = config[field];
  if (typeof value !== 'string' || value === '') {
    throw new DomainError('E_WORKSPACE_INVALID', `summae.json: "${field}" is missing or not a string`, { field });
  }
  return value;
}

function parseTenantId(raw: string): Uuid {
  try {
    return Uuid.fromString(raw);
  } catch {
    throw new DomainError('E_WORKSPACE_INVALID', 'summae.json: "tenantId" is not a UUID', { field: 'tenantId' });
  }
}

export class Workspace {
  private constructor(private readonly directory: string) {}

  static in(directory: string): Workspace {
    return new Workspace(directory.replace(/\/+$/, ''));
  }

  exists(): boolean {
    return existsSync(this.configPath());
  }

  /** @param ruleData accounts, taxCodes, taxProfile, dimensionTypes/-Values, ruleModules */
  initialize(name: string, currency: string, ruleData: Record<string, unknown>): void {
    if (this.exists()) {
      throw new Error(`Workspace already exists: ${this.configPath()}`);
    }

    // Checked before writing rather than after failing (IMPL-060). `--dir` naming a directory that
    // is not there used to leave as `E_UNEXPECTED: ENOENT`, and on the PHP side as two raw warnings
    // plus a Laravel internal. The directory is a caller argument like any other, so it is refused
    // like one.
    if (!existsSync(this.directory) || !statSync(this.directory).isDirectory()) {
      throw new DomainError(
        'E_INPUT_INVALID',
        `--dir names a directory that does not exist or cannot be written: ${this.directory}`,
        { dir: this.directory },
      );
    }
    const config = { name, baseCurrency: currency, tenantId: Uuid.v7().value, rules: ruleData };
    writeFileSync(this.configPath(), `${JSON.stringify(config, null, 2)}\n`);

    const db = new SyncDb(this.dbPath());
    installSchema(db);
    db.close();
  }

  /**
   * Remove what `initialize` wrote. Used when creating master data fails afterwards: a workspace
   * that exists but could not be filled is worse than none, because `init` refuses to run again.
   */
  discard(): void {
    for (const path of [this.configPath(), this.dbPath()]) {
      if (existsSync(path)) rmSync(path);
    }
  }

  /**
   * The pack this workspace was set up from, null for one set up from a rules file. The version is
   * read out of the stored bundle, which has carried it all along — the workspace itself wrote only
   * the id until 0.19.0.
   */
  pack(): { id: string; version: string | null } | null {
    const rules = this.config().rules;
    const chosen = isRecord(rules) && isRecord(rules.pack) ? rules.pack : {};
    if (typeof chosen.id !== 'string' || !isRecord(rules)) return null;
    const bundled = isRecord(rules.ruleModules) ? new RuleBundle(rules.ruleModules).packIdentity() : null;
    return { id: chosen.id, version: bundled?.version ?? null };
  }

  /**
   * Put the rules of another pack version in place of the current ones. What the tenant brought
   * itself (its fiscal years, its cost centres) stays, and the previous file is kept beside the new
   * one. The returned function puts it back.
   */
  replacePackRules(packRules: Record<string, unknown>): () => void {
    const config = this.config();
    const previous = readFileSync(this.configPath(), 'utf8');
    const version = this.pack()?.version ?? 'unknown';
    writeFileSync(`${this.configPath()}.${version}.bak`, previous);

    const rules = isRecord(config.rules) ? config.rules : {};
    this.write(`${JSON.stringify({ ...config, rules: { ...rules, ...packRules } }, null, 2)}\n`);
    return () => this.write(previous);
  }

  /** Written beside the file and moved over it: a workspace file that is half there opens nothing. */
  private write(content: string): void {
    const next = `${this.configPath()}.new`;
    writeFileSync(next, content);
    renameSync(next, this.configPath());
  }

  private config(): Record<string, unknown> {
    if (!this.exists()) {
      // A caller error with the caller's code, not `E_UNEXPECTED` — which the contract reserves for
      // "summae failed to classify this" and is a bug report (IMPL-060). The message already told
      // the caller exactly what to do; only the classification was wrong.
      throw new DomainError('E_INPUT_INVALID', `No workspace in ${this.directory} — run \`summae init\` first`, {
        dir: this.directory,
      });
    }
    return JSON.parse(readFileSync(this.configPath(), 'utf8')) as Record<string, unknown>;
  }

  tenant(): Tenant {
    return this.open(() => {
      const db = new SyncDb(this.dbPath());
      // Books from an older version lack the tables and columns added since (IMPL-079).
      installSchema(db);
      return db;
    });
  }

  /**
   * Hands the books to `work` on a connection that cannot write, and closes it afterwards. For a
   * process that stays up beside others that do write: every call sees what is in the file by then.
   */
  read<T>(work: (tenant: Tenant) => T): T {
    let db: SyncDb | null = null;
    try {
      const tenant = this.open(() => {
        db = new SyncDb(this.dbPath(), undefined, true);
        if (!schemaIsCurrent(db)) throw outdated();
        return db;
      });
      return work(tenant);
    } catch (error) {
      // Opening writes one thing: that the books are on another pack version than last time.
      throw (error as { code?: unknown }).code === 'SQLITE_READONLY' ? outdated() : error;
    } finally {
      (db as SyncDb | null)?.close();
    }
  }

  /**
   * A copy in `target`, complete in itself. SQLite makes it, so it is right even while somebody posts;
   * copying the file is not. The workspace file comes last: without it a broken copy opens nothing.
   */
  backup(target: string): { backup: string; files: string[] } {
    this.config(); // a workspace that is not there, or not readable, is said to be so first
    const copy = Workspace.in(target);
    if (existsSync(copy.configPath()) || existsSync(copy.dbPath())) {
      throw new DomainError('E_INPUT_INVALID', `backup: there is a workspace in ${target} already`, { to: target });
    }
    mkdirSync(target, { recursive: true });
    const db = new SyncDb(this.dbPath(), undefined, true);
    try {
      db.copyTo(copy.dbPath());
    } finally {
      db.close();
    }
    copyFileSync(this.configPath(), copy.configPath());
    return { backup: target, files: [CONFIG_FILE, DB_FILE] };
  }

  /** The connection is asked for last: a workspace file that is wrong is said to be wrong first. */
  private open(connect: () => SyncDb): Tenant {
    const config = this.config();

    // Every field used to fall back to a default and the tenantId was regenerated when missing,
    // so a damaged-but-parseable config opened the same database under a different identity and
    // reported an empty ledger — indistinguishable from books that were never written.
    const tenantId = requireString(config, 'tenantId');
    const name = requireString(config, 'name');
    const baseCurrency = requireString(config, 'baseCurrency');
    const rules = isRecord(config.rules) ? config.rules : {};
    const ruleModules = isRecord(rules.ruleModules) ? rules.ruleModules : {};

    const dimensionTypes: DimensionTypeData[] = recordList(rules.dimensionTypes).map((t) => ({ code: String(t.code) }));
    const dimensionValues: DimensionValueData[] = recordList(rules.dimensionValues).map((v) => ({
      typeCode: String(v.typeCode),
      code: String(v.code),
    }));
    const bundle = new RuleBundle(ruleModules);
    const clock = new SystemClock();

    // Seed values (name, currency, profile, dimension master data) are written on the first open
    // and ignored afterwards — the workspace file stops being a second source of truth for them
    // (SPEC-015). The pack side is passed on every open, because that is what a pack is.
    const tenant = DatabaseTenantFactory.build(connect(), clock, new UuidV7IdGenerator(clock), {
      tenantId: parseTenantId(tenantId),
      name,
      baseCurrency: bundle.currency(baseCurrency),
      taxProfile: bundle.taxProfile(isRecord(rules.taxProfile) ? rules.taxProfile : {}),
      dimensions: bundle.dimensions(dimensionTypes, dimensionValues),
      taxCodes: TaxCodeRegistry.fromData(recordList(rules.taxCodes)),
      // Everything else a bundle holds is taken from here rather than listed: the parts that were
      // listed until 0.19.0 were the only ones in force (IMPL-064).
      ruleModules,
      // What this workspace declares about who is behind `actor` (SPEC-020). The CLI itself proves
      // nobody's identity, so the field is absent unless somebody writing summae.json puts it
      // there — and absent stays null, which is not the same as "no".
      actorAuthentication: actorAuthentication(config),
    });
    return tenant;
  }

  private configPath(): string {
    return join(this.directory, CONFIG_FILE);
  }
  private dbPath(): string {
    return join(this.directory, DB_FILE);
  }
}

function outdated(): DomainError {
  return new DomainError(
    'E_WORKSPACE_INVALID',
    'These books were last opened by another version — run any summae command on them once, for example `summae report accounts`',
  );
}

/**
 * `actorAuthentication` in summae.json, as `systemDescription` reports it (SPEC-020).
 *
 * ```json
 * "actorAuthentication": { "declared": true, "method": "scrypt password login, signed session cookie" }
 * ```
 *
 * This is the embedding stating a fact about itself, and summae reports it as such — never as its
 * own finding. Absent means nothing was declared, which a reader must not turn into "no": an
 * unanswered question and a denial read differently to an auditor.
 */
function actorAuthentication(config: Record<string, unknown>): { declared: boolean; method: string | null } | null {
  const raw = config.actorAuthentication;
  if (!isRecord(raw) || typeof raw.declared !== 'boolean') return null;
  return { declared: raw.declared, method: typeof raw.method === 'string' ? raw.method : null };
}
