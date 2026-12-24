# FINDINGS — closed

Every finding that is decided, in full. Open ones live in
[`FINDINGS-OPEN.md`](FINDINGS-OPEN.md), which is deliberately short enough to read whole.

> **Finding IDs were re-prefixed on 2026-08-23 — the numbers did not change.**
> The old prefixes sat inside the requirement namespaces: `F-0xx` was one category
> word away from the functional requirements (`F-CORE-…`, `F-IO-…`), and `NF-0xx` was
> separated from the non-functional requirements (`NF-1` … `NF-7`) by nothing but its
> leading zeros.
>
> | old | new | series |
> |---|---|---|
> | `F-001` … `F-011` | `SPEC-001` … `SPEC-011` | spec/fixture/model contradictions |
> | `F-CROSS-001` | `SPEC-C01` | cross-implementation |
> | `NF-001` … `NF-025` | `IMPL-001` … `IMPL-025` | implementation & cross-language |
>
> `CHANGELOG.md` deliberately keeps the old IDs: released notes describe what was
> published, so rewriting them would falsify the record.

> **✅ All findings SPEC-001 to SPEC-007 resolved in spec v0.5** (2026-06-08,
> decision log + `SPEC-UPDATE-v0.5.md`) and implemented in JOB-V05:
> - SPEC-001 → dedicated code `E_VOUCHER_UNKNOWN`
> - SPEC-002 → `E_ENTRY_NOT_FINALIZED` removed, `reverse` status-independent (my workaround was correct)
> - SPEC-003 → dedicated code `E_FISCALYEAR_UNFINALIZED_ENTRIES`
> - SPEC-004 → rule-module block `assetAccounts` (name heuristic removed)
> - SPEC-005 → manifest required fields `streams`/`hashAlgorithm`, `auditLog` always, `formatVersion` current
> - SPEC-006 → dedicated code `E_COSTING_RUN_UNKNOWN` (already matched my choice)
> - SPEC-007 → `side: assets|liabilitiesAndEquity` on the balance-sheet root node
>
> The detail entries below remain as history.

**Why these are kept rather than pruned.** 112 comments in the source cite these IDs (`SPEC-015`
37×, `SPEC-004` 11×, `IMPL-008` 11×, `IMPL-018` 8×, `IMPL-023` 7×), the root `CLAUDE.md` uses
`IMPL-025` as *the* worked example of the jurisdiction litmus test, and `NoJurisdictionTextTest`
explains itself with it. A resolved entry is what "see IMPL-025" resolves to; delete it and the
comment points at nothing. The rule was written down on 2026-08-15 and still holds: *why* a decision
was made is worth more than a short file — which is an argument for keeping the text, not for
keeping it in the reader's way.

Kept in full, deliberately, and not because deleting felt wrong: **112 comments in the source cite
these IDs** (`SPEC-015` 37×, `SPEC-004` 11×, `IMPL-008` 11×, `IMPL-018` 8×, `IMPL-023` 7×), plus the
root `CLAUDE.md`, which uses `IMPL-025` as *the* worked example of the jurisdiction litmus test, and
`NoJurisdictionTextTest`, which explains itself with it. A resolved entry is what a comment saying
"see IMPL-025" resolves to; delete the entry and the comment points at nothing, which is worse than
a long file. The rule was written down on 2026-08-15 and still holds: *why* a decision was made is
worth more than a short file.

What changed on 2026-08-25 is only the **order** — open findings first, the index below them, the
reasoning after that. Nothing was removed.

## Status at a glance

Re-verified against the code on 2026-08-15 — the per-finding headings below now carry their
status, so scanning the list no longer suggests open work that is long done. Resolved entries
keep their original text under the resolution note: why a decision was made is worth more than
a short file.

**Highest number issued: `IMPL-088`, `SPEC-022`, `SPEC-C01`** (2026-12-24). Numbers are never
reused, so this table lists open findings too — as one line with a pointer, never with their text,
which stays in `FINDINGS-OPEN.md` until the finding is closed.

| Finding | Status |
|---|---|
| SPEC-001 unknown `voucherId` | ✅ `E_VOUCHER_UNKNOWN` + `core/voucher-unknown.json` |
| SPEC-002 `E_ENTRY_NOT_FINALIZED` in api.md, not in the catalogue | ✅ code dropped from the spec, `reverse` is status-independent |
| SPEC-003 fiscal-year close with unfinalized postings | ✅ `E_FISCALYEAR_UNFINALIZED_ENTRIES` + `core/fiscalyear-close-guard.json` |
| SPEC-004 asset posting accounts | ✅ accounts via the `assetAccounts` pack module; **pool period** `poolYears` in the depreciation module since 2026-08-16 (fixture `gwg-pool-period`) |
| SPEC-005 journalExport manifest streams | ✅ `auditLog` always included; `formatVersion` follows the spec version (0.6 since 2026-08-16, guarded against drift) |
| SPEC-006 `E_COSTING_RUN_UNKNOWN` | ✅ code + `costing/costing-run-unknown.json` |
| SPEC-007 balanceSheet side assignment | ✅ explicit `side` in the mapping schema and in both projections |
| SPEC-008 `includeNonCash` missing from the schema | ✅ schema extended |
| SPEC-009 `cashBasisReport` German VAT passthrough | ✅ resolved |
| SPEC-010 `EXEMPT` cannot be posted | ✅ `exempt` mechanism (0.5.0) |
| SPEC-C01 timestamp serialization | ✅ resolved |
| IMPL-001 pack draft fixture `defaults` | ✅ draft completed at the source |
| IMPL-002 `includeNonCash` missing from the schema | ✅ schema extended |
| IMPL-003 `cashBasisReport` German VAT passthrough | ✅ resolved |
| IMPL-004 `EXEMPT` cannot be posted | ✅ `exempt` mechanism (0.5.0) |
| IMPL-005 cash-basis reversal | ✅ fixed 2026-08-15; **remainder closed 2026-08-16** by IMPL-008 — settled-then-reversed cannot occur any more |
| IMPL-006 `cashBasisReport` without `year` crashes | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| IMPL-007 missing mapping reports `E_MAPPING_OVERLAP` | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| IMPL-008 reversal leaves open items standing | **RESOLVED 2026-08-16** — the reversal clears them (`cause: cancellation` → status `cancelled`), a touched item refuses the reversal (`E_ENTRY_HAS_SETTLED_ITEMS`); fixtures `reverse-clears-open-items`, `reverse-settled-item`, `vat-cash-basis-reversal-unpaid` |
| IMPL-009 `CalendarDate` years 0000–0099 diverged PHP vs. Node | ✅ fixed 2026-08-15 — Node no longer uses the host `Date` |
| IMPL-010 `Money.of` accepted amounts the data format forbids | ✅ fixed 2026-08-15 — `1.5e+21` was bookable; `+10.00` also diverged |
| IMPL-011 `post` accepted a fabricated `taxTag` into the VAT return | ✅ fixed 2026-08-15 |
| IMPL-012 `balanceSheet` silently ignored `fiscalYear` | ✅ fixed 2026-08-15 |
| IMPL-013 a wrong `direction` booked an incoming invoice inverted | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| IMPL-017 an unmapped balance account made the balance sheet stop balancing | **RESOLVED 2026-08-15** — `_unassigned` per section + `gapWarnings[]` (fixture `balance-sheet-gap`) |
| IMPL-014 accounts outside a mapping vanish from the income statement | **RESOLVED 2026-08-15** — `_unassigned` + `gapWarnings[]` (fixture `income-statement-gap`) |
| IMPL-015 `packages/laravel` has no tests of its own | **RESOLVED 2026-08-16** — own suite (19 tests), coverage floor 95%; found and fixed a tenant-scoping defect in **both** adapters |
| IMPL-016 four declared parameters that no implementation reads | ✅ three fixed 2026-08-16 (`journalExport.format`, `costAllocationSheet.fiscalYear`/`period`); `balanceSheet.incomeMapping` stays without effect **by decision** (IMPL-014) |
| **`E_INPUT_INVALID` added** | exit code 45 — ✅ catalogue entry written in the knowledge base |
| IMPL-018 four error codes have no exit code | **RESOLVED 2026-08-16** — appended at 49–53 in both languages (`E_AMOUNT_SCALE_MISMATCH` with them, so the guard needs no exception list); `ExitCodesTest`/`exit-codes.test.ts` read the catalogue and fail when a code in it has no exit code of its own |
| IMPL-019 pooled assets stopped depreciating on disposal | **RESOLVED 2026-08-16** — `runDepreciation` skipped every disposed asset, pooled ones included; F-AST-006 requires the pool to run its full term regardless. Both languages fixed, fixture `pool-unaffected-by-disposal` |
| IMPL-020 `supplierTaxationMethod` could never be set | **RESOLVED 2026-08-16** — declared in the data format (`enum accrual\|cash`, F-TAX-007) and carried by both record classes, but no code ever read it from the input. Now accepted and validated (`E_INPUT_INVALID` on an unknown value); fixture `supplier-taxation-method` |
| IMPL-021 asset disposal never writes off the carrying amount | **RESOLVED 2026-08-16** — `dispose` now credits the carrying amount off the asset account and books the difference to the pack's `disposalProceedsAccount`/`disposalLossAccount`; pooled assets stay exempt (IMPL-019). Fixture `pool-unaffected-by-disposal` |
| IMPL-022 disposal does not catch up depreciation to the disposal date | **RESOLVED 2026-08-16** — `dispose` books the depreciation that is due before writing off; due follows the schedule's own convention (a plan month falls due on its last day). Fixture `disposal-catches-up-depreciation` |
| IMPL-023 machine entries cannot carry a required dimension | **RESOLVED 2026-08-16** — the asset carries its dimensions (`acquireAsset(dimensions)`), and acquisition, depreciation, catch-up and disposal all book with them; both persistence adapters carry them through the round trip. Fixture `asset-dimensions` |
| IMPL-024 pooled assets reported a carrying amount of zero | **RESOLVED 2026-08-16** — `bookValueAt` returned zero for everything except `capitalize`, so the fixed-asset schedule (F-AST-005) understated the balance sheet it explains. Only `immediate_expense` has no carrying amount |
| IMPL-025 the pool-disposal rule was German law inside the core | **RESOLVED 2026-08-16** — the IMPL-019 fix hard-coded § 6 Abs. 2a EStG (`route !== 'pool'`). It is now the pack's answer (`poolReducedOnDisposal`, conditionally required next to `poolMax`), refused rather than defaulted, with fixtures for both answers |
| IMPL-026 a yearly depreciation run before a mid-year disposal left the asset account below zero | **RESOLVED 2026-08-24** — the disposal read the carrying amount *as of the disposal date* and so ignored a run booked on 31 December; it wrote off the full cost on top of what the run had already written off. Now read from the whole ledger, like every other caller. Found by the embedding app (its F-15), fixture `disposal-after-yearly-depreciation` |
| IMPL-027 the partner stream could not validate against its own schema | **RESOLVED 2026-08-24** — two halves of one gap: the format declared `accountIds` (uuids) while the engine writes `accountNumbers` (strings), and `journalExport` exported partners without stripping nulls, unlike accounts and vouchers, so a partner with no `vatId` wrote a `null` where the schema demands a string. Latent because no schema test had ever exported a partner; one does now in both languages, with the leanest partner there is. Found while adding `status` for the format 0.7 bump |
| IMPL-028 the cross-test compared against stale artifacts | **RESOLVED 2026-08-24** — `cross-export` wrote into `.cross-dbs/` without clearing it, so a fixture that stopped being exported left its database and its oracle behind and the read side kept comparing against them. Surfaced when the format moved to 0.7: three retired fixtures' old oracles said 0.6 and failed the cross test on a run that no longer happens. The export starts from an empty directory now |
| SPEC-011 evaluations read released runs only, a fixture reads a draft | ✅ resolved 2026-08-23 — the second reading was right: a draft is readable, only *evaluations across runs* are restricted to released ones |
| SPEC-012 a shipped pack's manifest version cannot change | ✅ resolved 2026-08-23 — three `*-pack-resolves` fixtures welded the product to the contract; retired into `superseded.json` with successors that pin the mechanism instead of the product data |
| SPEC-013 a shipped pack's chart of accounts cannot grow | ✅ resolved 2026-08-23 together with SPEC-012 — same weld, same retirement |
| SPEC-014 no way to evolve a shipped database schema | ✅ **decided and built 2026-08-24** — option 2, the idempotent install: `installSchema` creates only what is absent, guarded per table. Covers additive changes (a new table, by hand a nullable column) and deliberately nothing else; a column that changes type still means recreating the workspace |
| SPEC-015 tenant configuration has no owner | **RESOLVED 2026-08-24** — profile, dimension registry, allocation scheme and imported mappings were constructor arguments rebuilt on every open, so the five operations that change them audited durably and persisted nothing; our own CLI shipped with four of the five silently ineffective. Now a `summae_tenants` table, the stored record winning over the passed seed, and the CLI's hand-rolled `importMapping` write-back deleted. No fixture could ever have seen it (single-process); guarded now by `regression/tenant-configuration.json` — one CLI invocation per step — plus both adapter suites: seven tests go red without the fix |
| SPEC-016 the set of VAT filing periods is a jurisdictional claim in the substrate | ✅ **RESOLVED 2026-08-25** — `packPolicy.vatPeriods` declares them and replaces the substrate's list; the three constants stay as a *default*, which is what makes the change additive for every shipped pack. `TaxProfile::restore` stops re-judging stored profiles, a hazard that only appeared once the list became changeable |
| SPEC-017 the parameter contract reaches keys, not element structures | ✅ **RESOLVED 2026-08-25** — `element`/`fields` on any declaration, recursive, with a guard that refuses a structural input declaring neither an inner shape nor an `opaque` reason. Found three silent inputs on its first run (`lines[].openItem`, a scenario's misplaced rate base, a receiver key in both adapter suites) |
| IMPL-029 `lines[].openItem` is read by nobody | ✅ **RESOLVED 2026-08-25 by declaration** — fixtures have passed it since v0.2; an open item is derived from the account subtype and the line side, which cannot disagree with the account. Declared `acceptedWithoutEffect` rather than accepted silently, per the rule that each one is recorded |
| SPEC-018 the audit trail can only be read whole | ✅ **RESOLVED 2026-08-25** — `AuditTrail::find(criteria)` pushes the filters into SQL by reading the JSON payload (`json_extract` / `->>`), so no column and no migration; `EntryAuthors` asks for the ids on the page. The entry's own proposal was wrong and says so: columns would have needed a data migration nothing here can run. An index is what is left |
| SPEC-019 the documentation gate reaches names, not meanings | ✅ **RESOLVED 2026-08-25** — every input key the contract declares, at any depth, must be named in the manual section that accepts it. Unblocked by SPEC-017, which gave the contract the key list. Found 46 undocumented keys, including the whole voucher and overhead-rate vocabulary |
| IMPL-031 the pack docs described a product that does not exist | ✅ **RESOLVED 2026-08-26** — every `de` module document named a module id the pack does not have, the `de` balance sheet listed positions from an older draft, and the `us` balance sheet had the two sides of the chart swapped (equity at 2000–2499, payables at 3000–3099). Headers, position tables and the folder READMEs now come from the modules; five missing documents written, including the `default` pack's first. Guarded by `PackDocsTest`/`pack-docs.test.ts` in both languages: one document per shipped module, header states the real kind/id/version, every mapping row names the accounts its position really claims |
| IMPL-032 the `default` pack cannot produce a statement, and did not say so | ✅ **RESOLVED 2026-08-26** — it ships no mapping module on purpose (a jurisdiction-free chart has no lawful gliederung to bring), but the caller learned it from `balanceSheet requires the parameter "mapping"`, which reads as *you forgot something*. The refusal now names the situation and carries `available` — empty for this pack — and points at `importMapping`; `tenantConfiguration.mappings` answers the same question without an error, and `default-pack-has-no-mappings` pins that the two agree. Documented where a reader looks: the manual's pack list and the pack's own README |
| SPEC-021 `accountSheet` lines could not reach their own entry | ✅ **RESOLVED 2026-08-26** — `entryId` (the identity `journal` already publishes) plus `contraAccounts[]`, the accounts on the other side of the same entry, deduplicated and sorted. A list rather than a field, because a tax code puts two or more there and naming "the" counter account would invent a fact; the side is decided per line, so one entry reads differently from the two sheets it appears on. Additive — the runner compares subsets, so no fixture changed. Reported by the embedding app (its F-31), fixture `account-sheet-entry-reference` |
| SPEC-020 `actorIsAuthenticated` could only ever say `false` | ✅ **RESOLVED 2026-08-26** — the field was right and unusable: a generated Verfahrensdokumentation printed it as "Urheber geprüft: nein" about an installation that had grown a login. `auditTrail.actorAuthentication` now carries `byLibrary` (false, and it can never go stale) plus the embedding's own `declaredByEmbedding`/`method`, declared in `summae.json` and passed on every open — **never stored**, because it describes the running installation and not the books. `null` survives as `null`: not declared is not a denial. Reported by the embedding app (its F-30); `ActorAuthenticationTest`/`actor-authentication.test.ts`, five cases in both languages |
| SPEC-022 the audit hash chain looked blocked by a normative rule | ✅ **RESOLVED 2026-08-28** — the premise was wrong, which is the finding. The reserved field `previousEntryHash` sits on the **posting**; the obligation (GoBD census §14 item 5c) asks for tamper evidence on the **audit trail**, which carries no reservation. Two chains had collapsed into one word. Built on the trail (F-CORE-043, format 0.8, `auditTrailIntegrity`); the posting's field stays reserved until 1.0, deliberately. The build found what the finding could not: an erased record must leave a **shell keeping both hashes**, or a lawful erasure is indistinguishable from tampering and breaks the chain for good — and neither persistence adapter chained at all until it was changed |
| IMPL-030 both shipped packs hid the appropriation entry from the balance sheet | ✅ **RESOLVED 2026-08-26** — `de-bilanz` claimed 2000–2499 wholesale and `us-gaap-balance-sheet` 3000–3999, so each swallowed its own `result_allocation` account next to retained earnings and the two lines of a correct resolution cancelled inside one position. The balance sheet did not move and kept reporting the prior year's result as this year's. Ranges cut, labels stopped promising "this year", guard in `PackCompletenessTest`/`pack-completeness.test.ts` plus fixture `de-profit-appropriation` over the shipped pack. Found by the embedding app (its F-32) |
| IMPL-033 an appropriated year kept offering a phantom loss | ✅ **RESOLVED 2026-08-27** — `available` for a year was "earned through it minus everything appropriated", which goes negative as soon as a resolution reaches a later year's profit; the operation read −300 as an unappropriated *loss* and booked it, charging a pot that held 200 and appropriating one profit one-and-a-half times. The pot now decides direction and ceiling, the year figure only sizes it. Found while building `unappropriatedResult` (F-CORE-038), which is also what makes it visible: the figure had never been readable except as the detail of a refusal |
| IMPL-034 the pack manifests were documented as products that do not exist | ✅ **RESOLVED 2026-08-27** — `manifest-de-complete.md` and `manifest-us-complete.md` described packs `de-complete`/`us-complete` at version 2026.1 bundling eight modules under ids that were renamed long ago, so a reader who copied from them typed `createTenant(de-complete)` and got `E_PROFILE_UNKNOWN`. Exactly IMPL-031's defect in the half its guard did not reach: the guard checked modules, and the manifest documents sat beside them unchecked. Rewritten from the real manifests, `default` got the one it never had, and `PackDocsTest`/`pack-docs.test.ts` grew a fourth rule over manifest documents |
| IMPL-035 both CLIs reported the version they had at 0.1.0 | ✅ **RESOLVED 2026-08-27** — `summae --version` answered `0.1.0` in Node and `0.1.0-dev` in PHP: frozen since the first release, wrong from the second, and not even equal to each other, which is the equivalence policy broken on the surface a user reads first. Nothing compared the constants to anything, because a version string is not behaviour — no fixture touches it and the suite stayed green through fifteen releases. Both now name the newest dated heading in `CHANGELOG.md`, asserted by `ReleaseVersionTest`/`release-version.test.ts`; the same anchor also holds `CorePackage::VERSION` (stale the same way), the three npm `version` fields and the three `branch-alias` values that RELEASING.md recorded as uncaught. The sharper half: they were not unguarded but guarded *wrongly* — `SmokeTest::testAllPackagesAutoload` pinned the literal `0.1.0-dev`, so a correct bump turned red a test about autoloading, and the drift was defended rather than caught |
| IMPL-036 an existing table did not gain a nullable column | ✅ **RESOLVED 2026-08-28** — the documented upgrade path for a new persisted field was "add the column by hand", which is a step nobody performs on a library upgrade; `validFrom`/`validTo` would have broken the next insert against an existing store. Both schema installers now add a missing nullable column instead of assuming the table is current, with a named test each (`HydratorAndSchemaTest` / `hydrator-and-schema.test.ts`). Recorded here late: it was issued and fixed inside the F-CORE-045 work without a register entry of its own, which is the small version of the same drift IMPL-039 is about |
| IMPL-037 the normative data-format document lags the format | ✅ **RESOLVED 2026-08-28** — and it had already drifted again while the finding was being written: the document said v0.8, the schema and both `FORMAT_VERSION` constants said 0.9. `DataFormatDocTest`/`data-format-doc.test.ts` now hold three narrow claims in both languages — title and `$id` line equal `FORMAT_VERSION`, no `## v0.x` missing between the oldest documented version and the current one, every `$defs` key named in the document. Writing 0.9 up exposed the second half: 0.3, 0.5 and 0.7 had never had a section either, and nine of 23 `$defs` keys appeared nowhere because the prose calls them something else. Both are now written, the second as an index from schema key to section |
| IMPL-038 the Z3 field catalogue describes 4 of 6 account fields | ✅ **RESOLVED 2026-08-28 — decided *complete*, and no supersession was needed.** The finding's blocker was wrong: `io/journal-export-z3-current` pins `fieldCatalogIncluded`, a boolean, not the rows, and `io/gdpdu-data-carrier` does not touch the catalogue at all — so the repair was purely additive and both fixtures still pass. The gap was also four times larger than the entry said: `voucherDate` missing on the posting, 2 of 12 voucher fields, 4 of 9 audit fields, and the whole `partners` stream undescribed. The catalogue now describes every field of exactly the streams the export carries — `partners` is conditional, so describing a stream that is not on the carrier is the same defect mirrored — and `FieldCatalogCompletenessTest`/`field-catalog-completeness.test.ts` hold it against a deliberately rich export in both directions and both languages |
| IMPL-039 nothing holds `covers` and the requirement lists together | ✅ **RESOLVED 2026-08-28** — `CoversContractTest`/`covers-contract.test.ts` hold the two sets against each other in both directions and both languages, with two reasoned exception lists that are themselves guarded in reverse; an excuse naming substitute fixtures must name ones that exist and still run. `F-AST-007` was decided **not** to be merged into F-AST-002/005 — that would falsify the list to fit a string — and stands in the exception list with its four fixtures named. The guard found nothing new, which was the point: it is the drift *detector* that was missing, not the current instances. Its limit is written down where it will be read (root `CLAUDE.md`): it checks that an ID is declared, never that the fixture proves it (IMPL-043) |
| IMPL-040 `E_AMOUNT_SCALE_MISMATCH` has nothing behind it | ✅ **RESOLVED 2026-08-28** — built at the persistence boundary, where the catalogue always said it belonged ("Betrag im Bestand"), and it found a live defect on the way: both hydrators rebuilt the currency at its **ISO default** instead of the tenant's `currencyScale`, so a scale-3 tenant could not read its own books back (raw `InvalidValue` out of the adapter) and a scale-0 one had its amounts silently widened. Twelve thousand hydrations per suite run agreed with the wrong default because every fixture that re-hydrates money runs at scale 2 — exactly the "SF-15 passes because both runtimes agree" the entry named. Not a fixture: a store on the wrong scale cannot be produced by this engine, so the suite cannot build one. `AmountScaleTest`/`amount-scale.test.ts`, five cases each, both directions |
| IMPL-041 F-KLR-002 (Abgrenzungsrechnung) is not built | ✅ **DECIDED 2026-08-28 — it is wanted, and the 2026-08-23 scope decision did not retire it.** That decision excluded three *decision-support* methods; the Abgrenzungsrechnung is the intake stage BAB and Umlage (both built) sit on, and `F-KLR-005` — kalkulatorische Kosten, the content of its *replace* and *add* rules — stands unretired in the same list. What its absence means is now written down rather than left implied: **in summae, Kosten == Aufwand**, so the ACL that justifies costing as its own bounded context does not exist. The requirement row says so, `lieferumfang.md` stops promising "Abgrenzung", and the design already exists (`costing-modell.md` § 2) — what is open is a build, not a question |
| IMPL-042 F-IO-008 (DATEV import) is not built | ✅ **DECIDED 2026-08-28 — deferred, with the blocker named and verifiable in the shipped pack.** The way back needs BU key → `taxCode`, and `datevBu` maps forward only: five of ten `de` tax codes carry no `datevBu` at all, and `USt19`/`USt19WA` both carry `3`. The inverse is neither total nor unique, so an import would guess — and what it would guess is the **tax**. Unblocked by an injective reverse block in the pack plus a real batch to verify the format against; until then the way back is the app's, the same line CAMT and XRechnung already sit on |
| IMPL-043 F-KLR-005 is covered by fixtures about the case it excludes | ✅ **BUILT 2026-12-24** — imputed costs exist now: `setReconciliationRules` excludes, replaces and adds, `reconciliationBridge` ties the result in the books to the operating result. Fixture `costing/reconciliation-bridge` proves the requirement about its own subject, including that the trial balance and production cost do not move |
| IMPL-044 the language-neutral API spec was held against nothing | ✅ **RESOLVED 2026-08-29** — `knowledge/50-spezifikation/api.md` calls its projection list *"the vollständige"* and was ten projections and sixteen operations behind, with two names (`writeDown`, `writeUp`) that no implementation ever carried and one (`systemDocumentation`) that was renamed before it shipped; the policy-kind census in `jurisdiction-profil.md` was fourteen expansions short and had **no bucket at all** for the nineteen master-data operations, which is how it could feel complete while proving nothing. Both documents completed and now held against `api-parameters.json` — the same contract the dispatcher validates against — by `ApiSpecDocTest`/`api-spec-doc.test.ts` in both languages. Same shape as IMPL-037 one folder over: the derived artefacts were guarded, the normative prose was not |
| IMPL-045 the personal-data inventory stops at the exchange format | ✅ **RESOLVED 2026-08-29** — three fields on stored aggregates (`asset.name`, `provision.reason`, `deferral.reason`) were in neither §1 of the GDPR census nor `personalDataDescription`, because both lists had silently inherited the boundary of the *exchange* format. Added to both, once IMPL-046 made them declarable; the fixture that pinned the complete list is superseded by `personal-data-description-claims` on the same reading as `system-description-claims`, and the two lists now hold **each other** — the GDPR doc test compares the document's inventory with what the projection publishes, in both languages. Two neighbours stay open on purpose: whether an account name belongs in the inventory (§7 row 7) and the two columnar stores (IMPL-047) |
| IMPL-046 five persisted record kinds are a shared format no oracle covers | ✅ **RESOLVED 2026-08-29, format 0.10** — six `$defs` (`asset`, `assetState`, `costingRun`, `provision`, `deferral`, `inventoryValuation`), a `## v0.10` section, and two new guards: the cross-test now compares **the stored documents themselves** between the two engines and validates each against the schema (358 documents), and `PersistedDocumentContractTest`/`persisted-document-contract.test.ts` hold every table the adapter creates against a declared document type. **The first run found a real defect** — PHP encoded an empty map as `[]`, Node as `{}`, so two engines on one database wrote two different documents; same idiom as `auditRecord.changes`, same fix. Two columnar tables stay declared-by-exception (IMPL-047) |
| IMPL-067 a small business owed reverse-charge tax and none was booked | ✅ **RESOLVED 2026-12-24** — the exemption switched off every tax line. It covers a business's own turnover, not the tax it owes as a recipient. The owed half is booked, and since it cannot be deducted it becomes part of the cost; fixture `small-business-tax-owed` |
| IMPL-068 a reduction under reverse charge raised the tax | ✅ **RESOLVED 2026-12-24** — `reduction: true` turned the net lines round and left both tax halves on their sides; fixture `reverse-charge-reduction` |
| IMPL-069 a published pack version was missing from the library | ✅ **RESOLVED 2026-12-24** — `de` 2026.16, shipped with 0.18.0, was overwritten instead of being kept, so whoever had pinned it could not open their books with 0.19.0. Restored from the tag; both `PackVersionIdentityTest`s refuse a hole in the sequence |
| IMPL-070 the DATEV batch credited expenses | ✅ **RESOLVED 2026-12-24** — an entry with two debits and one credit was exported with one of the debits on the credit side, and reverse charge added both tax halves to the amount. The rows of an entry move every account by exactly what the entry did; fixture `datev-compound-entries` |
| IMPL-071 an error code thrown and not catalogued | ✅ **RESOLVED 2026-12-24** — `E_TAXCODE_INVALID` stood in neither the catalogue nor the exit codes, and the guard compared only those two. It reads the sources now |
| IMPL-072 a pack asking for banker's rounding got half-up | ✅ **RESOLVED 2026-12-24** — `halfEven` was accepted and never read. It is refused (`E_POLICY_INVALID`), and so is a manifest without a policy, on which Node crashed with a `TypeError` |
| IMPL-073 the cash-basis statement ignored signs | ✅ **RESOLVED 2026-12-24** — a reversed expense of 100.00 counted 200.00, a refund raised what it refunded, reverse charge counted its tax as an expense twice, a sale paid in two parts counted twice, and what the owner paid privately never appeared. `CashEffect` answers what is paid when, for this statement and for the cash-basis VAT return; fixtures `cash-basis-what-is-paid`, `cash-basis-tax-and-advances`, `vat-return-cash-what-is-paid`, `de-euer-anzahlung` |
| IMPL-074 a returned payment left its invoice settled | ✅ **RESOLVED 2026-12-24** — `reverse` on a payment did not touch the settlement, so ledger and open items parted for good, and nothing could undo a settlement although an error message asked for it. The item is open again; fixture `reverse-payment-reopens-item` |
| IMPL-075 a tenant taxed on payment deducted input tax on payment | ✅ **RESOLVED 2026-12-24** — the cash method held back input tax and reverse charge too, and `supplierTaxationMethod` was recorded but decided nothing. Tax codes carry a `taxPoint` now; fixtures `vat-return-tax-point-cash`, `vat-return-tax-point-accrual`, `de-vorsteuer-zeitpunkt` |
| IMPL-076 100,000 entries were too many | ✅ **RESOLVED 2026-12-24** — over a database, PHP ran out of memory on every report and took up to 139 s without a limit; Node took up to 32 s. The journal is read in portions, an account is fetched once per call, `settle` no longer loads every open item; guarded by `ReadingInPortionsTest`/`reading-in-portions.test.ts` |
| IMPL-077 registers mixed two days | ✅ **RESOLVED 2026-12-24** — `provisionRegister` with `asOf` cut the movements and reported today's carrying amount, status and total; `assetRegister` said `disposed` about an asset sold later. Every field is as of the day now. Fixture `registers-as-of` |
| IMPL-078 a missing input reported as done | ✅ **RESOLVED 2026-12-24** — `runDepreciation` without a year, `importMapping` without id or with an unknown kind, an allocation receiver without a cost centre. Refused now. Fixture `missing-inputs-are-refused` |
| IMPL-079 a CLI workspace never got a newer schema | ✅ **RESOLVED 2026-12-24** — `installSchema` ran at `init` and never again, so books of an older version refused every posting after an update. Runs on every open now, both languages. Checked with books made by the published 0.8.0, 0.11.0, 0.12.0, 0.15.0, 0.16.0 and 0.18.0 |
| IMPL-080 PHP CLI swallowed text that looks like markup | ✅ **RESOLVED 2026-12-24** — every answer went through Symfony's formatter, `journalExport` included, so its checksums did not match. `JsonLine` writes raw now, and a test looks for anybody who writes past it |
| IMPL-081 answers differed between the implementations | ✅ **RESOLVED 2026-12-24** — empty maps as `[]` in PHP, `taxPeriod` missing from its `journal`, two orders in `systemDescription`. The cross-test compares every report now |
| IMPL-082 assets with a deviating or short fiscal year | ✅ **RESOLVED 2026-12-24** — depreciation of unopened years filed under the calendar year, usage and special depreciation dated 31 December, a pool shortened with its year, and a movement schedule that did not match its accounts |
| IMPL-083 blank text made of other spaces | ✅ **RESOLVED 2026-12-24** — PHP trimmed ASCII spaces, Node all of them; a name of no-break spaces was refused by one and stored by the other |
| IMPL-084 a code made of digits is an integer as soon as it is an array key | ✅ **RESOLVED 2026-12-24** — PHP lost every numbered cost centre when it read a costing run from the database; `assetSchedule` gave account numbers as numbers |
| IMPL-085 the later of two modules won silently | ✅ **RESOLVED 2026-12-24** — only a second `policy` was refused; `depreciation`, `inventory`, `legalForms` and seven more kinds took the last one listed |
| IMPL-086 a changed currency scale was found by the next report, not by the posting | ✅ **RESOLVED 2026-12-24** — opening books with postings at another scale is `E_POLICY_INVALID`, as the format spec said |
| IMPL-087 rounding per line skipped the tax mechanism | ✅ **RESOLVED 2026-12-24** — a pack with `taxRoundingGranularity: "perLine"` posted reverse charge as tax the supplier had charged; each line is a group of its own now and takes the normal way |
| IMPL-088 `ecSalesList` answered for a quarter that does not exist | ✅ **RESOLVED 2026-12-24** — `quarter: 9` gave an empty list; the window is one class for every tax report, and the list can be asked for by month |
| IMPL-047 two persisted stores are columnar and undeclared | ⚠️ **OPEN** — see [`FINDINGS-OPEN.md`](FINDINGS-OPEN.md) |
| IMPL-048 the adapters agree on row order and stored bytes by coincidence | ✅ **RESOLVED 2026-08-30** — the order of a repository read is a contract now, stated on the ports in both languages and established in application code after hydration, never by `ORDER BY`. Nine Node reads ordered by `rowid`; three PHP reads ordered by nothing; `open_items.all()` and `assets.all()` were sorted in **neither** language's application code and agreed only because UUIDv7 is time-ordered. `RepositoryOrderContractTest` / `repository-order-contract.test.ts` make the store adversarial — every `summae_*` table emptied and re-inserted backwards, so SQLite's scan order is the exact opposite of the documented one — and thirteen reads plus the audit chain have to come back unchanged. The document columns are pinned to `text` (MySQL's native `JSON` is binary and reorders keys), guarded by recording the schema builder itself, since SQLite maps both spellings to the same column and cannot answer the question. **Pinning the type found a live Postgres defect the memo had not predicted:** the audit filter reads into the payload with `->>`, which needs a json value, so nine fixtures crashed on Postgres the moment the column stopped being one — `AuditSql` casts per row now, in the predicate, where it is visible |
| IMPL-049 a posting is several statements and no transaction | ✅ **RESOLVED 2026-12-24** — and it did not need the crash the entry assumed: any *refused* `postVoucher` left its voucher in the books, and the corrected retry then read as a duplicate. A `UnitOfWork` port, required by `Tenant`, and `Tenant.atomically` around every dispatched operation; undo log in memory, transaction in the adapters. Proven by breaking all state-changing operations at every id they draw |
| IMPL-062 parallel writers fork the audit trail | ✅ **RESOLVED 2026-12-24** — 24 parallel CLI calls: 5 refused with `E_UNEXPECTED`, and `auditTrailIntegrity` reporting manipulation permanently. NF-6's own test was one thread. The unit of work takes the tenant's write lock before the first read; a lock not granted is `E_WRITE_CONFLICT`. The same reading found that configuration was written back whole from memory, so one process undid what another had set |
| IMPL-063 the published CLI did not contain the packs it offers | ✅ **RESOLVED 2026-12-24** — `init --pack de` worked from a checkout and failed for everybody who had installed the package, in both languages: the default path led five levels up. The build (npm) and the split workflow (Composer) bring the packs along now. `bin/check-packaging.sh` installs the packed packages into an empty directory and uses them, in CI and before every publish; on its first run it found that the CommonJS half of the npm CLI could not be loaded at all |
| IMPL-064 the CLI kept its books without the pack's account rules | ✅ **RESOLVED 2026-12-24** — `init --pack de` accepted a discount without its VAT correction and a private withdrawal from a GmbH: each composition root had its own list of what a rule bundle holds, and the CLI's was short. One class (`RuleBundle`) knows it now, all of them use it, and `regression/pack-rules-in-force.json` drives the refusals through both CLIs. |
| IMPL-065 an updated Laravel installation never got the new tables | ✅ **RESOLVED 2026-12-24** — Laravel runs a migration once, and the package had one. Every table and column added since then reached new installations only. A second migration brings them up to date, and `ServiceProviderTest` holds that a schema change has one. |
| IMPL-066 the EC sales list and the VAT return put a reversal into different quarters | ✅ **RESOLVED 2026-12-24** — the return used the reversal's date, the list the reversed entry's voucher. One rule (`TaxDates`) answers for both; fixture `reversal-tax-period-ec-sales-list`. |
| IMPL-079 a CLI workspace never got a newer schema | ✅ **RESOLVED 2026-12-24** — `installSchema` ran at `init` and never again, so books of an older version refused every posting after an update. Runs on every open now, both languages. Checked with books made by the published 0.8.0, 0.11.0, 0.12.0, 0.15.0, 0.16.0 and 0.18.0 |
| IMPL-047 two persisted stores are columnar and undeclared | ✅ **RESOLVED 2026-12-24** — format 0.11 declares `fiscalYearPeriods` and `tenantConfiguration`; a stored `allocationScheme` no longer keeps the `actor` who set it, and one stored earlier is dropped on opening. Both persisted-document guards lost their exception lists |
| IMPL-050 the account subtype repertoire and the format disagreed | ✅ **RESOLVED 2026-08-30** — `AccountSubtype` carries a long note on why a closed list beats a free string, and `ACCOUNT_SUBTYPES` a docblock saying it is published because *"a claim nothing checks goes stale"*. Nothing checked either. Format 0.10 added `inventory` and `provision` to both engines and to both shipped packs, the CHANGELOG announced the growth *"from eleven to thirteen"*, and `format.schema.json` went on declaring **eleven** for two weeks with every gate green — 29 accounts in `de` and `us` carried a subtype the format did not know. Invisible because `$defs/module.data` is deliberately open (so pack modules are never held against `$defs/account`) and because the cross-test compares stored accounts between engines without validating them. Schema corrected and `AccountRepertoireTest`/`account-repertoire.test.ts` now hold both repertoires — **and their order**, which is reported to embeddings that build a select — against it in both languages. Found while working the app inbox's F-35, which asked for the smaller thing: `ACCOUNT_TYPES` is now exported beside `ACCOUNT_SUBTYPES` (PHP never had the gap — a native enum enumerates itself, which is why it went unnoticed on the side that erases) |
| IMPL-051 no pack fixture has ever run against a database | ✅ **RESOLVED 2026-08-31** — `--subject=database` swaps the port set by handing `CoreSubject` a builder; the `setup` path honoured it and the pack path did not, because it went through `TenantFactory`, which called `Tenant::inMemory` itself. **Every pack fixture therefore ran in memory in both subjects**, and the entire pack layer — resolver, modules, all three policy kinds — had never once been executed against real persistence. `TenantFactory` takes the port set as an injected argument now, defaulted to `Tenant::inMemory` so no existing caller moves, and both runners pass their builder into it; the setup path additionally builds the `AccountCombinationRegistry` it never constructed. `PackPathPortSetTest`/`pack-path-port-set.test.ts` assert the builder is **called, with the pack data in it** — a green suite cannot show that, because a suite that never runs the code is green too. The acceptance criterion the finding named is met: `de-entgeltminderung-erzwungen-current` can now fail under `--subject=database` |
| IMPL-053 the two languages sort strings differently above the BMP | ✅ **RESOLVED 2026-08-31** — PHP compared domain strings with `strcmp` (UTF-8 bytes = Unicode **code points**), Node with `<` (UTF-16 **code units**). Both docblocks were honest about which one they were; neither noticed the other was the other. They agree across the whole BMP and invert above it, because UTF-16 spells an astral character as a surrogate pair in `D800..DFFF` and therefore ahead of `E000..FFFF`. Account numbers accept every character but whitespace and control characters, partner names accept anything, and both feed `journalExport` streams whose bytes are hashed into the manifest. **The project had already solved this once and forgotten:** `CanonicalJson` carried a private `utf16SortKey`, written precisely because `strcmp` would answer differently from Node, used in one method while every other comparator kept the plain call — a rule with one user is a rule with one exception. One rule now (`Substrate\StringOrder` / `substrate/string-order.ts`), reached from ~40 sites across core, both adapters and both runners, with `StringOrderParityTest` greping the PHP trees (where the wrong comparison is what the language hands you) and a lighter Node twin forbidding `localeCompare` — which `assetSchedule` was using, and *that* one diverged on ordinary mixed-case account numbers with no astral character in sight. Pinned by `determinism/string-order-above-bmp`, which the cross-test runs |
| IMPL-054 PHP read a whole-valued float as "not an integer" at forty call sites | ✅ **RESOLVED 2026-08-30** — `api-parameters.json` says under `types.integer` that `2026` and `2026.0` are the same value and both are accepted; Node gets that from `Number.isInteger` and PHP does not. `Parameters::asInteger` was built to end the `is_int($x ?? null) ? $x : <default>` idiom and its own docblock said so; the migration reached eighteen call sites and stopped, leaving **forty**. The damage was never uniform: `closePeriod` closed the period in Node and raised `E_PERIOD_UNKNOWN` here, so one engine's books moved and the other's did not; `createVoucher` stored `economicYear` on one side of a shared database and dropped it on the other; `gdpduExport` fell back to *all years* here while Node exported the one asked for — over-disclosure on the data carrier handed to a tax auditor. The rule now has one home (`Substrate\JsonNumber`, importable from every layer) and `WholeNumberParityTest` greps the four source trees for the idiom with a reasoned exception list |
| IMPL-055 a JSON object whose keys spell a list was booked as one | ✅ **RESOLVED 2026-08-30** — `json_decode($raw, true)` turns `{"0":a,"1":b}` into an array `array_is_list()` calls a list, so a posting whose `lines` arrived as a numeric-keyed object was **written here and refused by Node**: one engine had a journal entry with a sequence number in its `journalExport` manifest, the other had an empty ledger. It was order-dependent on top of that — `{"1":b,"0":a}` was correctly refused — so whether a voucher was booked depended on how the client sorted its JSON keys. Caught at the JSON boundary, where the distinction still exists (`Substrate\JsonInput`), and narrow on purpose: only the exact sequence `0…n-1` is ambiguous. The first version of the check was **inert**, because `get_object_vars` casts a numeric string key to an int and `"0" !== 0`; `JsonInputTest` pins that trap |
| IMPL-056 the quantity was sign-checked and the unit value was not | ✅ **RESOLVED 2026-08-30** — `unitCost: "-12.50"` posted a stock position of −5,000.00: a negative asset with a matching entry on the change account, a loss the books had not incurred. `marketValue` had the same hole one field over, and it is the one that wins the lower-of-cost-or-market comparison. **Identical in both engines**, which is why nothing could see it — the cross-test and the shared oracle compare the two answers with each other, and both were the same wrong number. Zero stays legal (written-off stock is worth nothing, and nothing is not less than nothing), pinned by `negative-unit-value` |
| IMPL-057 the CLI substituted a plausible default for a broken argument | ✅ **RESOLVED 2026-08-30** — three inline copies of the same three lines, each getting all three failure modes wrong the same way. `--input @typo.json` ran the operation on `{}` and answered `E_ENTRY_TOO_FEW_LINES`, a data error the caller did not have; `--params '[1,2]'` became `{}` in Node and returned `{"rows":[]}` with **exit 0**, a report for input the CLI never read; `--params '5'` left as `E_UNEXPECTED` plus a PHP `TypeError`. One door per language now (`JsonArgument` / `json-argument.ts`), byte-identical messages and exit codes, `rejectedValue` exported from the Node core so the `details` payload can match |
| IMPL-058 the parameter contract stopped one step short, three times | ✅ **RESOLVED 2026-08-30** — `required: true` was declared on fifteen projections and enforced by nothing, because the validator walks the params the *caller sent* and a missing one is exactly what that cannot see: `trialBalance {}` was a complete, authoritative-looking, empty set of books and `journalExport {}` was the whole ledger. The `date` type checked the shape and left whether the date exists to `CalendarDate`, where `2026-02-30` detonated as a raw `InvalidValue` past the catalogue. And every `InvalidValue`/`CurrencyMismatch` from a value object left the dispatcher unclassified, so a 65-character account number reached the CLI as `E_UNEXPECTED`. All three are `E_INPUT_INVALID` now, in both languages; the contract file gained an `absentRequired` rule saying so |
| IMPL-059 an out-of-range period came back as a plausible zero | ✅ **RESOLVED 2026-08-30** — `vatReturn {quarter: 9}` matched no entry and filed 0.00 in every box, while `month: 13` right beside it was refused: the same parameter family, two different readings. `quarter: 0` was worse, because 0 is the sentinel for *no quarter given* — an explicit zero silently meant the whole year. `trialBalance {throughPeriod: 0}` returned a complete, empty trial balance. Range-checked on **presence** now, so absence and zero cannot collapse; deliberately no upper bound on `throughPeriod`, because a fiscal year may have any number of periods and a number past the last one honestly means "all of them" |
| IMPL-060 the JSON and XML output contracts were broken by unvalidated input | ✅ **RESOLVED 2026-08-30** — two limbs, one shape. On the **CLI**, an unknown flag left as an uncaught Symfony `RuntimeException` with a stack trace and exit **255** here and as commander's own line with exit 1 there; `init --dir` on a missing directory printed two raw PHP warnings and then `Call to undefined method Illuminate\Container\Container::basePath()`; a missing workspace was `E_UNEXPECTED`. On the **Z3 data carrier**, a control character in `mediaName` or the tenant name landed in `index.xml` raw — U+0000–U+0008, U+000B, U+000C and U+000E–U+001F are outside XML 1.0's grammar and have no escape, so the DTD-declared document handed to an auditor stopped being XML at that byte. Refused rather than stripped: dropping a character changes what the record says, in the one document whose point is to be a faithful copy |
| IMPL-061 the conformance runner never closed a database connection | ✅ **RESOLVED 2026-08-30** — every fixture opened a fresh connection and the tenant held it for the whole run. Invisible against SQLite `:memory:`, where the database dies with the object; against Postgres each one is a **server-side client slot**. The suite had been sitting just under the default `max_connections` of 100, and three new fixtures pushed it over: the run died from fixture 182 onward with `sorry, too many clients already`, in a cascade that read as 32 unrelated failures. Closed at the start of the next fixture rather than the end of this one, because a fixture may build several tenants and nothing knows when the last is finished with. A leak whose symptom is "the suite is fine until it suddenly is not, at a size nobody chose" is worth closing rather than raising a limit for |
| IMPL-052 PHP escaped the forward slash and Node did not | ✅ **RESOLVED 2026-08-30** — `JSON_UNESCAPED_SLASHES` was set in **two** of the ten PHP encode sites. The eight without it included the persistence hydrator, so on a shared database a stored string containing `/` came out as different bytes from the two engines, and every CLI output path, which is the documented surface. Exactly IMPL-046's shape (`[]` vs `{}`) and invisible for exactly its reason: no fixture had ever put a slash inside a stored string, so nothing compared the one byte that differed. The fixture that finally did was written for an *unrelated* app finding, and the cross-test caught it on its first run — 368 green, 1 red, on the string "Versicherungsprämie 2026/2027". RFC 8785 does not escape the solidus, so Node was right. Both flags now everywhere, and `JsonEncodingParityTest` greps the four source trees so the next `json_encode` cannot be added without them; its one exception (an encode/decode round trip whose bytes never leave the process) fails if it stops being one |

SPEC-004, IMPL-008, the IMPL-005 remainder, IMPL-015 and IMPL-018 were all closed on 2026-08-16, and IMPL-019 +
IMPL-020 were **found and closed** the same day while closing the gate gaps below.

**2026-08-24: the list is being filled from outside.** IMPL-026 did not come from this side at all —
it came from an app embedding summae, which hit it building a fixed-asset screen and wrote it down
as its own F-15. That is the return on dogfooding, and it is also a warning about where our own
tests stop: every asset fixture until now either disposed before the yearly run or never combined
the two, so the suite was green on an ordering that put a credit balance on an asset account. The
other findings that arrived with it are tracked as requirements rather than findings, because they
ask for a capability the library does not have yet rather than reporting one that misbehaves.

### IMPL-035 — both CLIs reported the version they had at 0.1.0 — RESOLVED

**Found 2026-08-27** while releasing 0.15.0, by reading the CLI sources for anything else the bump
should have touched. `implementations/node/packages/cli/src/cli.ts` passed a literal `'0.1.0'` to
commander, and `CliPackage::VERSION` held `'0.1.0-dev'`. Both were written once, at the first
release, and never again: `summae --version` had been wrong since 0.2.0 and stayed wrong through
fifteen releases, in a build whose `package.json` said 0.15.0 on the same disk.

**Two defects, and the second is the worse one.** A stale number is a nuisance — a bug report that
names the wrong version costs one round trip. But the two implementations were stale *differently*,
`0.1.0` against `0.1.0-dev`, so the same question asked of the two CLIs got two answers. That is the
top quality policy broken on the first surface anybody touches, and no cross-test could have caught
it: the cross-test drives `journalExport` over a shared database, and `--version` writes to stdout
without opening a book.

**Why nothing went red — and this is the part worth keeping.** The first answer is the ordinary
one: the suite is organised around behaviour, a version string is not behaviour, no fixture names it
and the walkthroughs call `init`/`op`/`report` but never `--version`. The second answer is better.
The constants were **not** unguarded. `SmokeTest::testAllPackagesAutoload`, written at JOB-000 to
prove the three packages autoload, reached both package markers through
`assertSame('0.1.0-dev', …)` — so bumping either one turned red a test whose stated subject is
autoloading, and the red would have read as a regression rather than as the job it actually was.
A wrong assertion in a test that is about something else does not merely fail to catch drift; it
*defends* the drift, and it does so from a file nobody would think to look in. The smoke test now
asserts that the classes load, which is what it was for.

**A third constant, found the same way.** `CorePackage::VERSION` was `'0.1.0-dev'` too, with no
reader anywhere except that smoke test. It is bumped and held to the same anchor rather than left as
the stale twin of the constant beside it. Deleting it would arguably be cleaner — an unused version
marker is exactly the thing that goes stale — but it is a public constant of a published package,
and removing it is a decision of its own, not a side effect of correcting a number.

**The anchor is the changelog, not the manifest.** Both constants are now asserted against the newest
*dated* heading in `CHANGELOG.md` (`## X.Y.Z — YYYY-MM-DD`). Dating that heading is what makes a
release — `release-notes.yml` refuses to publish without it — so the guard goes red inside the
release commit, at the moment the bumps are due, rather than afterwards. An undated `unreleased`
section deliberately does not move the anchor: between releases both CLIs keep naming the last
version that shipped, which is what the published `package.json` says too. Node's `package.json`
would have been the closer source for Node alone, and that is the point against it — PHP has no
`version` field to read (Composer derives it from the tag), so a per-language anchor would have left
the two free to disagree again, which was half the defect.

**One more thing fell out of the same anchor.** RELEASING.md recorded that
`extra.branch-alias.dev-main` "has to be bumped by hand, in all three", that it was missed at 0.8.0,
and that "nothing catches it, because it affects only how Composer resolves `dev-main` for someone
tracking the branch — never the released tags, and never a test." It is the same class of defect —
a version string with no reader — and the same anchor closes it: `ReleaseVersionTest` derives
`X.Y.x-dev` from the changelog and compares all three. The note in RELEASING.md was corrected rather
than left standing; a document that says nothing catches this is worse than useless once something
does.

### IMPL-034 — the pack manifests were documented as products that do not exist — RESOLVED

**Found 2026-08-27** while adding the `legalForms` module to the two shipped packs, which meant
opening the pack documentation folder and noticing what was *not* a module document.

**What was wrong.** `knowledge/99-pack-docs/de-pack/manifest-de-complete.md` opened with
`packs/de-complete.json · version: 2026.1` and listed eight modules — `de-konten-2026`,
`de-ust-2026`, `de-hgb-bilanz-266`, `de-anlage-euer-2026`, `afa-de`, `de-asset-accounts`, `de-eur`.
None of that exists. The pack is `de`, it was at 2026.6, it bundles ten modules and not one of the
listed ids is among them. `manifest-us-complete.md` was the same document with the same defect. A
reader who followed either — and this folder is the reference work a pack author reads *first* —
would call `createTenant(de-complete)` and get `E_PROFILE_UNKNOWN` for a pack that has been called
something else for months. The `default` pack had no manifest document at all.

**Why the previous repair missed it.** IMPL-031 went through this folder a day earlier and fixed
every module document, then built a guard so the class could not come back. The guard iterates the
manifest's *modules* and requires one document each. The manifest documents are not modules, so
nothing looked at them, and the repair pass did not look either — it was following the guard's
shape. That is the useful part of this finding: a guard does not only prove what it checks, it also
tells the next reader where to stop looking. Its boundary becomes the boundary of attention.

**Fixed** by regenerating all three from the real manifests (id, version, full module list, tax-code
selection, `defaults`/`packPolicy`, the versioning rule), including the `default` pack's first — and
by extending the guard with a fourth rule: every pack has exactly one document carrying `pack:` in
its header, that id and version are the manifest's, and every bundled module id appears in it. It
went red on all three packs before the documents were written, which is the only evidence that a new
rule is worth anything.

### IMPL-033 — an appropriated year kept offering a phantom loss — RESOLVED

**Found 2026-08-27** while building `unappropriatedResult`, the read side of `appropriateResult`
(F-CORE-038). Not reported from outside, and it would not have been: the number it got wrong could
not be read at all.

**What was wrong.** What a year may still appropriate was "the result earned through that year, minus
everything the `result_allocation` accounts carry". Both halves are deliberate — the allocations are
counted over the *whole* journal rather than cut at the year boundary, because a resolution is dated
after the year it appropriates, and cutting them would make every past appropriation invisible and
let the same profit be appropriated twice.

What the formula cannot notice is that it has run past the end. Two years earn 900 and 500; a
resolution naming 2027 carries 1200 forward. 2026's figure is now 900 − 1200 = **−300**, and the
operation reads a negative figure as an unappropriated **loss**: direction flips, `capacity` becomes
300, and a resolution naming 2026 books up to 300 more against a pot that holds 200. One profit of
1400, appropriated 1500.

**The fix is one clamp, not a new formula.** The pot — everything earned, minus everything
appropriated — decides the *direction* and the *ceiling*; the year figure only sizes it. A year
pointing the other way is nothing to appropriate rather than a loss, and no year may exceed what is
actually left. Where the year figure was already right, which is every case that does not run past
the pot, nothing changes — the three shipped appropriation fixtures were green before and after.

**Why it survived.** Every fixture appropriated the whole result of a single year in one go, which
is what a resolution normally does and exactly the case where the year figure and the pot coincide.
It took a *second* resolution over a *third* year's money to separate them, and nothing asked for
that because nothing could see the two figures side by side. The projection is therefore not just
where the defect was found; it is the shape that makes this class of defect findable, and
`appropriation-pot-direction` now pins the case in both languages.

**One thing worth carrying forward** about the fixture format: `expect.result` is reserved for the
whole result of a step, so a projection with a top-level field named `result` cannot be pinned — the
comparison silently compares a string against the entire object. The field is now
`cumulativeResult`, which is the better name anyway, but the collision is a trap for the next
projection that wants an obvious name.

### SPEC-020 — `actorIsAuthenticated` could only ever say `false` — RESOLVED

**Reported from outside 2026-08-25** by the embedding application (its F-30), against 0.13.0, and
the one entry on that list where **the library was not wrong and the answer was still unusable**.

`systemDescription.auditTrail.actorIsAuthenticated` is a constant `false`. Read as *"this library
does not authenticate anybody"* it is exactly right: summae is handed an `actor` string and has no
way to know where it came from. The trouble is what the field is **used for**. The reporting app
puts it into the generated Verfahrensdokumentation under obligation A-1 as "Urheber geprüft:
**nein**" — deliberately, because the alternative is the app asserting something about itself in a
document whose whole point is that the technical part is *read* rather than written. Then the app
grew a login: scrypt in the people register, a signed session cookie, a gate nothing passes but the
login screen. The document went on telling an auditor that the identity behind every entry is
unverified, about an installation where a password had been proved before the actor was ever set.

An understatement in a compliance document is cheaper than an overstatement. It is not free.

**Both wishes were built, because they answer different halves.** `auditTrail.actorAuthentication`
carries `byLibrary: false` — the name that cannot go stale, whatever any embedding does — next to
`declaredByEmbedding` and `method`, which are the embedding's own sentence, quoted. `actorIsAuthenticated`
stays exactly as it was: it was never wrong, only easy to misread, and the note now says which of
the two questions it answers.

**Three states, and the third is the decision.** `true` and `false` are statements; `null` means
nothing was declared, and it survives as `null` all the way to the caller. An unanswered question
and a denial read differently to an auditor, and turning the first into the second is precisely the
error this finding is about — so a malformed declaration (a `method` with no `declared`) is ignored
rather than half-read into a claim nobody made.

**Not stored, and that is the other decision.** It would have fitted the `summae_tenants.config`
record next to the four things SPEC-015 put there, and it does not belong: this describes the
*running installation*, not the books. An embedding that drops its login tomorrow must not leave
yesterday's claim behind in a record that outlives it. So it arrives on every construction, like
the pack does, and in the CLI it lives in `summae.json`.

What summae is doing here is reporting a declaration, not endorsing one — it cannot verify that a
login exists and does not pretend to. That is still worth more than the app writing the line by
hand into the document, which was the outcome the reporter explicitly did not want: a hand-written
technical description is the part that quietly stops matching the software.

### SPEC-021 — `accountSheet` lines could not reach their own entry — RESOLVED

**Reported from outside 2026-08-25** by the embedding application (its F-31), against 0.13.0, while
making the account sheet answer the question it raises on every line: *6000 in debit, against what?*

The projection returned `sequenceNumber`, `entryDate`, `text`, `side`, `money`, `runningBalance` and
the reversal fields — no entry identity and no counter accounts. Both omissions have the same root:
the sheet is an extract of **one** account and knows nothing about the other lines of the entries it
is made of. Correct as a definition, and it left the caller two dead ends. The route to the entry was
`journal` with `fromDate` and `toDate` on the same day, then filtering that day's entries by
`sequenceNumber` — a search where a lookup belongs, for an entry whose identity the caller had two
fields ago. The counter accounts could not be formed at all without the embedding combining figures
of its own, which is the one thing a bookkeeping API should make unnecessary.

Both were built. `entryId` is the identity `journal` publishes and the audit trail records — the sheet
was building its lines from those very entries and dropping it.

`contraAccounts[]` is a **list**, and that is the whole decision: a plain entry has one counter
account, an entry with a tax code has two or more, and a field called "the counter account" would
have to pick one and thereby invent a fact. It is decided **per line** rather than per sheet — on a
debit line the credit accounts answer the question, on a credit line the debit ones — so the same
entry reads differently from the two sheets it appears on. The fixture pins both views of the same
two entries for exactly that reason.

Cheap in the end, and cheaper than it looked: the runner compares **subsets**, so a new field on an
object turns no existing fixture red. What the report called the second, optional half turned out to
be the half only the library can supply.

### SPEC-022 — the hash chain: the premise was wrong, and the correction is the finding

**Opened and closed 2026-08-28.** Recorded as blocked; it was not.

**What it claimed.** That tamper evidence on the audit trail could not be built without amending a
normative rule, quoting `knowledge/50-spezifikation/datenformat.md`:

> `previousEntryHash` (Buchung — Hash-Kette) … **Reader MÜSSEN diese Felder ignorieren, Writer
> DÜRFEN sie in v0.x nicht belegen.**

It then offered two ways out, both product decisions: amend the rule for format 0.8, or take the
format to 1.0.

**Why that was wrong.** The reserved field sits on the **Buchung** — the posting. The obligation it
was written to serve, `docs/gobd-conformance.md` §14 item 5c, asks for something else: *"Tamper
evidence on the audit trail itself … a hash chain (each record carrying its predecessor's hash)
would turn it into something checkable."* **Record**, not posting. Two different chains had
collapsed into one word, and the reservation on one was read as a reservation on both. The trail's
records carry no such rule, so nothing had to be amended and nobody had to decide anything.

**Decided, and built: the chain goes on the trail; the posting's field stays reserved.**

- **Built** (F-CORE-043, format 0.8): every audit record carries `previousRecordHash` and
  `recordHash`, SHA-256 over canonical JSON (RFC 8785), verified by the `auditTrailIntegrity`
  projection. Both languages compute the same bytes, which `make cross` proves rather than assumes.
- **Not built, deliberately:** `previousEntryHash` on the posting. A chain every conforming reader
  is *instructed to ignore* is evidence for nobody, and neither escape route earns its cost today —
  amending the rule changes what the format promises to everyone already reading it under the old
  one, and 1.0 is a statement about stability that a hardening has no business forcing. It becomes
  ordinary work the day the format goes to 1.0, and the trail's chain covers the obligation that was
  actually open in the meantime.

**Two things the build found that the finding could not have.** The audit trail has an erasure hole
(`eraseFor`, F-CORE-040, the right to be forgotten), and a naive chain makes a **lawful erasure
indistinguishable from a manipulation** — worse, it breaks the chain permanently at that point, so
every later verification reports tampering that never happened. An erased record therefore leaves a
**shell** that keeps both hashes and nothing else. And the `knex`/`laravel` adapters did not chain
at all until they were changed: the conformance suite ran green against the database subject because
no fixture reached the chain. `core/audit-hash-chain` does, in both subjects, and it fails without
the adapter change — checked by reverting it.

### IMPL-032 — the `default` pack cannot produce a statement, and did not say so — RESOLVED

**Found 2026-08-26** while checking whether the appropriation defect (IMPL-030) reached all three
shipped packs. It did not, for a reason worth recording: `default` ships **no mapping module at
all** — no balance sheet, no income statement, no cash-basis categories — while shipping the
accounts they would need.

That is the right answer and not a gap. A jurisdiction-free chart has no lawful statement layout it
could bring; every gliederung is somebody's law, and inventing one would be the `default` pack
claiming a jurisdiction it exists to avoid.

**What was wrong is how a caller found out.** `balanceSheet` requires `mapping`, so the refusal was
`balanceSheet requires the parameter "mapping"` — which reads as *you forgot something*. Pass one
anyway and the next refusal is `mapping "x" is not loaded`, which reads as *you named the wrong
one*. Neither says *this pack ships none, load one*. For an application, and much more for an
agent, that is the difference between a dead end and an instruction.

The refusal now distinguishes the two situations and carries `available` either way — the ids this
tenant could pass, empty for `default`. No new mechanism was needed for the honest answer: a tenant
that reports `mappings: []` through `tenantConfiguration` has already said it, and the fixture
`default-pack-has-no-mappings` pins that the projection and the error agree. Documented in the
manual's pack list and in the pack's own README, both of which a reader reaches before an error.

Deliberately **not** built: letting a pack declare which projections it equips. That would be a new
kind of statement about a pack (the `packPolicy.vatPeriods` shape), and the data to answer this
question already exists. If a second question of that kind turns up, it is worth revisiting.

### IMPL-031 — the pack docs described a product that does not exist — RESOLVED

**Found 2026-08-26** while repairing the balance-sheet mappings (IMPL-030) and looking for every
place that had to be corrected with them. `knowledge/99-pack-docs/` is the reference work for
whoever builds or audits a pack — one file per module, position by position. Nothing held it
against the modules, and the drift was total rather than detailed:

- **Every one of the eight `de` module documents named a module id the pack does not have**
  (`de-konten-2026` for `de-konten`, `de-hgb-bilanz-266` for `de-bilanz`, `afa-de` for `de-afa`, …).
- The **`de` balance sheet** listed positions `A`, `B.I`, `B.II`, `B.III` / `A`, `C.1`, `C.2`, `C.3`
  where the module ships `A.I`–`A.V` and `P.A1`–`P.D` — not one key in common.
- The **`us` balance sheet** had the two sides of the chart **swapped**: equity documented at
  2000–2499 and payables at 3000–3099, the exact opposite of the module. Eleven of eleven rows wrong.
- Four `us` documents stated a version the module had moved past; `de-guv` was missing three
  positions and `de-euer` one; five modules had no document at all, and the `default` pack had no
  folder.

They read as design notes written before the modules were built and never reconciled. **A reference
work that is wrong is worse than none: it is believed** — and this one is what somebody builds the
next pack from.

**Resolved by making the checkable parts checked.** Headers, position tables and the folder READMEs
are now derived from the modules; the prose was kept, since a document may well call a position
something clearer than the module's own label. Five documents were written, among them the
`default` pack's first two — which is also where IMPL-032 became visible enough to record.

The guard is `PackDocsTest` / `pack-docs.test.ts`, identical in both languages, three rules that a
pack author can satisfy without guessing: every shipped module has exactly one document, found by
its own `id:` header; that header states the module's real kind, id and version, so a version bump
cannot land without the document being opened; and every mapping table names each position of its
module with the accounts that position really claims. Verified red against the old content in both
languages.

One lesson about the guard itself: its first version had a dangling `else` and therefore checked
only single account numbers, not ranges — it reported four rows where there were thirty-one. A test
that passes for the wrong reason is the failure mode a documentation gate is most prone to, because
nobody rereads what turned green.

### IMPL-030 — both shipped packs hid the appropriation entry from the balance sheet — RESOLVED

**Reported from outside 2026-08-25** by the embedding application (its F-32), measured against
0.12.0: *"the result of a year is never carried forward, and the next year's balance sheet says it
was."* Books with three entries and a result of 900.00 —

```
incomeStatement 2027 → netIncome 0.00, positions []
balanceSheet    2027 → P.A2 "Jahresergebnis" 900.00
journal         2027 → count 0
```

— two reports of the same empty year, disagreeing. The report proposed carrying the result at
`closeFiscalYear`, or failing that a balance sheet that distinguishes this year's result from what
was carried in.

**Both proposals were wrong, and the second was nearly right.** The engine has been correct since
v0.3 and says so in `api.md`: a balance sheet is a snapshot, the `includesNetIncome` position holds
the **cumulative** result, and that is precisely what makes it balance without closing entries —
the same deliberate choice that makes the carry-forward implicit for *every* balance-carrying
account. Carrying the result by posting would have made the result the one exception.

And distinguishing the two was already built, in v0.4, as F-CORE-024/SF-25: appropriating profit is
a **resolution**, not a calculation (§ 29 GmbHG, § 174 AktG — distribute, reserve or carry forward
is not a library's decision), so it arrives as an ordinary entry, `result_allocation` account
against retained earnings, and the position then reports the result *not yet appropriated*. The
packs even ship the accounts: `de` 2300/2100, `us` 3300/3100.

**What was actually broken was the product data.** `de-bilanz` claimed 2000–2499 wholesale, which
swallowed 2300 next to 2100; `us-gaap-balance-sheet` claimed 3000–3999, swallowing 3300 next to
3100. The two lines of a correct resolution therefore cancelled each other *inside one position*.
Measured on the shipped `de` pack:

```
post 2300 → 2100  900.00        (the documented path, booked correctly)
balanceSheet 2027 → P.A1 0.00 | P.A2 "Jahresergebnis" 900.00     ← unchanged
```

The only visible effect of a correct entry was a new zero row. With the range cut around the
account and nothing else altered, the same books report `P.A1 900.00 | P.A2 0.00`, and 2026 is
untouched.

**Why nothing caught it, which is the part worth keeping.** The schema validates shape, not
meaning. `PackCompletenessTest` checked that profit-and-loss accounts are assigned, which a balance
sheet legitimately does not do. And every fixture covering SF-25 brings a **mapping of its own**
that gets it right — mechanism proven on inline data says nothing about the data shipped with the
product. Both gaps are closed: the completeness guard now requires each `result_allocation` account
to sit in the result position and nowhere else (verified red against the old mapping in both
languages), and `de-profit-appropriation` drives the path over the shipped pack, dating the
resolution in the *following* fiscal year — which is also why `closeFiscalYear` could never have
done this on anyone's behalf.

`E_MAPPING_OVERLAP` is why the repair is a cut rather than an addition, and presumably why it was
missed: adding the account to the result position without cutting the wholesale range is an error.

Left open by this finding, recorded separately: the pack documentation describing these mappings is
stale in its own right (IMPL-031), and the `default` pack ships no mapping at all (IMPL-032).

### IMPL-026 — a yearly run before a mid-year disposal left the asset account below zero — RESOLVED

**Found by the embedding app, not by us** (its `FINDINGS.md`, F-15), and it is the only finding on
its list where the books came out wrong rather than merely incomplete.

Acquire 3.600,00 on 15 January over 36 months, `runDepreciation({ fiscalYear: 2026 })`, then
`disposeAsset({ disposedOn: '2026-09-30', proceeds: 2.000,00 })`. Expected a carrying amount of
2.400,00 and a loss of 400,00. What happened: the disposal wrote off 3.600,00, booked a loss of
1.600,00, and left the asset account at **−1.200,00**.

Two readings of "how much is already depreciated" disagreed. The yearly run books the whole year in
**one entry dated 31 December** and records twelve plan months against it. `catchUpDepreciation`
(IMPL-022) asks the **plan**, finds every month recorded, and books nothing — correct.
`bookValueAt(disposedOn)` asked the **posting dates**, saw the 31 December entry as later than
30 September, ignored it, and reported the full acquisition cost as still carried. So the write-off
was computed against a ledger state that no longer existed.

The fix is one argument: the disposal reads `bookValueAt(null)`, the whole ledger. What made it the
obvious answer rather than a choice is that **every other caller in the service already did that** —
the write-down, the special depreciation, the usage report, the traces, all of them ask for the
accumulated depreciation without an as-of. The disposal was the only as-of query in the file, and it
is the one place where an as-of query cannot be right: what leaves the account has to equal what
stands on it, or the account cannot reach zero. That is F-AST-004, and the fixture pins the trial
balance rather than the asset's own numbers for exactly that reason.

**What was deliberately not changed.** The disposal year's depreciation is not re-apportioned to the
disposal month. Under the fix the year keeps its twelve months of depreciation and the disposal takes
the difference into its result — 1.200,00 depreciation + 400,00 loss, against 900,00 + 700,00 if the
three months after the disposal were given back. The income statement carries the same 1.600,00
either way, and the split is a *jurisdiction's* answer: Germany apportions monthly, US conventions
use half-year or mid-quarter. IMPL-022 already recorded that reasoning for the catch-up direction and
left it to the pack; taking it back in the core here would have made the same mistake IMPL-025
describes, one direction over.

**Where our own coverage failed.** Twelve asset fixtures, and not one of them ran a yearly
depreciation *before* a mid-year disposal. Each half was tested; the order was not. The new fixture
pins the order, not the arithmetic.

### IMPL-025 — the pool-disposal rule was German law inside the core — RESOLVED

Roland's catch, and the sharpest finding of the day: fixing IMPL-019 I wrote „a pooled asset keeps
depreciating after disposal" straight into `runDepreciation` as `route !== 'pool'`. That is not a
property of pooling — it is **§ 6 Abs. 2a Satz 4 EStG**, one jurisdiction's answer. The UK and
Australia do the opposite: disposals are taken out of their pools. So every future pack with a
pooled de-minimis regime would have inherited the German answer silently — the exact mistake SPEC-004
had already fixed for the pool *period*, one line further down in the same file.

It is now `poolReducedOnDisposal` in the depreciation module, conditionally required next to
`poolMax` in the schema (like `poolYears`), and refused rather than defaulted: a pack that opens a
pool must answer both questions. `de-pack` says `false` (§ 6 Abs. 2a), and the two fixtures
`pool-unaffected-by-disposal` / `pool-reduced-on-disposal` drive the same sequence through both
answers — the same core, two results.

**The lesson generalises:** the litmus test in `CLAUDE.md` ("does your code cite a statute → wrong
layer") catches statutes that are *quoted*. It does not catch a statute that has been silently
translated into a condition. Both my IMPL-019 fix and its comment read as mechanism; only the
question "would another country answer this differently?" exposes it.

### IMPL-024 — pooled assets reported a carrying amount of zero — RESOLVED

`bookValueAt` short-circuited to zero for every route except `capitalize`. True for an immediately
expensed asset, which was never capitalised — false for a pooled one, which sits on the pool
account and is written down over the pack's term. The fixed-asset schedule (F-AST-005) therefore
reported zero book value for assets that are in the balance sheet with a real one. Invisible while
nothing consumed the value for pooled assets; the IMPL-021 write-off consumed it, and the disposal
of a pooled asset under a `poolReducedOnDisposal: true` pack wrote off nothing at all.

### IMPL-023 — a machine entry cannot carry a required dimension — RESOLVED

Found when the disposal catch-up started booking depreciation in `edge-errors`, whose rule module
makes a cost centre mandatory for 4000–4999. `postMachineEntry` builds its lines itself and has no
dimension to give, so any tenant that puts a mandatory dimension on the depreciation account cannot
run depreciation **at all** — neither the regular run nor the catch-up. Pre-existing, not caused by
this work; the fixture dodges it by moving the account out of the range.

**Decided: the asset carries its dimensions.** `acquireAsset` takes `dimensions`, the asset stores
them, and every machine entry about it — acquisition, the regular run, the disposal catch-up, the
disposal itself — books every line with them. Both persistence adapters carry them through the
round trip, so a restart does not silently make depreciation impossible again.

Why not the alternatives:

- *Exempt machine entries from dimension constraints* would have been wrong on the merits.
  Depreciation is exactly the kind of expense cost accounting wants per cost centre — exempting it
  guts the constraint at the one place it matters most.
- *A default dimension in the rule module* answers "which cost centre?" once for every asset in the
  company, which is not an answer anyone would want.
- *Leave it to the pack to keep such accounts out of dimension ranges* would have made the pack work
  around a core limitation.

The chosen way is also plain fixed-asset practice: an asset belongs to a cost centre and its
depreciation belongs there with it — a master-data fact, not a jurisdiction's rule, so it stays in
the core without repeating the IMPL-025 mistake.

### IMPL-022 — the disposal does not catch up depreciation to the disposal date — RESOLVED

> **Resolved 2026-08-16.** `dispose` now books the depreciation that is due before it writes
> anything off. Which months are due follows the schedule's own convention — a plan month falls due
> on its last day, exactly as `monthTarget` reads it for the regular run — so no new rule enters the
> core. **Deliberately left to the pack:** whether the month an asset leaves in counts as a whole
> month is a jurisdiction's answer (Germany grants it, US conventions are half-year or mid-quarter),
> so an asset disposed mid-month gets no depreciation for that month today. That is the honest
> limit, and it is the same shape as IMPL-025 — the moment we answer it in the core, we have written
> law again. Original finding:

Fallout from fixing IMPL-021, and visible only because the write-off exists now. `bookValueAt`
reports what has actually been **booked**, not what would be owed up to that date; the yearly
`runDepreciation` books on 31 December. Dispose an asset on 30 June without running depreciation
first and the carrying amount written off is the one from the start of the year — the loss is
overstated by exactly the pro-rata share, and the expense lands in the disposal account instead of
in depreciation.

Deliberately not fixed along the way, because it is a second decision rather than a missing line:
`dispose` would have to trigger a partial depreciation run of its own, which makes one operation
write two economically different entries and raises its own questions (which voucher? what if the
period is already closed? what if the caller *wants* to book depreciation separately, as the
period-wise `runDepreciation(fiscalYear, period)` path suggests). The honest interim state: run
depreciation up to the disposal period first, then dispose. `pool-unaffected-by-disposal` does
exactly that and says so.

### IMPL-021 — asset disposal never writes off the carrying amount — RESOLVED

> **Resolved 2026-08-16.** `dispose` now books the whole event: the carrying amount is credited
> off the asset account, and the difference between proceeds and book value goes to the pack's
> `disposalProceedsAccount` (gain) or `disposalLossAccount` (loss) — the two accounts the resolver
> had been requiring and nothing had been booking. A scrapping without proceeds is the loss case;
> a fully depreciated asset scrapped for nothing books no entry at all rather than an empty one.
> Pooled assets are exempt, because IMPL-019 established that the pool is not reduced when an item
> leaves. The write-off is a single credit against the asset account because this core depreciates
> *net* — there is no accumulated-depreciation account to reverse. Original finding:

`dispose` sets the asset's status and, if proceeds were passed, books exactly one entry:
`bankAccount → proceedsAccount`. The asset account is never relieved. Two consequences, both
silent:

- A disposed asset **stays in the balance sheet at its carrying amount**, forever. The fixed-asset
  line keeps something the company no longer owns.
- The proceeds land as income **in full**, instead of as a gain or loss against book value. Sell a
  machine with 1500.00 book value for 2000.00 and the books show 2000.00 income rather than 500.00
  gain — profit overstated by exactly the carrying amount.

`disposalProceedsAccount` and `disposalLossAccount` are declared in the pack, and the resolver
*requires* them (I3, `E_PACK_UNRESOLVED_REF` if missing) — but no code path books either of them.
`proceedsAccount` comes from the caller's input instead.

**Not fixed unilaterally**, because the fix is a design decision, not a missing line:
1. **Which entry?** The customary form nets it — `bank + accumulated depreciation → asset +
   gain/loss` — but that presumes gross presentation with an accumulated-depreciation account,
   and this core depreciates by crediting the asset account directly (net presentation). So the
   entry is `bank → asset (carrying amount)` plus the difference to `disposalProceedsAccount` or
   `disposalLossAccount`.
2. **Depreciation up to the disposal month** would have to run first, otherwise the carrying
   amount being written off is stale. Today `runDepreciation` is a separate call.
3. **The pool must be exempt** — IMPL-019 just established that the pool is not reduced when an item
   leaves. So this is `route === 'capitalize'` only, and the two rules must not collide.
4. **Are the pack accounts mandatory or is the input override kept?** Today's `proceedsAccount`
   input parameter is documented and used by fixtures.

**How it escaped the sweep that found IMPL-019/IMPL-020:** F-AST-004 *has* a `covers` link, so it never
showed up in the list of uncovered requirements. The fixture it points at (`edge-errors`) only
exercises the error paths — `E_ASSET_UNKNOWN`, `E_ASSET_DISPOSED`, and `status: "disposed"`. It
asserts no booking at all. A `covers` link means "some fixture names this requirement", not "this
requirement is checked" — the sweep needs a second pass over the linked ones, not just the
unlinked.

The fixture `pool-unaffected-by-disposal` written on 2026-08-16 records the wrong behaviour in one
row (the disposed machine still standing at 2400.00) and says so inline, so the fix has to change
it visibly rather than silently agreeing with it.

### IMPL-019 / IMPL-020 — found by asking which requirements have no test

Neither came from a bug report; both came from listing the requirements (`30-anforderungen/`)
against the `covers` fields of the fixtures and then checking, for each requirement without a
link, whether the capability exists in the code. That separates two very different things: not
built yet (no finding — six requirements are in that group and the handbook claims none of them)
versus **built and unwatched**, which is where these two sat.

- **IMPL-019** — `runDepreciation` skipped every disposed asset. Correct for a single asset, wrong
  for a pooled one: F-AST-006 requires the pool to be written off on its fixed schedule
  *unaffected by disposals*, and the jurisdiction behind the rule states it outright — the pool is
  not reduced when an item leaves. The effect was silent and directional: too little depreciation
  and too much profit, for every remaining year of the term. Fixed in both languages by exempting
  `route === pool` from the skip; the disposal still books its proceeds.
- **IMPL-020** — `supplierTaxationMethod` sat in `format.schema.json` as `enum ["accrual","cash"]`,
  in `datenformat.md` with F-TAX-007 next to it, and in both `Voucher` classes — but the PHP
  constructor call passed a literal `null` for it and the Node object literal omitted it, so no
  caller could ever set it. The field decides whether input tax is deductible on invoice or only
  on payment. An unknown value is now rejected rather than dropped: storing null silently would
  read as "supplier taxes on accrual", which is the answer that permits the earlier deduction.

### IMPL-018 — four error codes fall through to exit code 1 — RESOLVED

> **Resolved 2026-08-16.** The four codes were appended to `ExitCodes`/`exit-codes.ts` (49–52),
> together with `E_AMOUNT_SCALE_MISMATCH` (53): it is declared in the catalogue but not yet
> thrown anywhere, and mapping it means the new guard test can demand the *whole* catalogue
> without an exception list — an exception list would be the same hole again. Nothing was
> renumbered. The missing piece was never the four entries but the comparison: `ExitCodesTest`
> (PHP) and `exit-codes.test.ts` (Node) now parse `testing/testsuite/fehlerkatalog.md` and fail
> when a catalogued code maps to `1`, when two codes share a number, or when an insertion shifts
> the anchors (10 / 45 / 53).
>
> The reservation below — that the numeric mapping needs a knowledge-base decision the way
> `E_INPUT_INVALID` did — turned out not to apply: the catalogue carries *names*, not numbers
> (the number is the position in the append-only list), and all five codes were already in it.
> So no knowledge-base change was needed, and the fix is code + guard.
>
> **The gap in the other direction is closed too.** `E_NOT_IMPLEMENTED` had an exit code (44)
> and a handbook entry but no catalogue row — invisible to every machine check, including the
> guard above. The catalogue's line is not "domain errors" but *everything a caller can rely on*
> (which is why the pure CLI code `E_WORKSPACE_INVALID` is in it), so the row was missing, not
> withheld. It was added in the knowledge base on 2026-08-16 and mirrored here; both guards now
> compare the two lists **as sets**, so neither direction can drift. 44 codes, covering each
> other exactly.
>
> Original finding:

Found while checking the handbook's error catalogue against the code. `E_SETTLEMENT_EXCEEDS_ENTRY`
(new with R-1) and the three pack-composition codes `E_PACK_UNRESOLVED_REF`, `E_PACK_INCOHERENT`
and `E_POLICY_INVALID` are thrown by the core but are not in the `CODES` list that
`exitCodeFor`/`ExitCodes` maps, so they return `1` — which the CLI documents as *unknown error*,
i.e. indistinguishable from a summae bug. It hits `summae init --pack …` (all three pack codes)
and every settlement that over-claims its entry.

The JSON on stderr still names the code, so nothing is lost for a human reader; a script that
branches on the exit code cannot tell these four from a crash.

**Not fixed unilaterally**, because it is not a code-only change: the list is **append-only and
identical in both languages**, and the numeric mapping is part of the error catalogue in the
knowledge base (the same route `E_INPUT_INVALID` took, exit 45). Appending four entries in
`exit-codes.ts` + `ExitCodes.php` would be mechanical; the catalogue entry is Roland's call.
Documented in the handbook meanwhile, so the gap is at least visible to users.

The **entire Round 1 backlog (R-1 … R-12) is closed** as of 2026-08-16 — the twelve defects the
two adversarial probing agents turned up on 2026-08-15. Per-item write-ups:
the Node-side section below.

Format per finding:

```
## F-XXX: short title
- **Job:** JOB-NNN
- **What:** description of the contradiction / gap
- **Where:** file(s) + section in spec/fixture/model
- **Chosen behavior:** what the implementation does now
- **Proposal:** recommendation for spec v0.3
```

---

## SPEC-001: No error code for unknown voucherId — ✅ RESOLVED

> **Resolved.** The proposed dedicated code was introduced: `E_VOUCHER_UNKNOWN` is in the
> error catalogue and in the exit-code table (`ExitCodes.php` / `exit-codes.ts`), and
> `testing/testsuite/fixtures/core/voucher-unknown.json` pins it. Original finding:

- **Job:** JOB-003
- **What:** `E_ENTRY_NO_VOUCHER` is defined as "voucherId missing". For a
  *set but unknown* voucherId no code exists; no fixture covers the case.
- **Where:** fehlerkatalog.md (E_ENTRY), api.md (post)
- **Chosen behavior:** an unknown voucherId is also reported as
  `E_ENTRY_NO_VOUCHER` (reference check step 2, before accounts).
- **Proposal:** either pin it down explicitly that way or introduce a dedicated code
  `E_VOUCHER_UNKNOWN` + fixture.

## SPEC-002: E_ENTRY_NOT_FINALIZED in api.md, but not in the error catalog — ✅ RESOLVED

> **Resolved in spec v0.5.** The code was dropped from the spec rather than added to the
> catalogue: `reverse` is status-independent, which is what the implementation already did.
> Original finding:

- **Job:** JOB-003
- **What:** api.md lists `E_ENTRY_NOT_FINALIZED`* for `reverse` (with footnote
  "decision open question 5"); the error catalog (29 codes, all with
  fixtures) does not know it. Fixture finalize-reverse-period reverses a
  *non*-finalized reversal posting successfully.
- **Where:** api.md (ledger table) vs. fehlerkatalog.md vs. finalize-reverse-period.json (Step 9)
- **Chosen behavior:** `reverse` is permitted independent of status (follows
  fixture + catalog).
- **Proposal:** resolve the footnote in api.md — remove the line from the error
  column or define the behavior for `entered` explicitly.

## SPEC-004: Account resolution for asset postings not specified — ✅ RESOLVED

> **Accounts: resolved.** The proposed keys became a pack module of their own — `kind:
> assetAccounts` (`pack-library/de-pack/assets/`, `pack-library/us-pack/assets/`) supplies the
> acquisition counter account, the depreciation expense account and the low-value-asset
> account as pack data, not as a name-matching fallback.
>
> **Pool period: resolved 2026-08-16.** The depreciation module gained `poolYears` on each
> `gwgThresholds` row; `AssetService` reads it and spreads the cost over exactly that many years
> (`poolYears × 12` plan months). The number that used to be compiled in — five years, one
> jurisdiction's rule — is now `de-afa`'s data; `us-macrs` carries `null` because the de-minimis
> route there is an outright expense, not a pool. Three guards, so the field cannot rot:
> `$defs/depreciationData` in the schema makes `poolYears` **conditionally required** wherever a
> `poolMax` is declared (validated for every shipped module by the pack-library schema test in
> both languages, with an explicit teeth check that a range without the field is rejected);
> `AssetService` refuses with `E_PACK_INCOHERENT` rather than defaulting, which covers hand-fed
> rule data that never passed a pack; and the conformance fixture `assets/gwg-pool-period`
> declares **three** years instead of the German five, so the old hard-coded behaviour would fail
> it loudly (36 plan months vs. 60, 300.00 depreciation vs. 180.00).
>
> Found while writing it: the **statute-citation guard has teeth**. The first version of the new
> comment named the paragraph and turned `no-jurisdiction-text.test.ts` red — which is exactly the
> mechanism working, and the reason it did not catch the original defect (the old comment named no
> paragraph, only the number 5).
>
> **Deliberately not built:** a pool with a *rate* instead of a *period* — the UK style, where a
> pool is written down at a percentage per year and never fully closes. That needs a method
> discriminator on the threshold, and no shipped pack has the case. Noted here so the next
> jurisdiction knows it is an extension, not a bug.
>
> Original finding:

- **Job:** JOB-009
- **What:** acquireAsset/runDepreciation generate postings, but neither spec
  nor rule-module data name the counter account (cash account), depreciation
  expense account or low-value-asset immediate-write-off account. The fixtures
  expect 1200/4830/4855.
- **Where:** assets-modell.md, api.md (Assets), gwg-and-depreciation.json
- **Chosen behavior:** rule-module keys `acquisitionCounterAccount`/
  `depreciationExpenseAccount`/`gwgExpenseAccount`; fallback convention:
  the single bank account, expense account by name part ("AfA"/"GWG").
- **Proposal:** add the keys to the rule-module spec; add fixtures.

## SPEC-005: journal-export-z3 vs. audit-trail — manifest streams contradict each other — ✅ RESOLVED

> **Resolved.** The contradiction is gone: `testing/testsuite/fixtures/io/journal-export-z3.json` now
> expects `formatVersion "0.4"` and `streams: [journal, accounts, vouchers, auditLog]` — the
> audit trail is always part of the export — and the schema declares `streams`/`hashAlgorithm`.
> Original finding:

- **Job:** JOB-011
- **What:** journal-export-z3 expects exactly [journal, accounts, vouchers]
  (even though post/finalize generate audit entries), audit-trail (v0.3) exactly
  [..., auditLog]. In addition journal-export-z3 expects formatVersion "0.2"
  (spec is v0.4), and the schema manifest does not know `streams`/`hashAlgorithm`,
  which the fixture requires.
- **Where:** journal-export-z3.json, audit-trail.json, schema/format.schema.json
- **Chosen behavior:** auditLog stream only on a real change history
  (actions beyond created/finalized); formatVersion fixed at "0.2";
  manifest validation limited to schema-known fields.
- **Proposal:** re-cut journal-export-z3 as a v0.4 fixture
  (auditLog always, formatVersion current), extend the schema manifest with
  streams/hashAlgorithm.

## SPEC-006: E_COSTING_RUN_UNKNOWN missing from the catalog — ✅ RESOLVED

> **Resolved.** The proposed code was added: `E_COSTING_RUN_UNKNOWN` is in the catalogue and
> the exit-code table, pinned by `testing/testsuite/fixtures/costing/costing-run-unknown.json`.
> Original finding:

- **Job:** JOB-010
- **What:** releaseCosting/costAllocationSheet with an unknown runId has
  no defined error code.
- **Chosen behavior:** dedicated code `E_COSTING_RUN_UNKNOWN` (analogous to
  E_OPENITEM_UNKNOWN).
- **Proposal:** add it to the error catalog + fixture.

## SPEC-007: balanceSheet side assignment by root order — ✅ RESOLVED

> **Resolved.** The proposed explicit field was introduced instead of relying on root order:
> `format.schema.json` `$defs/mappingPosition` declares `side: assets|liabilitiesAndEquity`
> at the root node, and `BalanceSheetProjection` / `balance-sheet.ts` read it. Original finding:

- **Job:** JOB-008
- **What:** the spec does not define which mapping root is assets and
  which is liabilities-and-equity; the fixtures consistently use [assets, liabilities].
- **Chosen behavior:** first root position = assets (debit−credit),
  all others = liabilities-and-equity (credit−debit).
- **Proposal:** `side: assets|liabilitiesAndEquity` on the mapping root node.

## SPEC-003: No error code for "fiscal-year close with non-finalized postings" — ✅ RESOLVED

> **Resolved.** The proposed dedicated code was introduced rather than reusing
> `E_PERIOD_OUT_OF_ORDER`: `E_FISCALYEAR_UNFINALIZED_ENTRIES` is in the catalogue and the
> exit-code table, pinned by `testing/testsuite/fixtures/core/fiscalyear-close-guard.json`.
> Original finding:

- **Job:** JOB-003
- **What:** api.md requires for `closeFiscalYear` that "all postings are
  finalized", but defines no code for the violation; no fixture.
- **Where:** api.md (period semantics, closeFiscalYear)
- **Chosen behavior:** `E_PERIOD_OUT_OF_ORDER` (the same code as for
  open periods — "close precondition violated").
- **Proposal:** consider a dedicated code `E_FISCALYEAR_UNFINALIZED_ENTRIES`
  or document the reuse.

## SPEC-C01: Timestamp serialization not canonical across implementations — ✅ RESOLVED

> **Resolved (2026-06-20):** canonical format introduced — UTC, RFC 3339 with
> a fixed millisecond place and `Z` (byte-identical to JS `toISOString`). PHP:
> new helper `Summae\Core\Substrate\Timestamp::canonical()`, used for `recordedAt`
> (JournalEntry + DB column `recorded_at`), `at` (AuditRecord) and `exportedAt`
> (journalExport). Node already produced the format. The bidirectional cross-test
> has since compared the **full** journalExport **byte-exactly** (incl.
> contentHashes + exportedAt), without any exception — 44/44 in both directions.
> No fixture pinned the timestamps, hence no conformance change. Spec note
> for `determinismus.md`: pin down the canonical timestamp format.

- **Job:** Node-M4 (SF-15 cross-test, both directions)
- **What:** PHP and Node serialize the timestamps `recordedAt` (posting) and
  `at` (audit) **differently**: PHP as ATOM with the offset preserved and without
  milliseconds (`2026-06-07T12:00:00+02:00`), Node via `toISOString` as UTC with
  milliseconds (`2026-06-07T10:00:00.000Z`). **Same moment, different
  notation.** Only noticeable in the bidirectional cross-test: in PHP→Node Node
  passes PHP's string through verbatim (fits), in Node→PHP PHP reformats on read
  via `DateTimeImmutable` → the inline fields *and* the derived
  `manifest.contentHashes` (sha256 over the raw stream bytes) diverge. The
  conformance suite tolerates it (normalized comparison); strict cross-impl
  byte equality does not.
- **Where:** `determinismus.md` (timestamp format not pinned); PHP
  `JournalEntry`/`AuditRecord` (ATOM via `DateTimeImmutable`), Node
  `recordedAt`/`at` as a raw string.
- **Chosen behavior:** the cross-test (`cross-read.ts`) compares `at`/
  `recordedAt` as an **instant** (normalized to UTC/ms) and leaves the format-
  dependent `contentHashes` + the volatile `exportedAt` out; all remaining
  fields byte-exact. Proves data parity, not notation equality.
- **Proposal:** pin a **canonical timestamp format** in `determinismus.md`
  (e.g. RFC 3339, UTC `Z`, fixed milliseconds) and pull both
  implementations onto it — then the `contentHashes` also match
  byte-exactly in both directions.

## SPEC-008: `format.schema.json` `mappingPosition` omits `includeNonCash` — ✅ schema extended

> **Resolved (2026-06-23):** `$defs/mappingPosition` now declares
> `includeNonCash` (`{ "type": "boolean" }`) — the schema matches the engine.
> **Still open (separate question):** pack-library JSON is not validated against
> the schema at all (only journalExport streams + manifest are). Whether to add
> schema validation for the pack-library (the third-party extension surface) is its
> own decision — this drift slipping through unnoticed is the argument for it.

- **Job:** us-pack build (2026-06-23)
- **What:** the cash-basis projection reads a position-level flag `includeNonCash`
  off the mapping leaf (`Policies/Projection/Mapping/Mapping.php` → `CashBasisProjection`
  R7: non-cash categories such as depreciation count without a cash flow). The us-pack
  module 5 (`us-schedule-c-2026`, kind `cash-basis-categories`) sets `includeNonCash: true`
  on its depreciation line (L13) per the module spec. But the normative
  `testing/testsuite/schema/format.schema.json` `$defs/mappingPosition` does **not** declare
  `includeNonCash` and carries `additionalProperties: false` — by the schema the field
  is illegal on a mapping position.
- **Where:** `testing/testsuite/schema/format.schema.json` (`$defs/mappingPosition`);
  `pack-library/us-pack/mappings/us-schedule-c.json`; core Mapping importer +
  `CashBasisProjection`.
- **Chosen behavior:** shipped `us-schedule-c-2026` with `includeNonCash: true` per the
  module spec and the engine that consumes it. Not currently breaking — pack-library JSON
  is loaded content-based (never validated against `format.schema.json`: `validate.py`
  skips module/pack files; `SchemaValidationTest` validates only journalExport streams +
  manifest), so the module resolves and runs green in both languages. First shipped
  `cash-basis-categories` module (the de-pack never shipped an EÜR mapping), hence the
  first time the gap surfaces.
- **Proposal:** extend `$defs/mappingPosition` with `"includeNonCash": { "type": "boolean" }`
  (meaningful only for `cash-basis-categories`) so the normative schema matches the engine
  before any move to schema-validate pack modules. Shared schema artifact — applies to Node too.

## SPEC-009: `cashBasisReport` hard-codes a German VAT-passthrough treatment — ✅ resolved

> **Resolved (2026-06-24):** the hard-coded German strings are gone from the core. Tax
> accounts flow through the cash-basis result **only where the pack's mapping maps them**
> (label from the mapping leaf); unmapped tax accounts are a neutral pass-through. DE: the
> `de-euer` mapping maps its VAT accounts → German labels from the pack. US: `us-schedule-c`
> leaves sales tax unmapped → neutral. Regression guard: `SubstrateBoundaryTest`
> (`testCoreEmitsNoHardcodedJurisdictionLabels`) + the Node `no-jurisdiction-text` test.

- **Job:** us-pack conformance audit (2026-06-24)
- **What:** the cash-basis projection routes tax accounts by subtype with **hard-coded German
  labels** (`tax_out` → `"Vereinnahmte USt"`/`"USt-Zahlung an FA"`, `tax_in` → `"Gezahlte
  Vorsteuer"`) — the German EÜR rule (VAT flows through profit). For the US, sales tax is a
  pure pass-through (never income). With `2100 Sales Tax Payable` marked `tax_out` (required by
  `vatReturn`, SPEC-… below), a SALETAX cash sale would count its collected tax as income under a
  German label — wrong for US.
- **Where:** `Policies/Projection/CashBasisProjection.php`; `pack-library/us-pack/accounts/us-accounts.json`.
- **Chosen behavior / workaround:** `us-schedule-c` posts its sample revenue **tax-free** so the
  mechanism (mapping labels + `includeNonCash`) is proven without tripping the DE-centric tax path.
- **Proposal:** make the cash-basis tax treatment pack-appropriate (neutral pass-through unless the
  cash-basis mapping maps the tax accounts; drop the hard-coded German strings). Behavior change with
  DE-fixture ripple → own job, human decision. Applies to Node too.

## SPEC-010: `EXEMPT` (rate-0 standard) cannot be posted — 0.00 tax line rejected — ✅ RESOLVED

> **Resolved in 0.5.0 (2026-06-24).** The proposal below was built: `exempt` is now a
> registered tax mechanism (`TaxMechanisms`) that tags the base and emits **no** tax line,
> and the us-pack `EXEMPT` code selects it. Exempt sales post cleanly and appear in the
> return. Pinned by the conformance fixtures and by the `us` walkthrough scenario
> (`testing/scenarios/walkthrough/us.json`). Original finding kept for the record:

- **Job:** us-pack conformance audit (2026-06-24)
- **What:** the us-pack `EXEMPT` code (mechanism `standard`, rate `0.00`) emits a 0.00 tax line.
  `expandTax` returns it fine (proven by `us-exempt-sale`), but `postVoucher`/`post` reject it with
  `E_ENTRY_INVALID_AMOUNT` (zero-amount line). Exempt sales **cannot be recorded in the journal** with
  the EXEMPT code today — only previewed via `expandTax`; they also cannot appear in the sales-tax return.
- **Where:** tax expansion (`standard` at rate 0) + ledger amount validation; `us-exempt-sale`, `us-sales-tax-return`.
- **Chosen behavior:** documented; `us-sales-tax-return` covers the taxable line only.
- **Proposal:** add an `exempt` mechanism (base tag only, no tax line) — analogous to
  `intra_community_supply` — so exempt sales post cleanly and show in the return (open decision E).
  Engine addition → own job. Applies to Node too.

---

## Cross-language findings (IMPL-005 … IMPL-007)

The three findings below were found while walking the CLI for the handbook (2026-08-14) and are
**identical in PHP and Node** — same code path, same result, so cross-language equivalence holds
and they are model/spec questions rather than parity defects.

They deliberately keep **one shared number in both files** instead of the older double numbering
(IMPL-002 ↔ SPEC-008, IMPL-003 ↔ SPEC-009, IMPL-004 ↔ SPEC-010), which made the same finding look like two.
`SPEC-011` is *not* reused here: that number belongs to the knowledge base's own finding list.

**Full analysis, assessment and proposed directions: the Node-side section below.**
Summary and the PHP sites:

- **IMPL-005 — cash-basis VAT counts the reversal of an *unsettled* open item immediately — ✅ FIXED
  2026-08-15.** The direct-contribution loop in `VatReturnProjection.php` now also skips an entry
  that *reverses* an entry carrying open items: its tax follows the reversed entry's settlements
  instead of counting as a cash movement. Reversals of genuinely cash-effective entries still count
  directly, at their own date. **Remainder closed 2026-08-16 by IMPL-008:** the settled-then-reversed
  case cannot arise any more, because a reversal is refused once the open item carries a settlement.
  That answers the question rather than choosing between its two readings — the tax stays declared,
  and the correction is a separate cash-effective posting with its own date, which is what
  § 17 Abs. 1 UStG prescribes ("in the taxation period in which the change occurred").
- **IMPL-006 — `cashBasisReport` without `year` raises an uncaught `InvalidValue`.**
  `CashBasisProjection.php:63` defaults a missing `year` to `0`, then builds
  `CalendarDate::of('0000-01-01')` in `assertCalendarYearFiscalYears`. Not a `DomainError`, so the
  CLI prints a stack trace instead of its documented JSON error line. Realistic trigger: every
  other projection except `vatReturn` takes `fiscalYear`.
- **IMPL-007 — a missing or unknown mapping reports `E_MAPPING_OVERLAP`.**
  `IncomeStatementProjection.php:46`, `BalanceSheetProjection.php:49` — a code whose name says the
  opposite of what happened, and the only error a tax-free configuration hits on a normal report.
  Current behaviour pinned in `testing/scenarios/walkthrough/default.json`.
- **IMPL-008 — RESOLVED 2026-08-16.** Researched rather than guessed, because the data-format
  decision hung on it. GoBD settles the first half: nothing is ever deleted, before or after
  finalization — even a finalized batch is corrected by a counter-entry, so the reversal posting
  itself was never in question. The half that mattered is a different axis, and SAP draws it
  sharply (message F5308, `FB08`): *"a reverse posting clears all line items that are managed as
  open items, but this is not possible if one of the items in question has already been cleared by
  another method."* Both halves are now built. An **untouched** item is cleared by the reversal —
  a settlement pointing at the reversal entry, marked `cause: "cancellation"`, which derives the
  status `cancelled`. A **touched** item refuses the reversal with the new
  `E_ENTRY_HAS_SETTLED_ITEMS`; the correction goes through a credit note or refund instead.
  The data-format change stayed small because status was already derived, not stored: the enum
  gained `cancelled`, settlements gained `cause`. `cancelled` and not `settled` is the whole point
  — `settled` reads as "the money came in".
  **The marker is load-bearing, not cosmetic.** Cash-basis VAT follows an item's settlements, so
  the cancelling settlement would have been read as a receipt: reversing a never-paid 1,190.00
  invoice would have declared 190.00 of VAT out of thin air. `vatReturn` skips cancellation
  settlements, and `vat-cash-basis-reversal-unpaid` pins it with a paid invoice alongside as the
  control case.
  While writing the schema for it, a second gap surfaced: `$defs/openItem` declared neither
  `remaining` nor `status` nor the settlement `difference`, all of which the engine has always
  written, under `additionalProperties: false` — the IMPL-002/SPEC-008 class again, latent because no
  test validated a stored open item against it. The declaration now matches what is written.
  Original finding:

- **IMPL-008 — a reversal leaves the reversed entry's open items standing.** `reverse` posts the
  counter-entry but does not touch the open items the reversed entry created: the trial balance
  shows the payable account at `0.00` while `openItems` still reports it open and settleable.
  Found while fixing IMPL-005; distinct from it and not its cause. A cancelled open item must keep
  its settlement history (dropping it would rewrite filed VAT periods), and whether it disappears
  or gains a terminal `cancelled` status is a **data-format** decision. Documented, not changed.

Each still-open item needs a spec decision (IMPL-007 an append to the error catalogue, IMPL-008 a
data-format decision) before either language moves.

- **IMPL-009 — `CalendarDate` accepted years 0000–0099 in PHP and rejected them in Node — ✅ FIXED
  2026-08-15.** A substrate-level equivalence break: Node validated by round-tripping through
  `Date.UTC(year, …)`, which maps years 0–99 onto 1900+year, so `0000-01-01`…`0099-12-31` were
  rejected there and accepted here. **PHP is unchanged** — Node was widened to match it by
  dropping the host `Date` from the value object entirely (explicit days-per-month table +
  Gregorian leap rule). Pinned by `CalendarDateTest` and Node's `calendar-date.test.ts`, which
  carry the **same** accepted/rejected tables (34 cases each). Full write-up:
  the Node-side section below.

- **IMPL-010 — `Money.of` accepted amounts the data format forbids — ✅ FIXED 2026-08-15.**
  Validation went straight to `brick/math`, which parses far more than
  `format.schema.json` `$defs/money/properties/amount` (`^-?\d+(\.\d{1,4})?$`) allows:
  `"1e3"` booked as `1000.00`, `"1.5e+21"` as `1500000000000000000000.00`, `"10."` and
  `".5"` likewise — and `"+10.00"` was accepted here while Node rejected it, a second
  substrate divergence after IMPL-009. `Money::of` now matches the string against the
  data-format expression before parsing; `fromCalculation` is untouched. Full write-up:
  the Node-side section below.

- **IMPL-011 — `post` accepted a caller-fabricated `taxTag` straight into the VAT return — ✅ FIXED
  2026-08-15.** `Ledger.php:706` stored whatever the caller sent; the VAT return is built from
  those tags, so an invented `reportingKey` became a line of a statutory return at exit 0.
  A tag whose `code` is set must now resolve in the `TaxCodeRegistry` (`E_TAXCODE_UNKNOWN`,
  existing code). **PHP needed the registry wired in twice** — `DatabaseTenantFactory.php:78`
  duplicates the ledger construction from `Tenant.php:96`, where Node has one path; worth
  removing that duplication separately.
- **IMPL-012 — `balanceSheet` silently ignored `fiscalYear` — ✅ FIXED 2026-08-15.** Two different
  years returned byte-identical sheets, while the cheat sheet and the gated scenarios both
  passed the parameter. It now scopes cumulatively ("as at the end of year N"); mirroring
  trialBalance's G1 rule was tried first and left the sheet unbalanced by exactly the prior
  year's result, because summae writes no closing entries. Full write-up:
  the Node-side section below.

- **IMPL-013 — a wrong `direction` booked an incoming invoice fully inverted — ✅ FIXED 2026-08-15.**
  `TaxService.php:58` treated anything that was not exactly `'input'` as an output voucher, so
  `"Input"` with a capital I credited the expense and debited the payable — the mirror image of
  the correct booking, carrying a valid tax tag so nothing downstream flagged it. An absent
  `direction` still defaults to `'output'`; a wrong value is now `E_INPUT_INVALID`.
- **`E_INPUT_INVALID` (exit 45) added to the catalogue** for "a parameter is present but not valid
  input". In use in `TaxService`, `CashBasisProjection`, `AccountSheetProjection`,
  `IncomeStatementProjection`, `BalanceSheetProjection`. The normative entry
  (`50-spezifikation/fehlerkatalog.md`, section `E_INPUT`) and the conformance fixture
  (`core/input-invalid.json`) were written in the knowledge base and mirrored via `make sync` —
  green in both languages on the first run.
- **IMPL-014 — RESOLVED 2026-08-15.** An unmapped account no longer vanishes from the income
  statement: it goes into the catch-all `_unassigned` and is named in `gapWarnings[]`, the
  treatment the error catalogue prescribes and `importMapping` already applied. `balanceSheet`
  stays as it was on purpose — its type-based sum is what makes the identity hold by
  construction. Full write-up: the Node-side section below.

## IMPL-015: `packages/laravel` has no tests of its own — gate gap

- **Job:** chore/coverage-all-packages (2026-08-15)
- **What:** the persistence adapter is the one package with no test suite. `packages/laravel/tests/`
  contains a single `.gitkeep`; `phpunit.xml.dist` declares a `laravel` testsuite that therefore
  runs zero tests. Root `CLAUDE.md` calls a contract surface without its own guard a gate-gap
  finding — this is one, and it sits on the surface that writes and reads the shared data format.
- **Where:** `implementations/php/packages/laravel/` (src ~534 statements), `phpunit.xml.dist`,
  `runner/bin/coverage-gate.php`
- **Chosen behavior (until 2026-08-16):** the package was **excluded** from the coverage source set
  and carried **no floor**, with the reason stated at both places. Measuring it would have pinned a
  number nobody maintains: it did get ~79 % line coverage, but purely as a side effect of the
  conformance runner's `database` subject and the cross-test driving it — coverage that no test in
  this package asserted anything about. Excluding it kept the gate honest and the gap visible.
- **RESOLVED 2026-08-16.** The adapter has its own suite: `AdapterTestCase` (in-memory SQLite with
  the `summae_*` schema) · `RepositoryRoundTripTest` (books written by one tenant instance and read
  back by a second one on the same connection, so everything asserted has genuinely been through a
  column) · `TenantScopingTest` · `HydratorAndSchemaTest`. 19 tests, line coverage 96.97 %, floor
  95 % in `coverage-gate.php` and the package added to `phpunit.xml.dist`'s source set.
- **And it paid for itself immediately: every `byId`, `byOriginEntry` and `save` in the adapter
  ignored `tenant_id`.** A repository built for tenant A handed out — and wrote over — tenant B's
  rows by primary key. Seven of the new tests were red on the first run. The root `CLAUDE.md` calls
  summae "multi-tenant at the data level", and the `tenant_id` column exists for exactly this, but
  nothing enforced it on the by-key paths. No existing suite could have seen it: the conformance
  runner builds one tenant per fixture and the cross test one per database, so an adapter that
  ignores `tenant_id` entirely passes both. **The Node `packages/knex` adapter had the identical
  defect** — same lines, same fix, and it had no tests of its own either. Both are fixed and both
  now carry the mirrored suite (`packages/knex/test/adapter.test.ts`), verified red-before-green in
  each language.
- **Still uncovered:** `SummaeServiceProvider` (0 %, ~15 statements) — Laravel framework glue that
  needs a booted application (`orchestra/testbench`) to exercise. The floor is set below the
  measured value *with* that hole, so covering it later can only push the floor up.
  Deliberately **not** done here: it is a test-writing job, not a gate-wiring one. Node has no
  counterpart — `packages/knex` has no tests of its own either, but is covered through the CLI
  package's tests and does carry a floor there.

## SPEC-011: F-KLR-001 says evaluations read released runs only — a fixture reads a draft

**Found 2026-08-23, while building `overheadRates` (F-KLR-004).**

F-KLR-001 reads: "Abrechnungsläufe MÜSSEN je Periode versioniert sein (draft → released);
**Auswertungen lesen nur released Läufe.**" Taken literally, `costAllocationSheet` and the new
`overheadRates` should refuse a run that is still `draft`.

The append-only fixture `core/parameter-effect` reads `costAllocationSheet` for a run it never
releases, and expects numbers back. So the contract, as it has always been exercised, says draft
runs *are* readable.

**Not resolved by bending the fixture.** Editing it would rewrite what the contract always said and
retroactively make every implementation that agreed with it wrong — the reason the suite is
append-only in the first place. Nor by enforcing the rule on the new projection only: two costing
projections with different rules about the same run is worse than one consistent rule.

**Built with the next most plausible behaviour:** both projections read a run in any status and
return `status` in the answer, so a caller can see which they got and decide. What is missing is the
*decision*, not the code — either the requirement means "the embedding application must only publish
released runs" (in which case it is an app obligation and F-KLR-001 should say so), or it means a
hard refusal (in which case a new fixture has to establish it and `parameter-effect` stays as the
record of what the contract used to allow). Left open deliberately; it is a question about intent,
and guessing it would be the same mistake in the other direction.

## SPEC-012: the shipped pack's manifest version cannot change — a fixture pins it

**Found 2026-08-23, while adding the `productionCost` module to the `de` and `us` packs.**

`pack/de-pack/de-pack-resolves` calls `resolvePack({ manifest: "de", version: "2026.2" })` and pins
`pack.version` in the tenant it then creates. Raising the manifest's own version therefore makes an
append-only fixture unresolvable — the pack the fixture asks for no longer exists.

The practical consequence is that **only module versions move**. Every pack change so far has bumped
the module (`de-afa` 2026.5 → 2026.6) and the manifest's *reference* to it, while the manifest's own
`version` has stood at 2026.2 through several rounds of real change. A consumer reading `pack.version`
— which `systemDescription` reports, and which is the field the "tzdata for accounting" idea rests on
— cannot tell those rounds apart.

**Not resolved by bending the fixture,** for the usual reason. What the contract needs is a decision:
either the manifest version is deliberately a *format* version and something else carries the content
version (then say so, and the field is fine as it is), or it is the content version (then the fixture
has to stop pinning an exact one — `resolvePack` would take the manifest name alone, and a *new*
fixture would establish that). Left open: guessing would either freeze the version forever or break a
published contract.

**Resolved 2026-08-23** (`fix/pack-version-immutability`). The second reading was the right one: the
manifest version *is* the content version, so the fixture had to stop pinning it. Investigating it
also made the finding worse than written above — a published `(id, version)` was not merely lagging,
it was **not immutable**. `de@2026.2` named at least three different bundles, because the module
files it referenced were overwritten rather than versioned alongside. The fix is in four parts:

1. `de-pack-resolves` is **superseded**, not edited (`testing/testsuite/superseded.json`), by
   `de-pack-resolves-current`, which pins the behaviour and leaves the product's numbers alone. Same
   for `us` and `default`. What the retired fixtures pinned about the mechanism moved to
   `xx-6-pack-version-pinning`, which brings its own pack and is therefore frozen for good.
2. `PackResolver::findManifest` is now the single place that selects a manifest — runner and CLI both
   call it — and a request without a version resolves to the **highest** version, not the first
   match, so several versions of one pack can live in the library side by side.
3. `resolvePack` returns a derived `contentDigest` (SHA-256 over the canonical JSON of the whole
   resolution, byte-identical in both languages), and a tenant carries it. It is what a hand-written
   version cannot be: impossible to forget.
4. `de` and `us` moved to `2026.3`, and `PackVersionIdentityTest` / `pack-version-identity` refuse two
   files claiming the same published identity.

Deliberately **not** done: no fabricated history. `de@2026.2` is gone rather than reconstructed from
today's modules, because a frozen file claiming to be the old bundle would be a second lie on top of
the first. Immutability starts here.

## SPEC-013: a shipped pack's chart of accounts cannot grow — a fixture pins its size

**Found 2026-08-23, while adding the exempt-export tax code to the `de` pack.**

`pack/de-pack/de-pack-resolves` pins `accountCount: 41` on the tenant it creates. Adding an account
to `de-konten` therefore breaks an append-only fixture — the same shape as [SPEC-012], where the
manifest's own version is pinned and so cannot move.

The concrete cost here: `AUSFUHR` (§ 4 Nr. 1 Buchst. a, Kz 43) reports an exempt export, and the
German chart has an account for exempt *intra-community supplies* (4030) and none for exempt
*exports*. A user has to add one with `createAccount`, which the fixture `de-ausfuhr` demonstrates
because it is what actually has to happen today. It works, but a shipped pack that cannot gain an
account as its tax codes gain coverage will keep accumulating that kind of hole.

**Not resolved by bending the fixture.** The decision it needs is the same one SPEC-012 needs, and
probably the same answer: what a fixture may pin about a *shipped* pack. Pinning the resolver's
behaviour is the point of `de-pack-resolves`; pinning the size of a product catalogue that is
expected to grow is a different thing that came along for the ride. Left open — a new fixture could
establish the resolver contract without the count, but deciding that is not a mechanical change.

**Resolved 2026-08-23** together with [SPEC-012] — it was the same defect, and the guess in the last
paragraph was right: the two needed one decision, not two. `de-pack-resolves-current` pins that the
pack resolves, that a tenant is built from it and that a standard VAT sale comes out right; it pins
neither the version nor the account count. The chart can grow again, which unblocks the missing
exempt-export account and the operating-expense accounts the embedding app asked for.

## SPEC-014: summae has no way to evolve a shipped database schema

**Found 2026-08-23, while scoping the costing persistence port.**

Both adapters create their tables exactly once, at workspace initialisation —
`SchemaInstaller::create` in PHP, `installSchema` in Node — and nothing upgrades an existing
database. PHP at least sits behind Laravel migrations, so a second dated migration file could add a
table; Node has no migration concept at all, and an existing SQLite workspace would simply lack the
new table with no path to gain it.

Nothing has needed this yet: the eight tables have been enough since 0.2.0. The costing port is the
first change that adds a table, which is why the question surfaces there and why it is the *actual*
blocker — the port, the adapters and the table itself are mechanical work.

**Three answers are defensible and they are not equivalent:**

1. **Versioned migrations in both languages.** Honest and conventional, and a subsystem of its own —
   Node would need a migration runner it does not have.
2. **Idempotent schema install.** `create` becomes "ensure", guarded per table, run on open rather
   than on init. Cheap, covers additive changes, and covers nothing else — a column that changes
   type still has no path.
3. **Frozen for 0.x.** Say plainly that a schema change means recreating the workspace, and hold the
   line until 1.0. Defensible for a 0.x library and the only one of the three that costs nothing —
   but it means the costing port waits.

Left open deliberately. Whichever is chosen becomes a promise to every existing installation, and
that is not a mechanical decision.

**Decided 2026-08-24: option 2, the idempotent install** — `create` became "ensure", guarded per
table, and both languages now create only what is absent. The costing-run table went in on the same
day and reached an existing workspace without recreating it, which is the whole test of the choice.

The limit is kept explicit rather than papered over, in the code comment and in the manual: it
covers **additive** changes — a new table, and by hand a new nullable column — and nothing else. A
column that changes its type or a table that has to be rewritten still needs a real migration, which
neither language has, and a change of that kind still means recreating the workspace. Saying that
plainly is better than a runner that only looks like one; if a non-additive change ever becomes
necessary, option 1 is still open and this note is where the reasoning starts.

**IMPL-028 came with it:** the cross-test kept comparing against stale artifacts. `cross-export`
wrote into `.cross-dbs/` without clearing it, so a fixture that stopped being exported — retired
into `superseded.json`, or renamed — left its database and its oracle behind, and the read side
compares whatever it finds. After the format moved to 0.7 the three retired fixtures' old oracles
failed the cross test forever, describing a run that no longer happens. The export now starts from
an empty directory.

## SPEC-015: tenant configuration has no owner — five operations audit a change that does not survive the process

**Found 2026-08-24, while tracing what an embedding has to store when it opens a tenant.**
The embedding app reported the same thing from the outside as its F-22 (three of the five);
this entry is the view from inside, and it is worse than the report, because **summae's own CLI
is affected and ships that way.**

### The asymmetry, in one table

A tenant's chart of accounts is seeded from the pack at creation, stored in `summae_accounts`,
changed by `createAccount`/`lockAccount`/`unlockAccount`, and read back by the `accounts`
projection. Four properties, and nobody ever questioned that it should have them — a chart the
tenant may adapt is tenant state, not pack data, the moment it is adapted.

Every other piece of tenant configuration has one of the four at most:

| tenant state | seeded from the pack | persisted | changed by an operation | readable |
|---|---|---|---|---|
| chart of accounts | ✅ | ✅ `summae_accounts` | ✅ `createAccount`, `lockAccount`, … | ✅ `accounts` |
| tax profile | ✅ `profile.defaults` | ❌ | ✅ `setTaxProfile` — audits `taxProfile/changed` | ❌ |
| dimension types + values | — (tenant's own) | ❌ | ✅ `defineDimensionType` / `defineDimensionValue` — audit `dimensionType/created`, `dimensionValue/created` | ❌ |
| allocation scheme + rates | — | ❌ | ✅ `setAllocationScheme` — audits `allocationScheme/changed` | ❌ |
| mappings | ✅ `ruleModules.mappings` | ❌ | ✅ `importMapping` — audits `mapping/imported` | ❌ |

All four unpersisted ones are constructor arguments of `Tenant` (`DatabaseTenantOptions`:
`dimensions`, `taxCodes`, `taxProfile`, `mappings`; the allocation scheme is not even that — it is
a private field of `CostingService` with no way in except the operation). They are rebuilt from
whatever the caller passes on every open, and the operation that changes them changes a live object
and nothing else.

### Why this is not merely inconvenient

**Each of the five writes a durable audit record about a change that does not survive the process.**
The record is not wrong about the call — the call happened — but it is the only trace left of an
effect that no longer exists, and the trail is the one place in a bookkeeping system that must
never overstate. `taxProfile/changed` on 12 March, followed by a restart, followed by books that
tax exactly as they did on 11 March, with nothing anywhere saying so.

### It already bit us once, and we patched one fifth of it

`importMapping` reported `imported: true` and behaved on the next invocation as though nothing had
been imported. The fix was app-side, in the CLI, and the comment records it plainly
(`packages/cli/src/cli.ts`, PHP `Command/OpCommand.php`):

```
// The ledger persists itself through the database adapter; a mapping does not — it lives
// in a registry rebuilt from summae.json on every call, so the import has to be written
// back or it is forgotten the moment this process ends (R-4).
if (operation === 'importMapping' && isRecord(payload.mapping)) {
  workspace.rememberMapping(payload.mapping);
}
```

That `if` is the **only** write-back that exists, in either language. The other four operations run
through the same `op` command, return a success payload, write their audit record, and are
forgotten:

```
summae op defineDimensionType --input '{"code":"costcentre"}'          → {"code":"costcentre"}  exit 0
summae op post --input '{... "dimensions":[{"type":"costcentre",...}]}' → E_DIMENSION_INVALID    exit 4x
```

So the CLI — a package we publish — reports success for operations that do nothing. It is not a
gap in an embedding's understanding; the reference embedding has it too.

### Why no test sees it

Structurally invisible to the suite we have:

- **Fixtures build a tenant in one process.** In-memory configuration and persisted configuration
  are indistinguishable there by construction, so no fixture can ever fail on this — not a coverage
  gap, a category one.
- **The CLI scenarios, which run across processes and could see it, never touch these operations.**
  `defineDimension` appears nowhere in `testing/scenarios/`; it exists only in fixtures and in the
  schemata. `setAllocationScheme` and `setTaxProfile` are equally absent.

That is a gate gap in its own right: the walkthroughs are the only place where "does this survive
the process" is even askable, and the operations most in need of the question are the ones they
skip.

### Three answers are defensible, and they are not equivalent

1. **Persist it — one `summae_tenant_config` table**, keyed by tenant, holding the four (profile,
   dimension types + values, allocation scheme + rates, imported mappings) as JSON, seeded from the
   pack at creation the way the chart already is. This is the answer the chart of accounts already
   gives for the same question, and **SPEC-014's decision of 2026-08-24 is what makes it cheap**:
   adding a table now reaches an existing workspace, which is exactly how `summae_costing_runs` got
   there. It also settles two neighbouring reports — the profile becomes readable (the app's F-16),
   and a `tenantId` that belongs to no books becomes distinguishable from a new one (its F-21),
   because a tenant with configuration is a tenant that exists.
2. **Declare it the embedding's** — the registry, the profile, the scheme and the mappings are the
   caller's to keep, documented as such, **and the five operations stop auditing**, because an
   operation effective for the lifetime of one object has nothing durable to record. Costs no
   schema change; costs the CLI its `defineDimensionType` and the app a documented seam.
3. **Refuse them on a persisted tenant** — the operations exist for the in-memory path and answer
   `E_UNSUPPORTED` behind DB ports. Honest, and it deletes shipped capability.

Not (3): `defineDimensionType` is how a tenant gets a cost centre, and cost accounting without cost
centres is not a capability. Between (1) and (2), (1) is the one that matches what the chart of
accounts has done since 0.2.0, and (2) requires arguing why the chart is different — which it is
not.

**Resolved 2026-08-24: answer (1), the configuration is persisted.** A `summae_tenants` table now
holds the tenant itself — id, name, base currency, pack provenance, and the four configurations as
one JSON document. The port is `TenantRecordRepository` (in-memory + knex + laravel), the writer is
`TenantConfigStore`, and each of the five operations calls it *after* it has succeeded, so a
rejected operation stores nothing.

**The stored record wins; what a caller passes is a seed.** It is written on the first open of a
tenant with no row and ignored afterwards. The alternative — arguments win when given — is the
state this finding came out of: two claims on the truth that drift the first time an operation
changes one. The rule lives in the core (`openTenantConfiguration`), not in the adapters, so the
two languages cannot answer it differently. It also dissolves the trap the embedding app reported:
passing your cost centres in *and* declaring them was the only way to make cost accounting work,
and it answered `E_DIMENSION_INVALID` for a code you were declaring for the first time. Now either
one works.

The pack stays the embedding's, passed on every open and never stored: it is versioned product data
the caller pins, and a copy beside the books would make two answers out of "which rules is this
tenant on". `packIdentity` is recorded as provenance, not as a substitute.

**Two things came out of the fix that were not in the finding:**

- **The replay had to be deferred.** Applying a stored allocation scheme while building the tenant
  runs *before* the caller sets the pack, so a scheme naming production-cost treatments made opening
  the books fail on something that was valid when it was set. `restoreAllocationScheme` now hands
  the scheme back and `setAllocationScheme`/`run` — the only entry points that read one — apply it
  on first use. Reading a journal needs no allocation scheme, and a stored scheme the *current* pack
  no longer accepts should fail when somebody runs a costing, with that operation's own error. The
  cross-test found this, not a unit test.
- **`listTenants`** answers which tenants a store holds (`packages/knex/src/repositories.ts`,
  `DatabaseTenantRecordRepository::listTenants`). It is deliberately **not** a projection — a
  projection is computed *on* a tenant and this question has none to run on — which is also the
  answer to the app's F-21: the register is the adapter's, not the dispatcher's, and an unknown
  `tenantId` is now distinguishable from a new one because a tenant with no row does not exist.

**The gate gap is closed with it.** `testing/scenarios/regression/tenant-configuration.json` drives
the five operations through the CLI, each step its own invocation, so every configuration change has
to survive a rebuild of the tenant to pass. Both languages read that file. Plus the adapter suites
(`packages/knex/test/adapter.test.ts`, `packages/laravel/tests/TenantConfigPersistenceTest.php`).
Verified by removing the fix: **seven scenario/adapter tests go red**, including two CLI tests that
were only green because of the hand-rolled `rememberMapping` write-back — which is now gone from
both CLIs.

`testing/scenarios/README.md` records the general lesson: a scenario is the only place in this test
landscape where "does this survive the process" can be asked at all.

## SPEC-017: the parameter contract reaches keys, not element structures

**Found 2026-08-24, while carrying the net lines' dimensions through the tax expansion (F-CORE-006).**

`api-parameters.json` declares every accepted parameter and every accepted operation input with its
type, and the dispatcher validates against it *before* routing — an undeclared key is
`E_INPUT_INVALID`, a declared one of the wrong type is rejected, an absent one keeps its default.
That closed the accepted-and-ignored class for inputs, and it is what F-9 was about.

It reaches one level deep. `netLines` is declared as `array`, and nothing looks inside the
elements. So:

```json
{ "netLines": [ { "account": "6040", "money": {…}, "dimension": [ … ] } ] }
```

is accepted, books correctly, and drops the cost centre — because the key is `dimension` and the
engine reads `dimensions`. No error, no warning, and the posting looks right. That is exactly the
shape of the defect the same fixture just closed, one level further in: the element was dropped
because nothing carried it, and now it is dropped because nothing checks the key that carries it.

The same gap exists on every array-typed input: `lines` on `post`, `allocations` on `settle`,
`steps`/`rates` on `setAllocationScheme`, `weights` on `allocate`, `smallBusiness` segments on
`setTaxProfile`. Some of those have their own parsing that fails loudly on a missing *required*
field — `post` refuses a line without an account — but an *optional* one is silently absent in all
of them.

**Why it is not closed here:** element schemas are a different mechanism from a key table, not a
bigger one. Three shapes are defensible and they are not equivalent:

1. **Element declarations in `api-parameters.json`** — `netLines: { type: 'array', element: {…} }`,
   validated by the same dispatcher pass. Consistent with what exists, and it means writing the
   element shape of every array input in the file plus a second traversal in both languages.
2. **JSON Schema for inputs**, reusing `format.schema.json`'s machinery. Expressive, and it puts a
   second validation language in front of the dispatcher.
3. **Per-parser strictness** — each parser rejects keys it does not know, where it already reads the
   element. Cheapest, and the rule then lives in a dozen places instead of one file, which is
   precisely what the parameter contract was created to end.

(1) is the obvious continuation, and it should be a decision rather than a side effect of the next
fix that trips over it. Nothing here is a regression: this gap has existed since the contract was
written, and the contract made the *outer* layer strict enough that the inner one now stands out.

**What raises the priority:** the fix that found this made `dimensions` meaningful on a net line, so
there is now an optional element key whose silent absence changes what cost accounting reports.
Before it, the elements carried nothing optional worth losing.

### RESOLVED 2026-08-25 — the contract reaches into structures, recursively

`element` (for arrays) and `fields` (for objects) on any declaration, checked by the same two rules
the outer level always had: an undeclared key is a caller mistake, a declared key of the wrong type
is rejected rather than coerced. Requiredness deliberately stays with the operation, whose own error
says more. Errors name the full path — `post: unknown input "lines[0].dimension"`.

**Recursive rather than "one level deeper", on purpose.** A fixed depth is a number somebody
re-decides in a year; a recursion that stops where the *declaration* stops is a choice the contract's
author makes visibly each time. `opaque` is the same statement with a reason attached, for a
structure another schema owns (`importMapping.mapping` belongs to `format.schema.json`;
`createPartner.address` is free-form master data the engine stores whole).

**The guard is the durable half.** `testEveryStructuralInputDeclaresWhatIsInsideIt` /
`declares what is inside every structural input` refuses an `array` or `object` declaration that has
neither an inner shape nor an `opaque` reason. Declaring today's inputs fixes today; without the
guard the next array would be structural and silent again, which is exactly how this arose.

**It found three things on its first run, all of them silent until then:**

1. `post`/`postVoucher` `lines[].openItem` — passed by fixtures since v0.2, read by nobody. An open
   item is derived from the account's subtype and the line's side, which cannot disagree with the
   account. Declared `acceptedWithoutEffect` with the reason, recorded as **IMPL-029**.
2. `testing/scenarios/regression/tenant-configuration.json` declared an overhead rate with
   `accounts` at rate level, where the parser reads `base.accounts`. The rate had no base and the
   scenario asserted only the cost-centre name, so it passed. Corrected.
3. `packages/knex/test/adapter.test.ts` and its PHP twin passed `receivers[].costCenter` where the
   parser reads `code`, so the receiver was dropped and both tests stayed green. Corrected.

Fixture `core/input-structure-contract` pins the refusals and the opaque boundary in both languages.
Nothing in the suite had to bend: 168 fixtures green against both subjects.

**This is a tightening**, and it is the same call the outer level was (F-9): a caller passing an
undeclared key inside a structure now gets `E_INPUT_INVALID` where it used to be ignored. That is
the point — the ignoring was the defect.

## SPEC-019: the documentation gate reaches names, not meanings — and an embedding lost a release to it

**Found 2026-08-25, while closing the embedding app's F-27.** The application reported that a
consideration reduction could not reach the VAT return with the right sign, tried three routes, and
concluded the case was unbuildable — so a legal obligation went unimplemented and a screen shipped
without a discount field.

**The third route works, and has since v0.4.** A plain `post` whose tax line carries a `taxTag` with
a negative `baseMoney` does exactly what was wanted; the fixture `core/settlement-discount` has
pinned it — including the corrected reporting key — the whole time.

They could not know. `taxTag` appeared in the manual as one item in a list:

```
Posting line (`lines[]`): `account` (…), `side` (…), `money` (…), `dimensions` (…), `taxTag` (object, no).
```

No shape. No word that `vatReturn` counts **only** tagged lines, which is the fact that makes the
field load-bearing. Nothing about the sign convention. A field that is named and never explained is
worse than one that is absent: absent, they would have asked.

**Why this is a gate gap and not a typo.** This repository guards contract surfaces on purpose, and
the documentation is one of them: `HandbookCoversTheApiTest` / `handbook-covers-the-api.test.ts`
fails when a published operation or projection has no section, and the walkthrough scenarios fail
when documented *behaviour* stops being true. Both work on **names**. Neither can see a documented
field that means nothing, and that is the shape this defect had. The published API surface is
guarded down to the operation; the published *vocabulary* is not guarded at all.

**Chosen behaviour:** `taxTag` is documented (shape, the only-tagged-lines rule, the sign
convention), and `postVoucher`/`expandTax` gained `reduction: true` so the raw field is not the only
road (F-TAX-014). Both halves, because the second one does not repair the first: the next
under-explained field will be somewhere else.

**Proposal — and the honest part is that none of the three is obviously right:**
1. Declare the documented shape of the fields the contract already knows about. `api-parameters.json`
   reaches keys, not element structures — which is SPEC-017 — so the two findings share a fix: an
   element declaration would be both checkable *and* documentable from one source.
2. A weaker guard with a good ratio: every field named in a parameter table must appear again in
   prose in that section. Mechanical, catches exactly this case, says nothing about quality.
3. Accept it as a review obligation and write it down. Cheapest, and the option this project usually
   argues against — a contract surface without a guard is what the gate-gap list is for.

Left open deliberately: option 1 depends on a decision SPEC-017 already owns, and pre-empting it
here would be the wrong order.

### RESOLVED 2026-08-25 — the gate reaches the vocabulary, and SPEC-017 made option 1 possible

Option 1, which was blocked on SPEC-017 and stopped being blocked the moment it closed: the contract
now declares every input key at every depth, so the manual can be held against **the same list the
dispatcher validates**. `HandbookCoversTheApiTest` / `handbook-covers-the-api.test.ts` fails when a
declared key is not named in the manual section of the operation that accepts it.

Still deliberately weak, and in the same way the name check always was: appearing in the prose is
not the same as being explained well. It catches the shape this defect had — declared, published,
meaningless — and leaves quality to review, which is the honest division. A guard that judged prose
is a guard nobody keeps green.

**One exemption, as a list rather than a rule:** `actor` is documented once in "Conventions for this
whole section" instead of in each of the thirty sections that accept it. Adding to that list is a
decision somebody makes visibly.

**It found 46 undocumented keys**, which is the answer to whether `taxTag` was one accident: the
whole `voucher` vocabulary on `postVoucher` (`due`, `economicYear`, `issuer`, `kind`, `recurring`,
`serviceDate`, `servicePeriod`), every element key on `correct.lines`, the row fields of
`importChartOfAccounts`, `acquireAsset`'s `specialDepreciation` and `totalUnits`, `setTaxProfile`'s
`reason`, and the entire rate / production-cost vocabulary of `setAllocationScheme`. All of them are
written now — and the rate one mattered: it is where `base.accounts` lives, the key a regression
scenario had been getting wrong at rate level for exactly as long as nothing documented it.

## SPEC-018: the audit trail can only be read whole — filters and authorship both scan it

**Found 2026-08-25, while making the audit trail audit-capable and while closing the embedding
app's F-29.** Two pieces of work arrived at the same wall from opposite sides, which is usually the
sign that the wall is real.

`auditLog` gained filters (`objectType`, `objectId`, `actor`, `action`) and paging, because the
question an auditor asks is about **one** thing and the projection could only answer "everything, by
date". `journal` and `unfinalizedEntries` gained `actor`, because the author of a posting lives in
the trail and nowhere else, and an application checking separation of duties was reading the whole
trail per finalization to rebuild it.

Both are **correct** and neither is **cheap**. The port answers `all()`:

```
interface AuditTrail { append(record); all(): list<AuditRecord>; }
```

So `AuditLogProjection` filters a fully materialised list, and `EntryAuthors` builds its map from
one. What the embedding used to do per finalization, the library now does per projection call — one
map serving the whole call instead of one per check, in the place that owns the data. That is a real
improvement and it is not the improvement the cost argument asked for.

**Why it cannot simply be pushed down.** `summae_audit_log` has `id`, `tenant_id`, `seq` and
`payload`; `objectType`, `action`, `actor` and `objectId` all live *inside* the JSON. Filtering in
SQL would mean either dialect-specific JSON functions — SQLite and Postgres differ, and byte parity
across adapters is the one thing this project will not trade — or **columns**, which is where this
meets SPEC-014: the idempotent install creates tables that are absent and does not touch tables that
exist. A new column on a table that already has rows is precisely the case it does not cover.

**Chosen behaviour:** the filters and the author map ship as they are, and the limit is stated where
someone will hit it — in `EntryAuthors` in both languages, and in the manual's `auditLog` section.
Correctness first, cost second, both said out loud.

**Proposal, and it is one decision rather than a refactor:** promote the four fields to columns and
extend the port with a filtered read. That needs a column-adding step in `installSchema`, which is
the additive case SPEC-014 explicitly left out. Doing it for the audit table alone would answer the
narrow question; doing it as "the installer can add nullable columns" answers a class of them and is
the version worth deciding.

**Not in scope for it:** the *contents* of the trail. Nothing here argues for storing less.

### RESOLVED 2026-08-25 — the criteria travel to the store, and the proposal in this entry was wrong

**Correction first, because the entry above argued for the expensive answer.** It proposed promoting
the four fields to columns and said that needs a column-adding installer, which SPEC-014 had left
out. Re-reading it turned up two things: a new column is easy but **filling it for rows that already
exist is a data migration**, and neither language has a migration runner — an unfilled column makes
the filter miss exactly the history an audit is about, which is worse than no filter. And the
alternative the entry never considered works: **read the JSON in SQL.** SQLite has `json_extract`,
Postgres has `->>`; no schema change, no migration, old rows included. The parity objection the entry
raised does not survive contact either — different SQL is not different rows, and `seq` still decides
the order.

`AuditTrail::find(criteria)` on the port: `objectType`, `objectId`, `objectIds` (the set a page of
postings needs), `actor`, `action`, `from`/`to`, `offset`/`limit`, returning the page and the count
**before** paging. `auditLog` passes its parameters straight through, and `EntryAuthors` asks for the
ids on the page — a journal view of forty postings now reads forty records instead of ten years of
history. That was the half the first fix missed: it moved the embedding\'s walk into the library
without making it smaller.

**Two implementations of one rule, held together by a test.** SQL in the database adapters,
`AuditFilter` / `applyAuditCriteria` in the in-memory ones. `AuditQueryEquivalenceTest` and its Node
twin drive **every declared filter, alone and combined, plus the paging edges** through both and
compare — the shared-data check the quality policy asks for, applied to a port instead of a format.
The empty id set is in there on purpose: "these entries" with none of them is not "all of them", and
a naive `IN ()` gets that exactly backwards.

**Three things the build taught while closing it**, all of them recorded where they bite:
- SQLite refuses an `OFFSET` without a `LIMIT`. Paging is pushed down only when there is a limit;
  without one the caller has asked for every remaining row anyway, so the offset is applied after
  reading.
- PHPStan requires raw SQL to be a `literal-string`. Every predicate is a whole literal per field
  rather than assembled — the right habit exactly where caller-supplied ids meet a query — and the
  id set is a group of ORs rather than an `IN` list, whose placeholders cannot be literal.
- The dialect branch lives in `AuditSql` as pure strings, because the adapter suite runs on SQLite
  and the Postgres path would otherwise be exercised only by the conformance run against a real
  server — proof that it works, invisible to the coverage floor. Both branches are pinned as
  strings; behaviour stays the job of `--subject=database`, which is green.

**What is genuinely left:** an index. Extraction reads every row of the table even when it returns
few, so the *bandwidth* is bounded and the *scan* is not. Fixing that means a generated column or an
expression index, which is the schema question this entry started with — now separable, because
correctness no longer waits on it.

## SPEC-016: the set of VAT filing periods is a jurisdictional claim living in the substrate

**Found 2026-08-24, while closing the `TaxProfile` coercion (F-TAX-003).**

`TaxProfile.fromData` now refuses a `vatPeriod` it does not know instead of silently returning
`quarterly`, which is the right fix for the defect that was reported. Refusing requires a list, and
the list is `['monthly', 'quarterly', 'yearly']` — three constants in the jurisdiction-free core.

**The litmus test fails.** *Would another jurisdiction answer this differently?* Yes, and not
theoretically: Ireland files VAT bi-monthly, several jurisdictions have half-yearly windows, and
some have none of these because they have no VAT. A closed list of filing periods in the substrate
says "these are the filing periods there are", which is exactly the kind of statement the substrate
is defined not to make. The guard test caught the first draft of this — the comment cited
§ 18 Abs. 2 UStG as the reason `yearly` exists, and `no-jurisdiction-text.test.ts` refused it. The
statute came out of the comment; the assumption it justified stayed in the code.

**Why it was still done this way, deliberately:**

- The field is a **label**. `vatPeriod` records which window a tenant files in and selects nothing —
  `vatReturn` takes `year` + optional `quarter`/`month` and computes from those. So a wrong value
  produces a wrong *statement about* the tenant, never a wrong figure. The blast radius of the
  substrate being wrong here is one descriptive field.
- The previous list was **also** a jurisdictional claim, and a worse one: it omitted a period that
  exists and lost the caller's value silently. Replacing a wrong closed list with a less wrong
  closed list is an improvement even if closed lists are the real problem.
- The right shape — the pack declares which filing periods it recognises, e.g. in `packPolicy` —
  touches the pack format, `format.schema.json`, all three shipped packs and every tenant built from
  an inline bundle. That is a change with a decision in it, not a refactor, and it does not belong
  inside a fix for a coercion bug.

**Note the asymmetry with the field beside it.** `taxationMethod` gets the same treatment in the
same function and is *not* this finding: accrual and cash are the two ways this engine can time a
tax liability, and it implements both. That set is substrate mechanism — a jurisdiction picks from
it, it does not extend it. Two fields, one line apart, on opposite sides of the boundary; that is
worth writing down, because the next reader will see one enum and assume the other is like it.

**What would decide it:** the first pack that needs a period this list does not have, or the first
time `vatPeriod` stops being descriptive — if a projection ever selects its window from the profile,
the list starts deciding figures and the argument above expires. Until then the constants stay, with
this note as the reason they are not defended.

### RESOLVED 2026-08-25 — the pack declares its filing windows, and the substrate keeps a default

`packPolicy.vatPeriods` names the windows a jurisdiction files in, and it **replaces** the
substrate's list rather than extending it: a pack whose jurisdiction has no quarterly filing does
not get quarterly quietly available. Ireland can say bi-monthly without the core learning the word.

**The substrate's three stay, as a default rather than a definition** — and that distinction is the
whole fix, not a compromise. What made this a finding was the core *deciding* which windows exist;
what it does now is answer for a pack that says nothing. Keeping it is also what makes the change
additive: every existing pack, every inline bundle and every tenant already in the field behaves
exactly as before, so no shipped pack had to change for this to close. (Declaring the three
explicitly in `de`/`us`/`default` is a tidy-up in the pack source, not a prerequisite — and the pack
source is authored outside this repository.)

The fallback for an absent `vatPeriod` follows whoever owns the list: the substrate default keeps
its documented `quarterly`, a declaring pack gets its own first window. A pack that does not file
quarterly should not have quarterly as its default either.

**Rehydration stopped re-judging.** `TaxProfile::restore` rebuilds a stored profile without
validating it, and the database factories use it. Validation belongs at the boundary; re-checking on
the way *out* of our own store would mean a tenant whose pack later drops a window can no longer be
opened — a rule change reaching backwards into books kept correctly under the old one, which is the
opposite of what an append-only ledger promises. That hazard was invisible until the list became
changeable, which is a good argument for the finding having been written down rather than fixed in
passing.

Proven in two halves, because one test cannot see both: fixture
`pack/conformance-xx/xx-7-pack-declares-filing-periods` builds a fictional jurisdiction that files
bi-monthly and shows the window reaching `systemDescription` — red without the change. The
*replacement* half needs a pack that **excludes** something, which no fixture can express, so
`VatPeriodsFromPackTest` / `vat-periods-from-pack.test.ts` pin it in both languages along with the
fallback and the untouched no-pack behaviour.

**What the entry got right and kept:** `taxationMethod` is still not this finding. Accrual and cash
are the two ways this engine can time a liability and it implements both — a jurisdiction picks from
that set, it does not extend it. Two fields one line apart, on opposite sides of the boundary.

---

## Findings first written on the Node side

Everything from here arrived through the second implementation. Most of it concerns **both** —
`IMPL-009`, `IMPL-010`, `IMPL-011` and `IMPL-013` were fixed in PHP as well — which is the other
half of why one register beats two: a finding filed under a language is not a finding that belongs
to it.

## IMPL-001 — Pack draft fixture `tenant-from-de-complete`: `defaults` missing in the manifest — ✅ RESOLVED

**Finding (2026-06-21, Gate-1 pack conformance).** The draft fixture
`testing/testsuite/fixtures/pack/de-composed-equals-de/tenant-from-de-complete-posts-identically.json`
expects `createTenant.result.taxationMethod = "cash"`, but its manifest `de-mini-regression`
carried **no** `defaults` object — neither the manifest nor the modules encode
`taxationMethod` anywhere. By design the resolver derives `defaults`
(`module-manifest-resolver.md` § 2/§ 4.1) exclusively from the manifest; without
`defaults` the engine default `accrual` ≠ the expected `cash` kicks in.

**Assessment.** Authoring gap in an **explicitly non-normative draft fixture**
("DRAFT, not normative; only proceeds after human approval"). The fixture mirrors
`core/create-tenant-profile`, whose profile carries
`defaults: {taxationMethod: cash, smallBusiness: false, vatPeriod: quarterly}` —
the manifest had simply left out this adoption. The resolver is correct.

**Resolution.** Since the correct value is unambiguous (mirrored `create-tenant-profile`
+ design § 2) and it is a pre-freeze draft, the draft was completed rather than
bent: `defaults: {taxationMethod: "cash", smallBusiness: false, vatPeriod: "quarterly"}`
added — in both manifest copies (`tenant-from-…` **and** `resolve-de-complete-…`,
pinning consistency `de-mini-regression@2026.1`), at the source (internal source) and the mirror.
Also applies to the PHP side (shared fixture).

## IMPL-002 — `format.schema.json` `mappingPosition` omits `includeNonCash` — ✅ schema extended

> **Resolved (2026-06-23):** `$defs/mappingPosition` now declares
> `includeNonCash` (`{ "type": "boolean" }`) — the schema matches the engine.
> **Still open (separate question):** pack-library JSON is not validated against
> the schema at all (only journalExport streams + manifest are). Whether to add
> schema validation for the pack-library (the third-party extension surface) is its
> own decision — this drift slipping through unnoticed is the argument for it.

**Finding (2026-06-23, us-pack build).** The cash-basis projection reads a
position-level flag `includeNonCash` off the mapping leaf
(`policies/projection/mapping/mapping.ts:82` → `cash-basis.ts` R7: non-cash
categories like depreciation count without a cash flow). The us-pack module 5
(`us-schedule-c-2026`, kind `cash-basis-categories`) sets `includeNonCash: true`
on its depreciation line (L13) per the module spec. But the normative
`testing/testsuite/schema/format.schema.json` `$defs/mappingPosition` does **not** declare
`includeNonCash` and carries `additionalProperties: false` — so by the schema the
field is illegal on a mapping position.

**Assessment.** A schema-vs-engine gap, not currently breaking: pack-library JSON
is loaded content-based (`JSON.parse` → resolver), never validated against
`format.schema.json`. `validate.py` explicitly skips module/pack files; the schema
test validates only the journalExport streams + manifest. So `us-schedule-c.json`
resolves and runs green in both languages. The gap would only bite if schema
validation is ever extended to pack modules. The de-pack never shipped an
EÜR/cash-basis mapping, so this is the first shipped `cash-basis-categories` module
and the first time the gap surfaces.

**Resolution.** Shipped `us-schedule-c-2026` with `includeNonCash: true` per the
module spec and the engine that consumes it (do not bend the data to a schema the
loader does not enforce). **Proposal:** extend `$defs/mappingPosition` with
`"includeNonCash": { "type": "boolean" }` (meaningful only for
`cash-basis-categories`) so the normative schema matches the engine before any move
to schema-validate pack modules. Shared schema artifact — applies to PHP too.

## IMPL-003 — `cashBasisReport` hard-codes a German VAT-passthrough treatment — ✅ resolved

> **Resolved (2026-06-24):** the hard-coded German strings are gone from the core.
> Tax accounts now flow through the cash-basis result **only where the pack's mapping
> maps them**, taking the label from the mapping leaf; an unmapped tax account is a
> neutral pass-through. DE: the `de-euer` mapping maps its VAT accounts (E3 "Vereinnahmte
> USt", A6 "Gezahlte Vorsteuer") → German labels from the **pack**. US: `us-schedule-c`
> leaves sales tax unmapped → neutral (now a realistic SALETAX sale in the fixture). A
> regression guard (`SubstrateBoundaryTest` / `no-jurisdiction-text.test.ts`) fails if such
> German label text reappears in the core. (The remaining mechanism-name branching —
> `reverse_charge` etc. — is the separate, documented closed/open matter.)

**Finding (2026-06-24, us-pack conformance audit).** The cash-basis projection
(`policies/projection/cash-basis.ts`) routes tax accounts by subtype with **hard-coded
German labels**: `tax_out` → income `"Vereinnahmte USt"` / expense `"USt-Zahlung an FA"`,
`tax_in` → `"Gezahlte Vorsteuer"`. This is the German EÜR rule (VAT flows through the
profit calculation). For the US, sales tax is a **pure pass-through** (held in trust for the
state, never income). With `2100 Sales Tax Payable` correctly marked `tax_out` (needed by
`vatReturn`, IMPL-… below), a SALETAX cash sale would have its collected tax counted as
income under the German label — wrong for US.

**Assessment.** The tax treatment is **pack/jurisdiction-specific**, but the engine hard-codes
the DE variant. Same family as the journalExport German-output finding. Not fixable from pack
data (it is engine behavior).

**Resolution / workaround.** `us-schedule-c` posts its sample revenue **tax-free** so the
projection's mechanism (mapping labels + `includeNonCash`) is proven without tripping the
DE-centric tax path. **Proposal:** make the cash-basis tax treatment pack-appropriate — e.g.
neutral pass-through unless the pack's cash-basis mapping explicitly maps the tax accounts
(would also drop the hard-coded German strings). Behavior change with DE-fixture ripple →
own job, human decision. Applies to PHP too.

## IMPL-004 — `EXEMPT` (rate-0 standard) cannot be posted: 0.00 tax line rejected — ✅ RESOLVED

> **Resolved in 0.5.0 (2026-06-24).** The proposal below was built: `exempt` is now a
> registered tax mechanism (`tax-mechanisms.ts`) that tags the base and emits **no** tax
> line, and the us-pack `EXEMPT` code selects it. Exempt sales post cleanly and appear in
> the return. Pinned by the conformance fixtures and by the `us` walkthrough scenario
> (`testing/scenarios/walkthrough/us.json`). Original finding kept for the record:

**Finding (2026-06-24).** The us-pack `EXEMPT` code (mechanism `standard`, rate `0.00`)
emits a 0.00 tax line on the tax account. `expandTax` returns it fine (proven by
`us-exempt-sale`), but **`postVoucher`/`post` reject it** with `E_ENTRY_INVALID_AMOUNT`
(a zero-amount entry line). So exempt sales **cannot be recorded in the journal** with the
EXEMPT code today — only previewed via `expandTax`. Consequently they also cannot appear in
the sales-tax return (`us-sales-tax-return` covers the taxable line only).

**Assessment.** Confirms open-decision E has teeth — the 0.00 line is not merely cosmetic,
it blocks real bookkeeping of exempt sales. The de-pack avoids this for the analogous
intra-community supply via a dedicated `intra_community_supply` mechanism (base tag only, no
0.00 line). **Proposal:** add an `exempt` mechanism (tag the base, emit no tax line), then
exempt sales post cleanly and show up in the return. Engine addition → own job. Applies to PHP too.

## IMPL-005 — Cash-basis VAT: the reversal of an *unsettled* open item counts immediately — ✅ FIXED

> **Fixed 2026-08-15 (both languages, `vat-return.ts` / `VatReturnProjection.php`).** The
> direct-contribution loop now also skips an entry that *reverses* an entry carrying open
> items. Its premise is "no open item ⇒ the money moved at posting time"; a reversal has no
> open item of its own but is not a cash movement either, so its tax follows the reversed
> entry's settlements instead. Reversals of genuinely cash-effective entries (target without
> open items) still count directly, at their own posting date — unchanged.
>
> Chosen because it is the part **both** candidate semantics agree on: an invoice that was
> never paid and then reversed contributes nothing either way. Pinned by the `de` walkthrough
> scenario (`testing/scenarios/walkthrough/de.json`, VAT-return step: key `66` must be
> absent); verified to fail without the fix. All 86 fixtures stay green in both languages,
> SF-15 cross-test 45/45 both directions — nothing existing pinned this case.
>
> **Still open (narrower than the original finding):** an invoice that *was* settled and is
> then reversed. The fix leaves the tax declared until a refund is posted ("follow the
> money"); the alternative corrects it at the reversal's own date (the §17 / SPEC-011 reading
> used on the accrual path). No fixture pins either. Needs a normative fixture in the
> knowledge base before the behaviour is relied upon. Original finding:

**Finding (2026-08-14, CLI walkthrough for the handbook).** With
`taxProfile.taxationMethod = "cash"` the VAT return has two paths
(`vat-return.ts:60-80`, PHP `VatReturnProjection.php:72-112`): entries **with**
an open item contribute per settlement, entries **without** one contribute
directly at their posting date (`if (this.openItems.byOriginEntry(entry.id).length > 0) continue;`).

A reversal creates no open item of its own. So reversing an unpaid incoming
invoice puts the *full* negative input tax into the return, while the positive
original still waits for a payment that will now never come:

```
postVoucher ER-001  VSt19  net 200.00  →  open item payable 238.00, unsettled → contributes 0
reverse     ER-001                     →  no open item                        → contributes −200.00 / −38.00
report vatReturn {"year":2026,"quarter":1}
  → keys.66 = { base: "-200.00", tax: "-38.00" }
```

The tenant claims a 38.00 input-tax refund for an invoice that was never paid
and then cancelled. Netting to zero would be the expected result.

**Assessment.** Not a language defect — **PHP and Node are byte-identical here**
(same two-path structure, same `byOriginEntry` skip), so cross-language
equivalence holds; this is a **model** question. The accrual path has an explicit
rule for exactly this case (`SPEC-011`: "a tax correction counts by its own posting
date"); the cash path has no counterpart. Plausible fix directions: (a) a
reversal inherits the settlement state of the entry it reverses, (b) reversing
an entry that carries an unsettled open item also cancels that open item
proportionally, (c) the second loop skips entries whose `reverses` target has an
open item. Which one is correct is a **spec decision**, not an implementation
detail — no fixture pins the case today.

**Resolution.** Documented, not changed. Needs a normative fixture in the
knowledge base before any implementation moves. Applies to PHP too.

## IMPL-006 — `cashBasisReport` without `year` raises an uncaught `InvalidValue`

**Finding (2026-08-14, CLI walkthrough for the handbook).** `CashBasisProjection.compute`
defaults a missing/mistyped `year` to `0` (`cash-basis.ts:43`, PHP `CashBasisProjection.php:63`)
and then builds `CalendarDate.of("0000-01-01")` in `assertCalendarYearFiscalYears`.
`CalendarDate` rejects year 0, so the caller gets a raw `InvalidValue` — **not** a
`DomainError`. Via the CLI that means a stack trace on stderr instead of the
documented `{"error", "message", "details"}` line, and exit code 1 instead of a
catalogued code:

```
summae report cashBasisReport --params '{"fiscalYear":2026}'   # note: wrong param name
  → InvalidValue: Not a valid calendar date: "0000-01-01"      (stack trace, non-JSON stdout)
```

The trigger is realistic: every other projection except `vatReturn` takes
`fiscalYear`, so passing `fiscalYear` here is the natural mistake.

**Assessment.** Contract violation of the CLI's own output guarantee ("stdout is
always one line of JSON, errors carry an `E_*` code"), and the failure mode is
worst for automated callers — an agent parsing stdout gets garbage rather than a
branchable error. The error catalogue has no code for "required projection
parameter missing"; the closest existing behaviour is that projections silently
return empty results for a wrong `fiscalYear`, which is its own problem. Same
code path in both languages.

**Resolution.** Documented, not changed. Needs a decision on how missing
projection parameters report at all (new `E_*` code vs. reusing an existing one)
before either language moves. Applies to PHP too.

## IMPL-007 — A missing mapping reports `E_MAPPING_OVERLAP`

**Finding (2026-08-14, walkthrough scenarios).** `incomeStatement` and `balanceSheet`
require a `mapping` parameter. When it is absent or names a mapping the tenant has
not loaded, both raise `E_MAPPING_OVERLAP` — a code whose name says the opposite of
what happened (`income-statement.ts:30`, `balance-sheet.ts:32`; PHP
`IncomeStatementProjection.php:46`, `BalanceSheetProjection.php:49`):

```
summae report incomeStatement --params '{"fiscalYear":2026}'      # default pack, no mapping module
  → {"error":"E_MAPPING_OVERLAP","message":"Mapping \"\" is not loaded"}
```

The empty `""` in the message shows the second half: a *missing* parameter is not
distinguished from an *unknown* one.

**Assessment.** The error catalogue has no code for "required projection parameter
missing" and none for "mapping unknown"; `E_MAPPING_OVERLAP` is documented as the
overlap error of `importMapping`. Reusing it here makes an operator debug the wrong
thing — and it is the *only* error a tax-free configuration (default pack) hits on a
normal report. Identical in both languages, so no parity issue.

**Resolution.** Documented, not changed; the walkthrough scenario `default.json`
pins the current behaviour so a future fix is a visible, deliberate change. A new
code (`E_MAPPING_UNKNOWN`) would be an append to the error catalogue and therefore
to the exit-code table — catalogue changes are append-only, so this needs a spec
decision first. Applies to PHP too.

## IMPL-008 — A reversal leaves the reversed entry's open items standing

**Finding (2026-08-15, while fixing IMPL-005).** `reverse` posts a full counter-entry but does
**not** touch the open items the reversed entry created. The two views of the same fact then
contradict each other:

```
postVoucher ER-1  VSt19  net 200.00, counterAccount 3000 (ap)  → open item payable 238.00
reverse     ER-1
report trialBalance → account 3000: balance "0.00"          (the liability is gone)
report openItems    → payable 238.00, remaining 238.00, status "open"   (it is not)
```

The ledger says the debt does not exist; the open-item list still offers it for settlement. It
can be settled against a payment that has no economic basis, and it inflates any
receivables/payables ageing built on `openItems`.

**Assessment.** Distinct from [IMPL-005] and *not* its cause — fixing this alone would not have
changed the VAT return, and fixing IMPL-005 does not clear the stale item. Identical in both
languages. The plausible behaviour is that a reversal cancels the open items of the entry it
reverses while **keeping their settlement history** (any settlements already made must keep
contributing to past VAT returns — silently dropping them would rewrite filed periods).

Whether a cancelled open item disappears from `openItems` or shows a distinct terminal status
(`cancelled` alongside `settled`) is a **data-format decision**: `status` is part of the
serialized shape, so a new value is an append to the format. Needs a spec decision plus a
normative fixture.

**Resolution.** Documented, not changed.

## IMPL-009 — `CalendarDate` accepted years 0000–0099 in PHP and rejected them in Node — ✅ FIXED

**Finding (2026-08-15, probing the CLI error boundary).** The same string was valid in one
engine and invalid in the other, in the **substrate** — the layer that is meant to be frozen
and is bound by the top quality policy:

| input | PHP | Node (before) |
|---|---|---|
| `0000-01-01` | accepted | `InvalidValue` |
| `0001-01-01` | accepted | `InvalidValue` |
| `0099-12-31` | accepted | `InvalidValue` |

**Cause.** Node validated by round-tripping through `new Date(Date.UTC(year, month-1, day))`.
`Date.UTC` maps years 0–99 onto **1900+year** (a JavaScript legacy rule), so `0000-01-01`
became `1900-01-01`, the round-trip failed, and the date was rejected. The boundary was not a
design decision — it was a host quirk leaking into a value object. `lastDayOfMonth()` and
`firstDayOfNextMonth()` used the same helper and were wrong in the same band.

How it surfaced: `cashBasisReport` defaults a missing `year` to `0` and builds `0000-01-01`
(IMPL-006), which crashed in Node and returned an empty report in PHP. The crash was hiding a
divergence.

**Resolution.** Node's `CalendarDate` no longer uses the host `Date` at all — validation and
month arithmetic are done with an explicit days-per-month table and the Gregorian leap rule
(`calendar-date.ts`). This **widens** Node to match PHP (nothing that was valid became
invalid), and it removes the whole class of `Date`-quirk divergences from the substrate.

Verified identical in both languages across the accepted/rejected tables and the month
arithmetic, including `0050-02-29` (year 50 is not a leap year), `0100-02-29`, `1900-02-29`
and the December rollover. Pinned by `calendar-date.test.ts` / `CalendarDateTest.php`, which
carry the **same tables** — 34 cases each. All 86 fixtures green in both languages against
both subjects, SF-15 cross-test 45/45 both directions.

**Note.** This does **not** resolve IMPL-006: with the divergence gone, both engines now return
an empty cash-basis report for a missing `year` instead of one crashing. Consistent, still a
silent wrong answer — the missing-parameter question stands.

## IMPL-010 — `Money.of` accepted amounts the data format forbids — ✅ FIXED

**Finding (2026-08-15, probing malformed write input).** `Money.of` validated by handing the
string to the decimal library (`big.js` / `brick/math`) and checking the resulting scale. The
libraries parse considerably more than the **data format** allows
(`format.schema.json` `$defs/money/properties/amount` = `^-?\d+(\.\d{1,4})?$`), so amounts that
can never be exported were accepted into the journal:

| amount | before | data format |
|---|---|---|
| `"1e3"` | booked as `1000.00` | invalid |
| `"1E3"` | booked as `1000.00` | invalid |
| `"1.5e+21"` | **booked as `1500000000000000000000.00`** | invalid |
| `"10."` | booked as `10.00` | invalid |
| `".5"` | booked as `0.50` | invalid |
| `"+10.00"` | **PHP: `10.00` · Node: rejected** | invalid |

Two defects in one. **Silent acceptance:** an app that formats amounts with
`String(number)` emits exponent notation for very large or very small values, and 1.5
sextillion euros went into the journal without complaint. **Cross-language divergence:** a
leading `+` was accepted by PHP and rejected by Node — the same class as [IMPL-009], again in the
substrate.

**Resolution.** `Money.of` now checks the string against the data-format expression *before*
handing it to the decimal library, in both languages, with the expression written out in each.
`Money.fromCalculation` is untouched — it takes a decimal value, not a user string, and is the
only path on which Money rounds.

The schema was the arbiter here, not taste: it already declared the format, and both engines
were simply not enforcing what the exported data promises. Pinned by the same accepted/rejected
tables in `money.test.ts` and `MoneyTest.php`. All 86 fixtures green in both languages against
both subjects, SF-15 cross 45/45 both directions — no fixture used any of the loose forms.

## IMPL-011 — `post` accepted a caller-fabricated `taxTag` straight into the VAT return — ✅ FIXED

**Finding (2026-08-15, adversarial probing of the write path).** `postVoucher` builds tax tags
through the `TaxCodeRegistry`, so a wrong code is `E_TAXCODE_UNKNOWN`. The direct `post` path
took whatever the caller supplied (`ledger.ts:577` / `Ledger.php:706`: `isRecord(rawLine.taxTag)
? rawLine.taxTag : null`) — no registry lookup, no check of `reportingKey`, `appliedVersion` or
`baseMoney`. Stored verbatim, and the VAT return is built **from these tags, never from account
numbers**:

```
op post --input '{… "taxTag":{"code":"MADEUP","reportingKey":"4711","baseMoney":{"amount":"999999.00", …}}}'
  → exit 0
report vatReturn --params '{"year":2026,"quarter":0}'
  → {"keys":{"4711":{"base":"-1.00","tax":"0.00"}, …}}
```

An invented reporting key and an unregistered tax code became line items of a statutory return,
at exit 0. The sharpest hole found in this round.

**Resolution.** A caller-supplied tag whose `code` is a non-empty string must resolve in the
`TaxCodeRegistry`; otherwise `E_TAXCODE_UNKNOWN` (the existing catalogue code — no append). Tags
built internally by the tax expansion come from the registry and pass unchanged; `reverse`
copies `EntryLine` objects and never goes through this path. The registry had to be wired into
the ledger in both languages; PHP needed it in **two** places, because
`DatabaseTenantFactory.php` duplicates the ledger construction that `Tenant.php` also does —
Node has a single construction path. That duplication is worth removing separately.

Pinned by `testing/scenarios/walkthrough/regressions.json` (fabricated code rejected with
exit 32; a tag naming a *registered* code still posts, so the guard checks the registry rather
than forbidding tags).

## IMPL-012 — `balanceSheet` silently ignored `fiscalYear` — ✅ FIXED

**Finding (2026-08-15, probing the read path).** `balance-sheet.ts` read only `asOf` and
`mapping`. `fiscalYear` was accepted and discarded, so **two different years returned
byte-identical balance sheets** over a two-year journal. The handbook cheat sheet lists
`balanceSheet` in the `fiscalYear` row, and — worse — the gated walkthrough scenarios pass
`fiscalYear` to it (`de.json`, `us.json`), so the documentation endorsed a parameter that did
nothing. The gate could not catch it: every scenario had exactly one fiscal year.

**Resolution.** `fiscalYear` now scopes the projection **cumulatively** — everything up to and
including that year, i.e. "as at the end of fiscal year N".

The first attempt mirrored `trialBalance` (income accounts restart each year, G1) and produced
a sheet that **did not balance** in year two: assets 3570.00 against equity+liabilities 2570.00,
a hole exactly the size of the prior year's result. That is correct behaviour for a trial
balance and wrong for a balance sheet, because summae deliberately writes **no closing entries**
(`closeFiscalYear` is a pure status change), so a prior year's result was never carried into
equity. Cumulative scoping keeps assets == liabilities+equity in every year, and for a system
without closing entries the cumulative result *is* the equity delta.

Pinned by `regressions.json`, the first scenario that spans two fiscal years — 2026 → 1190.00,
2027 → 3570.00, both balancing.

## E_INPUT_INVALID — new catalogue code (exit 45)

**Added 2026-08-15.** A supplied parameter or field is **present but not valid input** — a caller
mistake, not an internal failure. Before it, such situations either escaped as an uncaught
`InvalidValue` (a stack trace, and since the CLI error boundary an `E_UNEXPECTED`/exit 1 that an
agent cannot tell apart from a summae bug) or were silently coerced into a plausible default.

Appended to both exit-code tables, so no existing exit code moved. In use at:
`tax-service` (`direction`), `cash-basis` (`year`, unknown `mapping`), `account-sheet`
(`account`, `fiscalYear`), `income-statement` and `balance-sheet` (missing/unknown `mapping`).

**Normative source: done.** The catalogue entry was written in the knowledge base
(`50-spezifikation/fehlerkatalog.md`, section `E_INPUT` with the delimitation rule: where a more
specific code exists it wins — an unknown account stays `E_ACCOUNT_UNKNOWN`, an unknown tax code
stays `E_TAXCODE_UNKNOWN`), and the conformance fixture `core/input-invalid.json` covers all three
forms plus two positive cases, mirrored here via `make sync`. Green in both languages on the first
run (87/87 `--strict`).

## IMPL-013 — a wrong `direction` booked an incoming invoice fully inverted — ✅ FIXED

**Finding (2026-08-15, adversarial probing).** `tax-service.ts:56` read
`input.direction === 'input' ? 'input' : 'output'`. Anything that was not exactly `"input"` —
`"Input"` with a capital I, `"INPUT"`, a typo, `null` — silently became an **output** voucher:

```
postVoucher … "taxCode":"VSt19","direction":"Input","netLines":[{"account":"6000", "200.00"}],"counterAccount":"3000"
  → exit 0, lines: 3000 debit 238.00 · 6000 credit 200.00 · 1500 credit 38.00
```

The exact mirror of the correct booking: the expense credited, the input VAT credited, the
payable debited. The lines carry a valid `taxTag`, so nothing downstream flags it, and the
posting looks entirely ordinary in every report.

**Resolution.** An absent `direction` still defaults to `"output"` (documented); a **wrong**
value is `E_INPUT_INVALID`. Pinned in `testing/scenarios/regression/regressions.json` together with both
positive cases — the default still works, and lower-case `"input"` still books the right way
round.

## IMPL-016 — four declared parameters that no implementation reads

**Finding (2026-08-15, while implementing the projection parameter contract).** Building the
contract made visible what a tolerant reader had hidden: four parameters are passed by existing
fixtures and read by nobody. They are declared in
`testing/testsuite/schema/api-parameters.json` with `acceptedWithoutEffect: true`, which is what
keeps those fixtures green now that an undeclared parameter is rejected.

| Projection | Parameter | What a caller would expect |
|---|---|---|
| `balanceSheet` | `incomeMapping` | the mapping used for the result position — today the sheet uses only `mapping` |
| `journalExport` | `format` | a choice of output format — today there is exactly one (GoBD Z3) |
| `costAllocationSheet` | `fiscalYear` | scoping the sheet to a year — today only `runId` selects |
| `costAllocationSheet` | `period` | scoping the sheet to a period — same |

**Assessment.** The flag is a marker, not a feature: it says "declared so it is visible", not
"works". Each is a small trap of its own kind — a caller who passes `format: "csv"` gets Z3 and no
word about it. The honest fix is one of two things per parameter, and both are decisions rather
than code: **implement** it, or **retire** it in a new fixture (fixtures are append-only, so the
existing ones are not bent). Deliberately left as-is here; the flag is what keeps the gap
readable in the meantime.

## Round 1 backlog — probed, confirmed, and closed (2026-08-16)

Found by two adversarial probing agents on 2026-08-15 and reproduced by hand before being
recorded. All twelve are closed: R-5 … R-7 on 2026-08-15, the remaining nine on 2026-08-16. Each
carries a fixture or a CLI test that fails loudly if it comes back.

| # | Defect | Class |
|---|---|---|
| R-1 | `settle` accepts an allocation larger than the settling entry actually books: GL keeps a 690.00 receivable while the subledger is empty, and cash-basis VAT declares 190.00 collected when 500.00 arrived | ✅ fixed 2026-08-16 — `E_SETTLEMENT_EXCEEDS_ENTRY` + fixture `settlement-bound` |
| R-2 | `auditDataExport` carries P&L accounts across fiscal years, `trialBalance` does not — the ADS balance stream and the trial balance disagree per account (identical in both languages, so byte-parity cannot catch it) | ✅ fixed 2026-08-16 — income accounts scoped per fiscal year (`audit-data-export-fiscal-year`) |
| R-3 | `correct` rewrites an entry's lines and leaves the open item it created untouched (same family as IMPL-008) | ✅ fixed 2026-08-16 — `E_ENTRY_HAS_OPEN_ITEMS` + fixture `correct-open-items` |
| R-4 | `importMapping` reports `imported: true` but the CLI rebuilds the registry from `summae.json` on every invocation and never writes back — the documented import→report flow cannot work | ✅ fixed 2026-08-16 — the import is written back into the workspace (CLI tests) |
| R-5 | `createFiscalYear` coerces a non-numeric `year` to 0 and creates the year anyway; `2027.5` and `-5` are accepted too | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| R-6 | `correct` with a misspelled field is a silent no-op that returns success | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| R-7 | `openItems` ignores an invalid `kind` and returns everything; `datevExport` returns the entries export under a bogus `kind` label | ✅ fixed 2026-08-15 — `E_INPUT_INVALID` |
| R-8 | `init` is not atomic: a failure after the workspace is written leaves a half-built, non-re-initialisable directory. `--first-fiscal-year` is not validated (`""` → year 0000) | ✅ fixed 2026-08-16 — validated year + rollback on failure (CLI tests) |
| R-9 | a corrupted-but-parseable `summae.json` silently yields an empty ledger, because `Workspace.tenant()` defaults every field and regenerates `tenantId` | ✅ fixed 2026-08-16 — `E_WORKSPACE_INVALID` instead of defaulting (CLI tests) |
| R-10 | `init --pack X --rules Y` silently drops `--rules`; the help calls them alternatives | ✅ fixed 2026-08-16 — `--pack` and `--rules` together are rejected (CLI tests) |
| R-11 | a 1–2 cent invoice with 19 % VAT is unbookable: the derived tax line rounds to 0.00 and is then rejected by the "amount > 0" rule | ✅ fixed 2026-08-16 — a zero tax line is dropped, not forced (`cent-invoice`) |
| R-12 | accounts outside the pack's mapping ranges vanish from `incomeStatement` while `balanceSheet`'s result position still counts them — the two reports then disagree | ✅ fixed 2026-08-15 via IMPL-014 (`_unassigned` + `gapWarnings[]`) |

Most of R-5 … R-7 are the same shape: `typeof x === 'T' ? x : <default>` used as validation, which
cannot tell "absent" from "wrong". With `E_INPUT_INVALID` available they were closed in one sweep
rather than patched individually.

**Resolution of R-5 … R-7 (2026-08-15).** Absent keeps its documented default everywhere — no
`kind` still means "no filter", no `datevExport.kind` still means `entries`. A *present* value that
is not a valid value is now `E_INPUT_INVALID` (exit 45): a `year` that is not a positive whole
number, an `openItems`/`datevExport` `kind` outside its enumeration, and a `correct` call that
carries neither `text` nor `lines` (which is what a misspelled `txt` amounts to). Pinned in
`testing/scenarios/regression/input-validation.json`, each rejection paired with a positive case so the
guards cannot forbid too much.

## IMPL-017 — an unmapped balance account made the balance sheet stop balancing

> **RESOLVED 2026-08-15** (fixture `balance-sheet-gap`, both languages).

**Finding (2026-08-15, while fixing IMPL-014).** `balanceSheet` iterates over the mapping's
**positions** and pulls the accounts each one matches. An account no position matches is therefore
never visited: its amount lands in neither total, and the sheet silently fails to balance.

```
accounts 1200 (bank, mapped) · 2600 (securities, NOT mapped) · 3000 (payables, mapped)
post 5000.00: 2600 debit / 3000 credit
report balanceSheet
  → assetsTotal "0.00"   liabilitiesAndEquityTotal "5000.00"     ← off by the whole amount
  → positions: only P.V — the asset is not in the report at all
```

This is worse than IMPL-014, where the two statements merely disagreed. Here a single statement is
internally inconsistent, and it is the statement whose defining property is that both sides match.

**What `by construction` actually covers.** api.md promises the balance-sheet identity "by
construction", and while fixing IMPL-014 I took that to mean the whole sheet. It does not. The
*result position* is by construction: it sums income accounts by TYPE, no mapping involved, so no
income account can escape it. The *asset and liability side* is a different mechanism — it is
mapping-driven, and its completeness was assumed rather than enforced.

**Resolution.** The same treatment as IMPL-014, which is also the one the error catalogue
prescribes: a catch-all position `_unassigned` per section plus `gapWarnings[]`. The section is
chosen by account **type** (asset → assets, everything else balance-carrying →
liabilitiesAndEquity), which is jurisdiction-free and always available; the mapping cannot answer
the question, since the whole problem is that it says nothing about this account.

The catch-all is deliberately not a licence to skip mapping work: `importMapping` still reports
every uncovered account at import time, and the position appears in the report whenever it carries
something, so the gap is visible rather than absorbed.

## IMPL-014 — accounts outside a mapping's ranges vanish from the income statement

> **RESOLVED 2026-08-15** (fixture `income-statement-gap`, both languages). The income statement
> now routes an unmapped account into the catch-all position `_unassigned` and reports
> `gapWarnings[]` naming the accounts that landed there — the treatment the error catalogue
> already prescribes ("Mapping-Lücken sind kein Fehler: gapWarnings[] + Auffangposition") and
> that `importMapping` already applied. The two statements agree again.
>
> `balanceSheet` was deliberately **not** changed. It sums income accounts by type, and that is
> precisely what makes the balance-sheet identity hold *by construction* (api.md); deriving its
> result position from a mapping instead would make the identity depend on the mapping being
> complete. Which also settles `balanceSheet { incomeMapping }`: it stays declared and without
> effect, because the position it would feed must not be mapping-dependent.
>
> The second case below — a depot at 1250 landing under bank balances — is **not** covered by
> this fix. It is a de-pack range question (`de-bilanz` maps 1200–1399 wholesale), not an engine
> one, and belongs to the pack.

**Finding (2026-08-15, answering "how many accounts can I create?").** There is no limit on the
number of accounts (546 created without complaint, `importChartOfAccounts` took 500 in one call)
and no assumption anywhere of a *single* bank account — several current accounts, call-money and
fixed-term deposits all work as `subtype: "bank"`. But a chart of accounts is only half the
story: **a mapping decides what a statement shows**, and an account outside every range is
silently dropped.

```
createAccount 7100 (expense) · post 300.00 to it
report incomeStatement --params '{"fiscalYear":2026,"mapping":"de-guv"}'
  → {"positions":[],"netIncome":"0.00"}        ← the expense is not there
report balanceSheet   --params '{"fiscalYear":2026,"mapping":"de-bilanz"}'
  → P.A2 Jahresergebnis "-300.00"              ← but it IS in the result
```

`de-guv` covers 4000–4099, 4900–4999, 5000–5999, 6000–6099, 6300–6399, 6500–6599, 6700–6999 —
everything else, including 4100–4899, 6100–6299 and anything ≥ 7000, is invisible to it. The
shipped de chart of accounts fits entirely inside those ranges, so only **custom** accounts are
affected. `balanceSheet` computes its result position from *all* non-balance-carrying accounts
regardless of mapping, which is why the two statements disagree rather than both being wrong.

A second, milder case: a securities depot placed at 1250 lands in "Kassenbestand und Guthaben bei
Kreditinstituten", because `de-bilanz` maps 1200–1399 wholesale — a bank-balance line, not a
financial asset.

**Assessment.** Two separate questions. (a) Should a projection *warn* about accounts no position
claims? `importMapping` already computes `gapWarnings`, so the machinery exists — surfacing it on
`incomeStatement`/`balanceSheet` would make the hole visible without changing any number.
(b) Should `balanceSheet`'s result position use the income-statement mapping instead of all
non-balance-carrying accounts, so the two cannot drift apart? (b) changes numbers and needs a
fixture. Documented, not changed.

## IMPL-037 — the normative data-format document lags the format it defines — ✅ RESOLVED 2026-08-28

**Found 2026-08-28** while writing the 0.8 section of `knowledge/50-spezifikation/datenformat.md`.
The document's title said **v0.6**. The schema had been at **0.7** since the partner record gained a
status, both engines shipped it, fixtures exercised it — and the document that calls itself normative
described a format the product had left behind, for weeks, with the whole gate green.

**Why this is a finding and not a typo I already fixed.** The instance is repaired (0.7 and 0.8 are
both written up now). The *gap* is that nothing would have caught it and nothing would catch the
next one. `format.schema.json`'s `$id` is held against `FORMAT_VERSION` by
`format-version.test.ts` and its PHP twin, in both languages — so **code and schema cannot drift**.
The prose that both of them are supposed to derive from is checked by nobody, which inverts the
authority: the derived artefacts are guarded and the normative one is not.

This is the same shape as the GoBD census row that described a `de` pack which had already moved
(closed 2026-08-28 by making §15 a machine-checked table of the facts that document asserts). One
folder over, the same defect class, no guard yet.

**What would close it.** Not a full prose check — that is not achievable and not wanted. The
narrow, checkable claims are enough:

- the version in `datenformat.md`'s title and its `$id` line equal `FORMAT_VERSION`;
- every version between the oldest documented and the current one has a `## v0.x` section, so a
  release cannot skip its own write-up the way 0.7 did;
- optionally, that every `$defs` key the schema declares is named somewhere in the document.

A guard beside `GobdConformanceDocTest` / `gobd-conformance-doc.test.ts`, in both languages, because
the rule about mirrored tests applies to guards too.

**Built in the meantime: nothing**, deliberately — writing the guard is the fix, and it is small
enough that starting it half-way would only hide the gap behind a test that checks the easy half.

**Resolved the same day, and the fix found more than the finding described.**

*The instance had already recurred.* The finding was written about 0.6-vs-0.7. By the time it was
picked up, `format.schema.json` and both `FORMAT_VERSION` constants were on **0.9** (closed subtype
repertoire, `accountUsageRules`, `appliesWhen`) and the document still said **0.8** — the same
defect, one version on, in the days between writing the finding and reading it. That is the
strongest argument the entry could have made for itself.

*Three claims, mechanically checked, in both languages* (`DataFormatDocTest` /
`data-format-doc.test.ts`, beside the GoBD and GDPR census guards):

1. the version in the title **and** in the `Schema-Datei $id → **x.y**` line equals `FORMAT_VERSION`;
2. between the oldest documented version and the current one, no `## v0.x` section is missing, and
   the current one has its own;
3. every `$defs` key the schema declares is named in the document.

*What rule 2 exposed.* 0.7 was not the only skipped write-up — **0.3 and 0.5 had never had a
section either**. Their content was there, as `###` subsections filed under v0.2, which is why
nobody noticed: the document was complete about the *format* and silent about the *steps*. All four
missing sections (0.3, 0.5, 0.7, 0.9) are written, the version blocks now run in ascending order
(0.6 stood after 0.8), and the small steps deliberately get a short pointer section rather than a
copy of the normative text.

*What rule 3 exposed.* Nine of 23 `$defs` keys — `uuid`, `timestamp`, `entryLine`,
`mappingPosition`, `manifest`, `auditRecord`, `constraintData`, `depreciationData`,
`productionCostData` — did not appear in the document at all, because it describes them under
*subject-matter* names (`entryLine` is "Position", `manifest` is "Export-Manifest") and the module
`data` shapes only ever appear as a `kind`. A reader arriving from the schema could not find them.
The rule is satisfied by an **index** (§ *Wo jeder `$defs`-Schlüssel spezifiziert ist*) rather than
by scattering the keys into the prose, which would have been the way to satisfy a test instead of a
reader.

*What is deliberately not checked:* whether the prose is *right*. That is neither achievable nor
wanted. The guard checks that the document knows which format it describes and leaves no step and no
object unmentioned — the three things that were provably wrong.

## IMPL-041 — F-KLR-002 (Abgrenzungsrechnung) is not built, and may not be wanted — ✅ DECIDED 2026-08-28

**The question was scope, and the repository answers it.** The finding read the 2026-08-23 exclusion
of *cost-accounting steering instruments* as probably covering the Abgrenzungsrechnung, because its
job is to add kalkulatorische Kosten. Three things say otherwise, and none of them needs the
decision log:

1. **What the exclusion actually named** — planned-cost/variance, activity-based, contribution
   margin. All three answer *what should we do?*. The Abgrenzungsrechnung answers *what are the
   costs?*: it is the Kostenartenrechnung's first stage, the one every other stage consumes.
2. **The dependents are built.** BAB and Umlage are F-KLR-003/004, shipped and fixture-covered.
   Excluding the intake stage while keeping the stages that consume it is not a scope line, it is an
   inconsistency.
3. **F-KLR-005 was not struck.** It requires kalkulatorische Kosten as their own entries in the
   costing circle — and kalkulatorische Kosten are exactly the content of F-KLR-002's *ersetzen*
   (Anderskosten) and *hinzufügen* (Zusatzkosten) rules. A decision that retired 002 on the grounds
   of kalkulatorische Kosten would have had to retire 005 on the same grounds. It did not.

**What the absence actually costs, which the finding understated.** `context-map.md` justifies
costing as a separate bounded context by naming the Abgrenzungsrechnung as its anticorruption layer
— "a rare stroke of luck: the domain supplies the translation artefact itself". That layer does not
exist. Primary-cost intake filters the journal by cost-centre dimension and takes book values, so
**Kosten == Aufwand** in summae: no neutral expense is excluded, no Anderskosten replace a balance
figure, no Zusatzkosten are added. The separation of circles is real; the translation that gives the
separation its meaning is not.

**What was done, and what deliberately was not.** The scope question is answered and recorded where
a reader meets it: the `F-KLR-002` row states that it stands and what is missing, and
`lieferumfang.md` stops listing "Abgrenzung" among what the embedding app gets for free — that line
was simply untrue. **No code was written**, on purpose: the design is not the open part
(`40-domaenenmodell/costing-modell.md` § 2 specifies the `ReconciliationRule` set with its four rule
types and the reconciliation bridge as an invariant), the *build* is, and a build of that size is a
job, not a finding closure. It is now a named, decided, unbuilt requirement instead of an undecided
one — which is the whole difference this entry was opened to make.

## IMPL-042 — F-IO-008 (DATEV Buchungsstapel import) is not built — ✅ DECIDED 2026-08-28

**Deferred, and the blocker is data rather than effort.** The finding offered two ways out: build
the import, or downgrade the requirement with its reason. Checking what a build would need decided
it.

An import maps a DATEV BU key back to a `taxCode`. The only mapping that exists is `datevBu` on the
tax code, and it runs the other way — **it is neither total nor injective**, and both gaps are
visible in the shipped `de` pack:

- five of ten tax codes carry **no** `datevBu` at all (`RC13b`, `igL`, `IGE19`, `IGE7`, `AUSFUHR`),
  so a batch containing those postings has no preimage;
- `USt19` and `USt19WA` both carry `3`, so a key that does map back maps back to two codes.

An import would therefore have to guess, and what it would guess is the **tax** — the same failure
shape the closed subtype repertoire (F-CORE-046) and the closed tax mechanisms were built against,
except this one lands in the VAT return. Inventing the inverse silently is worse than not shipping
the capability.

**What unblocks it:** an explicit, injective reverse block in the pack (not the inversion of
`datevBu`, which is a different mapping doing a different job) plus a real Buchungsstapel to verify
the EXTF format against — the verification the requirement has always asked for and never got. Until
then the way back is the embedding app's, which is the line CAMT and XRechnung already sit on:
`postVoucher`/`settle` are the attachment points for *parsed* transactions.

**Why it hid**, kept from the original entry because it is the transferable part: the root
`CLAUDE.md` attributed **F-IO-008** to `gdpduExport`, which is F-IO-012. Anyone checking whether
F-IO-008 was built found a shipped capability under its number and moved on. A wrong ID in the
most-read file is worth more than a wrong ID anywhere else, because it is the one that gets trusted
without checking.

## IMPL-039 — nothing holds `covers` and the requirement lists together — ✅ RESOLVED 2026-08-28

The register entry as it stood is above the line; what follows is what closing it produced.

**Three rules, both languages** (`CoversContractTest` / `covers-contract.test.ts`, beside the two
census guards and the format-document guard):

1. every `covers` entry is a declared requirement ID, or stands in `LEGACY_COVERS` with a reason —
   eleven entries, all Gate-1 resolver drafts citing error codes, invariants `I1`–`I4` and bare
   words, none of them correctable because a fixture is append-only;
2. every declared requirement is named by a **live** fixture, or stands in `NOT_FIXTURE_BACKED` with
   a reason — ten entries: two cross-language (`F-IO-004`, `SF-15`, proven by `make cross`), four
   architectural or dedicated per-implementation tests (`NF-4`…`NF-7`, `F-IO-010`), two unbuilt on
   record (`F-IO-008`, `F-KLR-002` — IMPL-042, IMPL-041) and `F-AST-007`;
3. `validate.py` counts no `SF-` that `lieferumfang.md` does not declare — the shape SF-27 was found
   in, kept as its own check rather than folded into rule 1.

**Retired fixtures do not count as coverage**, which is the same lesson the GoBD census learned: a
superseded fixture stays on disk byte-identical by design, so existence is the wrong question.

**Both exception lists are guarded in reverse.** An entry whose requirement gains a real fixture
fails; a legacy entry no fixture uses any more fails. And an excuse that names substitute fixtures
must name ones that exist *and still run* — otherwise "covered under another ID" ages into a claim
nobody can reproduce.

**`F-AST-007` was decided, not deferred.** The finding guessed the repair was to merge it into
F-AST-002/005. That would have been wrong: a declining-balance plan is neither the GWG switch nor
the asset register, and folding a requirement into two foreign ones so that a string matches makes
the list false rather than complete. Writing a fixture whose only purpose is to carry the string was
the other wrong artefact. It stands in the exception list with its four fixtures named — and rule
(3) above checks them, so the excuse is a claim the build verifies rather than a note.

**The guard found no new instance**, and that is the expected result: the current ones had been
repaired by hand the day before. What was missing was the detector, so the *next* one does not need
a year and an inventory to surface.

**Its limit is now written down where it will be read** (root `CLAUDE.md`, same paragraph):
the guard checks that an ID is *declared*, never that the fixture behind it *proves* the
requirement. `F-KLR-005` reads green while its three fixtures are about production cost, the one
case that requirement excludes — recorded separately as IMPL-043 rather than hidden behind a green
check.

## IMPL-038 — the Z3 export's field catalogue describes four of the account's six fields — ✅ RESOLVED 2026-08-28

**Decided: the catalogue is a *complete* description.** That is the reading an auditor takes, and
the alternative — saying "selected" in the `meaning` text — would have been choosing the wording
that makes the defect legal.

**The blocker the entry named does not exist.** It said the repair required a supersession because
the catalogue is "pinned literally by `io/journal-export-z3-current` and `io/gdpdu-data-carrier`".
Reading the fixtures: the first pins `fieldCatalogIncluded: true` — a boolean — and nothing of the
rows; the second never mentions the catalogue. Together with the catalogue sitting outside the
content hashes, the repair is purely additive: both fixtures pass unchanged, and no fixture was
retired. Which is also the sharper version of the finding — **nothing whatsoever held the
catalogue**, in either direction, for as long as it has existed.

**The gap was four times the entry's estimate.** Counted against what the serialisers emit:

| stream | described before | fields the stream carries |
|---|---|---|
| `journal` | 11 | 12 (`voucherDate` missing) |
| `accounts` | 4 | 8 (`id`, `status`, `validFrom`, `validTo`) |
| `vouchers` | **2** | 12 |
| `partners` | **0 — the stream was not mentioned at all** | 8 |
| `auditLog` | 4 | 9 (`id`, `objectType`, `objectId`, and both hashes) |

The account was the least of it. A `partners` stream that the self-description does not admit
exists is the same problem as an undescribed field, one level up — and `partners` is the stream that
carries names, VAT ids and addresses.

**One decision the finding did not foresee.** `partners` is emitted only when partners exist, so the
catalogue is now filtered to the streams actually on the carrier. Describing a stream that is not
there is the same defect mirrored, and the guard asserts the catalogue's keys equal the manifest's
`streams` — the export cannot describe more or less than it ships.

**The guard runs a real export**, built to carry every optional field of every stream, and asserts
per stream that the set of keys in the data equals the set of names in the catalogue. Equality, not
inclusion, in both directions: a new field on a record fails until it is described, and a described
field the export cannot carry fails until the test exercises it or the row goes. A fourth check
refuses an empty `type` or `meaning`, which would satisfy completeness while telling a reader
nothing.

## IMPL-040 — `E_AMOUNT_SCALE_MISMATCH` is a catalogue code with nothing behind it — ✅ RESOLVED 2026-08-28

**Where it belongs was the first thing to settle, and the catalogue had already said it.**
`E_AMOUNT_SCALE_MISMATCH` judges "Betrag **im Bestand**" — an amount already in the store — and is
described as a *Reader-/Writer-Prüfung*. The API-input side is taken: `core/post-malformed` pins
`10.001` at scale 2 as `E_ENTRY_INVALID_AMOUNT`, and a fixture is append-only. The two do not
overlap once the distinction is stated: one judges an amount a **caller offered**, the other an
amount **somebody already wrote into the books**.

**The defect underneath, which the finding did not know about.** Both hydrators built the currency
from the stored ISO code with **no scale override**:

```php
Currency::of($data['currency'] ?? 'EUR')   // scale 2, always
```

So every amount came back on the ISO default regardless of the tenant's pack. At `currencyScale: 3`
that made `"107.501"` *unrepresentable* and threw a raw `InvalidValue` out of the adapter — a
tenant could not read its own books back. At scale 0 it silently widened `"1234"` to `"1234.00"`.
Instrumenting a full database run counted **12,366** hydrations, every one of them EUR or USD at
scale 2: the wrong default was never contradicted because no fixture that re-hydrates money runs at
another scale. That is the finding's own sentence — *SF-15 passes because both runtimes agree, not
because anything verifies the amounts* — turning out to be literally true of a live bug.

**What was built**, mirrored in both languages:

- the tenant's `Currency` is threaded into the four repositories that hydrate money (journal, open
  items, costing runs, assets), so the reader knows the scale it is reading on;
- `assertScale` raises `E_AMOUNT_SCALE_MISMATCH` when a stored amount does not carry **exactly**
  the tenant's decimal places — mandatory zeros included, which is the half that would otherwise
  pass silently: `"100.0"` is representable at scale 2 and would simply have been padded;
- the writer runs through the same function at the one seam where an amount leaves as a bare string
  rather than through a `Money` object (the open-item amount column). Everything else is serialised
  by `Money`, canonical by construction — so this is **narrower than the finding assumed**, and it
  is narrower for a reason: after the reader is fixed, a wrong-scale write can only come from an
  amount reshaped by hand, and that is the one place it could be;
- an **absent** amount keeps the documented zero fallback. A malformed document must not take the
  process down mid-read, and "no amount at all" is not a claim anybody made about the books.

**No fixture, and that is the finding corrected rather than dodged.** The entry asked for "one
fixture per direction". A fixture drives the API, and the API cannot produce a store on the wrong
scale — the engine writes canonically by construction. The situation the code exists for arrives
from *outside*: another runtime, a restore, a hand edit. The tests therefore write the bad row
straight into the column and read it back through a second tenant instance, which is what the
adapter suites are for. `fehlerkatalog.md` and `abdeckung.md` now say that instead of listing it as
the last real gap.


## IMPL-051 — the pack path built its own tenant — ✅ RESOLVED 2026-08-31

**Found 2026-08-30** while fixing the app inbox's F-34, which asked for exactly this cross-check and
was right to. **Closed 2026-08-31.**

F-34 was that a knex or Laravel tenant could not have the pack's `constraint` rules at all. That was
fixed in the adapters the same day, with a guard per language. **The finding was the other half: why
the conformance suite could not see it** — and that half was bigger than the bug.
`xx-10-constraint-rules-readable` and `de-entgeltminderung-erzwungen-current` both pin exactly the
broken behaviour and both were green throughout, because the `--subject=database` run never reached
them.

Two routes, identical in both runners. `CoreSubject::createTenant` took the `pack` branch and
constructed `new TenantFactory(...)`, and that factory called `Tenant::inMemory` itself — the
injected `tenantBuilder`, the whole mechanism by which `--subject=database` swaps the port set, was
not consulted on that path. And the other path, which did honour the builder, called it with eight
arguments, the combination registry not among them: nothing in either runner ever constructed an
`AccountCombinationRegistry`.

**What was decided, because the finding left two readings open.** Either `TenantFactory` learns to
build through an injected port set, or it is *deliberately* the in-memory convenience and the pack
path needs a second, adapter-aware factory. The first, and not by preference: a composition root
that can compose exactly one thing is a hexagonal architecture with one port set nailed shut, and
the seam an embedding needs to build a database-backed tenant *from a pack* is the same seam the
runner needs. The argument is additive — the parameter defaults to `Tenant::inMemory`, so no
existing caller moves, and the second-factory reading stays available if it is ever wanted.

**The guard is the interesting part, because a green suite proves nothing here.** After the fix the
database run is 215/215 green — and it was 215/215 green before the fix too, on a run that executed
the pack layer in memory. So `PackPathPortSetTest` / `pack-path-port-set.test.ts` assert that the
builder is **called**, and that it is handed the pack's data (`taxRoundingGranularity`, the pinned
pack identity, the constraint registry) rather than a name and defaults. Both fail with two of three
cases red if the argument is removed, which is the check that the criterion the finding named —
*`de-entgeltminderung-erzwungen-current` must be able to fail under `--subject=database`* — is
actually met.

**The trailing arguments are not decoration.** `taxRoundingGranularity` had already been the same
class of defect once (0.12.0): the database factory did not accept it, so a pack asking for per-line
rounding got per-voucher rounding as soon as it ran against a database, and the two setups computed
different tax from the same input. That is why they are forwarded explicitly instead of defaulted.

**And the second route was closed too**, though no fixture reaches it: the setup path now builds the
combination registry from its own rule modules. "Nothing in either runner ever constructs an
`AccountCombinationRegistry`" was true of both paths, and a fixture that declared the rules inline
would have had them silently dropped — which is the shape of every finding on this page.

**Raised with it:** the PHP `runner` coverage floor, 82 → 89. The new test drives
`DatabaseSubjectFactory` and the pack branch from a unit test for the first time — code the
conformance run had always *executed* while no test asserted anything about it, which is the same
shape as the finding it closes.

## IMPL-053 — one ordering rule for domain strings — ✅ RESOLVED 2026-08-31

**Found 2026-08-30** while closing IMPL-048, by reading the comparators the new order contract rests
on. **Closed 2026-08-31.**

PHP compared strings with `strcmp`, which is UTF-8 **byte** order and therefore Unicode **code
point** order. Node compared with `<`, which is JS's UTF-16 **code unit** order. The two agree
across the whole BMP and disagree above it: `U+1F600` (a surrogate pair, `D83D DE00`) sorts *before*
`U+FF01` in Node and *after* it in PHP. Both docblocks were honest about being code-unit or
code-point comparisons; neither noticed that the other one was the other.

**What was exposed.** Account numbers accept any character that is not whitespace or a control
character, and partner names accept anything at all. Both feed `journalExport`'s `accounts` and
`partners` streams, whose bytes are hashed into the manifest — so the divergence would have surfaced
as a cross-language mismatch on the normative export, the one place it cannot be tolerated.

**The rule chosen is UTF-16 code units, and it was not a free choice.** RFC 8785 §3.2.3 already
forces that order on the canonical JSON the format is defined in, so the alternative was ordering
the values by one convention and serialising the keys around them by another. Code points lost on
that argument alone.

**What the fix actually was, and why it is a substrate class rather than a sweep.** The project had
solved this once already: `CanonicalJson.php` carried a private `utf16SortKey`, twenty lines
re-encoding UTF-8 into UTF-16 order, written precisely because `strcmp` would answer differently
from Node — and used in exactly one method while `AccountNumber::compareTo`, `Uuid::compareTo`, every
partner sort and roughly thirty-five other comparisons kept the plain call. **A rule with one user is
a rule with one exception.** The conversion now lives in `Substrate\StringOrder` with an ASCII fast
path, `CanonicalJson` is one of its callers, and about forty sites across the core, both persistence
adapters and both runners go through it. Node's `substrate/string-order.ts` is `<` with a docblock —
nothing to compute over there, and the name exists so the rule is greppable in both trees at once.

**The guard is deliberately asymmetric, and the asymmetry is worth reading.** On the PHP side
`StringOrderParityTest` forbids `strcmp`, `SORT_STRING` and a bare `sort($x)` outright, with two
reasoned exceptions (the rule itself, and the serialiser comparing keys it has *already* converted).
It has to, because over there the wrong comparison is the one the language hands you. On the Node
side the wrong thing has to be reached for, so `string-order-guard.test.ts` forbids `localeCompare`
and `Intl.Collator` and says plainly what it cannot do: `a < b ? -1 : …` is the correct rule over
strings and also how `Money`, `Rational` and `PeriodRef` compare things that are not strings, and no
grep tells those apart. Both halves also assert the rule is *reached* — a guard that only forbids
passes just as well over a tree where nobody sorts anything, which is IMPL-050's lesson.

**And the sweep found a second defect the finding had not predicted.** `assetSchedule` ordered its
account numbers in Node with **`localeCompare`** — locale collation, against `strcmp` on the PHP
side. That one needed no astral character: `'A100'.localeCompare('a050')` and
`strcmp('A100', 'a050')` disagree on their own, so any chart mixing upper- and lower-case account
numbers already produced a different asset schedule from the two engines. It was reachable from
ordinary data and had been there the whole time.

**Pinned by `determinism/string-order-above-bmp`**, which puts U+1F600 and U+FF01 into account
numbers *and* partner names, asserts the order through `accounts` and through both `journalExport`
streams, and carries the mixed-case pair beside them. Because it has a `setup.tenant` it also runs
in the **cross-test**, so those astral strings are now written by one engine and read byte-for-byte
by the other. `StringOrderTest` / `string-order.test.ts` assert the same expectations, written out
as literal numbers rather than derived, so the two languages are asked the identical question —
which is the thing that had never happened.

## IMPL-054 to IMPL-060 — the adversarial-input pass — ✅ RESOLVED 2026-08-30

**Found 2026-08-30** by sending deliberately wrong input at both engines before tagging 0.19.0, and
closed the same day. Seven findings, and the reason they are written up together is that six of the
seven are **one failure shape**: *a broken input came back as a plausible answer instead of a
refusal.* An empty trial balance, a VAT return with 0.00 in every box, a report for parameters the
CLI never read, a stock position of −5,000.00, a Z3 carrier containing every year instead of the one
requested. None of them looks like a failure at the call site. That is what makes them worse than a
crash, and it is why the pass was worth running at all.

**Two of them wrote to the books differently in the two languages**, which is the top quality policy
failing rather than a bug in one engine: IMPL-054's `closePeriod` moved one engine's period status
and not the other's, and IMPL-055's numeric-keyed `lines` produced a journal entry here and an empty
ledger there — with different `journalExport` manifest hashes, the artefact the whole determinism
contract exists to keep identical. The individual entries are in the status table above.

**Three of them were invisible to every existing gate for a reason worth naming**, because it
recurs. IMPL-056 (the negative unit value) was *identical in both engines*, so the cross-test and
the shared oracle — which compare the two answers with each other — agreed on the same wrong number.
IMPL-058's `required` was declared in the contract, mirrored into both languages' constants, and
compared against the file by a test that checks the **declaration** rather than the enforcement.
And IMPL-054 could not be written as a fixture at all: `CanonicalJson` forbids floats outright, and
in Node `JSON.parse('2026.0')` yields `2026` before any test can see it. **The one shape both shared
test formats erase is the one shape the two languages disagreed about** — which is less a gap in the
suite than the explanation for the whole family. Its test is therefore per-language
(`WholeNumberInputTest` for the behaviour, `WholeNumberParityTest` for the idiom), the same way
`JsonEncodingParityTest` guards only the side that can diverge.

**Two things the pass changed that were not defects, and both are worth naming because they are
decisions rather than fixes.** Enforcing `required` broke the SF-15 cross-test, whose oracle *is*
`journalExport` without a fiscal year — the whole ledger across every year a fixture writes. Two
readings were possible; the evidence picked one. The projection has always defined the absent case
(`tables(null)`), `gdpduExport` declares the same parameter optional with the same meaning and an
explicit comment, and a caller has depended on it for the life of the project. So the **declaration**
was what was wrong, not fourteen call sites, and `journalExport.fiscalYear` is optional now with the
reasoning written into the contract file. The second is IMPL-061: three more fixtures pushed the
Postgres run past `max_connections`, which was not caused by this pass but was uncovered by it.

**What was already true, so the exposure was bounded:** nothing here is reachable from the pack data
or from a well-formed client. Every case needs a caller sending something the API does not accept —
a float where an integer is meant, a JSON object where an array is declared, a negative price, a
control character in a media name. What made them worth a release delay is that the library's answer
to all of them was *yes*.

**What the pass did not find, which is the other half of a hunt's value.** Money and decimals came
back clean against both engines twice over — roughly thirty hostile amounts (`"1e5"`, `"-0.00"`,
`"NaN"`, a 40-digit amount, fullwidth digits, U+2212 minus, mixed currency and scale across lines),
plus an independent second run — and `brick/math` against `big.js` agreed byte for byte on every
one, including the decimal-echo invariant that is the hardest case in the book. So did the book
invariants (unbalanced entries, over-allocation, double finalize, an account outside its validity
window), the string surface (NUL, control characters, RTL overrides, NFC vs NFD, 5,000 characters)
and pack input (unknown pack, unresolvable version, manifest as an integer). A clean result there is
worth recording precisely because nobody writes it down otherwise.

## IMPL-048 — the adapters agreed on row order and stored bytes by coincidence — ✅ RESOLVED 2026-08-30

**Found 2026-08-30** while working out what it would take to run on a SQL database other than SQLite
(`docs/proposals/language-neutral-core.md` §9), and closed the same day. Two halves, one cause:
nothing declared what the storage layer had to guarantee, so both engines satisfied the determinism
invariants through details of SQLite that no document named.

**What was actually there.** Node ordered nine reads by `ORDER BY rowid` — a column that exists in
no other engine, so those queries would not merely sort differently off SQLite, they would *fail*.
PHP did something different at the same places: `accounts`, `partners` and `vouchers` carried no
`ORDER BY` at all and got scan order, which SQL guarantees nothing about. Most of the divergence was
absorbed downstream, because the projections and several repositories re-sort in application code —
`accounts`, `vouchers` and `partners` all had their `usort`/`.sort` on both sides — but
`open_items.all()` and `assets.all()` were sorted in **neither** language's application code. They
agreed because UUIDv7 is time-ordered, so id order equalled insertion order equalled rowid. That is
a property of a generator, not of a port, and `journalExport` emits its `vouchers` and `partners`
streams in repository order without sorting them itself.

**The rule that closed it.** Every read answering with more than one record answers in a total order
over domain values, established by the adapter in its own code after hydration. The orders sit on
the ports — `packages/core/src/port.ts` and `Port/AccountRepository.php` carry the same block, and
each interface names its own order. Three doc comments had to change to say what they meant: "in
creation order", "in acquisition order" and "in the order they were recognised" are all **by ID**,
because a store has no column for when an object was made. The in-memory adapters were sorted to
match, which is the part that makes the two adapter sets comparable at all.

**The guard is the interesting half.** A test that writes books and checks the order proves nothing
here: SQLite would have returned them in the right order anyway. So the store is made adversarial —
every `summae_*` table is emptied and re-inserted **backwards**, so scan order is the exact opposite
of the documented one, and then thirteen reads have to come back byte-identical to what they were
before. The audit trail is checked as a *chain* rather than as a sorted list, because every record
names its predecessor's hash: a trail read out of order does not look wrong, it stops verifying.
Reverting a single `usort` fails it, which was checked rather than assumed.

The setup sharpens it by accident and it is worth naming: the adapter suite builds tenants on a
`FixedClock`, so every UUIDv7 in those books shares a timestamp and differs only in its random tail.
Insertion order and id order genuinely diverge there — the one place in either suite where they do.

**The second half: `text`, not `json`.** `t.json()` / `$table->json()` maps to Postgres `json`
(textual, safe) but to MySQL's native `JSON`, which is binary: it reorders object keys and strips
whitespace. Since format 0.10 the cross-test compares the stored documents byte for byte, so on
MySQL it would have been comparing the database's rewrite. All thirteen document columns are `text`
now. SQLite cannot be asked whether this holds — knex and Laravel both map `json` to a textual
column there — so the guard records the **schema builder itself**: a fake table builder reports
every method the installer calls, and `json` may not be among them.

**Pinning the type found a defect the memo had only predicted in the abstract.** Nine fixtures
crashed on Postgres the moment `audit_log.payload` stopped being a `json` column: `AuditSql`'s
Postgres branch reads into the payload with `->>`, which needs a json value rather than text
(SQLite's `json_extract` never cared, which is why nothing showed). The filter is not decoration —
it is SPEC-018, the criteria travelling to the store so a screen's cost does not scale with the age
of the books. `AuditSql` casts per row now (`payload::json->>'…'`), in the predicate, where the cost
and the reason are both visible, rather than by giving the column a type that silently rewrites what
is stored.

**What this did not fix, and was not the place to.** The Node adapter has no Postgres support at all
— `sync-db.ts` hard-codes the `better-sqlite3` client, there is no `pg` dependency, and the audit
filter carries only the SQLite branch. The reason is real and already written down (the synchronous
ports; `language-neutral-core.md` §10), but the package description and `implementations/node/CLAUDE.md`
both advertised "better-sqlite3 / pg". Those two claims are corrected here, because a claim nothing
checks goes stale — the same sentence IMPL-050 was about.


## IMPL-044 — the language-neutral API spec was held against nothing — ✅ RESOLVED 2026-08-29

**Found 2026-08-29** while reviewing whether the HGB build pass had left the documents behind.

It had not left the *gated* ones behind: the handbook carried all fourteen new operations and
projections, the CHANGELOG named them, `funktional.md` declared every requirement, `covers` resolved
in both directions, all three censuses were current and green. What was behind was the layer
underneath — the **normative prose the whole API is supposed to be defined by**.

`knowledge/50-spezifikation/api.md` was missing **26 of 80** operations and projections. Sixteen
operations, including `writeDownAsset`, `createVoucher`, `unlockAccount`, both dimension operations
and everything built on 2026-08-29; ten projections, including `gdpduExport` and
`personalDataDescription`, both of which a compliance census cites as evidence. Two of the names it
*did* carry were wrong: `writeDown` and `writeUp` exist under those names nowhere, and
`systemDocumentation` was renamed to `systemDescription` before it shipped. The document's own words
are *"Semantik und Namen sind bindend"*.

**The sentence that makes it a finding rather than a chore.** Above the projection list stands:
*"Diese Liste ist **die vollständige**, und sie muss es bleiben … ein Contract-Test hält sie gegen
die Routing-Tabelle des Dispatchers."* The contract test is real and it holds `systemDescription`
against the dispatcher. It never touched this list. A document that names its own guard, and names
one that guards something else, is worse than an unguarded one: a reader stops checking.

The same pass found the second half in `knowledge/40-domaenenmodell/jurisdiction-profil.md`, which
`api.md` points at as the single source for the policy-kind assignment. Its census claims to make
*"alles über dem Substrat ist genau eine von drei Sorten"* provable **by enumeration**. It was
fourteen expansions and eleven projections short — and nineteen write operations
(`createAccount`, every partner operation, `setTaxProfile`, `importMapping`, `setAllocationScheme`,
…) fit none of its three buckets, because master data is not a policy kind and no bucket for it had
ever been written. The claim was not merely stale; it could not have been true as stated.

**Fixed and guarded the same day.** Both documents are complete, the two wrong names are corrected
with a line saying what they were, and `ApiSpecDocTest` / `api-spec-doc.test.ts` hold both files
against `testing/testsuite/schema/api-parameters.json` in both languages: every declared operation
and projection must appear, as an inline-code token that *starts* with the name so
`runCosting(period)` and `createFiscalYear {…}` count and prose does not. The **assignment** to a
policy kind stays human work; that nothing is missing does not.

**Two things the fix could not reach, and they are recorded rather than absorbed.** The document is
still allowed to describe an operation wrongly — only its absence is mechanical, exactly as with the
census guards. And `datenformat.md`'s module-kind enum was four kinds behind for the **second time in
three days** (IMPL-037 fixed the version and the sections, not the enum); that half is closed here
too, by extending `DataFormatDocTest` with a fourth check that holds the enum against
`format.schema.json`. An enumeration that presents itself as closed has to be held against the
source it is closed over.


## IMPL-045 / IMPL-046 — the stored half of the data format — ✅ RESOLVED 2026-08-29 (format 0.10)

Two findings, one fix, and they are written up together because neither could be closed without the
other: the personal-data inventory could not name `provision.reason` while the format did not know
what a provision was.

### IMPL-045 — the personal-data inventory stops at the exchange format

**Found 2026-08-29** while reviewing what the HGB build pass left in the three censuses.

§1 of `docs/gdpr-conformance.md` is *"the inventory an Art. 30 record needs"*, and
`personalDataDescription` publishes the same list as a projection. Both enumerate seven fields, and
every one of them is a record the **exchange format** declares (`partner`, `voucher`, `journalEntry`,
`auditRecord`). That boundary was never stated and is not where the personal data stops.

summae persists five aggregate kinds the exchange format does **not** declare — `asset`,
`costingRun`, and since 2026-08-29 `provision`, `deferral`, `inventoryValuation`. Three of them carry
operator-supplied free text: `asset.name`, `provision.reason`, `deferral.reason`. Nothing constrains
what goes in there, and a provision is *by its nature* often about a named party — a dispute, a
warranty claim, a severance. An Art. 30 record assembled from §1 does not mention any of them.

**Why the rows were not simply added.** `GdprConformanceDocTest` / `gdpr-conformance-doc.test.ts`
resolve every inventory row against `$defs` in `format.schema.json`; a row for a record the format
does not declare turns the gate red. That guard is right — it is what keeps the inventory from
describing fields that no longer exist — and the gap is upstream of it: **the format schema does not
declare the aggregates the persistence adapters read back** (that half is IMPL-046). Adding prose to
§1 that the guard cannot check would put the inventory back in the state the guard exists to prevent.

**Built in the meantime:** the boundary is stated in §1 with the three fields named, and an operator
answering an Art. 30 request is told to add them by hand. That is honest and it is not a fix.

**What would close it.** Either the aggregates enter the format (IMPL-046) and the three fields
become ordinary inventory rows with the guard behind them — the clean order — or
`personalDataDescription` grows a second list for *stored* free text with its own guard, and §1
follows it. The first is preferable: two lists of personal-data fields is how the two drift apart.

### IMPL-046 — five persisted record kinds are a shared format that no shared oracle covers

**Found 2026-08-29**, from the other side of IMPL-045.

The root `CLAUDE.md` calls the adapters' JSON *"the shared data format"*, and the contract
obligations say anything the engine reads is validated against `format.schema.json`. Both
persistence adapters store aggregates as JSON and read them back through `restore()` — `asset`,
`costingRun`, `provision`, `deferral`, `inventoryValuation`. **None of the five is in `$defs`.**
Three of them arrived on 2026-08-29, so this went from a two-year-old blind spot to a five-kind one
in a day.

Three things say the same gap out loud:

- The `Unreleased` CHANGELOG section states *"the data format gains four record kinds"* — while
  `FORMAT_VERSION` stayed `0.9`, `format.schema.json` gained four **module kinds** and no `$defs`
  entry, and `datenformat.md` has no section for any of them.
- The cross-test (SF-15, *one DB, multiple engines, one truth*) compares `journalExport` and nothing
  else. A provision written by PHP and read by Node is a real scenario for a shared database, and no
  test in either language crosses that line — each side tests its own adapter against itself.
- The three fixed-asset findings that reached the register through an embedding application
  (IMPL-021 … IMPL-026) all lived in exactly this unschema'd half.

**This is not a claim that the two implementations disagree.** They are mirrored by hand and both
adapter suites pass. It is the claim that *nothing would notice if they stopped agreeing*, which is
the same argument that produced the fixtures in the first place.

**What would close it.** `$defs` entries for the five aggregates plus a `## v0.10` section in
`datenformat.md` and a `FORMAT_VERSION` bump (the version is what makes a reader's validator
correct); the schema validation test extended to a persisted round trip; and the cross-test reading
back at least one aggregate written by the other engine. **Built in the meantime: nothing** — a
format version is a published fact and bumping it inside a doc-review pass would be the kind of
quiet decision this register exists to prevent.

### How they were closed

**The format learned what the adapters store.** Six `$defs` — `asset`, `assetState` (the adapters
keep an asset in two columns, so it is two documents), `costingRun`, `provision`, `deferral`,
`inventoryValuation` — plus a `## v0.10` section in `datenformat.md` and a `FORMAT_VERSION` bump. The
definitions were not written from the classes but **derived from 136 real stored documents** out of
the cross-test databases, which is why they carry the fields a reader of `jsonSerialize()` would have
missed: `originalSchedule` (the shadow depreciation plan behind the write-up ceiling),
`depreciationStart`, `scheduleRevised`.

**Two guards, and the cheaper one found the bug.** The cross-test now compares every stored document
between the PHP-written and the Node-written database and validates both against the schema (358
documents). On its first run, one fixture out of 126 disagreed: `costingRun.primary` was `[]` in PHP
and `{}` in Node, because PHP's empty array encodes as a list. On a shared database — SF-15, *one
store, several engines* — that is two different documents, and it had been true for as long as
costing runs have been persisted. The fix is the idiom `AuditRecord::changes` already used, which is
the part worth keeping: **the same defect had been found and fixed once before, in the one place that
was compared.** The second guard is the completeness one — every table the schema installer creates
must map to a declared document type — because the recurrence risk is not this bug but the next
aggregate arriving undeclared, which is exactly what happened three times on 2026-08-29.

**The inventory could then be honest.** `personalDataDescription` and §1 of the GDPR census gained
`asset.name`, `provision.reason` and `deferral.reason`. The fixture that pinned the complete `fields`
list is superseded by `personal-data-description-claims`, on the same reading that retired
`system-description-invariants`: the *completeness* is the contract, the *length* of the list is the
product's. And the two lists now hold each other — the conformance-doc test compares the document's
inventory against what the projection publishes, in both languages, so the failure that produced this
finding (two hand-kept lists agreeing with each other and drifting from the product together) is
mechanical now.

**What the fix could not settle, and did not paper over:** the fiscal year's `periods` and the
tenant's `config` are columnar JSON, still undeclared, and `config` can carry an operator's name
inside a stored `allocationScheme` — IMPL-047, with the exception list in both guards pointing at it.
Whether an account name belongs in the personal-data inventory is a second open question, recorded in
the GDPR census §7 rather than decided in passing.

## IMPL-049 — a posting is several statements and no transaction — ✅ RESOLVED 2026-12-24

**Found 2026-08-30**, same reading as IMPL-048.

There is no transaction anywhere in the stack: a grep over both adapters, both runners and both cores
finds no `beginTransaction`, no `transaction`, no `BEGIN`. A `postVoucher` is a voucher insert, a
journal insert, *n* open-item inserts and an audit insert as separate statements. A crash between
them leaves a voucher without its entry, or an entry without its audit record — in books whose whole
claim is that the journal is append-only and the trail complete.

**Why it has not bitten:** against a local SQLite file, in one process, the window is small. It is
also the only setup that ships. Against a network database it is an ordinary Tuesday, which is why
this surfaced while asking about Postgres rather than before.

**What is already true:** the sequence-number `unique(tenant_id, fiscal_year, sequence_number)` is a
real defence against the one concurrency failure NF-6 names, and the audit hash chain makes a *missing*
record visible after the fact (`auditTrailIntegrity` reports the break). Neither prevents the torn
write; both mean it would not pass unnoticed.

**What would close it — and why it is not an adapter fix.** The ports have no unit of work, so there
is no seam an embedder could wrap either. A Laravel user can put `DB::transaction()` around a call;
a Node user has nothing. Closing it means a concept at the port layer, in both languages, and it
belongs with the bulk-load shape sketched in `docs/proposals/language-neutral-core.md` §10 — the
reads are already bulk, and an explicit commit is what a write buffer would give for free.

### How it was closed

**First, by reproducing it — and it was worse than written.** No crash is involved. `postVoucher`
stores the voucher and then asks the ledger to post; a ledger that refuses (unknown account, lines
that do not balance, closed period) leaves the voucher and its audit record behind. The caller does
what the error asks, corrects the account and posts again, and now two vouchers carry one number and
`duplicateVouchers` reports a duplicate nobody entered. The deferral, provision, inventory, asset and
input-tax services write in the same order and had the same hole.

**The port.** `UnitOfWork.run(work)`: all of the writes, or none; nested runs allowed; one writer per
tenant. `Tenant` takes it as a **required** argument, because every optional collaborator that
constructor ever had was at some time left off by a factory. `TenantOperations.execute` wraps each
operation in `Tenant.atomically`, which is public so an embedding can bundle several operations into
one act.

**What a database rollback does not undo** is this process's memory: the tax profile, dimensions,
mappings, the legal form, the allocation scheme. A refused `setTaxProfile` that stayed effective until
the next restart would have been the worse half of a fix, so `atomically` puts those back too —
generically (`StateCheckpoint` takes *every* field), because a hand-written list forgets the next one.

**In memory** the repositories hand out the stored objects themselves, so a rollback needs their
previous state. They are copied when handed out, not once per operation for the whole store: the
cost follows what an operation touches, not the size of the books.

**The proof is not the fixture.** `core/operation-all-or-nothing` pins the reported case.
`AtomicityTest` / `atomicity-cases.ts` take every state-changing operation, break it at every id it
draws, compare the complete store before and after, and then let it through — in memory and against
real tables, in both languages. With the wrapper removed 77 of the 90 Node cases go red.

**Existing books are not repaired.** Vouchers orphaned by earlier versions stay: the trail records
them as created, and a library that quietly deletes what the trail names would be the larger defect.

## IMPL-062 — parallel writers fork the audit trail — ✅ RESOLVED 2026-12-24

**Found 2026-12-24** by running 24 CLI calls at once against one workspace. Five were refused with
`E_UNEXPECTED` and the database's own message; the numbering stayed gapless, because the unique index
does its work. The trail did not: `auditTrailIntegrity` answered `intact: false`, twice linked behind
the same head. **That state is permanent** — an append-only chain cannot be repaired — and it reads
as tampering, which is the one thing the chain exists to be believed about.

**Why nothing noticed.** NF-6 had a dedicated test and the GoBD census cited it. The test posts a
thousand entries from one thread, in memory. It proves the numbering; it could not have failed for
this reason. NF-6.3 ("conflicts are detected and refused") was cited by nothing.

### How it was closed

Both readings — the next sequence number, the trail's head — happen inside an operation and are then
built upon, so the lock has to stand before the *first* read. `BEGIN IMMEDIATE` on the Node side; on
the PHP side the transaction's first statement writes the tenant's own row, which takes the right
lock on SQLite, Postgres and MySQL alike. A second writer waits; one that waits too long gets
`E_WRITE_CONFLICT`, the only code in the catalogue whose correct answer is to repeat the call.

`ConcurrentWritersTest` / `concurrent-writers.test.ts` start six real processes. The PHP one also
runs on Postgres.

**One more, found while reading for the lock:** the six configuration blocks share one stored record,
and each operation wrote the whole record back from the copy its process had opened. Two long-lived
processes therefore undid each other's configuration in silence. The record is read again inside the
unit of work now, and only the changed block is replaced. What is *not* solved, and is a property of
holding configuration in memory at all: a process that is already open does not see another one's
configuration until it opens the tenant again.

## IMPL-047 — two persisted stores are columnar, and nothing declares what is in them

**Found 2026-08-29, closed 2026-12-24** — while closing IMPL-046, by the guard that closes it.

The five aggregate stores are declared in format 0.10 and compared across engines. Two tables are
not, and they are different in shape rather than merely overlooked: `summae_fiscal_years` keeps its
`periods` as a JSON **column**, and `summae_tenants` keeps the whole tenant configuration
(SPEC-015) in `config`. Neither is one-document-per-row, so neither got a `$defs` entry when the
others did — `PersistedDocumentContractTest` / `persisted-document-contract.test.ts` carry them as
the only two exceptions, each naming this finding.

**Why `config` is the one that matters.** Its `allocationScheme` is stored close to the shape it
arrives in, and one fixture proves what that means: a stored scheme carrying the **`actor`** that set
it — an operator's name, in a configuration field no inventory lists and no schema describes. That
makes this a privacy row as much as a format row (`docs/gdpr-conformance.md` §7 row 8), and it is the
reason the fix is not simply "write the schema down": what should be stored is a *decision* (the
scheme without the actor, or the actor kept deliberately and inventoried), and declaring today's
shape would freeze the accident.

**What is already true, so the gap is bounded:** both columns are compared **byte-exact between PHP
and Node** by the cross-test (290 documents on the run that found this), so the two engines cannot
drift apart on them. What is missing is a declaration a *third* reader could validate against, and
the inventory row that follows from it.

**What would close it.** Decide what `allocationScheme` may keep, drop what it may not, then declare
`fiscalYearPeriods` and `tenantConfiguration` in `$defs`, move both tables out of the exception list,
and add whatever survives to `docs/gdpr-conformance.md` §1. **Built in the meantime: nothing** — the
exceptions are named, guarded and pointed here.

**How it was closed.** The decision first: the scheme is configuration and the actor is not part of
it. `actor` says who performed an operation, the audit record of `setAllocationScheme` carries it, and
nothing ever read it from the configuration. So it is taken off before storing and, for books written
earlier, when they are opened. Then the shapes were declared, derived from 268 stored configurations
and 3,866 stored periods in the cross-test databases, and the cross-test validates both columns from
both engines against them. A test per language pins the missing `actor`, because a fixture cannot: its
comparison checks the fields it names and is silent about one that is there and should not be.

## IMPL-064 — the CLI kept its books without the pack's account rules

**Found and closed 2026-12-24**, while building the pack upgrade (`summae pack upgrade`).

`init --pack de` gave books that accepted a cash discount without its VAT correction and a private
withdrawal from a GmbH. The `de` pack forbids both, and fixtures pin both refusals. The fixtures were
right about the core and had nothing to say about the CLI: they build their tenant through the
runner, which passed the rules, while both CLI workspaces passed tax codes, mappings and mandatory
dimensions and nothing else. Missing were `accountCombinationRules`, `accountUsageRules`, the tax
rounding granularity, the currency scale, the filing periods, and the pack's identity, so
`systemDescription.pack` was null for every CLI workspace ever created. The PHP and the Node CLI
agreed exactly, which is why no cross-test noticed.

**It was the third time.** Every composition root (in-memory factory, database factory, CLI, runner,
and any embedding) had its own list of what a bundle holds, and each new kind of rule had to be added
to all of them. App finding F-34 was the same defect in one of the others. The embedding application
has it today.

**How it was closed.** One class knows what a bundle holds (`Composition\RuleBundle` /
`composition/rule-bundle.ts`), and all of those roots use it. The database factories take the bundle
whole (`ruleModules`), so an embedding no longer needs the list either. Guarded in three ways:
`testing/scenarios/regression/pack-rules-in-force.json` drives the refusals through both CLIs;
`RuleBundleTest`/`rule-bundle.test.ts` hold that every service taking rules is reached and that
nothing outside the class hands a bundle out.

**What changes for existing workspaces:** the rules are read from `summae.json`, which has carried
them all along, so an existing `de` workspace enforces them from the first call on. Entries already
posted are not touched and not re-checked.

## IMPL-065 — an updated Laravel installation never got the new tables

**Found and closed 2026-12-24**, while adding a column to the journal.

`SchemaInstaller::create` adds what is missing and can be run again at any time; the CLI runs it on
every open. A Laravel application reaches it through a migration, and Laravel runs each migration
once. The package had exactly one, from June. So an installation that existed before provisions,
deferrals, inventory valuations, costing runs, the tenants table or the validity window of an account
never received any of them through `php artisan migrate`, which answered "Nothing to migrate". The
first operation that needed one failed with the database's own error.

No test could see it: every one of them starts from an empty database.

**How it was closed.** A second migration makes the same idempotent call. `ServiceProviderTest`
takes an installation back to the old state and migrates it, and it pins a fingerprint of the schema
beside the name of the newest migration, so the next change of the schema fails until its migration
exists.

## IMPL-066 — the EC sales list and the VAT return put a reversal into different quarters

**Found and closed 2026-12-24**, while giving `reverse` its choice of tax period.

A supply from Q2 reversed in Q3: `vatReturn` declared the correction in Q3 (SPEC-011), `ecSalesList`
took it out of Q2, because the reversal inherits the original's voucher and the list asked the voucher.
Each figure looked right on its own, and the two filings contradicted each other, which is the first
thing the tax office compares. No fixture reversed an intra-community supply.

**How it was closed.** `Policies\Projection\TaxDates` / `policies/projection/tax-dates.ts` holds the rule,
and both projections ask it.

## IMPL-067 — a small business owed reverse-charge tax and none was booked

**Found and closed 2026-12-24**, while adding tax codes to the `de` pack.

`TaxService` returned early for a small business: no tax lines, no tags. That is right for its own
turnover. It is wrong for tax it owes as the recipient of a service, and for tax it showed on an
invoice without being allowed to. Both belong in its return, and the guide to the official form says so
in as many words. The books showed nothing and `gapWarnings` had nothing to name.

**How it was closed.** Under a reverse-charge mechanism the owed half is booked. The other half cannot
be deducted, so an extra line per net line adds it to the cost, split by largest remainder. A code with
`taxBase: none` posts as usual on the output side and is refused on the input side. What the embedding
has to know: the VAT return of a small business is no longer always empty.

## IMPL-068 — a reduction under reverse charge raised the tax

**Found and closed 2026-12-24.** `reduction: true` (F-TAX-014) mirrors a posting: net, tax and counter
line change sides. The reverse-charge mechanism chose the sides of its two tax lines itself and was not
told. A credit note from a foreign supplier therefore reduced the cost and booked the tax a second
time. The tags carried the right sign, so the return was right while the tax accounts were not.

## IMPL-069 — a published pack version was missing from the library

**Found and closed 2026-12-24**, by comparing every file of every released tag with the library.

A `(id, version)` names one bundle for good, and `versions/` holds the superseded ones so that a pin
keeps resolving. `de` 2026.16 went out with 0.18.0; the bump to 2026.17 overwrote it. Books pinned to it
failed with `E_PACK_UNRESOLVED_REF` under 0.19.0. The version is back, taken from the tag. Versions up
to 0.10.1 predate the rule: their content had been changed under the same number, and they cannot be
offered under it a second time.

**The guard** cannot see history either, but a sequence with a hole is visible: `2026.15`, `2026.17`.

## IMPL-070 — the DATEV batch credited expenses

**Found and closed 2026-12-24**, because a new tax code had no DATEV key and the question was what the
batch does then.

A batch row knows two accounts, one amount and one key. The export took the first line without a tax
tag as the one account and put every other line against it, *whatever side it was on*:

- two debits and one credit: the second expense was exported as a credit. Any entry with more than one
  line on the side of its first line was wrong.
- one tax code on several lines: each of them got the whole tax of the code.
- reverse charge: both halves were added to the amount, 1380.00 instead of 1000.00.
- an entry of nothing but tax and its counterpart was left out.

The only fixture had one line on each side, which is the one shape that worked. Whoever has handed over
a batch containing entries like these should export it again.

**How it was closed.** Tax goes back into its line only where a key recreates it on the other side; what
is left is matched, debits against credits. The property is testable without knowing DATEV: *the rows
of an entry move every account by exactly what the entry did*.

## IMPL-071 — an error code thrown and not catalogued

**Found and closed 2026-12-24.** IMPL-018 made the catalogue and the exit codes agree, in both
directions. `E_TAXCODE_INVALID` had been thrown since 0.15.1 and stood in neither, so the two agreed and
the CLI answered with exit 1, "unknown error". Both `ExitCodesTest`s now read the sources as the third
list. It was the only code missing.

## IMPL-072 — a pack asking for banker's rounding got half-up

**Found and closed 2026-12-24.** The format declared `roundingMode: halfEven`, the resolver accepted it,
and nothing ever read the field. A pack that promised one rounding was calculated with the other. The
core has one way of rounding, on purpose, so the value is refused; it is gone from the schema as well.
No shipped pack and no fixture used it. The same reading found that a manifest without `packPolicy`
crashed the Node resolver, where PHP refused it.

## IMPL-073 — the cash-basis statement ignored signs

**Found and closed 2026-12-24**, while checking what a small business sees after IMPL-067.

`cashBasisReport` took `abs()` of every line and, where a payment settled an item, only the lines of the
invoice. For one sale and one purchase, paid once and in full, that is right, and all twelve fixtures
were of that kind. What it did otherwise:

| case | reported | right |
|---|---|---|
| cash expense 100.00, reversed | 200.00 expense | 0.00 |
| expense 100.00, 40.00 refunded | 140.00 | 60.00 |
| reverse-charge invoice 1000.00, paid | 1380.00 expense | 1000.00 (tax on both sides) |
| sale 100.00, 40.00 paid at once, rest later | 200.00 income | 100.00 |
| payment less a fee and a discount | both missing | both counted |
| expense paid by the owner privately | missing | counted |
| receivable set off against a payable | missing | both counted |
| invoice paid, credited, paid back | full amount | what is left |
| advance received (`de`) | in the year of the final invoice | in the year it came in |

The cash-basis VAT return had its own copy of the question and two of the same defects: a part paid at
once waited for the settlement, and an invoice with two open items was declared twice.

**How it was closed.** One class, `CashEffect`, says which part of an entry is realised when; the shares
of an entry always add up to the entry. The private account counts as money. Income and expense that no
payment can reach (posted against a liability account that opens no item, wages for instance) is named in
`gapWarnings` instead of being left out in silence. `de-euer` 2026.8 names the account for advances.

**Statements for past years change** where they contained one of these cases. The books do not.

## IMPL-074 — a returned payment left its invoice settled

**Found and closed 2026-12-24.** A direct debit comes back: the payment is reversed, the receivables
account shows the claim again, and `openItems` does not, because the settlement was left alone. The cash-basis
VAT return kept declaring the tax. Reversing the invoice was refused with "undo the settlement first",
which no operation could do.

**How it was closed.** `reverse` gives every settlement of the reversed entry a counterpart with a
negative amount (`cause: payment_reversed`, audit event `openItem`/`reopened`). Both stay on record. A
reversed entry can no longer settle anything, and the lines of an entry that has settled something can no
longer be corrected. Items left settled by a reversal in earlier versions are not repaired: summae cannot
know whether a later payment was meant for them.

## IMPL-075 — a tenant taxed on payment deducted input tax on payment

**Found and closed 2026-12-24.** `taxationMethod: "cash"` made `vatReturn` declare *every* tax on payment.
German law ties only the tax on the business's own turnover to the payment. Input tax is deductible with
supply and invoice, and the tax a recipient owes arises whether it has paid or not. `cash` is the default of
the `de` pack, so its tenants declared both too late whenever an invoice was paid in a later period.

The other half was open by design: from 2028 on the deduction waits for the payment if the *supplier* is
taxed on payment. `supplierTaxationMethod` has been on the voucher for that since F-TAX-007, and no code
read it.

**How it was closed.** A tax code version has a `taxPoint` (`taxationMethod`, `voucher`, `supplier`), and a
pack that says nothing keeps the old behaviour. The first attempt put the change of 2028 into a second code
version, which is chosen by the date of the supply. The law says otherwise: the new rule applies to invoices
*issued* after 31 December 2027 (§ 27 Abs. 41 UStG, Article 27 Jahressteuergesetz 2024). A supply of December
invoiced in January has the old rate and the new tax point, so the tax point has dates of its own, read
against the voucher date.

## IMPL-076 — 100,000 entries were too many

**Found and closed 2026-12-24** (T-11, NF-7.2). The performance test for NF-7.2 used 10,000 entries in
memory. Nobody had asked the question where it matters, with 100,000 entries in a database.

| | before | after |
|---|---|---|
| `trialBalance`, PHP | out of memory at 512 MB; 40 s and 701 MB without a limit | 2.8 s, 14 MB |
| `cashBasisReport`, PHP | 139 s | 7–14 s |
| `cashBasisReport`, Node | 32 s | 1.6 s |
| `vatReturn`, Node | 14 s | 2.1 s |
| invoice + payment + `settle`, Node | 46 ms, growing with the books | 5 ms |

Three causes, and none was the recomputation from the journal, which takes half a second in Node:

1. **A query per posting line.** Lines name their account by id, and each was fetched anew.
   `AccountMemo` remembers accounts for the length of one operation or projection, never longer.
2. **The whole journal as a list of objects.** `JournalRepository::all()`/`forFiscalYear()`,
   `VoucherRepository::all()` and `AuditTrail::all()` are iterables now, read in portions of 1,000 and ending
   where the journal ended when the reading began.
3. **`settle` and `reverse` loaded every open item** to find the ones an entry had settled. The port answers
   that now (`settledBy`).

The guard counts queries instead of measuring time: a report must ask as often for forty entries as for four.
`cashBasisReport` is not under it; it still fetches the invoice behind each payment, so it grows in step with
the payments.

## IMPL-077 — two registers mixed today with the day they were asked about

**Found and closed 2026-12-24**, by running every report once and reading the answers.

`provisionRegister { asOf: "2026-12-31", status: "open" }` was empty although 5,000.00 stood on the provision
account that day: the provision had been used and released in 2027. The register cut the movements at `asOf`
and took the carrying amount, the status and `total` from today. That is the figure a balance sheet is
reconciled against. `balanceSheet` itself was right, it reads the journal.

`assetRegister` had the book value of the day right and showed `status: disposed` for an asset sold a year
later, and today's remainder of the additional allowance.

**Why no test said so.** The fixture that pinned `asOf` checked the movements only, and the comment beside it
reads "both were still open on that day". The expectation left out the two fields that disagreed with it.

## IMPL-078 — three calls reported success although something necessary was missing

**Found and closed 2026-12-24**, by leaving out every field of every example once and comparing the answer
with what the description claims about the field.

- `runDepreciation` without `fiscalYear` read the year as 0, found nothing due and answered
  `alreadyRun: true, nothingDue: true`. A script with a typo in its data never depreciated anything and was
  told every time that it had.
- `importMapping` without an `id` stored a mapping under the empty name. With a `kind` it did not know it
  checked the mapping against no account at all, so there were neither overlaps nor gap warnings.
- `setAllocationScheme` skipped a receiver without `code`. Its share went to the remaining receivers.

The parameter contract declares `required` and deliberately does not enforce it: the operation has the
better error code. That holds only where the operation does refuse, and nothing had checked that it does.

A stored allocation scheme that has such a receiver is still read as before. The check runs when a scheme is
set, because books have to keep opening.

## IMPL-079 — after an update, the CLI could not post to books it had made itself

**Found and closed 2026-12-24**, by opening workspaces made by published versions with the current code.

`op postVoucher` on a workspace from 0.15.0 answered `table summae_journal_entries has no column named
tax_period`, and `report provisionRegister` answered `no such table`. The schema was installed at `init` and
never looked at again, in both languages. Every release that added a table or a column had this effect on
existing workspaces; the installer has been able to add what is missing since SPEC-014, and nobody called it.

The handbook told Node embedders to call `installSchema` "once", which is the same mistake as advice. The
Laravel package was not affected: it ships migrations.

**What it is now.** The CLI brings the schema up to date whenever it opens a workspace. `installSchema` looks
first and takes no lock when nothing is missing, and it installs in one transaction when something is.

**Why no test said so.** Every test starts from a workspace the same version has just made.

## IMPL-080 — the PHP CLI printed less than the books held

**Found and closed 2026-12-24**, while building the table output.

Symfony's console treats `<info>…</info>`, `<fg=red>…</>` and `<error>` as formatting. Every answer went
through `writeln` without saying that it is not formatting, so a partner called `A <error> B` was stored
and printed as `A  B`. `journalExport` was affected as well: its `contentHash` was computed over the full
text, and the printed line did not match it.

**What it is now.** One class writes answers (`JsonLine`), raw. A test looks for anybody who writes past it.

**Why no test said so.** The scenarios compare numbers and codes. No text in them contained a `<`.

## IMPL-081 — 474 of 8047 answers differed between the implementations, and every gate was green

**Found and closed 2026-12-24**, by printing every report of one workspace with both CLIs.

- `vatReturn.keys` and `assetRegister…depreciationSchedule` were `[]` in PHP and `{}` in Node when empty.
  IMPL-046 had found the same thing in stored documents; the answers were not looked at then.
- The `journal` report in PHP had no `taxPeriod` for a reversal that carries one (unreleased).
- `systemDescription` listed the operations in two different orders.

**Why no test said so.** Fixtures compare what the expectation names, so a missing field passes, and the
PHP runner cannot tell `[]` from `{}`. The cross-test compared `journalExport` and the stored documents.

**What it is now.** The cross-test asks both implementations every report of the parameter contract about
the same 150 books and compares the answers byte for byte, refusals included. The questions are derived
from the contract (`runner/src/cross-questions.ts`), so a new report is included without anybody
remembering it, and a new required parameter without a value fails the run.

## IMPL-082 — assets and fiscal years that are not calendar years

**Found and closed 2026-12-24**, while building `reclassifyAsset`, by comparing `assetSchedule` with the
balances of the asset accounts it explains.

**In the books:**

- **Depreciation too fast.** A plan reaches further than the fiscal years somebody has set up. Months beyond
  them were filed under their calendar year. With a year from July to June, July to December after the last
  one set up have that year's number, so 18 months were depreciated in 12.
- Usage and special depreciation were dated 31 December of the fiscal year's number, which lies outside a
  year that ends in June, or in another period of it.
- **A pool formed in a short fiscal year** was dissolved by that year's share of twelve months instead of a
  full fifth. The BMF letter of 2010-09-30, no. 15, says a short year does not shorten it.
- The window for the German special allowance was counted from the calendar year of acquisition.

**In `assetSchedule`:** the year ran from January to December. Assets expensed at once were listed though they
were never on an asset account. A sold item of a pool that its pack keeps whole was taken out.

**What it is now.** `FiscalCalendar` says which fiscal year a date belongs to, also for years not set up:
they are taken to end in the same month as the nearest one that is. Fixtures
`assets/depreciation-at-the-edges-of-the-fiscal-years` and `assets/asset-schedule-matches-the-accounts`; the
second one checks the schedule against `trialBalance`.

**Why no test said so.** Every asset fixture but one used calendar years, and that one had set up all the years
its plan needed.

## IMPL-083 — blank text made of other spaces

**Found and closed 2026-12-24**, while building `personalData`.

PHP's `trim` cuts six ASCII characters off a text, JavaScript's every space Unicode has. A partner name made of a
no-break space (they come along when text is copied from a web page) was refused by Node and stored by PHP.
The reason of a write-down was stored with them in PHP and without in Node.

`Substrate\Text::trim` in PHP does what JavaScript does, and `TextTest` keeps the core from using the other
one. Fixture `core/blank-is-blank-in-every-space`.

## IMPL-043 — F-KLR-005 is covered by three fixtures about the one case it excludes — ✅ BUILT 2026-12-24

**Found 2026-08-28** while deciding IMPL-041.

`F-KLR-005` requires kalkulatorische Kosten to be carried as their own entries in the costing
circle, never in the financial-accounting journal. Three fixtures name it in `covers`:
`costing/production-cost`, `pack/de-pack/de-herstellungskosten` and
`pack/us-pack/us-inventory-costing`. All three are about **production cost** — and production cost
per § 255 Abs. 2 HGB is built from *Aufwendungen*, so kalkulatorische Kosten are the one thing that
may **not** be counted into it. The fixtures are correct about their own subject; they simply prove
the opposite case to the one the requirement states.

**What is actually true today:** summae has no kalkulatorische Kosten at all — see IMPL-041, where
the same gap shows from the other side (`Kosten == Aufwand`, because the Abgrenzungsrechnung that
would introduce them is not built). F-KLR-005's "never in the Fibu journal" is therefore satisfied
**vacuously**: nothing is in the journal because nothing exists. A requirement satisfied by the
absence of its own subject is not covered, it is unfalsifiable.

**Why this is its own entry and not part of IMPL-041.** It is a different defect. IMPL-041 is a
capability that was never built; this is a `covers` claim that does not hold, in a fixture that is
otherwise right. And it is the concrete demonstration of what the IMPL-039 guard **cannot** do:
that guard checks an ID is *declared*, which `F-KLR-005` is. Whether the fixture behind an ID proves
the requirement is not mechanically checkable, and pretending otherwise would be the more dangerous
outcome — a green guard reading as "every requirement is proven".

**What would close it.** Either F-KLR-005 loses the citations and joins F-KLR-002 as an
explicitly unbuilt requirement (the honest reading of the evidence), or its "never in the Fibu
journal" half is restated as what it really guards — that `runCosting` writes no journal entry —
and a fixture proves *that*, which is checkable today. **Built in the meantime: nothing**, and
deliberately: it is a decision about what the requirement means, and the same pass has already
decided two of those.

**Closed by building it.** Imputed costs are rules of a costing run: `setReconciliationRules` says which
expenses are no costs, which count at another amount, and what comes in on top. They are frozen into the run and
never posted. "Never in the journal" is no longer true for want of a subject: the fixture has imputed
depreciation and an owner's salary, and its trial balance is the one from before. Production cost is worked out
from the book amounts, with an allocation of its own where the two differ.

## IMPL-084 — a code made of digits is an integer as soon as it is an array key

**Found and closed 2026-12-24**, while reading the PHP costing run for the reconciliation.

PHP turns the array key `"4711"` into the integer 4711. Three places forgot:

- **`DatabaseCostingRunRepository` kept only string keys.** A costing run read back from the database had lost every
  cost centre with a number for a name. The cost allocation sheet showed no lines above a correct total. What was
  stored is complete, so a fixed version shows old runs correctly.
- **`assetSchedule.byAccount[].account`** was the number 1500 instead of the string `"1500"`.
- The `details.account` of `E_SETTLEMENT_EXCEEDS_ENTRY` likewise.

Nothing noticed, because every fixture gave cost centres letters and asset accounts a leading zero. Both are rare
in practice. Fixtures `costing/numeric-cost-centres` and `assets/asset-schedule-account-numbers`.

## IMPL-085 — the later of two modules won silently

**Found and closed 2026-12-24**, while writing the fixtures for I6 and I7 that had been missing since June.

`api.md` says that two modules contributing the same thing are `E_PACK_INCOHERENT` and never "the last one wins".
The resolver checked accounts, tax codes, mappings and `policy`. Of the other ten kinds it took the last module in
the list: two `depreciation` modules with 60 and 120 months for the same machine resolved, and the order decided
over the depreciation. Shipped packs have one module of each kind.

Fixture `pack/resolver-errors/duplicate-contributions`.

## IMPL-086 — a changed currency scale was found by the next report, not by the posting

**Found and closed 2026-12-24**, from the same list.

`datenformat.md` promises `E_POLICY_INVALID` when a pack changes the decimal places of a tenant that exists.
Nothing checked it. Reading such books refused (`E_AMOUNT_SCALE_MISMATCH`, IMPL-040), but `post` does not read
amounts, so entries at the new scale went into the books beside the old ones.

The adapters look at one posting when a tenant is opened. Books without postings may change. Guarded by
`PackScaleChangeTest` and `pack-scale-change.test.ts`, because no fixture opens the same books twice.

## IMPL-087 — rounding per line skipped the tax mechanism

**Found and closed 2026-12-24**, reading `TaxService` for the One-Stop-Shop.

Rounding per line had a branch of its own, and that branch knew one mechanism. Under a pack with
`taxRoundingGranularity: "perLine"` a reverse-charge code debited the account for tax owed and paid the tax to
the supplier. A comment said "standard mechanism only", nothing refused it. No shipped pack rounds per line.

The branch is gone. A line is a group of one, and everything after that is the same for both granularities.
Fixture `pack/conformance-xx/xx-15-mechanisms-per-line`.

## IMPL-088 — `ecSalesList` answered for a quarter that does not exist

**Found and closed 2026-12-24.** IMPL-059 made `vatReturn` refuse `quarter: 9`; the EC sales list beside it kept
answering with an empty list, which reads as "nothing to report". `TaxPeriod` / `tax-period.ts` is the window of
all three tax reports now. With it the list gained `month`: above 50,000 euros a quarter it is due monthly.

Fixture `pack/de-pack/de-umsaetze-ohne-inlandssteuer`.
