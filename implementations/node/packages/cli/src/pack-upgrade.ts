import { AccountNumber, DomainError, type Tenant, TenantOperations } from '@superheld/summae-core';
import { packToRules } from './pack-library.js';
import { Workspace } from './workspace.js';

interface PackRequest {
  dir: string;
  packLibrary: string;
  to?: string;
}

/** Which pack version the books are on, and which one the library would move them to. */
export function showPack(request: PackRequest): Record<string, unknown> {
  const { workspace, current } = packWorkspace(request.dir);
  const target = versionOf(packToRules(current.id, request.packLibrary, request.to ?? null));
  // Read as given, so asking changes nothing: opening the tenant would record a version it has not.
  return { pack: workspace.pack(), available: target, upgradable: target !== current.version };
}

/**
 * Moves the books to another version of the pack they were set up from.
 *
 * `init` writes the resolved rules into `summae.json`, so a newer CLI does not change what existing
 * books are kept under — on purpose, but until 0.19.0 there was also no way to say yes. This takes
 * the new rules and adds the accounts the chart did not have. **What is in the books stays:** a
 * posting carries the tax code version it was made with, and an account that exists keeps its name
 * and type even where the pack says something else now. Those are reported, because only the person
 * keeping the books knows whether the difference is theirs.
 */
export function upgradePack(request: PackRequest): Record<string, unknown> {
  const { workspace, current } = packWorkspace(request.dir);
  const rules = packToRules(current.id, request.packLibrary, request.to ?? null);
  const to = versionOf(rules);
  const answer = { pack: current.id, from: current.version, to };
  if (to === current.version) return { ...answer, upgraded: false, accountsAdded: [], accountsDiffering: [] };

  const accounts = (Array.isArray(rules.accounts) ? rules.accounts : []) as Record<string, unknown>[];
  const undo = workspace.replacePackRules(rules);
  try {
    // Opening it is what records the change of version in the audit trail.
    const tenant = workspace.tenant();
    const missing = accounts.filter((account) => existing(tenant, account) === null);
    const ops = new TenantOperations(tenant);
    tenant.atomically(() => {
      for (const account of missing) ops.execute('createAccount', account);
    });
    return {
      ...answer,
      upgraded: true,
      accountsAdded: missing.map((account) => account.number),
      accountsDiffering: accounts.flatMap((account) => difference(tenant, account)),
    };
  } catch (error) {
    undo();
    throw error;
  }
}

function packWorkspace(dir: string): { workspace: Workspace; current: { id: string; version: string | null } } {
  const workspace = Workspace.in(dir);
  const current = workspace.pack();
  if (current === null) {
    throw new DomainError('E_INPUT_INVALID', 'pack: this workspace was set up from a rules file, not from a pack', { dir });
  }
  return { workspace, current };
}

function versionOf(rules: Record<string, unknown>): string {
  return (rules.pack as { version: string }).version;
}

function existing(tenant: Tenant, account: Record<string, unknown>): Record<string, unknown> | null {
  const found = tenant.accounts.byNumber(AccountNumber.of(String(account.number)));
  return found === null ? null : (found.toJSON() as unknown as Record<string, unknown>);
}

/** What an account in the books says differently from the pack, as `{ books, pack }` per field. */
function difference(tenant: Tenant, account: Record<string, unknown>): Record<string, unknown>[] {
  const own = existing(tenant, account);
  const fields = ['name', 'type', 'subtype'].filter((field) => (own?.[field] ?? null) !== (account[field] ?? null));
  if (fields.length === 0) return [];
  return [
    {
      number: account.number,
      ...Object.fromEntries(fields.map((field) => [field, { books: own?.[field] ?? null, pack: account[field] ?? null }])),
    },
  ];
}
