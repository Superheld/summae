# Releasing (maintainer)

How the packages get into the registries. User docs are in the
[handbook](docs/handbuch/README.md); this is for maintainers only.

> This document holds the **operative steps** only.

## Version scheme

A git tag `vX.Y.Z` marks a release. Before tagging:

- **Node: all three published packages**, not just the core — `packages/core`,
  `packages/cli`, `packages/knex` and `packages/mcp` each carry a `version` in their `package.json`, and the
  workflow runs `pnpm -r publish`, which publishes every one of them. Bumping only the core
  ships the others under their old version.
- **PHP:** no `version` fields — Composer derives them from the tag. But the three
  `composer.json` files carry `extra.branch-alias.dev-main`, and **that one does not follow
  the tag**: it has to be bumped to `X.Y.x-dev` by hand, in all three. It was missed at
  0.8.0 (still read `0.7.x-dev` after the release), because it affects only how Composer
  resolves `dev-main` for someone tracking the branch — never the released tags. Since 0.15.1
  a test does catch it: `ReleaseVersionTest` derives the alias from the newest dated CHANGELOG
  heading and compares all three, and its Node twin does the same for the three `package.json`
  versions and for what `summae --version` prints (IMPL-035).

> **Run `pnpm build` locally before tagging.** It is the one step of the release that
> `typecheck`, `lint`, `test` and `fixtures` cannot stand in for, and it broke silently once
> (0.7.0): `tsup` takes `typescript` as an *optional* peer, so a package that does not declare
> a version of its own lets pnpm resolve that peer to the newest TypeScript it can find — the
> dts plugin then dies while the whole rest of the gate stays green. `core`/`cli`/`knex`/`mcp`
> declare `typescript` themselves for exactly this reason; keep it that way, and treat a
> `pnpm build` failure as a release blocker rather than a local quirk.

> **Run `make check-packaging` before tagging.** It packs the packages, installs them into an empty
> directory and uses them — the only check that sees a file missing from a package. The npm workflow
> repeats it before it publishes. Up to 0.18.0 the CLI went out without its packs because nothing
> ever looked at the installed form (IMPL-063).

## npm — `@superheld/summae-core`

Publishing runs through GitHub Actions
([`.github/workflows/release-npm.yml`](.github/workflows/release-npm.yml)),
turnkey after a one-time setup:

1. **Every 90 days at the latest:** create a granular access token on npmjs.com with read and write
   on the `@superheld` scope — the scope and not single packages, because a release can bring a new
   one — and with **„Bypass 2FA"** ticked, which is off by default. Store it as the repository secret
   `NPM_TOKEN`:
   ```bash
   gh secret set NPM_TOKEN --repo Superheld/summae   # asks for the value; NPM_TOKEN is the name
   gh secret list --repo Superheld/summae            # NPM_TOKEN must carry today's date
   ```
2. **Per release:** look at that date first, then bump `version`, commit, push tag `vX.Y.Z` → the workflow
   builds (`pnpm build`) and publishes. Dry run anytime via „Run workflow"
   (input `dry_run = true`).

> **An expired token answers `404 Not Found` on the `PUT`, not „expired".** It reads like a missing
> package or a missing scope. 0.19.0 met it on 2026-12-24, with a token stored on 2026-06-19: npm caps
> tokens that can write at 90 days and has revoked the classic „Automation" tokens this file used to
> ask for. Nothing is lost when it happens — Packagist and the tag are out, and once the secret is
> renewed `gh run rerun <run> --failed` publishes the same version.
>
> **What would end the rotation is trusted publishing** (OIDC, no stored token at all). It needs a
> trusted publisher configured per package on npmjs.com, `id-token: write` in the workflow and npm
> 11.5.1 or later, which Node 22 does not bring along. Not set up yet.

**The GitHub release writes itself** from the CHANGELOG section for that version
([`release-notes.yml`](.github/workflows/release-notes.yml) → `bin/changelog-section.sh`), so the
one thing you must do is have `## X.Y.Z — <date>` in `CHANGELOG.md` **before** you tag — the
workflow fails rather than publishing an empty release. It never overwrites notes that already
have content, so improving them by hand afterwards is safe, and it sets the „Latest" badge from
the tag order rather than from publication order — a manual run for an old tag cannot take the
badge off the current release (which is exactly what the backfill did once). This is automated because it was the
step that got skipped: v0.3.0 through v0.8.1 shipped to npm and Packagist with no notes on GitHub
at all, and nothing pointed it out until 2026-08-17.

> **A package still showing the old version right after the workflow is green is not a failed
> publish.** At 0.17.0 the run logged `✅ Published package @superheld/summae-core@0.17.0` while
> both `npm view` and the registry document itself answered `0.16.0` for several minutes — and
> `cli` and `knex`, published seconds apart in the same run, were already current. The packument
> replicates per package, so the three go live at different moments. Check the workflow log first;
> it names every package it published. Only if the log itself is missing a package is there
> anything to fix.

Manual alternative (local, one-time login):
```bash
cd implementations/node && pnpm install && pnpm build
npm login   # or `! npm login` in the session
pnpm --filter @superheld/summae-core publish --no-git-checks
```

## Composer — `superheld/summae-{core,laravel,cli}`

**Gotcha:** Packagist reads exactly **one** `composer.json` at the repo root.
This monorepo has the packages in subfolders — Packagist can't read them
directly. There are three ways; the choice is a footprint decision:

| Way | `composer require superheld/summae-core` | Footprint | Separation core/laravel/cli |
|---|---|---|---|
| **A — subtree split repos + Packagist** (Symfony/Laravel pattern) | ✅ direct | 3 extra read-only repos + split workflow + Packagist submit | ✅ cleanly separated |
| **B — VCS only** | ⚠ consumer needs a `repositories` entry per split repo | 3 split repos, no Packagist | ✅ |
| **C — one umbrella package `superheld/summae`** | just `require superheld/summae` (everything together) | 0 extra repos | ❌ pulls illuminate/* even for core users |

**Chosen: way A.** Set up:

- Read-only split repos: `Superheld/summae-core`, `Superheld/summae-laravel`,
  `Superheld/summae-cli` (content + tag `v0.1.0` initially mirrored manually).
- Split workflow [`.github/workflows/split-packages.yml`](.github/workflows/split-packages.yml):
  mirrors automatically on every `v*` tag.

Per release (after setup): push tag `vX.Y.Z` → the split workflow updates the
three repos incl. tag → Packagist follows via webhook.

**One-time maintainer steps (your accounts):**

1. **PAT for the split workflow:** create a personal access token with `repo` write
   access to the split repos, store it as a secret:
   ```bash
   gh secret set SPLIT_TOKEN --repo Superheld/summae
   ```
   (Since 0.2.0 the split runs turnkey via the workflow; the secret is set.
   The initial 0.1.0 split still ran manually via local SSH login.)
2. **Packagist sign-up:** log in on packagist.org with GitHub and submit the three
   split repos (Submit → repo URL). On submit, Packagist installs the GitHub webhook
   for auto-updates. Order: first `summae-core`, then `summae-laravel` / `summae-cli`
   (their `*` dependency on core is then resolved by Packagist).

After that, `composer require superheld/summae-core` (or -laravel/-cli) works
directly.
