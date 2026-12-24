# One engine, or two renderings — what a language-neutral core would actually change

**State: ⚠️ open — nothing decided, a spike proposed.** No work has started and none should before
the question in §8 is answered. Written 2026-08-30.

This memo came out of a question that started at the database adapter ("what would it take to run
on any SQL database?") and ended somewhere else entirely. The adapter question has its own answers
and they are cheap; they are recorded in §9 so they are not lost, and they do **not** depend on this
decision. What follows is the larger question the adapter work surfaced:

> summae is built twice. Should it be?

---

## 1. The tax that is actually being paid

Stated with numbers rather than as a feeling, because the feeling ("this is sometimes laborious")
is what prompted the memo and is too easy to argue with in both directions.

- **Wiring one new operation is about twelve places** — `api-parameters.json`, the parameter
  constant, the dispatcher, `API_OPERATIONS`/`API_PROJECTIONS`, the contract-test lists, an
  audit-completeness case, `AUDITED_EVENTS`, a handbook section, `expected-green.txt`, a declared
  requirement — and each of them exists **in both languages**. Two dozen edits for one operation,
  every one of them guarded by a red test that names what is missing. The guards are good; the
  factor of two is the tax.
- **The HGB work of 2026-08-29** was eight requirements (`F-CORE-049`…`056`). Each was built twice.
- **The port surface a new engine would have to satisfy** is 13 interfaces with 52 methods
  (`core/src/Port/`), and it is identical in both languages by construction.
- **The Node core alone** is 104 files, of which 37 touch a repository port across 178 call sites.

None of this is waste — the second implementation is what makes the top quality policy
(cross-language equivalence) provable rather than asserted. But it is a cost that scales with every
capability, forever, and it is the reason a third language has never been a real option: a Go CLI
today would not be a CLI, it would be a third full implementation with its own coverage floors, its
own gate and its own share of the twelve places.

---

## 2. "Language-neutral core" means three different things

They get conflated, and they cost wildly different amounts.

**(a) One artefact everyone links.** A native library with a C ABI, plus bindings — PHP FFI, Node
N-API, Go, Python, WASM. Stays embeddable, stays in-process, no server.

**(b) One process everyone talks to.** A protocol over the existing dispatcher. Any language, no
FFI, at the price of a process boundary.

**(c) One specification everyone implements.** Fixtures plus the machine-readable spec parts.

**And (c) already exists.** This is the observation the memo is really built on. summae *has* a
language-neutral core today — 229 hand-authored fixtures, `schema/api-parameters.json`,
`schema/format.schema.json`, `fehlerkatalog.md`. It is simply **declarative rather than executable**.
PHP and Node are not two products that happen to agree; they are **two renderings of one core that
cannot run on its own**.

That reframes the paradigm question into a single sentence:

> **From "one specification, N renderings" to "one implementation, N bindings".**

Everything else — Rust or Go, FFI or protocol, which database — is a consequence of answering that.

---

## 3. The evidence that makes the change thinkable

The first objection to collapsing to one engine is that the cross-check disappears: A == expectation
and B == expectation ⇒ A == B is the mechanism the whole quality policy rests on. That objection is
weaker than it looks, and the reason is worth writing down because it was checked rather than
assumed.

**The fixtures are hand-authored, not captured.** Reading them shows it plainly — prose
descriptions, `covers` naming declared requirements, symbolic placeholders (`$V1`, `$OP1`) and,
decisively, **partial expectations**: `expect.result` names the fields that carry the claim and
nothing else (`core/open-items-settlement.json` is a fair sample). There is no generator and no
capture step in the Makefile. The oracle was written by someone deciding what *should* be true.

So a single engine checked against these fixtures is still checked against an independent contract.
The fixtures would not decay into a regression dump of whatever the one engine happens to do.

**What genuinely would be lost is narrower, and it is worth naming precisely.** Two implementations
are how you discover that a fixture *did not say enough*. Where they disagree, the specification was
underdetermined. With one engine an underdetermined case silently receives whatever the engine does,
and nobody is on the other side of the table. `IMPL-046` — PHP writing an empty map as `[]` where
Node wrote `{}`, on a shared database — is exactly that class of finding, and that class disappears.

A second, quieter loss: the second implementation proves the spec is *implementable from the spec*.
One engine plus its author is a closed loop.

---

## 4. The database-as-engine variant, and why it is the weakest of the three

The idea that prompted this memo was to agree on one SQL database — Postgres — and put the core
logic there, so every language binding calls the same functions. It solves the right problem and
should be recorded, but it is the option this memo argues against, for three reasons that are
specific rather than aesthetic.

**It inverts the product.** The scope line in `CLAUDE.md` reads *"Library, not an app: no UI, no
server, **no forced DB** (persistence behind an interface)"*. With the logic in Postgres, Postgres
becomes mandatory: a running server, a schema, a version, a migration path. The embedder who
computes an EÜR inside a Laravel app on SQLite, or in a short-lived function, no longer can.
Upgrading summae stops being `composer update` and becomes a database migration performed in
production with the books in it.

**The iron invariants get harder there, not easier.** Each is reachable and each becomes a
Postgres-specific discipline with no second implementation to catch a lapse:

- *Sorting by Unicode code points* means `COLLATE "C"` everywhere, without exception. Default
  collation is locale-dependent and **changes between glibc/ICU versions**, so a database upgrade
  could move the order of a journal export.
- *Canonical JSON (RFC 8785)* is not what `jsonb` does — it orders keys by length then bytes. The
  canonicalisation that carries byte identity would have to be rebuilt in PL/pgSQL.
- *Commercial rounding, half up, away from zero* holds for `round(numeric)` and **not** for
  `round(double precision)`, which is banker's. One stray `::float` and the figures are quietly
  wrong.

**The toolchain regresses.** PHPStan, eslint, vitest, per-package coverage floors — PL/pgSQL has
little of that at the level this project runs at today.

One thing that is *not* an argument against it, and was checked: the audit hash chain would survive
any of this. `AuditRecord::hash` (`core/src/Records/AuditRecord.php:131`) hashes
`CanonicalJson::encode($payload)` — the re-canonicalised parsed record, not the stored bytes. The
chain is indifferent to what the storage layer does with representation, which is also why database
encryption at rest raises no issue (`../gdpr-conformance.md` §4, Art. 32 row).

---

## 5. The other two, in the order they should be considered

**(b) first, because it is nearly free.** `TenantOperations` is already a language-neutral
protocol:

```
execute(string $op, array $input): array
project(string $name, array $params): array
```

JSON in, JSON out, validated against `api-parameters.json` before routing, one entry point for every
operation and projection. The conformance runner does nothing but drive fixtures through it. Exposing
it over stdio or HTTP makes any language a client **today**, with no core change and no product
break. A Go CLI becomes a few hundred lines instead of a third implementation.

What it does not give: in-process embedding. There is a process boundary and someone has to run it.

**(a) if in-process is genuinely required.** One core, native, plus bindings. The honest costs sit at
the FFI boundary and one of them lands on the reference implementation:

- **PHP FFI** requires `ext-ffi`, is commonly disabled on shared hosting and restricted in some SAPI
  configurations.
- **Node N-API** means prebuilt binaries per platform × architecture, plus a fallback path.
- **WASM** works and is the prize for a browser-side viewer, but it is a second build path with a
  different memory model, not the same artefact.

If (a) is ever taken, the language should be **Rust**: a clean C ABI, no GC inside a library someone
else embeds, serious WASM output, and decimal crates that allow the money invariant to be controlled
exactly — fixed scales, half-up away from zero, no float trapdoor. Go exports awkwardly through cgo
and carries a runtime that is unpleasant inside a shared library.

---

## 6. What is deliberately not proposed

- **No rewrite.** Nothing here proposes retiring the PHP or Node implementation. (a) and (b) are
  both additive until someone decides otherwise.
- **No forced database**, in any variant. §4 is a recorded and argued *no*, not a deferral.
- **No change to the fixtures.** They are the asset that makes any of this possible and they are
  append-only regardless.

---

## 7. The spike that would decide it, and its acceptance criterion

This is the sort of question where measuring beats another round of reasoning, and the measurement is
small.

**Build one vertical slice in Rust** — the substrate only: `Money`, `post`, `trialBalance`, canonical
JSON — and drive the **existing determinism fixtures against it, unmodified**, through the runner
protocol.

Three things are then known that are guesses today:

1. **Whether the fixtures are truly implementation-independent.** §3 argues they are from how they
   are written; a third language, written by nobody who wrote the first two, is the actual proof.
2. **What one capability costs in Rust**, measured rather than estimated — which converts the whole
   question from taste to arithmetic.
3. **Whether byte identity holds across a third language.** Two implementations built from the same
   hand, in the same week, agreeing is weaker evidence than it looks. This is the first real test of
   the central product promise, and it is worth running *whether or not* the paradigm ever changes.

Success is narrow and unambiguous: the determinism fixtures pass `--strict`, byte-identical, with no
fixture edited. Failure is equally informative — it names which invariant does not survive
translation, which is knowledge the project does not currently have.

While the spike runs, **summae does not change**. It is an excursion, not a conversion, and it stays
reversible until someone says otherwise.

---

## 8. The question that has to be answered first, and it is not technical

> **Should there permanently be two independent engines, because mutual verification is part of the
> product promise — or are PHP and Node historical, and could one of them go?**

Nothing in `knowledge/` answers this. It decides everything downstream: if the answer is "two on
purpose", then (b) is the whole roadmap and this memo ends there. If the answer is "one would do",
the spike in §7 is how to find out what the other paradigm costs.

---

## 9. Found on the way — independent of this decision

Three items surfaced while reading the adapters. They stand on their own and should not wait on §8;
they were recorded as **IMPL-048** (items 1 and 2 — one cause) and **IMPL-049** (item 3).

> **Items 1 and 2 were built on 2026-08-30** — the order rule below is now the contract on the ports
> in both languages, guarded by a test that re-inserts every row backwards, and the document columns
> are pinned to `text`. Full account in [`../FINDINGS-CLOSED.md`](../FINDINGS-CLOSED.md); it found
> one thing this memo did not predict, namely that the audit filter's Postgres branch reads into the
> payload with `->>` and therefore needed a cast the moment the column stopped being `json`. Item 3
> was closed on 2026-12-24 with a `UnitOfWork` port (IMPL-049, same file).

1. **Row order is portable only by coincidence.** Node's repositories use `ORDER BY rowid` in nine
   places — a column that does not exist outside SQLite. PHP does something different at the same
   places: `accounts`, `partners` and `vouchers` have **no `ORDER BY` at all** (SQL guarantees
   nothing; SQLite happens to return scan order), while `open_items` orders by `opened_at, id` and
   `assets` by `id`. Most of it is masked because the projections and several repositories re-sort in
   application code — but `open_items.all()` and `assets.all()` are sorted in **neither** language's
   application code, and the two agree today only because UUIDv7 is time-ordered, so id order equals
   insertion order equals rowid. It matters because `journalExport` emits its `vouchers` and
   `partners` streams in repository order without sorting them itself. The rule worth adopting:
   **every `all()` returns a documented total order, established in application code, identical in
   both languages, with a contract test.**
2. **The JSON column type needs pinning to `text`.** `t.json()` / `$table->json()` maps to Postgres
   `json` (textual, safe) but to MySQL's native `JSON`, which is binary and **reorders object keys
   and strips whitespace**. The cross-test has compared stored documents byte-exact since format
   0.10, so on MySQL it would compare something the database rewrote. The hash chain is unaffected
   (§4), the comparison is not.
3. **There are no transactions anywhere in the stack.** A `postVoucher` is a voucher insert, a
   journal insert, n open-item inserts and an audit insert as separate statements. Against a local
   SQLite file a torn write is unlikely; against a network database it is a Tuesday. The fix is not
   an adapter change but a unit-of-work concept at the ports — which is also, not coincidentally,
   what the bulk-load shape in §10 would give for free.

---

## 10. A note for whoever picks this up: the reads are already bulk

Relevant to both the port question and any future engine. The Node core calls `journal.all()` 21
times and `journal.forFiscalYear()` 10 times; PHP mirrors it. Every balance sheet, VAT return and
export pulls a whole journal or a whole fiscal year into memory and computes there — the direct
consequence of *"reads never go through stored balances"*.

Two things follow. The fine-grained synchronous port surface is largely an illusion for reads: per
operation there is effectively **one** load, not many. And the memory profile that a bulk-load port
model would make explicit is **already the behaviour today**, in both languages, on every adapter —
it would be written into the contract, not newly introduced.

This is also why the synchronous ports are a real constraint rather than a stylistic one: they are
the reason the Node adapter is SQLite-only. `better-sqlite3` is effectively the only common
synchronous driver in Node; `pg` and `mysql2` are async-only, which is what `knex/src/sync-db.ts`
exists to work around.
