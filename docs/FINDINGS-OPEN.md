# FINDINGS — open

Contradictions between spec / fixture / model, and defects found while building, that are **not
decided yet**. Root `CLAUDE.md`: "don't guess, don't bend the fixture, but document it and build on
with the next-most-plausible behaviour."

**This file holds only what is open, on purpose.** Somebody — or something — told to look at the
open findings should be able to read the whole register and carry nothing else. Everything decided
lives in [`FINDINGS-CLOSED.md`](FINDINGS-CLOSED.md) with its full reasoning and the status table
over both; that is what a code comment saying "see IMPL-025" resolves to, and it is not reading you
need in order to work on what is open.

> **Renamed 2026-08-28** from `SPEC-FINDINGS.md` / `SPEC-FINDINGS-RESOLVED.md`. Same register, same
> numbering, same split by state — the old names said "SPEC" while two of the three series in here
> are not about the spec at all, and a reader looking for open bugs had no reason to open a file
> named after a specification. The per-language pointers moved with them
> (`implementations/*/FINDINGS.md`). The **historical** knowledge-base register at
> `knowledge/80-implementierung/SPEC-FINDINGS.md` keeps its name deliberately: it is closed, its
> numbers are cited in commits, and it uses the same prefixes for *different* findings — renaming it
> would suggest the two are one register.

**Recording a finding:** append it here, in the series it belongs to — `SPEC-nnn` (spec / fixture /
model contradict each other) · `SPEC-Cnn` (cross-implementation) · `IMPL-nnn` (implementation
defect, including a requirement that is not built or not tested — root `CLAUDE.md`: "a requirement
without a test is itself a finding"). Numbers are never reused; the highest one ever issued is the
last row of the status table in the closed file. Which language you found it in is a sentence in the
entry, not a file — most of them turn out to concern both.

**Closing one:** move the whole block to `FINDINGS-CLOSED.md` and add its row to the status table
there. Moving it is the entire bookkeeping — the split is by *state*, and a state changes once. That
is also why this is not the old per-language split: that one duplicated the same text in two places
and drifted (SPEC-014 did, in the open).

**Two open domain questions are not findings and live elsewhere.** `RQ-1` (which VAT period a
reversal belongs to) and `RQ-2` (the euro rounding of the VAT base, which is not sum-preserving) are
in [`knowledge/40-domaenenmodell/offene-fragen.md`](knowledge/40-domaenenmodell/offene-fragen.md).
They are open in the strongest sense — shipped code runs on an unconfirmed reading of the law — but
they are questions for a human with the statute, not defects, and copying them here is exactly the
duplication this register was split to avoid.

## IMPL-043 — F-KLR-005 is covered by three fixtures about the one case it excludes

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

## IMPL-047 — two persisted stores are columnar, and nothing declares what is in them

**Found 2026-08-29** while closing IMPL-046, by the guard that closes it.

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

## IMPL-049 — a posting is several statements and no transaction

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

## IMPL-051 — no pack fixture has ever run against a database

**Found 2026-08-30** while fixing the app inbox's F-34, which asked for exactly this cross-check
and was right to.

F-34 was that a knex or Laravel tenant could not have the pack's `constraint` rules at all: the
adapters built their tenant without the `AccountCombinationRegistry`, so the three rules `de@2026.16`
ships — § 17 UStG, § 19, and no private withdrawal on a capital company's `2400` — were in force in
memory and inert behind a database. That is fixed, in both adapters, with a guard per language
(`ConstraintRulesPersistedTest` / `constraint-rules-persisted.test.ts`).

**The finding is why the conformance suite could not see it, and that is bigger than the bug.**
`xx-10-constraint-rules-readable` and `de-entgeltminderung-erzwungen-current` both pin exactly this
behaviour and both were green throughout — because the `--subject=database` run never reaches them.
Two independent routes, in the PHP runner and the same shape in Node:

1. **Pack fixtures ignore the subject entirely.** `CoreSubject::createTenant` takes the `pack` branch
   and hard-codes `new TenantFactory(...)`, which builds `Tenant::inMemory`. The injected
   `tenantBuilder` — the whole mechanism by which `--subject=database` swaps the port set — is not
   consulted on that path. Every pack fixture therefore runs in memory in *both* subjects.
2. **The other path could not carry the rules anyway.** The `setup`-based path does honour the
   builder, but calls it with eight arguments, and the combination registry is not among them. Nothing
   in either runner ever constructs an `AccountCombinationRegistry`.

So the entire pack layer — the resolver, the modules, all three policy kinds — is unverified against
real persistence, and has been since packs existed. The `--subject=database` run covers the substrate
and nothing above it.

**This is the third time the same shape has cost something**, and the first two are already written
down inside the PHP factory as comments: the optional `AuditWriter` that three services took and the
factory left off (fixed 0.12.0), and `taxRoundingGranularity`, which "was not even accepted" — a pack
asking for per-line rounding got per-voucher rounding as soon as it ran against a database, so the
two setups computed different tax from the same input. Every one of them was invisible to a green
gate for the same reason: the tests that would have caught it run against fakes.

**Chosen behaviour for now:** the two adapters are fixed and guarded per language, so the reported
defect cannot recur unnoticed. The runner is untouched.

**What would close it.** `TenantFactory` hard-wires one adapter set, which is the thing a
composition root is supposed not to do — a core class that can only build in-memory tenants is a
hexagonal architecture with one port set nailed shut. Closing this means making the pack path
build through the same injected builder as the setup path, in both languages, and widening that
builder to carry the constraint registry. It is a change to the core's composition layer driven by
a test concern, so it wants deciding rather than doing: the alternative reading is that
`TenantFactory` is *deliberately* the in-memory convenience and the pack path needs a second,
adapter-aware factory. Either way the acceptance criterion is the same and it is cheap to state:
`de-entgeltminderung-erzwungen-current` must be able to fail under `--subject=database`.

## IMPL-053 — the two languages sort strings differently, and exactly one place knows it

**Found 2026-08-30** while closing IMPL-048, by reading the comparators the new order contract rests
on.

PHP compares strings with `strcmp`, which is UTF-8 **byte** order and therefore Unicode **code
point** order. Node compares with `<`, which is JS's UTF-16 **code unit** order. The two agree
across the whole BMP and disagree above it: `U+1F600` (a surrogate pair, `D83D DE00`) sorts *before*
`U+FF01` in Node and *after* it in PHP. Both docblocks are honest about being code-unit or
code-point comparisons; neither notices that the other one is the other.

**The interesting part is that the project already solved this once, deliberately.** Canonical JSON
must sort keys by UTF-16 code unit (RFC 8785 §3.2.3), so `CanonicalJson.php` carries a
`utf16SortKey` helper that re-encodes a UTF-8 string into UTF-16 order before comparing — twenty
lines written precisely because `strcmp` would answer differently from Node. That helper is private
and used in one method. Everywhere else — `AccountNumber::compareTo`, `Uuid::compareTo`, the partner
name sort in both in-memory and both database adapters — the plain comparison stands.

**What is actually exposed:** account numbers accept any character that is not whitespace or a
control character, so an emoji or a rare CJK extension character in an account number, and any such
character in a **partner name**, makes `accounts.all()` and `partners.all()` come back in a
different order from the two engines. Those two feed `journalExport`'s `accounts` and `partners`
streams, whose bytes are hashed into the manifest — so the divergence would surface as a
cross-language mismatch on the normative export, which is the one place it cannot be tolerated.
`Uuid::compareTo` is safe by content (hex and dashes), not by construction.

**Why it has not bitten:** no fixture, no pack and no scenario contains a character above the BMP.
The suite is a shared oracle over the data it has.

**What would close it.** One comparison rule, named once and used everywhere a domain string is
ordered — most plausibly `utf16SortKey` made public and called from `AccountNumber::compareTo` and
the partner sort, because RFC 8785 already forces UTF-16 order on the format and two rules would be
worse than either. Then a fixture with an astral character in an account number and a partner name,
which is what would have caught it. **Built in the meantime: nothing** — it is a substrate
comparator in both languages and a fixture that pins new behaviour, which is a change to make
deliberately rather than as a side effect of IMPL-048.

## What is closed, and the pattern in it

Everything else that stood here is in [`FINDINGS-CLOSED.md`](FINDINGS-CLOSED.md) with what was
decided and why.

SPEC-022 was open for a few hours on 2026-08-28 and its premise turned out to be wrong, which is the
useful part: it read the reserved-field rule as blocking *the* hash chain, when the rule reserves
`previousEntryHash` on the **posting** while the obligation it was meant to serve
(`docs/gobd-conformance.md` §14 item 5c) asks for tamper evidence on the **audit trail**, which
carries no such reservation. Two different chains had collapsed into one word. The trail's chain is
built (F-CORE-043); the posting's stays blocked, with the reasoning in the closed register.

Of the seven before it — IMPL-030 to IMPL-034, SPEC-020 and SPEC-021 — **four came from outside**,
reported by an application embedding the library, and the other two were found while building what
those reports asked for. Our own suite was green through all of it, and each fix shipped with the
guard that would have caught it. IMPL-033 sharpens the point: it was found by publishing a number
that until then existed only inside a refusal — a figure nobody can read is a figure nobody can
check. IMPL-034 is the same lesson from the other side, sitting in the half of a folder that the
guard built for IMPL-031 did not reach, because a guard quietly marks where attention stops.

**The six that closed on 2026-08-28 were that pattern one level up**, and they are worth naming
here because the shape recurs. IMPL-037 (the normative format document unguarded while its derived
artefacts are), IMPL-039 (`covers` unguarded while the error catalogue is), IMPL-038 (a
self-description held by nothing but a boolean), IMPL-040 (a declared error code raised by nothing),
IMPL-041 and IMPL-042 (requirements declared and not built, found by counting rather than by
failing) all share one shape: **the thing everything else is defined in terms of is the thing
nothing checks.**

Four of the six turned out to be **larger or different than written**, which is the argument for
picking a finding up rather than trusting its summary: IMPL-037 had already recurred (0.8-vs-0.9)
and hid three more undocumented versions; IMPL-038's blocker did not exist and its gap was four
times the estimate; IMPL-040 was sitting on a live bug that stopped a scale-3 tenant reading its own
books; IMPL-042's blocker was in the shipped pack data all along. A finding is a lead, not a
verdict.

**IMPL-043 is what that pass could not close by building.** It is a claim about *meaning* —
whether a fixture proves what its `covers` says — and that is the exact thing the guard built for
IMPL-039 cannot check. It is here rather than folded into a green check on purpose.

**IMPL-045 and IMPL-046 came out of the doc review on 2026-08-29 and were closed the same day, in
format 0.10 — and the closing found the defect the finding only predicted: PHP wrote an empty map as
`[]` where Node wrote `{}`, in stored documents no test had ever compared. The pattern they share is
one more instance of the same shape.** Three censuses, a handbook, a CHANGELOG and both gates were green and current; what was
behind was the *normative prose underneath them* — the API spec (26 of 80 operations missing, two
names no implementation ever carried), the module-kind enum in the format spec (four short, for the
second time in three days), and the policy-kind census that claims to make the architecture provable
by enumeration (nineteen operations that fit none of its three buckets, because the fourth bucket was
never written). Those three were fixed and guarded the same day (IMPL-044). What could **not** be
fixed by writing is the pair above: both are about records the format does not declare, and that is
a decision about the format, not a paragraph.

The next one goes here.
