import { existsSync, rmSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  Currency,
  DimensionRegistry,
  DomainError,
  type DimensionRuleData,
  type DimensionTypeData,
  type DimensionValueData,
  MappingRegistry,
  SystemClock,
  TaxCodeRegistry,
  TaxProfile,
  type Tenant,
  Uuid,
  UuidV7IdGenerator,
} from '@superheld/summae-core';
import { DatabaseTenantFactory, SyncDb, installSchema } from '@superheld/summae-knex';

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

  tenant(): Tenant {
    if (!this.exists()) {
      // A caller error with the caller's code, not `E_UNEXPECTED` — which the contract reserves for
      // "summae failed to classify this" and is a bug report (IMPL-060). The message already told
      // the caller exactly what to do; only the classification was wrong.
      throw new DomainError('E_INPUT_INVALID', `No workspace in ${this.directory} — run \`summae init\` first`, {
        dir: this.directory,
      });
    }
    const config = JSON.parse(readFileSync(this.configPath(), 'utf8')) as Record<string, unknown>;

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
    const dimensionRules: DimensionRuleData[] = recordList(ruleModules.dimensionRules).map((r) => {
      const range = isRecord(r.accountRange) ? r.accountRange : {};
      return { accountRange: { from: String(range.from), to: String(range.to) }, requiredDimension: String(r.requiredDimension) };
    });

    const clock = new SystemClock();

    // Seed values (name, currency, profile, dimension master data) are written on the first open
    // and ignored afterwards — the workspace file stops being a second source of truth for them
    // (SPEC-015). The pack side is passed on every open, because that is what a pack is.
    const tenant = DatabaseTenantFactory.build(new SyncDb(this.dbPath()), clock, new UuidV7IdGenerator(clock), {
      tenantId: parseTenantId(tenantId),
      name,
      baseCurrency: Currency.of(baseCurrency),
      taxProfile: TaxProfile.fromData(isRecord(rules.taxProfile) ? rules.taxProfile : {}),
      dimensions: DimensionRegistry.fromData(dimensionTypes, dimensionValues, dimensionRules),
      taxCodes: TaxCodeRegistry.fromData(recordList(rules.taxCodes)),
      mappings: MappingRegistry.fromRuleModules(Array.isArray(ruleModules.mappings) ? ruleModules.mappings : []),
      // What this workspace declares about who is behind `actor` (SPEC-020). The CLI itself proves
      // nobody's identity, so the field is absent unless somebody writing summae.json puts it
      // there — and absent stays null, which is not the same as "no".
      actorAuthentication: actorAuthentication(config),
    });
    tenant.assetService.setRuleModule(ruleModules);
    tenant.costing.setRuleModule(ruleModules);
    tenant.resultAppropriation.setRuleModule(ruleModules);
    tenant.legalForms.setRuleModule(ruleModules);
    tenant.inventory.setRuleModule(ruleModules);
    tenant.provisionService.setRuleModule(ruleModules);
    tenant.deferralService.setRuleModule(ruleModules);
    tenant.inputTaxAdjustment.setRuleModule(ruleModules);
    return tenant;
  }

  private configPath(): string {
    return join(this.directory, CONFIG_FILE);
  }
  private dbPath(): string {
    return join(this.directory, DB_FILE);
  }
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
