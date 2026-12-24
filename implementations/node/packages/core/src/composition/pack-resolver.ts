import { createHash } from 'node:crypto';
import { DomainError } from '../domain-error.js';
import { mechanismFor } from '../policies/expansion/tax/tax-mechanisms.js';
import { TaxProfile } from '../policies/expansion/tax/tax-profile.js';
import { canonicalJson } from '../substrate/canonical-json.js';
import { ACCOUNT_SUBTYPES, isAccountSubtype } from '../substrate/types.js';
import { compareStrings } from '../substrate/string-order.js';

/**
 * Pack resolver (`resolvePack`) — pure, side-effect-free resolution of a
 * manifest against a module store into a `ResolvedPack`. Design:
 * `_bauflow-pack-gate01/design/module-manifest-resolver.md` (§ 3 resolver semantics,
 * § 4 ResolvedPack == TenantFactory's ruleModules bundle).
 *
 * Guiding principle: no new engine capability. The resolver invents nothing; it selects,
 * checks and folds existing module data into exactly the structure that `TenantFactory`
 * today consumes hand-fed. Fails **loudly** (exactly one `E_PACK_*`/`E_POLICY_*`)
 * instead of silently computing wrong.
 *
 * Error classes (§ 3.2): `E_PACK_UNRESOLVED_REF` = a reference points to nothing;
 * `E_PACK_INCOHERENT` = references exist, but the bundle is contradictory;
 * `E_POLICY_INVALID` = policy value/copy wrong. Reference existence (step 2/3) takes
 * precedence over coherence/integrity (4/5).
 */

const MODULE_KINDS = ['accounts', 'tax', 'mapping', 'depreciation', 'policy', 'assetAccounts', 'productionCost', 'constraint', 'resultAppropriation', 'legalForms', 'inventory', 'provisions', 'deferrals', 'inputTaxAdjustment', 'receivables'] as const;
/** The kinds that add up. Of every other a pack has at most one, or the later would silently win (I7). */
const ADDING_KINDS: readonly string[] = ['accounts', 'tax', 'mapping', 'constraint'];
const ASSET_ACCOUNT_KEYS = [
  'acquisitionCounterAccount',
  'depreciationExpenseAccount',
  'gwgExpenseAccount',
  'disposalProceedsAccount',
  'disposalLossAccount',
] as const;
/** One entry, because the core has one way of rounding. A mode nobody implements is refused, not ignored. */
const ROUNDING_MODES = ['halfUpAwayFromZero'];
const TAX_GRANULARITIES = ['perVoucher', 'perLine'];

export interface ModuleRef {
  kind: string;
  id: string;
  version?: string;
}

export interface PackModule {
  formatVersion?: string;
  id: string;
  kind: string;
  version: string;
  name?: string;
  contributes?: string[];
  dependsOn?: ModuleRef[];
  data: Record<string, unknown>;
}

export interface PackManifest {
  formatVersion?: string;
  id: string;
  name?: string;
  version: string;
  modules: ModuleRef[];
  overrides?: { op: string; ref: ModuleRef; with?: ModuleRef }[];
  taxCodes?: string[];
  defaults?: Record<string, unknown>;
  packPolicy: Record<string, unknown>;
}

export interface ResolvedPack {
  id: string;
  version: string;
  chartOfAccounts: { accounts: Record<string, unknown>[] };
  taxCodes: Record<string, unknown>[];
  mappings: Record<string, unknown>[];
  assetAccounts: Record<string, unknown> | null;
  depreciation: Record<string, unknown> | null;
  productionCost: Record<string, unknown> | null;
  inventory: Record<string, unknown> | null;
  /** Absent, not null, in a bundle without one: the digest of packs that never had it stays what it was. */
  receivables?: Record<string, unknown>;
  provisions: Record<string, unknown> | null;
  deferrals: Record<string, unknown> | null;
  inputTaxAdjustment: Record<string, unknown> | null;
  resultAppropriation: Record<string, unknown> | null;
  legalForms: Record<string, unknown> | null;
  dimensionRules: Record<string, unknown>[];
  accountCombinationRules: Record<string, unknown>[];
  accountUsageRules: Record<string, unknown>[];
  packPolicy: Record<string, unknown>;
  profile: Record<string, unknown>;
  contentDigest: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}
function recordList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}
function refKey(kind: string, id: string): string {
  return `${kind}|${id}`;
}
/**
 * Order two published versions, newest last.
 *
 * **Segment by segment, numerically where both segments are numbers**, and by code point
 * otherwise. This used to be a plain code-point compare over the whole string, and that was correct
 * for every version that has ever shipped and wrong for the next one: `2026.10` sorts BELOW
 * `2026.9` by code point, because `'1' < '9'`. A request without a version means *current*, so the
 * tenth release of a pack would silently have resolved the ninth — the pack would look published
 * and nobody would be running it. The German pack reached `2026.9` on 2026-08-28, which is how
 * close this was.
 *
 * Nothing that exists resolves differently: with single-digit segments the two orders agree, which
 * is why the change is safe to make in one step rather than behind a flag. A segment that is not a
 * number (`1.0-beta`) still compares by code point, so a pack that versions itself some other way
 * keeps the behaviour it had.
 */
function byVersion(a: string, b: string): number {
  const left = a.split('.');
  const right = b.split('.');
  const count = Math.max(left.length, right.length);

  for (let i = 0; i < count; i++) {
    const l = left[i] ?? '';
    const r = right[i] ?? '';
    if (l === r) continue;
    // A missing segment is lower than a present one: 2026.1 precedes 2026.1.1.
    if (l === '' || r === '') return l === '' ? -1 : 1;
    if (/^[0-9]+$/.test(l) && /^[0-9]+$/.test(r)) {
      const dl = Number(l);
      const dr = Number(r);
      return dl < dr ? -1 : dl > dr ? 1 : 0;
    }
    return compareStrings(l, r);
  }
  return 0;
}

/**
 * Pick a manifest out of a store by id, optionally pinned to a version.
 *
 * A published `(id, version)` names one bundle for good, so a library may hold several versions
 * of the same pack side by side and an old pin keeps resolving what it always resolved. A request
 * without a version means "current", and current is the **highest** version, compared segment by
 * segment and numerically where both segments are numbers (`byVersion`) — the
 * same rule module references already follow. Picking the first match instead would make the
 * answer depend on directory iteration order, which is not the same on two machines.
 */
export function findManifest(manifests: PackManifest[], id: string | null, version?: string | null): PackManifest {
  const candidates = manifests.filter((m) => m.id === id && (version === null || version === undefined || m.version === version));
  if (candidates.length === 0) {
    throw new DomainError('E_PACK_UNRESOLVED_REF', `Manifest not found: ${id ?? ''}${version === null || version === undefined ? '' : `@${version}`}`);
  }
  const sorted = [...candidates].sort((a, b) => byVersion(a.version, b.version));
  return sorted[sorted.length - 1]!;
}

/**
 * Fingerprint of everything a resolution produced.
 *
 * `version` is written by hand and can therefore lag behind, or stay put while the modules
 * underneath it move — which is exactly how one version number came to name several different
 * bundles. This one is derived, so nobody can forget to change it: two resolutions carrying the
 * same digest are the same pack, and the same version with two digests is a broken promise
 * somebody can now see. The version is part of the input, so a pure relabel changes it too.
 */
function contentDigest(resolvedPack: Omit<ResolvedPack, 'contentDigest'>): string {
  return createHash('sha256').update(canonicalJson(resolvedPack)).digest('hex');
}

/**
 * Resolves a manifest against a module store. Throws `DomainError` with the
 * matching `E_PACK_*`/`E_POLICY_*` code; otherwise returns a fully sound
 * `ResolvedPack`.
 */
export function resolvePack(manifest: PackManifest, moduleSource: PackModule[]): ResolvedPack {
  // 1. Effective module list: apply overrides (remove/replace) in array order.
  // The types describe a well-formed pack; what arrives is whatever stood in somebody's file.
  const effective: ModuleRef[] = (Array.isArray(manifest.modules) ? manifest.modules : []).map((m) => ({ ...m }));
  for (const ov of manifest.overrides ?? []) {
    const target: Partial<ModuleRef> = isRecord(ov.ref) ? ov.ref : {};
    const idx = effective.findIndex((m) => m.kind === target.kind && m.id === target.id);
    if (idx < 0) {
      // Override targets nothing (also: a second remove/replace on the same ref).
      throw new DomainError('E_PACK_INCOHERENT', `Override does not match: ${refKey(target.kind ?? '', target.id ?? '')}`);
    }
    if (ov.op === 'remove') {
      effective.splice(idx, 1);
    } else if (ov.op === 'replace') {
      if (!ov.with) throw new DomainError('E_PACK_INCOHERENT', 'replace override without "with"');
      effective[idx] = { ...ov.with };
    } else {
      throw new DomainError('E_PACK_INCOHERENT', `Unknown override operation: ${ov.op}`);
    }
  }

  // 2. Resolve module references against the store (version missing → highest, see byVersion).
  const resolved: PackModule[] = [];
  for (const ref of effective) {
    const candidates = moduleSource.filter(
      (m) => m.kind === ref.kind && m.id === ref.id && (ref.version === undefined || m.version === ref.version),
    );
    if (candidates.length === 0) {
      throw new DomainError('E_PACK_UNRESOLVED_REF', `Module not found: ${refKey(ref.kind, ref.id)}`);
    }
    candidates.sort((a, b) => byVersion(a.version, b.version));
    const chosen = candidates[candidates.length - 1]!;
    resolved.push(isRecord(chosen.data) ? chosen : { ...chosen, data: {} });
  }

  // unknown kind → INCOHERENT
  for (const m of resolved) {
    if (!MODULE_KINDS.includes(m.kind as (typeof MODULE_KINDS)[number])) {
      throw new DomainError('E_PACK_INCOHERENT', `Unknown module kind: ${m.kind}`);
    }
  }

  // 3. Dependency DAG: missing dependsOn reference → UNRESOLVED_REF (before cycle check).
  const present = new Set(resolved.map((m) => refKey(m.kind, m.id)));
  for (const m of resolved) {
    for (const dep of m.dependsOn ?? []) {
      if (!present.has(refKey(dep.kind, dep.id))) {
        throw new DomainError(
          'E_PACK_UNRESOLVED_REF',
          `dependsOn points to an unlisted module: ${refKey(dep.kind, dep.id)}`,
        );
      }
    }
  }
  const sorted = topoSort(resolved, present);
  const single = sorted.map((m) => m.kind).filter((kind) => !ADDING_KINDS.includes(kind));
  const twice = single.find((kind, index) => single.indexOf(kind) !== index);
  if (twice !== undefined) {
    throw new DomainError('E_PACK_INCOHERENT', `More than one ${twice} module (I7)`, { kind: twice });
  }

  // 4. Fold (topological). Colliding contributions → INCOHERENT (no silent overwrite).
  const accounts: Record<string, unknown>[] = [];
  const accountNumbers = new Set<string>();
  // number -> type, for the offsetting invariant (I11).
  const accountTypes = new Map<string, string>();
  const taxCodes: Record<string, unknown>[] = [];
  const taxCodeCodes = new Set<string>();
  const mappings: Record<string, unknown>[] = [];
  const mappingIds = new Set<string>();
  let assetAccounts: Record<string, unknown> | null = null;
  let depreciation: Record<string, unknown> | null = null;
  let productionCost: Record<string, unknown> | null = null;
  let inventory: Record<string, unknown> | null = null;
  let receivables: Record<string, unknown> | null = null;
  let provisions: Record<string, unknown> | null = null;
  let deferrals: Record<string, unknown> | null = null;
  let inputTaxAdjustment: Record<string, unknown> | null = null;
  let resultAppropriation: Record<string, unknown> | null = null;
  let legalForms: Record<string, unknown> | null = null;
  const dimensionRules: Record<string, unknown>[] = [];
  const accountCombinationRules: Record<string, unknown>[] = [];
  const accountUsageRules: Record<string, unknown>[] = [];
  let packPolicyModule: Record<string, unknown> | null = null;

  for (const m of sorted) {
    switch (m.kind) {
      case 'accounts':
        for (const account of recordList(m.data.accounts)) {
          const number = asString(account.number) ?? '';
          if (accountNumbers.has(number)) {
            throw new DomainError('E_PACK_INCOHERENT', `Duplicate account number: ${number}`);
          }
          accountNumbers.add(number);
          accountTypes.set(number, asString(account.type) ?? '');
          const subtype = asString(account.subtype);
          if (subtype !== null && !isAccountSubtype(subtype)) {
            // Closed repertoire (substrate/types.ts): a misspelled subtype used to resolve into a
            // chart where the engine read nothing from it. E_PACK_INCOHERENT because that is what
            // it is — the modules resolve, the bundle asks for something that does not exist — and
            // here rather than at the first posting, like every other coherence check.
            throw new DomainError(
              'E_PACK_INCOHERENT',
              `Unknown account subtype "${subtype}" on account ${number}`,
              { account: number, subtype, known: [...ACCOUNT_SUBTYPES] },
            );
          }
          accounts.push(account);
        }
        break;
      case 'tax':
        for (const taxCode of recordList(m.data.taxCodes)) {
          const code = asString(taxCode.code) ?? '';
          if (taxCodeCodes.has(code)) {
            throw new DomainError('E_PACK_INCOHERENT', `Duplicate taxCode.code: ${code}`);
          }
          taxCodeCodes.add(code);
          taxCodes.push(taxCode);
        }
        break;
      case 'mapping': {
        const mapping = isRecord(m.data.mapping) ? m.data.mapping : null;
        if (mapping === null) break;
        const id = asString(mapping.id) ?? '';
        if (mappingIds.has(id)) {
          throw new DomainError('E_PACK_INCOHERENT', `Duplicate mapping.id: ${id}`);
        }
        mappingIds.add(id);
        mappings.push(mapping);
        break;
      }
      case 'assetAccounts':
        assetAccounts = m.data;
        break;
      case 'productionCost':
        productionCost = m.data;
        break;
      case 'inventory':
        inventory = m.data;
        break;
      case 'receivables':
        receivables = m.data;
        break;
      case 'provisions':
        provisions = m.data;
        break;
      case 'deferrals':
        deferrals = m.data;
        break;
      case 'inputTaxAdjustment':
        inputTaxAdjustment = m.data;
        break;
      case 'resultAppropriation':
        resultAppropriation = m.data;
        break;
      case 'legalForms':
        legalForms = m.data;
        break;
      case 'constraint':
        // Constraints add up rather than replace: two modules may each contribute rules, and a later
        // one silently winning would make the pack order significant.
        for (const rule of Array.isArray(m.data.dimensionRules) ? m.data.dimensionRules : []) {
          if (isRecord(rule)) dimensionRules.push(rule);
        }
        for (const rule of Array.isArray(m.data.accountCombinationRules) ? m.data.accountCombinationRules : []) {
          if (isRecord(rule)) accountCombinationRules.push(rule);
        }
        for (const rule of Array.isArray(m.data.accountUsageRules) ? m.data.accountUsageRules : []) {
          if (isRecord(rule)) accountUsageRules.push(rule);
        }
        break;
      case 'depreciation':
        depreciation = m.data;
        break;
      case 'policy':
        packPolicyModule = isRecord(m.data.packPolicy) ? m.data.packPolicy : {};
        break;
    }
  }

  // 5. Referential integrity.
  // I1: taxAccount (+ inputTaxAccount on reverse_charge) exists in the chart of accounts.
  for (const taxCode of taxCodes) {
    for (const version of recordList(taxCode.versions)) {
      const taxAccount = asString(version.taxAccount);
      if (taxAccount !== null && !accountNumbers.has(taxAccount)) {
        throw new DomainError('E_PACK_UNRESOLVED_REF', `taxAccount without account: ${taxAccount} (I1)`);
      }
      if (mechanismFor(asString(version.mechanism) ?? 'standard').requiresInputTaxAccount) {
        const inputTaxAccount = asString(version.inputTaxAccount);
        if (inputTaxAccount !== null && !accountNumbers.has(inputTaxAccount)) {
          throw new DomainError('E_PACK_UNRESOLVED_REF', `inputTaxAccount without account: ${inputTaxAccount} (I1)`);
        }
      }
    }
  }
  // I3: all five assetAccounts.*Account (+ perClass) exist.
  if (assetAccounts !== null) {
    const def = isRecord(assetAccounts.default) ? assetAccounts.default : {};
    for (const key of ASSET_ACCOUNT_KEYS) {
      const number = asString(def[key]);
      if (number === null || !accountNumbers.has(number)) {
        throw new DomainError('E_PACK_UNRESOLVED_REF', `assetAccounts.${key} without account (I3)`);
      }
    }
    const perClass = isRecord(assetAccounts.perClass) ? assetAccounts.perClass : {};
    for (const cls of Object.values(perClass)) {
      if (!isRecord(cls)) continue;
      for (const value of Object.values(cls)) {
        const number = asString(value);
        if (number !== null && !accountNumbers.has(number)) {
          throw new DomainError('E_PACK_UNRESOLVED_REF', `assetAccounts.perClass without account: ${number} (I3)`);
        }
      }
    }
  }
  // I8: the appropriation module names accounts that exist — the allocation account and every
  // target it offers. A target pointing at nothing would fail at posting time, deep inside an
  // operation, instead of when the pack is composed.
  if (resultAppropriation !== null) {
    const allocation = asString(resultAppropriation.allocationAccount);
    if (allocation === null || !accountNumbers.has(allocation)) {
      throw new DomainError('E_PACK_UNRESOLVED_REF', 'resultAppropriation.allocationAccount without account (I8)');
    }
    const targets = isRecord(resultAppropriation.targets) ? resultAppropriation.targets : {};
    if (Object.keys(targets).length === 0) {
      throw new DomainError('E_PACK_INCOHERENT', 'resultAppropriation without a single target (I8)');
    }
    for (const [name, target] of Object.entries(targets)) {
      const number = isRecord(target) ? asString(target.account) : null;
      if (number === null || !accountNumbers.has(number)) {
        throw new DomainError('E_PACK_UNRESOLVED_REF', `resultAppropriation.targets.${name} without account (I8)`);
      }
    }
  }
  // I9: the legal-form catalogue is usable — at least one form, and every form that requires a
  // resolution says by when. A form declared without its deadline would report "a resolution is due"
  // and no date, which is worse than saying nothing: an application cannot tell a missing rule from
  // a form that genuinely has none.
  if (legalForms !== null) {
    const forms = isRecord(legalForms.forms) ? legalForms.forms : {};
    if (Object.keys(forms).length === 0) {
      throw new DomainError('E_PACK_INCOHERENT', 'legalForms without a single form (I9)');
    }
    for (const [name, form] of Object.entries(forms)) {
      const resolution = isRecord(form) && isRecord(form.resolution) ? form.resolution : null;
      if (resolution === null || typeof resolution.required !== 'boolean') {
        throw new DomainError('E_PACK_INCOHERENT', `legalForms.forms.${name} without resolution.required (I9)`);
      }
      if (resolution.required && typeof resolution.deadlineMonths !== 'number') {
        throw new DomainError('E_PACK_INCOHERENT', `legalForms.forms.${name} requires a resolution but names no deadline (I9)`);
      }
    }
  }
  // I10: every tenant fact an `appliesWhen` names is one this bundle can actually produce.
  // Without this a mistyped legal form leaves the rule permanently DORMANT — the pack looks like it
  // forbids something and forbids nothing, which is the same silent failure the closed subtype
  // repertoire and the closed mechanism repertoire were built against. The legal forms are the
  // pack's own catalogue, so they can only be checked here, where the constraint modules and the
  // legalForms module are in the same hand.
  const declaredForms = legalForms !== null && isRecord(legalForms.forms) ? Object.keys(legalForms.forms) : [];
  for (const rule of [...accountCombinationRules, ...accountUsageRules]) {
    const conditions = isRecord(rule.appliesWhen) ? rule.appliesWhen : {};
    for (const form of Array.isArray(conditions.legalForm) ? conditions.legalForm : []) {
      if (!declaredForms.includes(form as string)) {
        throw new DomainError(
          'E_PACK_INCOHERENT',
          `appliesWhen.legalForm names ${String(form)}, which this pack does not declare (I10)`,
          { legalForm: form, declared: declaredForms },
        );
      }
    }
    for (const method of Array.isArray(conditions.taxationMethod) ? conditions.taxationMethod : []) {
      if (!(TaxProfile.METHODS as readonly string[]).includes(method as string)) {
        throw new DomainError(
          'E_PACK_INCOHERENT',
          `appliesWhen.taxationMethod names ${String(method)}, which is not a taxation method (I10)`,
          { taxationMethod: method, known: [...TaxProfile.METHODS] },
        );
      }
    }
  }
  // I12: the four accounts of the `receivables` module exist and are what their names say, and the two
  // allowances are kept apart, because each is compared with what its own account carries.
  if (receivables !== null) {
    const allowances = [asString(receivables.specificAllowanceAccount), asString(receivables.generalAllowanceAccount)];
    const wanted = [
      ['specificAllowanceAccount', ['asset']],
      ['generalAllowanceAccount', ['asset']],
      ['expenseAccount', ['expense']],
      ['incomeAccount', ['revenue', 'expense']],
    ] as const;
    for (const [key, types] of wanted) {
      const number = asString(receivables[key]);
      if (number === null || !accountNumbers.has(number)) {
        throw new DomainError('E_PACK_UNRESOLVED_REF', `receivables.${key} without account (I12)`);
      }
      if (!(types as readonly string[]).includes(accountTypes.get(number) ?? '')) {
        throw new DomainError('E_PACK_INCOHERENT', `receivables.${key}: account ${number} must be of type ${types.join(' or ')} (I12)`);
      }
    }
    if (allowances[0] === allowances[1]) {
      throw new DomainError('E_PACK_INCOHERENT', 'receivables: the two allowances need an account each (I12)');
    }
  }
  // I2: every mapping selector hits >= 1 account; fires only on a fully empty selector.
  for (const mapping of mappings) {
    checkMappingSelectors(mapping, accountNumbers);
    // I11: no balance-sheet position may draw from both sides (offsetting prohibition).
    checkBalanceSheetSides(mapping, accountNumbers, accountTypes);
  }
  // I4: every taxCode referenced by the manifest is provided by a tax module.
  for (const code of manifest.taxCodes ?? []) {
    if (typeof code === 'string' && !taxCodeCodes.has(code)) {
      throw new DomainError('E_PACK_UNRESOLVED_REF', `Manifest taxCode without tax module: ${code} (I4)`);
    }
  }

  // 6. packPolicy: manifest copy == resolved policy module + value ranges.
  const manifestPolicy = isRecord(manifest.packPolicy) ? manifest.packPolicy : {};
  const effectivePolicy = packPolicyModule ?? manifestPolicy;
  validatePolicyValues(effectivePolicy);
  if (packPolicyModule !== null && !samePolicy(manifestPolicy, packPolicyModule)) {
    throw new DomainError('E_POLICY_INVALID', 'Manifest packPolicy deviates from the policy module');
  }

  const synthCoaId = `${manifest.id}-coa`;
  const profile: Record<string, unknown> = {
    id: manifest.id,
    name: manifest.name ?? manifest.id,
    version: manifest.version,
    chartOfAccounts: synthCoaId,
    taxCodes: manifest.taxCodes ?? taxCodes.map((t) => asString(t.code) ?? ''),
    mappings: mappings.map((m) => asString(m.id) ?? ''),
    defaults: manifest.defaults ?? {},
  };

  const resolvedPack = {
    id: manifest.id,
    version: manifest.version,
    chartOfAccounts: { accounts },
    taxCodes,
    mappings,
    assetAccounts,
    depreciation,
    productionCost,
    inventory,
    ...(receivables === null ? {} : { receivables }),
    provisions,
    deferrals,
    inputTaxAdjustment,
    resultAppropriation,
    legalForms,
    dimensionRules,
    accountCombinationRules,
    accountUsageRules,
    packPolicy: effectivePolicy,
    profile,
  };

  return { ...resolvedPack, contentDigest: contentDigest(resolvedPack) };
}

/** Converts a ResolvedPack into the `ruleModules` bundle that `TenantFactory` consumes. */
export function ruleModulesFromResolved(pack: ResolvedPack): Record<string, unknown> {
  // assetAccounts: resolver I3 validates the `default` form ({default:{accounts}}); the AssetService
  // reads the accounts flat → unpack to the flat form here (pack-path parity with the inline path).
  const aa = isRecord(pack.assetAccounts) ? pack.assetAccounts : null;
  const assetAccounts = aa !== null && isRecord(aa.default) ? aa.default : (aa ?? {});
  // depreciation data (gwgThresholds, usefulLife) the AssetService reads top-level → spread.
  const depreciation = isRecord(pack.depreciation) ? pack.depreciation : {};
  return {
    // The identity travels with the bundle so a tenant can say which pack it runs on
    // (systemDescription / F-IO-007). Everything else here is rules; this is provenance.
    pack: { id: pack.id, version: pack.version, contentDigest: pack.contentDigest },
    profiles: [pack.profile],
    chartsOfAccounts: [{ id: asString(pack.profile.chartOfAccounts) ?? '', accounts: pack.chartOfAccounts.accounts }],
    taxCodes: pack.taxCodes,
    mappings: pack.mappings,
    assetAccounts,
    ...depreciation,
    // Not spread like depreciation: the CostingService reads it under its own key, because
    // "treatments" is a word another module could plausibly want too.
    productionCost: isRecord(pack.productionCost) ? pack.productionCost : null,
    // Which accounts hold stock and where each one's change is booked. A pack that stays silent
    // simply does not support `valuateInventory`, which is the right answer for a jurisdiction-free
    // one and for a service business alike.
    inventory: isRecord(pack.inventory) ? pack.inventory : null,
    // How an allowance on receivables is booked. Without it `valuateReceivables` says so.
    receivables: isRecord(pack.receivables) ? pack.receivables : null,
    // Which accounts hold provisions, what each books its expense and its release to, and whether
    // long-dated ones must be discounted. A pack that stays silent does not support
    // `recognizeProvision` — which is the right answer for a jurisdiction-free one.
    provisions: isRecord(pack.provisions) ? pack.provisions : null,
    // Which account holds a prepaid expense and which a deferred income. A pack that stays silent
    // does not support `recognizeDeferral`, which is the right answer for one that does not
    // distinguish the two.
    deferrals: isRecord(pack.deferrals) ? pack.deferrals : null,
    // The correction periods, thresholds, accounts and reporting key for the input-tax adjustment. A
    // pack that stays silent has no such rule, and `adjustInputTax` says so rather than inventing an
    // observation period.
    inputTaxAdjustment: isRecord(pack.inputTaxAdjustment) ? pack.inputTaxAdjustment : null,
    // The appropriation plug: which account the resolution books against, and which targets the
    // jurisdiction offers. A pack that stays silent simply does not support the operation.
    resultAppropriation: isRecord(pack.resultAppropriation) ? pack.resultAppropriation : null,
    // Which legal forms this jurisdiction knows, and what each obliges. A pack that stays silent
    // has no catalogue, which is a legitimate answer for a jurisdiction-free one.
    legalForms: isRecord(pack.legalForms) ? pack.legalForms : null,
    // The first constraint plug: which accounts may not be posted without which dimension.
    dimensionRules: Array.isArray(pack.dimensionRules) ? pack.dimensionRules : [],
    accountCombinationRules: Array.isArray(pack.accountCombinationRules) ? pack.accountCombinationRules : [],
    accountUsageRules: Array.isArray(pack.accountUsageRules) ? pack.accountUsageRules : [],
    packPolicy: pack.packPolicy,
  };
}

/** Kahn-style topological sort; stable tie-break per (kind|id) codepoint. Cycle → INCOHERENT. */
function topoSort(modules: PackModule[], present: Set<string>): PackModule[] {
  const out: PackModule[] = [];
  const done = new Set<string>();
  const remaining = [...modules];
  while (remaining.length > 0) {
    const ready = remaining.filter((m) =>
      (m.dependsOn ?? [])
        .filter((dep) => present.has(refKey(dep.kind, dep.id)))
        .every((dep) => done.has(refKey(dep.kind, dep.id))),
    );
    if (ready.length === 0) {
      throw new DomainError('E_PACK_INCOHERENT', 'Dependency cycle');
    }
    ready.sort((a, b) => compareStrings(refKey(a.kind, a.id), refKey(b.kind, b.id)));
    const next = ready[0]!;
    out.push(next);
    done.add(refKey(next.kind, next.id));
    remaining.splice(remaining.indexOf(next), 1);
  }
  return out;
}

function selectorText(selector: Record<string, unknown>): string {
  if (Array.isArray(selector.numbers)) {
    return `numbers ${selector.numbers.filter((n) => typeof n === 'string').join(', ')}`;
  }
  return `range ${asString(selector.from) ?? '?'}–${asString(selector.to) ?? '?'}`;
}

function checkMappingSelectors(mapping: Record<string, unknown>, accountNumbers: Set<string>): void {
  const numbers = [...accountNumbers];
  const mappingId = asString(mapping.id) ?? '?';
  const visit = (position: Record<string, unknown>): void => {
    for (const selector of recordList(position.accounts)) {
      let hits = 0;
      if (Array.isArray(selector.numbers)) {
        hits = selector.numbers.filter((n) => typeof n === 'string' && accountNumbers.has(n)).length;
      } else {
        const from = asString(selector.from);
        const to = asString(selector.to);
        if (from !== null && to !== null) {
          hits = numbers.filter((n) => compareStrings(n, from) >= 0 && compareStrings(n, to) <= 0).length;
        }
      }
      if (hits === 0) {
        // Naming all three is the difference between a five-minute fix and bisecting the pack:
        // the message used to say only that "a" selector somewhere hit nothing, in a bundle that
        // can hold hundreds of them across several mappings.
        const positionKey = asString(position.key) ?? '?';
        throw new DomainError(
          'E_PACK_UNRESOLVED_REF',
          `Mapping "${mappingId}", position "${positionKey}": ${selectorText(selector)} hits no account (I2). ` +
            'Every selector must match at least one account of the chart the pack ships.',
          { mapping: mappingId, position: positionKey, selector: selectorText(selector) },
        );
      }
    }
    for (const child of recordList(position.children)) {
      visit(child);
    }
  };
  for (const position of recordList(mapping.positions)) {
    visit(position);
  }
}

/**
 * The account numbers a selector actually hits, in chart order.
 */
function selectedNumbers(selector: Record<string, unknown>, numbers: string[]): string[] {
  if (Array.isArray(selector.numbers)) {
    return selector.numbers.filter((n): n is string => typeof n === 'string');
  }
  const from = asString(selector.from);
  const to = asString(selector.to);
  if (from === null || to === null) return [];
  return numbers.filter((n) => compareStrings(n, from) >= 0 && compareStrings(n, to) <= 0);
}

/**
 * I11 — a balance-sheet position may not draw from both sides of the balance sheet.
 *
 * **The rule everybody knows and nothing checked.** Offsetting assets against liabilities is
 * forbidden, and until now the pack author was simply trusted: a position could pull a receivable
 * range and a payable range and produce one netted figure, and every gate stayed green because the
 * statement still balanced. That is the same shape as the defects the constraint policy kind was
 * built for, one layer out — a rule so obvious that nobody wrote it down.
 *
 * **It is checked on the ACCOUNT TYPE, not on the balance.** A bank account that is overdrawn is
 * still an asset account and belongs on the assets side; a position holding it is not offsetting
 * anything. What is forbidden is a position that *selects* accounts of both kinds, because then no
 * reader can tell what the figure is made of.
 *
 * Only `balance-sheet` mappings. An income statement has no sides, and a cash-basis mapping is a
 * list of categories rather than a two-sided statement.
 */
function checkBalanceSheetSides(
  mapping: Record<string, unknown>,
  accountNumbers: Set<string>,
  accountTypes: Map<string, string>,
): void {
  if (asString(mapping.kind) !== 'balance-sheet') return;

  const numbers = [...accountNumbers];
  const mappingId = asString(mapping.id) ?? '?';

  const visit = (position: Record<string, unknown>, inherited: string | null): void => {
    const side = asString(position.side) ?? inherited;

    for (const selector of recordList(position.accounts)) {
      if (side === null) continue;

      for (const number of selectedNumbers(selector, numbers)) {
        const type = accountTypes.get(number) ?? '';
        const belongs = side === 'assets' ? type === 'asset' : type === 'liability' || type === 'equity';

        if (!belongs) {
          const positionKey = asString(position.key) ?? '?';
          throw new DomainError(
            'E_PACK_INCOHERENT',
            `Mapping "${mappingId}", position "${positionKey}" is on the ${side} side and selects account ` +
              `${number}, which is of type "${type}" (I11). A balance-sheet position that draws from both ` +
              'sides reports one netted figure and offsets what may not be offset.',
            { mapping: mappingId, position: positionKey, account: number, type, side },
          );
        }
      }
    }

    for (const child of recordList(position.children)) {
      visit(child, side);
    }
  };

  for (const position of recordList(mapping.positions)) {
    visit(position, null);
  }
}

function validatePolicyValues(policy: Record<string, unknown>): void {
  const roundingMode = asString(policy.roundingMode);
  if (roundingMode === null || !ROUNDING_MODES.includes(roundingMode)) {
    throw new DomainError('E_POLICY_INVALID', `Invalid roundingMode: ${String(policy.roundingMode)}`);
  }
  const granularity = asString(policy.taxRoundingGranularity);
  if (granularity === null || !TAX_GRANULARITIES.includes(granularity)) {
    throw new DomainError('E_POLICY_INVALID', `Invalid taxRoundingGranularity: ${String(policy.taxRoundingGranularity)}`);
  }
  const scale = policy.currencyScale;
  if (typeof scale !== 'number' || !Number.isInteger(scale) || scale < 0 || scale > 4) {
    throw new DomainError('E_POLICY_INVALID', `currencyScale outside 0–4: ${String(scale)}`);
  }
}

function samePolicy(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
  return (
    a.roundingMode === b.roundingMode &&
    a.taxRoundingGranularity === b.taxRoundingGranularity &&
    a.currencyScale === b.currencyScale
  );
}
