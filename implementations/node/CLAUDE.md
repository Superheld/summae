# CLAUDE.md — Node/TypeScript implementation

Language-specific rules and commands for `implementations/node/`. Project-wide rules
(iron invariants, quality policy, `testing/testsuite/` read-only, Git) are in the
root `CLAUDE.md`.

Packages: `core` (domain) · `knex` (persistence, better-sqlite3 — **SQLite only**, see below) · `cli` · `mcp` (read-only MCP server) · `runner`
(conformance). Fixture counts are not repeated here — they drift; `pnpm fixtures` knows.

## Commands

pnpm workspace, local (no Docker needed):

```bash
pnpm install
pnpm test          # vitest (unit + conformance test)
pnpm test:watch    # vitest in watch mode
pnpm typecheck     # tsc --noEmit
pnpm lint          # eslint
pnpm build         # tsup per package (ESM + CJS + .d.ts)
pnpm fixtures      # conformance runner (tsx); --strict = double run byte-identical
```

One file / one fixture while developing (from `implementations/node`):

```bash
npx vitest run <path> --coverage.enabled=false   # without the flag the coverage floors fail
npx tsx runner/bin/run-fixtures.ts --filter=<name>
```

`<path>` is relative to `implementations/node`, not to the package —
`pnpm --filter <pkg> exec vitest run test/x.test.ts` looks right and finds nothing.

## Conventions

- Node ≥ 22, ESM (`"type": "module"`), pnpm workspace.
- TypeScript `strict` incl. `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `verbatimModuleSyntax` (`tsconfig.base.json`) — **do not soften.**
  `exactOptionalPropertyTypes` in practice: `{ combinations }` where the value may be `undefined`
  does **not** typecheck against `combinations?: T` — spread it conditionally instead.
- **Money never as `number`** → `big.js` (Money), same half-up rule as PHP
  (away from zero, *no* banker's rounding).
- **Core framework-free:** no web/DB frameworks and no
  DB drivers in `packages/core/**` — eslint `no-restricted-imports` enforces it. Structural counterpart to
  „no `use Illuminate\…` in the core". Adapters are their own packages (`knex`, `cli`, `mcp`).
- **`packages/knex` has its own suite** since 2026-08-16 (IMPL-015): round-trip through a real
  column and tenant scoping with two tenants on one database, plus `hydrator-and-schema.test.ts`
  since 2026-08-28 (IMPL-036). Twin of PHP's `packages/laravel/tests`, **file name for file name**,
  which is what makes "are these in step?" answerable by listing both directories. Keep them so —
  the defect that made the suite necessary (every `byId`/`save` ignoring `tenant_id`) was identical
  in both languages.
  **Do not measure the step by counting.** PHPUnit methods against vitest `it`s compares the two
  frameworks: data providers multiply one method into many cases, so the same coverage reads as
  half. The comparison that means something is *which modules have a test at all* — that is how the
  hydrator and the schema installer turned out to have none here while having seven over there, and
  how `dropSchema` turned out not to exist at all.
- **Persistence (M4):** via **Knex** as schema/query builder (direct counterpart to
  the PHP side's `illuminate/database`) with **better-sqlite3** as the driver. The goal is a
  bit-exact match of the PHP side's `summae_*` schema (shared DB, see quality policy in the
  root `CLAUDE.md`).
  **This side is SQLite-only, and the line above used to say "+ pg" (corrected 2026-08-30, IMPL-048).**
  There is no `pg` dependency, `sync-db.ts` hard-codes the `better-sqlite3` client, and the audit
  filter carries only the SQLite JSON branch where PHP carries two. The reason is structural rather
  than an omission: the core ports are **synchronous**, `better-sqlite3` is effectively the only
  common synchronous Node driver, and `pg`/`mysql2` are async-only — which is what `sync-db.ts`
  exists to work around (`docs/proposals/language-neutral-core.md` §10). PHP runs the conformance
  suite against Postgres; this side cannot, and saying so is better than a claim nothing checks.
- Tests with **vitest**; determinism as required project-wide (injectable
  Clock/IdGenerator, runner uses `FixedClock` + `DeterministicIdGenerator`).
- Mark deliberately unused bindings with a `_` prefix.
- **TypeScript stays on 6.x** (checked 2026-08-16). `tsc --noEmit`, `vitest` and `tsup` all pass on
  7.0, but `typescript-eslint` refuses to load against the TS 7 API and aborts `pnpm lint` — and
  lint is part of Definition of Green here. Tracking: typescript-eslint#10940. Do not "fix" the
  outdated marker by bumping it; the whole gate has to move together. `core`/`cli`/`knex`/`mcp` therefore
  declare `typescript` themselves: tsup takes it as an **optional peer**, and without a declared
  version pnpm resolves that peer to the newest TypeScript it can find — which silently broke
  `pnpm build` (the release workflow's step) while `typecheck`, `lint` and `test` all stayed green.
- **Pack composition:** resolver `packages/core/src/composition/pack-resolver.ts`; loader (reads the
  shipped `pack-library/`) `runner/src/pack-library.ts`. **Reference** modules/manifests,
  do not duplicate them inline.

## Definition of Green (here)

`pnpm typecheck` + `pnpm lint` clean (counterpart to „PHPStan level max") · `pnpm test`
green **incl. coverage thresholds per package** (`vitest.config.ts`, fixed in the run via
`coverage.enabled`; lines: core 92 / cli 91 / knex 88 / mcp 81 / runner 91 — one floor per package,
just below the measured value, may only rise) · `pnpm fixtures --strict`
(all fixtures green + byte-identical double run) · `pnpm fixtures --subject=database --strict`
(**the same suite against the real Knex adapter**).

**The database subject belongs in the local gate, and this line used to omit it.** CI has run it
since the subject existed; this file listed only the in-memory run, so anybody following it locally
checked less than CI did and found out after pushing. The run is not redundant with the in-memory
one: the adapters build the tenant themselves, and what they leave out is invisible to a test that
runs against fakes — that is exactly how a missing `AuditWriter` in the PHP `DatabaseTenantFactory`
reached CI green locally. `make check-node` runs the whole list in one command.

`pnpm test` includes the **walkthrough scenarios** (`packages/cli/test/walkthrough.test.ts`),
which drive the CLI through a full lifecycle per shipped configuration from the shared
`testing/scenarios/walkthrough/*.json`, plus the regression guards in `testing/scenarios/regression/` — the same
files the PHP `WalkthroughTest` reads. Test landscape: `testing/README.md`.

## Publish

`@superheld/summae-core` is on npm. Dev exports point to the TS source
(vitest/tsx without a build); `publishConfig` switches to `dist/` when packing.
Release process: `RELEASING.md` (repo root).

## Deeper: `docs/`

- `docs/architektur.md` — packages (`core`/`knex`/`cli`/`mcp`), framework-free core, ports & adapters,
  dispatcher `TenantOperations`, configuration/pack, data flow of a posting (Node-specific).
- `docs/entwicklung.md` — setup (pnpm), what CI checks, conventions, branch/commit workflow,
  „adding a new operation/projection", spec retrofit, determinism hooks.
- `docs/konformitaet.md` — compatibility contract, how the runner works, cross-impl pitfalls,
  cross-test (`make cross`), findings escalation path.
- `FINDINGS.md` — a pointer. The register is at the repo root and split by state:
  `FINDINGS-OPEN.md` (**open**, short enough to read whole) and `FINDINGS-CLOSED.md`
  (decided, in full, with the status table). Read the first one; reach for the second only when a
  comment sends you to a specific ID.

The **language-neutral build principles** (pack = primarily data/plug, 1:1 mirroring, test-driven,
framework-free) are in the root `CLAUDE.md`; patterns list in `docs/architektur.md`, the recipe
„new operation = service + `case` + fixture" in `docs/entwicklung.md` — here only the Node idioms.
