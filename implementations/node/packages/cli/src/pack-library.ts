import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import {
  DomainError,
  type PackManifest,
  type PackModule,
  compareStrings,
  findManifest,
  resolvePack,
  ruleModulesFromResolved,
} from '@superheld/summae-core';

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Where the shipped packs are, unless `--pack-library` says otherwise.
 *
 * In the published package they sit beside the compiled code — the build puts them there. From the
 * source tree they are at the repository root, which is where they are authored. Until 0.18.0 only
 * the second path existed, five levels up and therefore outside the installed package: `init
 * --pack` worked for everybody who had a checkout and for nobody else (IMPL-063).
 */
const shipped = join(here, 'pack-library');
export const defaultPackLibraryDir = existsSync(shipped) ? shipped : resolve(here, '../../../../../pack-library');

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function readJsonRecursive(dir: string): unknown[] {
  if (!existsSync(dir)) return [];
  const out: unknown[] = [];
  const walk = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && entry.name.endsWith('.json')) out.push(JSON.parse(readFileSync(path, 'utf8')));
    }
  };
  walk(dir);
  return out;
}

/** Load pack library, classified by content (manifest=has `modules[]`, module=has `kind`). */
export function loadPackLibrary(dir: string): { modules: PackModule[]; manifests: PackManifest[] } {
  const modules: PackModule[] = [];
  const manifests: PackManifest[] = [];
  for (const json of readJsonRecursive(dir)) {
    if (!isRecord(json)) continue;
    if (Array.isArray(json.modules)) manifests.push(json as unknown as PackManifest);
    else if (typeof json.kind === 'string') modules.push(json as unknown as PackModule);
  }
  return { modules, manifests };
}

/**
 * Resolve pack `<id>` from the library → CLI `rules` structure that `Workspace`/`init`
 * consume (ruleModules bundle + accounts + taxCodes + taxProfile). This way the CLI selects
 * a shipped pack instead of maintaining rules inline in `summae.json`.
 */
export function packToRules(packId: string, libDir: string, version: string | null = null): Record<string, unknown> {
  const lib = loadPackLibrary(libDir);
  // Selection is the core's rule (highest version wins when none is pinned), so `summae init
  // --pack de` picks the same manifest the conformance runner would.
  let manifest;
  try {
    manifest = findManifest(lib.manifests, packId, version);
  } catch {
    const versions = lib.manifests.filter((m) => m.id === packId).map((m) => m.version);
    const available = [...new Set(versions.length > 0 ? versions : lib.manifests.map((m) => m.id))].sort(compareStrings);
    const wanted = versions.length > 0 ? `${packId}@${version ?? ''}` : packId;
    throw new DomainError('E_INPUT_INVALID', `Pack "${wanted}" not found in the library (${libDir})`, {
      pack: wanted,
      available,
    });
  }
  const rm = ruleModulesFromResolved(resolvePack(manifest, lib.modules));
  const coa = Array.isArray(rm.chartsOfAccounts) && isRecord(rm.chartsOfAccounts[0]) ? rm.chartsOfAccounts[0] : {};
  const profile = Array.isArray(rm.profiles) && isRecord(rm.profiles[0]) ? rm.profiles[0] : {};
  return {
    pack: { id: manifest.id, version: manifest.version },
    ruleModules: rm,
    accounts: Array.isArray(coa.accounts) ? coa.accounts : [],
    taxCodes: rm.taxCodes,
    taxProfile: isRecord(profile.defaults) ? profile.defaults : {},
  };
}
