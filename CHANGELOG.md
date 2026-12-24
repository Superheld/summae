# Changelog

Notable changes per release. Loosely based on *Keep a Changelog*,
versioning per SemVer (0.x: minor may break).

> **Finding IDs in entries up to and including 0.9.2 use the old prefixes.** On 2026-08-23
> the finding series were re-prefixed to keep them out of the requirement namespaces —
> `F-0xx` → `SPEC-0xx`, `F-CROSS-001` → `SPEC-C01`, `NF-0xx` → `IMPL-0xx`; the numbers are
> unchanged. These notes keep the IDs they were published with, because a released note
> should describe what was released. The mapping lives at the top of
> [`docs/FINDINGS-OPEN.md`](docs/FINDINGS-OPEN.md).

## Unreleased

### The CLI explains itself

- **`summae list` and `summae describe <name>`** in both CLIs: what every operation and report does, its
  fields with type and meaning, and an example. The examples are steps of a test scenario that calls
  everything once.
- **`tenantConfiguration` lists the tax codes** with their rates and since when they hold.
- PHP: `summae list` used to print Symfony's overview for people. `summae` without a command still does.

### Less typing in the CLI

- **`--dry-run`** for `op`: the answer or refusal of the real call, and nothing is booked. In code:
  `tenant.dryRun(work)`.
- **`summae batch`**: several operations in one transaction, later steps can use answers of earlier ones.
- **`summae report … --format table`**: text tables for people.
- **`summae backup --to <dir>`**: a consistent copy that is a workspace itself.

### Both implementations give the same answers (IMPL-080, IMPL-081)

- **PHP CLI: text that looks like console markup lost characters.** `<info>x</info>` in a posting text was
  stored correctly and printed as `x`, in reports and in `journalExport` too, whose checksums then did not
  match the content. Repeat exports made with the PHP CLI if your books contain text like that.
- PHP: `vatReturn.keys` and `assetRegister`'s `depreciationSchedule` are `{}` when empty, not `[]`. In PHP
  code the empty value is an `ArrayObject` now; reading by key, `count()` and `foreach` work as before,
  `is_array()` and `=== []` do not.
- `systemDescription` lists operations and reports in alphabetical order. The two implementations had
  different ones.

### Sales abroad

- **One-Stop-Shop.** `postVoucher` and `expandTax` take `destination: { country, rate }` with the new codes
  `OSSW` (goods) and `OSSD` (services). **`destinationTaxReturn`** gives what you owe per country and rate for a
  quarter, with corrections of earlier ones. You name the rate; the pack has no table of foreign rates.
- **The `de` pack has codes for turnover without German tax**: `igS` (services to EU businesses, Kz 21), `igD`
  (triangular trade, Kz 42), `USt13b` (customer owes the tax, Kz 60), `STFREI` (exempt, Kz 48), `NSTB` (placed
  abroad, Kz 45), and accounts `3150`, `4031` to `4034`, `4036` to `4038`.
- **`ecSalesList` tells goods, services and triangular trade apart** and takes `month`. A quarter that does not
  exist is refused instead of answered with an empty list (IMPL-088).
- `de-euer`: line E2 has the name of the official form and covers accounts 4030 to 4039.
- **Rounding per line skipped the tax mechanism** (IMPL-087): reverse charge was posted as if the supplier had
  charged the tax. Only packs of your own with `taxRoundingGranularity: "perLine"` are affected.

### Imputed costs, and the way from the books to the operating result

- **`setReconciliationRules`** says where costs differ from expenses: `exclude` what is neutral, `replace`
  depreciation with another amount, `add` the owner's salary. The rules hold for costing runs and never reach
  the journal. Production cost keeps counting what is booked.
- **`reconciliationBridge`** goes from the result in the books to the operating result, one line per rule.
- `costAllocationSheet` has `primaryByOrigin`: what comes from the books and what from a rule.

### Cost centres and accounts made of digits (PHP, IMPL-084)

- **The cost allocation sheet of a stored run was empty when cost centres are numbers** (`"4711"`), above a
  correct total. The stored run is complete; this version shows it.
- `assetSchedule.byAccount[].account` was a number instead of a string for accounts without a leading zero.

### Packs that contradict themselves or the books

- **A pack with two modules of a kind that does not add up is refused** (`E_PACK_INCOHERENT`, IMPL-085), for
  example two `depreciation` modules. The later one used to win silently. Only packs of your own can be
  affected.
- **Books with postings do not open with another `currencyScale`** (`E_POLICY_INVALID`, IMPL-086). Reading
  refused already, writing did not.
- The handbook said `allocate` takes `weights` as numbers. It takes decimal strings.

### Moving an asset to another account

- **`reclassifyAsset`** moves the book value and lets the depreciation run on. `assetSchedule` shows it under
  `transfers` and the new `depreciationOnTransfers`.

### Data protection

- **`personalData`** returns everything the books hold about one person, for a request under Art. 15 GDPR:
  through the partner, through a name in any text, through the name of a user.
- **`partners`** lists the business partners.
- `personalDataDescription` has `account.name`, `receivablesValuation.items` and `undeclaredAddressKeys`.
- PHP: a name or reason made of no-break spaces is blank, as in Node (IMPL-083).

### Balance sheet: receivables, equity, write-downs

- **`valuateReceivables`** writes open receivables down to what will probably come in: single ones with a rate
  and a reason, all others with a general rate, both on the net amount. It books the difference to what the
  allowance accounts carry. The report is `receivablesValuation`. Needs a pack with the new module kind
  `receivables`; `de` has it.
- **Pack `de` shows equity by its components**, and `appropriateResult` can move profit into the reserves
  (`legalReserve`, `statutoryReserve`, `otherReserves`). **After `summae pack upgrade`, position `P.A1` no
  longer contains the profit carried forward**, which is `P.A1d` now.
- **Pack `de` books unscheduled write-downs on `6590`**, with line `5a` of the income statement. Until now they
  were part of the ordinary depreciation (`6500`, line `5`).
- PHP with Laravel: run the migrations, there is a new table. The CLIs and Node add it themselves.

### Assets when the fiscal year is not the calendar year (IMPL-082)

**Check your depreciation if your fiscal year does not start in January.** A run made before the next fiscal
year was set up could depreciate 18 months instead of 12. Usage and special depreciation were dated 31
December, which may lie outside the year.

- **Pack `de`: a pool (GWG-Sammelposten) formed in a short fiscal year** got less than a fifth in that year.
  If the year is still open, call `runDepreciation` for it again; it books the difference.
- `assetSchedule` now covers the fiscal year instead of January to December. It leaves out assets expensed at
  once and keeps sold items of a pool that is not reduced, so it matches the balances of the asset accounts.

### AI assistants can read the books

**`@superheld/summae-mcp`**, a new Node package: an MCP server over stdio for CLI workspaces. Eleven common
reports as tools, the others through one more, nothing that writes. The database is opened read-only. New
in `summae-knex`: `new SyncDb(file, timeout, true)`; in `summae-cli`: `Workspace.read(work)`.

### The CLI enforces the pack's account rules (IMPL-064)

**CLI workspaces up to 0.19.0 do not apply the pack's rules about accounts.** `--pack de` accepted a
cash discount without its VAT correction and a private withdrawal from a GmbH, both of which the pack
forbids. Rounding granularity, currency scale and filing periods of the pack were not applied either.
Existing workspaces are affected from the first call after the update: they carry the rules already and
now refuse such entries. What has been posted is not touched.

**Embeddings that build a tenant from a pack should check the same thing.** The database factories take
the resolved pack whole now (`ruleModules`), instead of a list of parts that has to be kept complete.

### Moving to a newer pack version

- **`summae pack show` and `summae pack upgrade`** in both CLIs. Until now a workspace kept the rules it
  was created with, with no way to a newer version short of editing `summae.json`.
- **The audit trail records under which pack version the books are kept** (`pack` / `changed`). Opening
  a tenant with another version than the stored one is enough; books that never named their pack record
  it on the first open.

### A reversal says which tax return it belongs to

`reverse` takes `taxPeriod`. `reversal`, the default, is what it always did: the correction counts in
the period it is posted in, which is right when something changed. `original` puts it into the period
of the reversed entry, which is right when that entry was a mistake and the return already filed has
to be corrected. Exported as `journalEntry.taxPeriod`, and as a column of the Z3 carrier's
`journal.csv` when a line has it.

### Tax that has no base, and tax a small business owes

- **`taxBase: "none"`**: the amount handed in *is* the tax. The `de` pack (2026.18) uses it for two new
  codes: **`USt14c`**, tax shown on an invoice and not owed otherwise (Kz 69), and **`EUSt`**, import VAT
  (Kz 62). A third one, **`RC13b2`**, declares services of suppliers outside the EU under Kz 84/85;
  `RC13b` is for EU suppliers (Kz 46/47). Existing books get them with `summae pack upgrade`.
- **A small business books the tax it owes itself** (IMPL-067): under reverse charge it was missing
  altogether. It counts as cost, because it cannot be deducted.

### What counts as paid

**`cashBasisReport` was wrong for everything beyond a plain payment** (IMPL-073). Reversed and refunded
amounts were added instead of subtracted, reverse-charge tax counted as an expense twice, sales paid in
parts counted more than once, and expenses paid from the owner's private account were missing. **Check
statements you have already used** if your books contain such entries; the books themselves are right.

- One rule now says when an entry is paid, for the statement and for the cash-basis `vatReturn`.
- `gapWarnings` also names income and expense the statement cannot contain (`reason: "no_open_item"`),
  such as wages posted against a liability account.
- Pack `de`: an advance received counts in the year it arrives.

**Reversing a payment opens the settled items again** (IMPL-074), as after a returned direct debit. They
used to stay settled, and the receivables account and `openItems` disagreed from then on. Settlements can
now carry `cause: "payment_reversed"` with a negative amount. Payments you reversed earlier are not
repaired; compare `openItems` with the account balance.

### Input tax with the invoice, not with the payment

**With `taxationMethod: "cash"`, `vatReturn` declared input tax and reverse charge only once the invoice was
paid** (IMPL-075). In Germany that method covers the tax on your own turnover and nothing else. `cash` is
the default of the `de` pack. **Check returns you have filed** where an incoming invoice was paid in a later
period than it was issued.

- The same goes for intra-community supplies (Kz 41): they are declared with the invoice.
- Tax codes can say which event decides (`taxPoint`). The `de` pack uses it; books take it over with
  `summae pack upgrade`. Other packs behave as before.
- Ready for 2028: for invoices dated from 2028-01-01, input tax from a supplier taxed on payment counts
  when you pay. `voucher.supplierTaxationMethod: "cash"` says that a supplier is.

### Large books

**Reports over a database were too slow, and in PHP they ran out of memory at 100,000 entries** (IMPL-076).
The trial balance now takes 0.6 s in Node and 4 s in PHP at that size, with 14 MB instead of 700. `settle` no
longer slows down as the number of open items grows. The handbook has the figures and says what to do about
the complete exports, which still need memory for their whole result.

**If you wrote your own persistence adapter or read the repositories directly:**

- `JournalRepository.all()`/`forFiscalYear()`, `VoucherRepository.all()` and `AuditTrail.all()` are declared as
  iterables. An adapter that returns arrays stays valid; a caller that needs a list spreads them (`[...x]`).
- `OpenItemRepository` has a new method, `settledBy(entryId)`.
- In PHP, `Tenant` takes its accounts wrapped in `AccountMemo`; the factories do that.

### Fixed

- **After an update, the CLI could not post to existing workspaces** (IMPL-079): tables and columns that a
  newer version adds were created at `init` only. A workspace is brought up to date when it is opened now.
  Checked with books made by six published versions back to 0.8.0. **If you use `summae-knex` directly, call
  `installSchema(db)` on every start**, not once as the documentation said.
- **Three calls that lacked something necessary answered as if they had worked** (IMPL-078), and are
  `E_INPUT_INVALID` now: `runDepreciation` without `fiscalYear` said `alreadyRun`; `importMapping` without
  an `id` or with an unknown `kind` said `imported` and warned of no gaps; `setAllocationScheme` skipped a
  receiver without `code`, and its share went to the others. **If you import mappings, check their `kind`:**
  it is `balance-sheet`, `income-statement` or `cash-basis-categories`.
- **`provisionRegister` with `asOf` reported today's carrying amount, status and total** (IMPL-077), and with
  `status: "open"` it left out provisions that were open on that day. **If you reconciled a balance sheet
  against it for a past date, compare again.** `assetRegister` with `asOf` no longer says `disposed` about an
  asset sold later.
- **The DATEV batch put lines on the wrong side** (IMPL-070). **Every version up to and including 0.19.0 is
  affected; the journal and all reports are not.** Measured against 0.19.0 with the `de` pack:

  | Entry | 0.19.0 exported | now |
  |---|---|---|
  | 6000 100.00 and 6300 50.00 to bank 1200 | 6000 S 6300 50.00 · 6000 S 1200 150.00 | 6000 S 1200 100.00 · 6300 S 1200 50.00 |
  | two lines 100.00 and 200.00 with `USt19` | 157.00 · 257.00 (all of the tax on each) | 119.00 · 238.00 |
  | reverse charge on 1000.00 | 1380.00 | 1000.00, and the tax 190.00 as a row of its own |

  An entry with one line on each side, with or without a tax code, was right. **Export batches again that
  contain compound entries, one tax code on several lines, reverse charge or an intra-community acquisition,
  and tell whoever has imported the old ones.** One entry can become more rows than before.
- **`reduction` under reverse charge** booked the tax a second time instead of taking it back (IMPL-068).
- **Pack `de` 2026.16 is back** (IMPL-069). 0.19.0 did not contain it, and books pinned to it could not be
  opened.
- **`E_TAXCODE_INVALID`** has a catalogue entry and an exit code (IMPL-071).
- **`roundingMode: "halfEven"` is refused** (IMPL-072). It was accepted and ignored.
- **Laravel: `php artisan migrate` now updates existing installations** (IMPL-065). The package had a
  single migration, so tables and columns added since 0.9 never reached a database that existed
  already. Run it after updating.
- **`ecSalesList` puts a reversal into the same period as `vatReturn`** (IMPL-066). It took it out of
  the original quarter while the return declared it in the later one.

### Data format 0.11

- **`reopened`** is a new movement kind of a provision and a new audit action: a settled provision that
  gets an amount again through `remeasureProvision`. It used to be recorded as `remeasured`, like any
  change of estimate. The posting text says "Provision reopened" as well. Stored movements keep the
  name they were written with.
- **The two last undeclared stores are declared:** `fiscalYearPeriods` and `tenantConfiguration`
  (IMPL-047). A stored allocation scheme no longer keeps the `actor` who set it — the audit record has
  it — and `tenantConfiguration` stops reporting one that an earlier version stored.

### Changed

- **`gdpduExport`: `journal.csv` has a column `dimensions`** when at least one exported line carries a
  dimension: `costCenter=FERT, project=P1`. Carriers of books without dimensions are unchanged.

### Decided

- One currency per tenant stays; the README says so now. Translation at the reporting date (§ 256a HGB)
  is out of scope until an application brings a concrete case.
- Cost accounting stays single-circle. An output tax code on an input entry stays a warning.

## 0.19.0 — 2026-12-24

### An operation is all or nothing (IMPL-049, F-CORE-057)

**Every version up to 0.18.0 keeps half of a refused posting.** `postVoucher` stores the voucher and
then posts; if the posting is refused — unknown account, lines that do not balance, closed period —
the voucher and its audit record stayed. The corrected retry then left two vouchers with one number,
and `duplicateVouchers` reported a duplicate nobody had entered. Provisions, deferrals, inventory,
assets and the input-tax adjustment write in the same order and were affected in the same way.

Every operation now runs in a unit of work: all of its writes, or none, including the configuration
the process holds in memory. `tenant.atomically(…)` bundles several operations into one act.

**Books that already contain such vouchers are left as they are** — the audit trail names them, and
deleting what the trail names would be the larger defect.

**Breaking for custom adapters:** `Tenant.fromPorts` (Node) and the `Tenant` constructor (PHP) take a
`UnitOfWork`, and it is required. The in-memory and database adapters shipped here pass it already.

### Parallel writers queue instead of breaking the audit trail (IMPL-062)

Two processes writing at the same moment could link two audit records behind the same predecessor.
`auditTrailIntegrity` then reports `linkMismatch` — for good, because an append-only chain cannot be
repaired — and some calls failed with `E_UNEXPECTED`. Each operation now takes the tenant's write lock
before it reads anything. A writer that does not get its turn in time is refused with the new
`E_WRITE_CONFLICT`: nothing was written, and repeating the same call is the right answer. Verified with
real processes on SQLite in both languages and on Postgres in PHP.

If you posted in parallel before this version, run `auditTrailIntegrity` and document a break it
reports; the handbook says how to read one.

Configuration operations no longer write back the whole record from memory, which let one long-lived
process undo what another had configured.

### The installed CLI contains the packs it offers (IMPL-063)

`summae init --pack de` failed in every published version of both CLIs: the packs were looked up
relative to the repository and were not part of the package. They ship inside it now. An unknown pack
is `E_INPUT_INVALID` and names the known ones, instead of `E_UNEXPECTED`. The npm CLI can also be
`require`d; its CommonJS build crashed on load.

Both CLIs are now installed from their packed form and used, in CI and before anything is published.

### Which databases work, corrected

The handbook promised Postgres for the Node adapter in four places. There is none and never was: the
library's interface is synchronous and Node's Postgres drivers are not. For PHP it listed MySQL and
MariaDB next to SQLite and Postgres; those two have never been tested, and it says so now. CI runs the
full suite against Postgres in addition to SQLite.

### The pack layer runs against a database now, for the first time (IMPL-051)

`--subject=database` swaps the conformance runner's port set by handing `CoreSubject` a builder. The
`setup` path honoured it. The **pack** path did not: it went through `TenantFactory`, which called
`Tenant::inMemory` itself — so **every pack fixture ran in memory in both subjects**, and the whole
pack layer (resolver, modules, all three policy kinds) had never once been executed against real
persistence. Two fixtures that pin exactly the behaviour a reported defect broke were green through
all of it, because the run that would have failed never reached them.

`TenantFactory` takes the port set as an injected argument now, defaulted to `Tenant::inMemory` so
no existing caller moves — an embedding that wants a database-backed tenant *from a pack* has the
seam a factory is for. Both runners pass their builder into it, and the setup path additionally
builds the `AccountCombinationRegistry` that nothing in either runner had ever constructed.

**The guard does not rest on the suite being green**, because the suite was green before the fix
too, on a run that executed the wrong code. `PackPathPortSetTest` /
`pack-path-port-set.test.ts` assert that the builder is *called*, with the pack's data in it — the
tax-rounding granularity, the pinned pack identity and the constraint rules, not a name and
defaults. The PHP `runner` coverage floor rose 82 → 89 with them.

### One ordering rule for domain strings (IMPL-053)

PHP compared strings with `strcmp` — UTF-8 bytes, therefore Unicode **code points** — and Node with
`<`, which is UTF-16 **code units**. The two agree across the whole BMP and invert above it, because
UTF-16 spells an astral character as a surrogate pair in `D800..DFFF` and so sorts it ahead of
`E000..FFFF`. Account numbers accept every character but whitespace and control characters, partner
names accept anything, and both feed `journalExport` streams whose bytes are hashed into the export
manifest — so a chart or a customer list with an emoji in it would have produced two different
normative exports from the same books.

The rule is now UTF-16 code units, named once per language (`Substrate\StringOrder` /
`substrate/string-order.ts`) and reached from roughly forty comparison sites across the core, both
persistence adapters and both conformance runners. It was not a free choice: RFC 8785 already sorts
the canonical JSON's keys that way, and one convention for the keys and another for the values
inside them is the worse half of both.

**The conversion already existed** — `CanonicalJson` had carried a private `utf16SortKey` for this
exact reason since the format was written, used in one method while every other comparator kept the
plain call. A rule with one user is a rule with one exception, so the guards check both directions:
`StringOrderParityTest` forbids the raw comparisons on the PHP side, `string-order-guard.test.ts`
forbids locale collation on the Node side, and both assert the rule is actually *reached*.

**The sweep found a second divergence that needed no astral character at all:** `assetSchedule`
ordered account numbers in Node with `localeCompare`, so any chart mixing upper- and lower-case
account numbers already produced a different asset schedule from the two engines.

Pinned by `determinism/string-order-above-bmp`, which carries U+1F600 and U+FF01 in account numbers
and partner names, asserts the order through `accounts` and both `journalExport` streams, and — via
its `setup.tenant` — runs in the cross-test, so those strings are written by one engine and read
byte-for-byte by the other.

### An adversarial-input pass before 0.19.0 — seven findings, and six of them were the same shape

Deliberately wrong input was sent at both engines before tagging. Seven defects came back
(IMPL-054 … IMPL-060), and six share one failure shape: **a broken input came back as a plausible
answer instead of a refusal.** An empty trial balance, a VAT return with 0.00 in every box, a report
for parameters the CLI never read, a stock position of −5,000.00, a GoBD Z3 data carrier containing
every year instead of the one requested. None of them looks like a failure at the call site.

**Two wrote to the books differently in the two languages**, which is the top quality policy failing
rather than a bug in one engine:

- **`2026.0` was not an integer here and was one in Node** (IMPL-054). The parameter contract says
  under `types.integer` that `2026` and `2026.0` are the same value and both are accepted; Node gets
  that from `Number.isInteger` and PHP does not. `Parameters::asInteger` existed to end the old
  `is_int(…) ? … : <default>` idiom and said so in its own docblock — the migration reached eighteen
  call sites and stopped, leaving forty. `closePeriod` therefore closed the period in one engine and
  raised `E_PERIOD_UNKNOWN` in the other, `createVoucher` stored `economicYear` on one side of a
  shared database and dropped it on the other, and `gdpduExport` fell back to *all years* here while
  Node exported the one asked for. The rule now has one home (`Substrate\JsonNumber`) and
  `WholeNumberParityTest` greps for the idiom.
- **A JSON object whose keys spell a list was booked as one** (IMPL-055). `{"0":a,"1":b}` becomes a
  PHP list under `json_decode(…, true)`, so a posting sent that way was written here and refused by
  Node — one engine with a journal entry in its manifest, the other with an empty ledger and
  different content hashes. It was order-dependent too: `{"1":b,"0":a}` was correctly refused, so
  whether a voucher was booked depended on how the client sorted its keys. Caught at the JSON
  boundary now, where the distinction still exists.

**The rest, in one line each:**

- A **negative `unitCost`** posted a negative stock position with a matching entry on the change
  account — the quantity was sign-checked and the unit value was not (IMPL-056).
- The **CLI substituted `{}`** for a missing `@file`, a JSON array or a bare number, so a typo came
  back as `E_ENTRY_TOO_FEW_LINES` and `--params '[1,2]'` produced a report with exit 0 (IMPL-057).
- **`required: true` was declared on fifteen projections and enforced by nothing**, an impossible
  date like `2026-02-30` passed the shape check and detonated later as a raw exception, and every
  value-object refusal left the dispatcher unclassified as `E_UNEXPECTED` (IMPL-058).
- **`quarter: 9` filed a return with 0.00 in every box** while `month: 13` beside it was refused, and
  an explicit `quarter: 0` silently meant the whole year (IMPL-059).
- An **unknown CLI flag** left as a stack trace with exit 255, `init --dir` on a missing directory
  leaked a Laravel internal, and a **control character** in `mediaName` made `index.xml` — the
  DTD-declared carrier handed to an auditor — stop being XML at that byte (IMPL-060).

**Three were invisible to every existing gate, for reasons worth repeating.** The negative unit value
was *identical in both engines*, so the cross-test and the shared oracle agreed on the same wrong
number. `required` was declared, mirrored into both languages and compared against the contract file
by a test that checks the declaration rather than the enforcement. And the whole-valued float
**cannot be written as a fixture at all**: `CanonicalJson` forbids floats, and in Node
`JSON.parse('2026.0')` yields `2026` before a test can see it — the one shape both shared test
formats erase is the one shape the two languages disagreed about.

**What the pass did NOT find is part of the result.** Money and decimals came back clean against both
engines, twice, over roughly thirty hostile amounts — `"1e5"`, `"-0.00"`, `"NaN"`, a 40-digit amount,
fullwidth digits, U+2212 minus, mixed currency and scale across lines — including the decimal-echo
invariant where `brick/math` keeps scale and `big.js` normalises. So did the book invariants, the
string surface and pack input.

**Two decisions came out of the pass rather than two more fixes.** Enforcing `required` broke the
SF-15 cross-test, whose oracle *is* `journalExport` without a fiscal year — the whole ledger across
every year a fixture writes. The projection has always defined that absent case, `gdpduExport`
declares the same parameter optional with the same meaning, and a caller has depended on it for the
life of the project: so the **declaration** was wrong rather than fourteen call sites, and
`journalExport.fiscalYear` is optional now with the reasoning in the contract file. And the three new
fixtures pushed the Postgres run past `max_connections` (IMPL-061) — the runner opened a connection
per fixture and closed none, which is invisible against SQLite `:memory:` and a server-side client
slot against Postgres. The suite had been sitting just under the limit; it dies at 214 and now closes
what it opens.

New test data: `parameter-contract-boundaries`, `negative-unit-value` and `gdpdu-control-character`
in the conformance suite, `WholeNumberInputTest` / `WholeNumberParityTest` / `JsonInputTest` /
`JsonArgumentTest` / `CliErrorContractTest` per language, and an `absentRequired` rule in
`api-parameters.json`.


### The order of a repository read is a contract now, not a property of SQLite (IMPL-048)

Two adapters agreed on the order of every list they return, and nothing said they had to. Node
ordered nine reads by `ORDER BY rowid` — a column that exists in no other engine, so those queries
would not merely sort differently off SQLite, they would fail. PHP ordered three of the same reads
by nothing at all and got scan order, which SQL guarantees nothing about. Most of it was absorbed
downstream by re-sorting in application code, but `open_items.all()` and `assets.all()` were sorted
in **neither** language's — they agreed because UUIDv7 is time-ordered, so id order happened to
equal insertion order. `journalExport` emits its `vouchers` and `partners` streams in repository
order and sorts nothing itself, so byte identity of the normative export rested on that coincidence.

**The rule:** every read that answers with more than one record answers in a total order over
domain values, established by the adapter **in its own code after hydration**, never by `ORDER BY`
— a query without one promises nothing, and one over a text column sorts by the connection's
collation. It sits on the ports in both languages, method by method, and three doc comments had to
say what they meant: "in creation order", "in acquisition order" and "in the order they were
recognised" are all **by ID**, because a store has no column for when an object was made. One
deliberate exception, `AuditTrail.find`, which pages in the store and orders over the integer `seq`.

**The guard makes the store adversarial**, because a test that merely checks the order would pass on
SQLite regardless: `RepositoryOrderContractTest` / `repository-order-contract.test.ts` empty every
`summae_*` table and re-insert the rows **backwards**, then demand thirteen reads come back
unchanged — and read the audit trail back as a *chain* rather than a sorted list, since every record
names its predecessor's hash.

**The document columns are pinned to `text`.** `t.json()` / `$table->json()` is textual on SQLite
and Postgres but binary on MySQL, where it reorders object keys and strips whitespace — and the
cross-test has compared stored documents byte for byte since format 0.10. SQLite cannot be asked
whether this holds (both spellings map to the same column there), so the guard records the schema
**builder** itself and refuses a `json` call.

**Pinning the type found a live Postgres defect:** nine fixtures crashed the moment
`audit_log.payload` stopped being a `json` column, because `AuditSql`'s Postgres branch reads into
the payload with `->>`, which needs a json value. That filter is SPEC-018 — the criteria travelling
to the store so a screen's cost does not scale with the age of the books — so it stays, with a cast
per row in the predicate where it is visible.

**Also corrected, because a claim nothing checks goes stale:** the Node knex package advertised
"better-sqlite3 / pg" in its description and in `implementations/node/CLAUDE.md`. There is no `pg`
dependency, `sync-db.ts` hard-codes the `better-sqlite3` client, and the audit filter carries only
the SQLite branch. The reason is structural — the core ports are synchronous and `pg` is async-only
— and is now stated where the claim was.

**One finding opened on the way (IMPL-053):** PHP compares strings with `strcmp` (UTF-8 byte =
code-point order), Node with `<` (UTF-16 code-unit order). They agree across the whole BMP and
disagree above it, so an astral character in an account number or a partner name would order
`accounts.all()` and `partners.all()` differently in the two engines — on two streams whose bytes
are hashed into the export manifest. The project solved exactly this once, deliberately, in
`CanonicalJson`'s private `utf16SortKey`, and nowhere else.


### The app inbox, worked through — five defects fixed, three questions written down instead

`docs/FINDINGS-APP.md` arrived on 2026-08-30: an embedding application's register of what it needed
from summae and did not get, forty entries, eight of them open. It is the return value of
dogfooding, and it earned its keep twice over — not only through the eight, but through what looking
for them turned up.

**Five were defects and are fixed in both languages, each with a fixture or a per-language guard
that fails without it** (checked, not assumed):

- **A knex or Laravel tenant could not have the pack's constraint rules at all** (app F-34). The
  socket was built in 0.16.0 and `de@2026.16` ships three rules for it — § 17 UStG, § 19, no private
  withdrawal on a capital company's `2400`. `Tenant.fromPorts` grew a thirteenth parameter for the
  registry and the knex factory called twelve; the Laravel factory did not accept one at all and
  built its `Ledger` without `legalForms` and `taxProfile` besides, so the `appliesWhen` conditions
  would have been permanently dormant too. Everything was in force in memory and inert behind a
  database, and `tenantConfiguration` reported two empty lists to an embedding that could watch the
  rules resolve. `AccountCombinationRegistry` was also never exported from the core, so the adapter
  could not have named the type it was missing. Guarded now by
  `ConstraintRulesPersistedTest` / `constraint-rules-persisted.test.ts`.
- **`provisionRegister` and `deferralRegister` answered an unknown filter word with an empty list**
  (app F-37). Three of six inputs were checked and three were not, and the damage is not cosmetic:
  an empty list of receivables looks like a filter, an empty provision register reads as *this
  business has no provisions*. `status: 'offen'` wrote that sentence. Both now refuse with
  `E_INPUT_INVALID`, in `openItems`' pattern, and the repertoires are exported so nobody has to copy
  them.
- **`alreadyRun: true` also meant "there was never anything here"** (app F-40). Both periodic runs
  now return `nothingDue` beside it. `alreadyRun` deliberately keeps its meaning: `pool-reduced-on-disposal`
  pins it for a period in which the asset was already gone — a nothing-due case — and explains in
  prose what the flag could not. That fixture is the best evidence for the finding and the reason the
  answer is widened rather than redefined.
- **An output tax code on an input entry produced an impossible reporting key** (app F-33).
  `vatReturn.gapWarnings` gains `reporting_key_sign_mismatch`: a key whose base and tax point in
  opposite directions. The application proposed a refusal at `postVoucher` as "the stronger answer";
  checking it against the shipped pack shows it is much the larger one, and that is written up rather
  than skipped — see below.
- **`de`'s account 4900 was called "Erträge aus Anlagenabgang"** while `de-guv` maps 4900–4999 to
  *Sonstige betriebliche Erträge* and three different transactions now book there (app F-39).
  Renamed; `de-konten@2026.9`, `de@2026.17`. No mapping and no posting changes — only the account
  sheet stops saying a provision release came from selling a machine.

**Three were not defects**, and building the first plausible answer to any of them would have been
worse than leaving them open. They are in `docs/proposals/app-inbox-questions.md` with options, costs
and a recommendation: whether `remeasureProvision` may reopen a settled provision, whether dimensions
belong on a Z3 carrier (`notProvided` admits the gap in the meantime), and whether an output tax code
on an input entry should be refused rather than warned about.

**That last one carries a finding the application could not have had.** A refusal has to know which
codes are input codes, and the obvious derivation — the tax account's subtype — is wrong for three of
the ten German codes: `RC13b`, `IGE19` and `IGE7` all book to a `tax_out` account and all belong on an
**input** entry, because reverse charge is exactly the case where the recipient owes the tax. A rule
reading "output account implies output direction" would refuse the three codes that make the rule
interesting. A refusal that is wrong about legitimate bookkeeping is worse than the silence it
replaces, so what shipped is the warning — whose predicate needs no pack data at all and catches every
other route to the same broken composition.

### Three findings of our own, and all three came out of working the inbox rather than from it

- **IMPL-050 — the subtype repertoire and the format disagreed, and both claimed to be checked.**
  `ACCOUNT_SUBTYPES` carries a docblock saying it is published because *"a claim nothing checks goes
  stale"*, and nothing checked it. Format 0.10 added `inventory` and `provision`, the 0.18.0 notes
  above announce the growth "from eleven to thirteen", and `format.schema.json` went on declaring
  eleven for two weeks with every gate green — while 29 accounts in the two shipped packs used the
  missing values. Invisible because `$defs/module.data` is deliberately open, so pack modules are
  never held against `$defs/account`, and because the cross-test compares stored accounts between
  engines without validating them. Schema corrected; `AccountRepertoireTest` /
  `account-repertoire.test.ts` hold both repertoires **and their order** against it in both
  languages. `ACCOUNT_TYPES` is exported alongside (app F-35) — PHP never had that gap, because a
  native enum enumerates itself, which is precisely why it went unnoticed on the side that erases.
- **IMPL-052 — PHP escaped the forward slash and Node did not.** `JSON_UNESCAPED_SLASHES` was set in
  two of ten encode sites. One of the eight without it was the persistence hydrator, so on a shared
  database a stored string containing `/` came out as different bytes from the two engines; the
  others were every CLI output path. Same shape as IMPL-046's `[]` versus `{}` and invisible for the
  same reason — no fixture had ever put a slash inside a stored string. The one that finally did was
  written for an app finding about something else entirely, and the cross-test caught it on the first
  run: 368 green, 1 red, on "Versicherungsprämie 2026/2027". RFC 8785 does not escape the solidus, so
  Node was right. `JsonEncodingParityTest` now greps all four source trees.
- **IMPL-051 — no pack fixture has ever run against a database**, and this one stays **open**. It is
  the answer to the cross-check app F-34 asked for, and it is worse than that finding assumed:
  `xx-10-constraint-rules-readable` and `de-entgeltminderung-erzwungen-current` pin exactly the
  behaviour that was broken and were green throughout, because `CoreSubject::createTenant` hard-codes
  `TenantFactory` on the pack branch and `TenantFactory` hard-codes `Tenant::inMemory`. The injected
  builder — the whole mechanism by which `--subject=database` swaps the port set — is not consulted
  there, and the path that does consult it cannot carry the registry anyway. So the entire pack layer
  is unverified against real persistence and has been since packs existed. Left open on purpose: the
  fix is a change to the core's composition layer driven by a test concern, and it wants deciding
  rather than doing. Acceptance criterion is cheap to state — `de-entgeltminderung-erzwungen-current`
  must be able to fail under `--subject=database`.

**The pattern across all three is one sentence, and it is the inbox's own:** every one of them was
found by putting two answers of the same system side by side — a repertoire against the format that
declares it, one engine's bytes against the other's, a pack's rules against the tenant it configured.
None of them was found by reading code.

### Moved

`FINDINGS-OPEN.md` and `FINDINGS-CLOSED.md` now live in `docs/`, beside the three censuses and the
new `FINDINGS-APP.md`. Nothing mechanical referenced the old paths; the prose that did — root
`CLAUDE.md`, `testing/README.md`, two relative links that had silently started pointing one level too
high — was corrected rather than left to rot.

## 0.18.0 — 2026-08-29

> **Minor when it ships, and it will break twice.** The data format gains four record kinds
> (inventory valuations, provisions, deferrals and the assets' shadow depreciation plan), the account
> subtype repertoire grows from eleven to thirteen, and the shipped `de` pack moves through six
> versions — a pinned `de@2026.10` keeps resolving, an unpinned tenant gets a chart with sixteen more
> accounts and a balance sheet with two more main positions. Under 0.x a minor may break, and this
> one does.

### The balance sheet can now be *right*, not only balanced

On 2026-08-28 summae had two censuses — GoBD (is the bookkeeping orderly?) and GDPR (what personal
data is in here?) — both essentially closed, every gate green. Neither asked whether the balance
sheet is **right**, which is a third body of law, so nothing in the repository asked it either. The
third census (`docs/hgb-conformance.md`, written 2026-08-29) opened with twelve rows. **Ten of them
are now built**, in both languages, and two are decided rather than deferred.

What that means concretely: the shipped German balance sheet was missing two of § 266's main
positions — **stock** and **provisions** — and the income statement four of § 275's lines. A
provision could not be formed at all; the word appeared zero times in either core. An asset written
down in a bad year stayed down for ever. A prepaid insurance premium had to be released by hand,
month after month, from memory.

**New capabilities** (F-CORE-049 … F-CORE-056):

- `valuateInventory` / `inventoryValuation` — stock measured, booked, and in the balance sheet, with
  the lower of cost and market. **No stock ledger:** quantities are input to one act of valuing, and
  what is kept is the act.
- `recognizeProvision` / `useProvision` / `releaseProvision` / `remeasureProvision` /
  `provisionRegister` — four operations because there are four events that mean different things.
- `writeUpAsset` — the counterpart `writeDownAsset` never had, capped at the amortised acquisition
  cost, for which the asset now keeps a shadow depreciation plan.
- `recognizeDeferral` / `runDeferralRelease` / `deferralRegister` — the release schedule the RAP
  accounts always lacked, in the depreciation run's shape down to `alreadyRun`.
- `adjustInputTax` — the § 15a arithmetic, as an **expansion**: the correction is booked rather than
  handed back. The register and the deadline stay with the embedding application, because their
  trigger is a change of use and a change of use is never posted.
- `assetSchedule` — the fixed-asset movement schedule (§ 268 Abs. 2), over data that was all already
  in the journal.
- `measurementConsistency` — a changed measurement basis is **reported**, never refused: the same
  provisions that demand consistency permit a justified departure, so refusing would enforce half a
  rule.
- The **offsetting prohibition** (§ 246 Abs. 2) on the balance-sheet side, as resolver invariant I11
  and `E_MAPPING_SIDE_MIXED` — checked on the account *type*, not the balance, because an overdrawn
  bank account is still an asset account.

**The `de` pack** gains sixteen accounts, four module kinds (`inventory`, `provisions`, `deferrals`,
`inputTaxAdjustment`), the `B. I. Vorräte` and `B. Rückstellungen` balance-sheet positions and five
income-statement lines. `us` gains inventory accounts and its own inventory module — whose one
difference from the German one is the whole point: Germany books a change in finished goods to its
own P&L line and a change in raw materials against material expense; the US books all four to cost
of goods sold. Same engine, same books, and the entire difference is eight rows of pack data.

**Two subtypes were added to a repertoire closed the day before**, and that is worth stating rather
than appending quietly: `inventory` and `provision`. The repertoire was closed while the product
still had two holes in its balance sheet — complete for the product as it stood, incomplete for the
product as it was meant to be. Both arrived under the condition the repertoire itself named, each
with its reader.

### The census gate is inverted, and that is the mechanism worth keeping

Its two siblings guard claims of *presence*. This one is mostly ⚠️, so most of what it asserts is
**absence** — and an absence rots the other way round: somebody builds the missing thing, nobody
opens the census, and a row goes on describing a hole that was filled. So §8 states the absences as
data (`operations the engine does not have`, the subtypes, the positions) and
`HgbConformanceDocTest` / `hgb-conformance-doc.test.ts` hold them against the real sources.

It earned itself eight times in one day: every capability above turned the build **red** the moment
it landed, and the only way back to green was to open the census and move the row with its evidence
named. Both the operations and the projections rows of §8 are now empty; that morning they named
nine names between them.

### Three census rows were wrong about their own size, and the pattern is the finding

- Bewertungsstetigkeit said a costing run does not record its election. It has recorded it since runs
  were persisted; what nothing did was *compare two records*.
- The provisions row predicted the Bundesbank discount rate as pack data. It cannot be: it is
  republished monthly, and a stale legal rate that looks authoritative is worse than an absent one.
  The pack carries the **rule**, the caller carries the rate, and a long-dated provision without one
  is refused by name.
- The write-up was called "small". The reversal is; the **ceiling** is not, and it needed a shadow
  depreciation plan stored on the asset — because a write-down also lowers every remaining
  instalment, so the book value drifts *above* the untouched plan and a full reversal years later
  would carry the asset over its cost.

Each row was a sentence about what was missing, written before anybody read the code that would have
to change. Only the deferral row's estimate held, and for a reason: the *shape* of the problem was
identical to depreciation.

### Decisions, written down instead of left as gaps

`docs/proposals/open-decisions.md`. Fifo/Lifo is **decided not built** — § 256 permits a
simplification, it does not require the books to keep a stock record — with the cost named rather
than discovered. The `DocumentStore` port is decided in principle and blocked on three retention
questions. **Two wait on a person:** foreign currency (§ 256a), the only item on the whole list that
starts at the substrate; and single-circle vs. two-circle cost accounting, which hangs on whether the
municipal pack is still coming.

### The stored half of the data format, declared and crossed (format 0.9 → 0.10)

Two findings from the review above are closed, and closing them found a defect that had been true for
as long as costing runs have been persisted.

**What was wrong.** The adapters store five kinds of aggregate as JSON and read them back — assets,
costing runs, and since this release provisions, deferrals and inventory valuations. The root
`CLAUDE.md` calls that "the shared data format"; the format **declared none of them**, no version
mentioned them, and the cross-test compared `journalExport` and nothing else. So the half of the data
that a shared database (SF-15) actually carries had no oracle at all.

**Format 0.10** declares six of them (`asset` and `assetState`, because the adapters keep an asset in
two columns, plus `costingRun`, `provision`, `deferral`, `inventoryValuation`). The definitions were
derived from real stored documents rather than from the classes, which is why they carry the fields a
reader of the register would not expect — `originalSchedule`, the shadow depreciation plan behind the
write-up ceiling, is in the store because nothing else can reconstruct it.

**And the cross-test now compares the stored documents themselves**, byte-exact between the two
engines, and validates every one of them against the schema — 358 documents on the run that shipped.
Its first run found this: `costingRun.primary` was `[]` in PHP and `{}` in Node whenever a run had no
cost centres, because PHP's empty array encodes as a list. On one database, two engines wrote two
different documents. **PHP now emits `{}`** — the same idiom `auditRecord.changes` has used since the
identical defect was found in the one place that *was* compared. A stored run written by an older PHP
is re-encoded correctly the next time it is written; no figure changes.

A second guard closes the recurrence rather than the instance: every table the schema installer
creates must map to a declared document type, in both languages. Three new aggregates arrived in a
single day and none of them was declared — that is the failure it exists for. Two columnar tables
(`fiscal_years.periods`, `tenants.config`) stay declared-by-exception, each pointing at IMPL-047.

### The personal-data inventory reached past the exchange format

`personalDataDescription` and §1 of the GDPR census both listed seven fields and both stopped, unnoticed,
at what `journalExport` carries. Three places where operator text really lands were missing:
`asset.name`, `provision.reason`, `deferral.reason` — and a provision is by its nature often about a
**named party**: a dispute, a warranty claim, a severance. Both lists have them now, and — the part
that matters — **they hold each other**: the conformance-doc test compares the document's inventory
against what the projection publishes, in both languages, in both directions. Two hand-kept lists
agreeing with each other while drifting from the product together is exactly how this happened.

`personal-data-description` is superseded by `personal-data-description-claims`: it pinned the
complete `fields` list, so the software could not admit to holding text in a sixth place without the
suite going red — the same weld `system-description-claims` was created for.

Left open on purpose, both written down: whether an account name belongs in the inventory (a chart with
one debtor account per customer puts a person's name in it), and the two columnar stores, where a
stored `allocationScheme` can carry the `actor` that set it (IMPL-047).

### The documents underneath the documents (2026-08-29, doc review)

The HGB pass left the *gated* documentation current — handbook, all three censuses, the requirement
list, `covers`, this changelog. The review afterwards asked what the gates do not reach, and found
the layer everything else is defined in terms of: **26 of 80 operations and projections were missing
from the normative API spec** (`knowledge/50-spezifikation/api.md`), which calls its own list "die
vollständige" and names a contract test that guards something else. Two of the names it did carry
(`writeDown`, `writeUp`) exist in no implementation, and one (`systemDocumentation`) was renamed
before it shipped. The policy-kind census in `jurisdiction-profil.md` — the document that claims to
make the architecture provable *by enumeration* — was fourteen expansions and eleven projections
short and had no bucket at all for the nineteen master-data operations. And the module-kind enum in
`datenformat.md` was four kinds behind for the **second time in three days**, in the same table row.

All of it is written up and, more to the point, **guarded**: `ApiSpecDocTest` /
`api-spec-doc.test.ts` hold both documents against `testing/testsuite/schema/api-parameters.json`,
and `DataFormatDocTest` / `data-format-doc.test.ts` gained a fourth check for the kind enum. No
behaviour changed; no published output moved (IMPL-044).

**Two findings the review could not close by writing** are in `FINDINGS-OPEN.md`: the personal-data
inventory in the GDPR census stops at the exchange format and misses three free-text fields on
persisted aggregates (IMPL-045 — §1 now says so, and tells an operator to add them by hand), and the
five aggregate kinds the adapters store as JSON are declared in no schema, written up in no format
version, and crossed by no cross-test (IMPL-046). The second one is why the sentence above about
"four record kinds" in the data format is truer than the format documents currently are.

### Retired

- `us-fiscal-year` → `us-fiscal-year-current`. It pinned `accountCount: 35` in passing and went red
  the moment the US chart gained its inventory accounts — the `de-jahresgang` weld, one pack over.

## 0.17.0 — 2026-08-29

> **Minor, not a patch.** The work below moves the data format 0.8 → 0.9, adds a projection
> (`duplicateVouchers`), **closes** the account subtype repertoire — a pack that used a subtype word
> the core does not know now fails to resolve instead of being carried along — and changes the
> shipped `de` pack's behaviour: revenue booked as a small business (§ 19 UStG) together with an
> output-VAT account is refused where it used to go through. Under 0.x a minor may break, and this
> one does, in both places.

### Six open findings closed, one opened

Everything the register held open on 2026-08-28, worked through in one pass. Four of the six turned
out to be larger or different than they were written up — a finding is a lead, not a verdict.

**IMPL-037 — the normative data-format document is guarded now, not merely maintained.**
`format.schema.json`'s `$id` was already held against `FORMAT_VERSION` in both languages, so code and
schema could not drift; the prose both are derived *from* was checked by nobody, which put the
authority on its head. It had drifted again in the meantime — schema and both constants on 0.9, the
document on 0.8. `DataFormatDocTest` / `data-format-doc.test.ts` check three narrow claims: title and
`$id` line equal `FORMAT_VERSION`, no `## v0.x` missing up to the current one, every `$defs` key
named in the document. Writing 0.9 up exposed the rest: **0.3, 0.5 and 0.7 had no section either**
(their content lived as `###` subsections under v0.2), and nine of 23 `$defs` keys appeared nowhere
because the prose names them differently. Sections written, version blocks put in ascending order,
and an index from schema key to section.

**IMPL-038 — the GoBD Z3 field catalogue describes the whole data set.** Decided *complete*, which
is the reading an auditor takes. The finding's blocker did not exist: `io/journal-export-z3-current`
pins `fieldCatalogIncluded` — a boolean — not the rows, so the repair is additive and nothing was
superseded. The gap was four times the estimate: `voucherDate` missing on the posting, 2 of 12
voucher fields, 4 of 9 audit fields, and the whole **`partners` stream** — the one carrying names,
VAT ids and addresses — undescribed. The catalogue is now filtered to the streams actually on the
carrier, and `FieldCatalogCompletenessTest` / `field-catalog-completeness.test.ts` assert set
equality per stream in both directions.

**IMPL-039 — `covers` and the requirement lists are held against each other.** The quality gate is
defined in terms of the requirements and the requirement lists were held by nobody.
`CoversContractTest` / `covers-contract.test.ts`: every `covers` entry is a declared ID, every
declared requirement is named by a **live** fixture (retired ones do not count), no `SF-` is counted
that `lieferumfang.md` does not declare. Two exception lists with reasons, guarded in reverse, and an
excuse naming substitute fixtures must name ones that exist and still run. `F-AST-007` was decided
**not** to be merged into F-AST-002/005 — folding a requirement into two foreign ones to make a
string match falsifies the list.

**IMPL-040 — `E_AMOUNT_SCALE_MISMATCH` is raised, and the bug under it is gone.** The one catalogue
code reachable through the API with nothing behind it. Building it found a live defect: **both
hydrators rebuilt the currency at its ISO default** instead of the tenant's `currencyScale`, so a
tenant at scale 3 could not read its own books back (a raw `InvalidValue` out of the adapter) and one
at scale 0 had its amounts silently widened. An instrumented run counted 12,366 hydrations, every one
at scale 2 — the wrong default was never contradicted. The tenant's currency is now threaded into the
four repositories that hydrate money, and a stored amount must carry exactly the tenant's decimal
places, mandatory zeros included. No fixture, deliberately: a fixture drives the API, and the API
cannot produce a store on the wrong scale.

**IMPL-041 — F-KLR-002 (Abgrenzungsrechnung) is IN scope**, not retired by the 2026-08-23 decision.
That decision named three *decision-support* methods; this is the intake stage BAB and Umlage (both
built) consume, and `F-KLR-005` — kalkulatorische Kosten, the content of its replace/add rules —
stands unretired beside it. What its absence costs is now written down: **in summae, Kosten ==
Aufwand**, so the anticorruption layer that justifies costing as its own bounded context does not
exist. `lieferumfang.md` stops promising "Abgrenzung". No code — the design already stands in
`costing-modell.md` § 2; the build is a job of its own.

**IMPL-042 — F-IO-008 (DATEV Buchungsstapel import) deferred, blocker named.** The way back needs
BU key → `taxCode` and `datevBu` maps forward only: five of ten `de` tax codes carry no `datevBu`,
and `USt19`/`USt19WA` both carry `3`. Neither total nor injective, so an import would guess — and
what it would guess is the **tax**. Unblocked by an injective reverse block in the pack plus a real
batch to verify the format against.

**IMPL-043 opened.** `F-KLR-005` is cited by three fixtures about production cost — the one place
§ 255 Abs. 2 HGB forbids kalkulatorische Kosten. It is also the demonstration of what the IMPL-039
guard cannot do: it checks that an ID is *declared*, never that the fixture *proves* it. That limit
is written into the root `CLAUDE.md` so a green check is not read as more than it says.


### The findings register is now `FINDINGS-OPEN.md` / `FINDINGS-CLOSED.md`

Renamed from `SPEC-FINDINGS.md` / `SPEC-FINDINGS-RESOLVED.md`. Same register, same numbering, same
split by state — the old names said "SPEC" while two of the three series in it (`IMPL-nnn`
implementation defects, `SPEC-Cnn` cross-implementation) are not about the specification at all, and
someone looking for open bugs had no reason to open a file named after a spec. The per-language
pointers moved with them (`implementations/*/FINDINGS.md`).

The **historical** knowledge-base register at `knowledge/80-implementierung/SPEC-FINDINGS.md` keeps
its name deliberately: it is closed, its numbers are cited in commits, and it uses the same prefixes
for *different* findings — renaming it would suggest the two are one register.

**Five findings recorded**, four of them found by counting rather than by anything failing:

- **IMPL-039** — nothing holds `covers` and the requirement lists together. 21 fixtures cited a
  `F-PACK-*`/`F-RP-*` family that no requirements file declared; `SF-27` was counted by
  `validate.py` and declared nowhere. Both repaired; the class is not, and the comparison that makes
  it a finding is that the error catalogue *is* held against the exit-code tables as sets in both
  directions, in both languages.
- **IMPL-040** — `E_AMOUNT_SCALE_MISMATCH` is the one catalogue code reachable through the API with
  no fixture and no check behind it.
- **IMPL-041** — F-KLR-002 (Abgrenzungsrechnung) is not built and may have been retired by the
  2026-08-23 scope decision without the row being struck. A decision, not a task.
- **IMPL-042** — F-IO-008 (DATEV Buchungsstapel import) is not built. It hid because the root
  `CLAUDE.md` attributed that ID to `gdpduExport`, which is F-IO-012.
- **IMPL-036** — recorded late: the schema installers now add a missing nullable column instead of
  assuming the table is current, fixed inside the F-CORE-045 work without a register entry of its
  own.


### Conditional constraints, and a word for "not this account at all" (F-CORE-047)

Two new words in the `constraint` kind, closing proposal B of
[`docs/proposals/constraint-vocabulary.md`](docs/proposals/constraint-vocabulary.md).

**`appliesWhen`** conditions a constraint rule on a **closed** set of tenant facts — `legalForm` and
`taxationMethod`. Closed on purpose: the moment conditions become an expression language a pack
carries logic, and the point of the substrate/pack split is gone. `smallBusiness` and amount
conditions are argued **out**, with the reasons carried into the schema and the code rather than
left in the memo.

**`accountUsageRules`** says an entry must not touch an account **at all** —
`E_ACCOUNT_USE_FORBIDDEN`. This was not in the proposal, and the reason it exists is worth keeping:
the memo expressed "this account may not be used" as `whenAccountIn: X` plus
`forbidAccountIn: 0000–9999`, since every entry has at least two accounts. That fires, and it is
wrong twice — it reads as a range, and account numbers compare by **code point**, so `0000`–`9999`
does not cover a chart whose numbers begin with a letter and covers a six-digit chart only by
accident. A prohibition whose correctness depends on how a foreign chart numbers its accounts is
not a prohibition.

**Shipped in `de@2026.10`:** a capital company (`gmbh`, `ug`, `ag`, `eg`) must not post to
`2400 Privat`. Its assets are separate from its shareholders' (§ 13 Abs. 1 GmbHG, § 1 Abs. 1 AktG),
so a withdrawal is salary, a loan, or an open or hidden distribution (§ 8 Abs. 3 Satz 2 KStG) —
never a private withdrawal. The rule hangs on the **legal form** rather than the account because
`2400` is exactly right for a sole trader, a GbR, an OHG and a KG, and the same German chart serves
both worlds.

**A missing fact makes a rule dormant, not failing.** A tenant that never called `setEntityProfile`
has no legal form; refusing its postings would punish it for not having configured something, and
applying the rule anyway would assume a precondition nobody checked. `tenantConfiguration` reports
dormant rules, so a caller can tell "no such rule" from "waiting for a fact".

**A mistyped condition fails loudly** (resolver invariant **I10**): a `legalForm` the pack does not
declare, or a taxation method the engine does not know, is `E_PACK_INCOHERENT`. Otherwise the rule
would sleep for ever and the pack would look stricter than it is — the same silent failure the
closed subtype and mechanism repertoires exist against.

**Proposal A — a predicate keyed on the account's `subtype` — was declined**, and not on cost.
Checking its motivating rule against the shipped packs showed the memo was wrong about what `de`
forbids (`4040` only; `4030` was excluded deliberately because a collective invoice may carry a
taxable and an intra-community supply at once), and that the same objection generalises rather than
disappearing when the key becomes a subtype — `us` `4100 Exempt Sales` meets `2100 Sales Tax
Payable` on any mixed receipt. The full argument is in the memo.

### `2026.10` is newer than `2026.9` (F-CORE-048)

"Current" — what a request without a version resolves to — compared whole version strings by **code
point**, and `'1' < '9'`. So `2026.10` sorted *below* `2026.9`: the tenth release of a pack would
have looked published while every versionless tenant kept resolving the ninth, with `resolvePack`
reporting a real, existing, wrong version. The German pack reached `2026.9` on 2026-08-28 and this
was found by the next bump.

Versions now compare **segment by segment**, numerically where both segments are numbers, code
points otherwise (so `1.0-beta` keeps the behaviour it had). Nothing published resolves differently:
with single-digit segments the two orders agree, which is why it could be changed in one step.


### The account subtype repertoire is closed (F-CORE-046, format 0.9)

`subtype` is the field through which a chart of accounts tells the engine what an account **is** —
which movement is profit-neutral, which account is a tax account and on which side its tax stands,
which posting opens a receivable — and it was a free string that took anything. The defect that
follows is not a wrong figure but an **inert** one: a chart writing `tax-out` instead of `tax_out`
produced an account that *looked* annotated and behaved like an unannotated one. The VAT return
skipped it, the cash-basis projection did not treat it as tax, and nothing in any output said a tax
account had gone missing. The only way to notice was to compare the return against the ledger.

This is the third time the project has met that shape and the third identical answer: v0.8.0 closed
the tax mechanisms after `reverse-charge` fell back to plain VAT under the ordinary reporting key,
and `PartnerKind` was closed after `custommer` turned out to be a partner kind like any other.

**Eleven values, two tiers, one list.** Eight the engine reads and branches on (`bank`, `cash`,
`transit`, `ar`, `ap`, `tax_in`, `tax_out`, `result_allocation`); `fixed_asset`, `opening_balance`
and `private` are annotation that every shipped pack carries and no code consults. They are in the
repertoire because the packs use them — a list holding only the eight would refuse all three
shipped charts.

**Enforced where a subtype is authored, and nowhere else.** A pack fails at resolution
(`E_PACK_INCOHERENT`, like every other coherence check, so at `resolvePack` rather than at the first
posting); `createAccount` refuses with `E_INPUT_INVALID` and `importChartOfAccounts` with
`E_COA_FORMAT_INVALID` naming the row. It is deliberately **not** checked in the `Account`
constructor, where it would be shortest — hydrating a stored account runs through that constructor,
so a database written before this repertoire existed would stop loading, and a validation that
refuses to read back what it once wrote is a worse failure than the one it prevents. Existing data
is therefore untouched; only new authoring is constrained.

**Two fixtures were retired for it, and the register gained a second reason.** `xx-8` and `xx-9`
carried `subtype: "vat"` on an account 177 — a value neither engine has ever read, copied from one
fixture into the other before anyone noticed, which is the argument for closing a vocabulary rather
than reviewing its uses. Their expectations were never wrong and are carried into
`xx-8-…-current` / `xx-9-…-current` unchanged; what could not survive format 0.9 was their
*setup*. `superseded.json` now says so explicitly, with the guard that keeps it narrow: if a
successor's expectation differs by so much as a figure, it is a behaviour change and therefore a
new fixture, not a retirement.

Format version moves to **0.9**.


### An account's validity window is real now (F-CORE-045)

`validFrom` and `validTo` were declared on `account` in the normative format schema and **no
implementation read or wrote them**. `importChartOfAccounts` dropped them without a word, so an
account carrying `validTo: 2025-12-31` accepted a posting dated 2026-06-01 exactly as if the field
had never been there. A field the schema declares and the engine ignores is the mirror image of the
rule this project already had for the other direction ("a field the engine reads but the schema does
not declare is a finding"), and worse in one respect: whoever set it believed it did something.
Removing it from the normative format would have been the other honest closure and the more
expensive one — so it is built.

**It is a window, not a lock, and both have to exist.** `lockAccount` is unconditional and about
*now*: it refuses every posting including a late correction dated before the lock, which is exactly
wrong for an account retired at a year end. The window is judged against the **posting's own date**,
so an account valid to `2026-12-31` keeps taking its December correction booked in February and
refuses January — `E_ACCOUNT_NOT_VALID_AT_DATE`, a code of its own because "unlock the account" and
"fix your date" are opposite corrections. **Writes only:** an account outside its window keeps every
figure ever posted to it in every report and carries its balance forward. A `validTo` before its
`validFrom` is refused at the master data (`E_INPUT_INVALID`) rather than at the first posting.

`createAccount` and `importChartOfAccounts` accept both fields, `accounts` reports them (so a picker
can be filtered by the chosen date), the audit trail records them when set, and both adapters
persist them.

> **Upgrading an existing workspace needs nothing.** The schema installer now also adds a **missing
> nullable column** to a table that already exists, in both languages — until now it only ever
> created missing *tables*, and its own docblock called the column case "by hand". The first change
> that needed it showed why that was not good enough: an existing workspace kept the old table and
> failed on the next insert. Pinned by `testAnExistingTableGainsANullableColumnInsteadOfBreakingOnTheNextInsert`
> / `gives an existing table a nullable column instead of breaking on the next insert`. Type changes
> and rewrites still need a real migration, which neither language has.

New error code `E_ACCOUNT_NOT_VALID_AT_DATE` (`fehlerkatalog.md` + both exit-code tables), fixture
`core/account-validity`, and a row in `docs/gobd-conformance.md` §6.

### `duplicateVouchers` — the same document entered twice (F-CORE-044)

`voucherNumber` is a free string with no uniqueness of any kind, and `postVoucher` substitutes
`''` when none is supplied. An incoming invoice booked a second time therefore produced a second
voucher, a second balanced entry and a **second input-tax deduction** — with every invariant the
library has satisfied: the entries balance, both carry a voucher, both sit in an open period, the
trial balance adds up. Nothing looked wrong anywhere. The money was simply claimed twice, and no
projection said so.

**Grouping is by document identity, not by number:** the issuer (`partnerId` where the voucher
names a partner, the free-text `issuer` otherwise) plus the number. Two suppliers legitimately
send the same invoice number, which is why this is **a report and not a refusal** — a uniqueness
rule on `voucherNumber` would be wrong rather than merely strict, and the only thing worse than a
missing check is one that blocks correct bookkeeping. Same line `vatReturn.gapWarnings` draws.

Three exclusions, each because including it would produce noise instead of findings: an empty
`voucherNumber`, a `recurring` voucher (a standing document repeating its number is what the flag
means), and — per voucher — entries that are a reversal or have been reversed. `postedTotal`
counts only what still moves the books, so a duplicate already corrected reads `0.00` and stays in
the list *with its history*; `stillPosted` says how many of a group still count.

**No parameters, and a date window least of all:** an invoice entered in December and again in
January is exactly the case this exists for, and a window on the voucher date hides it at the
boundary. Fixture `core/duplicate-vouchers`; `docs/gobd-conformance.md` §4 gains a row that is ✅
for *detectable* and explicitly says nothing about prevention.

### The `de` pack now also says *no* — a small business's revenue may not show VAT (`de@2026.9`)

The constraint socket has had two predicates since 0.16.0, and the shipped packs used exactly one of
them. `requireAccountIn` was in force through `de-entgeltminderung` (§ 17 UStG); `forbidAccountIn`
existed only in `xx-8`, a fixture that brings its own pack. A vocabulary that no shipped pack ever
speaks half of is hard to tell from a feature with a data file.

**New module `de-kleinunternehmer` (`constraint`, 2026.1).** § 19 Abs. 1 UStG raises no tax on a
small business's turnover, so an entry that books `4040` (Erlöse Kleinunternehmer) together with an
output-VAT account is refused with `E_COMBINATION_FORBIDDEN`. The entry it refuses is otherwise
flawless — balanced, vouchered, in an open period — and § 14c Abs. 2 UStG then makes the tax it
shows **owed anyway**, which is the expensive half: the books are wrong *and* the money is due.

**Why `4040` and not `4030`,** because that reasoning is what a later pack author needs:
`forbidAccountIn` refuses a *combination inside one entry*, so it is only usable where the
combination cannot occur legitimately. A collective invoice may carry a taxable and an
intra-community supply at once, so a rule on `4030` would refuse a correct entry. The § 19 status
holds for a whole calendar year, so no single document mixes small-business and standard-rate
turnover. What the module deliberately does **not** say is the input side: § 19 Abs. 1 Satz 4 UStG
denies the input-tax deduction too, but an input-tax posting carries no revenue line, so a rule hung
on `4040` would never fire — that prohibition depends on the tenant's *profile*, and the constraint
vocabulary has no conditional. Named as a gap rather than covered by a rule that looks like it
covers it.

`de` moved to **2026.9** and has two `constraint` modules; they add up rather than replace, which
`xx-10-constraint-rules-readable` now pins (two modules in one pack, both firing, both reported by
`tenantConfiguration`) alongside the readability of `accountCombinationRules`.

**One fixture retired.** `de-entgeltminderung-erzwungen` pinned `tenantConfiguration.
accountCombinationRules` as a list of exactly two — the *complete* rule set of the shipped pack — so
Germany could not forbid a second thing without it going red. That is the weld `de-pack-resolves`
and `system-description-invariants` were retired for, six days later and one layer further in. The
successor `de-entgeltminderung-erzwungen-current` drives the same nine steps and pins everything
except how many rules the German pack happens to declare; `testing/testsuite/superseded.json` says
so.

New fixtures: `de-kleinunternehmer-ust-verboten`, `xx-10-constraint-rules-readable`,
`de-entgeltminderung-erzwungen-current`.

## 0.16.0 — 2026-08-28

> **Minor, not a patch, and the number was wrong before this line was written.** The work below
> moves the data format 0.7 → 0.8, adds two projections (`auditTrailIntegrity`, `gdpduExport`) and
> changes the shipped `de` pack's behaviour — a posting that reduces a taxable consideration without
> its VAT correction is now refused where it used to go through. Under 0.x a minor may break, and
> this one does, for a tenant that was booking incompletely.

### The Z3 data carrier an auditor actually receives (F-IO-012)

`journalExport` has always produced the *self-describing data set* — streams, content hashes, field
catalogue — which is what machine evaluability under GoBD Z3 requires. What a German tax auditor
receives on the medium is a different shape: **flat files plus an `index.xml`** written to the
*Beschreibungsstandard für die Datenträgerüberlassung*, which is what the audit software IDEA
imports. That mapping was not in the package, and `docs/gobd-conformance.md` §10 carried it as its
last open row.

**`gdpduExport` produces it**, written against **standard version 1.6 of 1 March 2019**, DTD
`gdpdu-01-03-2019.dtd`. Five tables — journal, accounts, vouchers, partners (only when there are any)
and the audit log — each with its columns typed and described in `index.xml`.

- **The journal is flattened to one row per posting line.** A CSV cannot nest, and an auditor's first
  act is to sum debit and credit per account, which needs the line rather than the entry.
- **Keys are declared**, primary and foreign, so IDEA can join the five files instead of receiving
  them unrelated. That is the difference between a data set and five dumps.
- **The fixture pins the exact bytes** in both languages. The DTD fixes element order — `Table` is
  `(URL, Name?, Description?, Validity?, …)` and an importer rejects a shuffled file — so a subset
  expectation would let a reordering pass unnoticed.
- **Conformance was established, not assumed:** the output was validated against the published DTD
  with a negative control (a `Table` whose `Name` and `Description` are swapped is rejected, so
  "valid" meant something). `GdpduIndexStructureTest` / `gdpdu-index-structure.test.ts` then state the
  DTD's content models as assertions, so the reason lives in the repository rather than in a memo.

**Three things stay yours**, and the response says so in `notProvided`: writing the files (summae
owns no file system), placing `gdpdu-01-03-2019.dtd` on the medium (a normative document we name
rather than redistribute), and supplying the voucher images.

**This reverses a documented scope decision, and the reversal is recorded where the decision stood.**
The root `CLAUDE.md` and `out-of-scope.md` listed the mapping as deliberately out of scope — "don't
start it by accident". The reasoning was never wrong about the facts; it was wrong about what it
implied. "We ship the mapping's *input*" and "the books are auditable" are different claims, and an
audit asking for a data carrier does not care which one was meant. The justification that aged worst
is the old entry's own closing line — *"nothing in the test suite fails because of this, which is
exactly why it is written down here"*. In hindsight that is the warning, not the defence: a scope
decision that survives only because nothing tests it is one to re-read periodically.

### The six us-pack sign-offs are decided — and the product does not move

Open since 2026-06-23, they kept the `us` pack from being recommended for production. Five confirm
what already ships; one is a deliberate **non**-change. Full reasoning:
[`docs/proposals/us-pack-signoffs.md`](docs/proposals/us-pack-signoffs.md).

- **Account numbers** — approved as shipped. `1xxx`–`6xxx` is *the* US block convention, so a US
  accountant reads the chart without being taught it.
- **`USETAX`** — approved. Cost plus liability is right rather than a compromise: US use tax carries
  no input credit, so the tax **is** a cost. No dedicated `use_tax` mechanism — identical code under
  a nicer label, and the repertoire is closed for cross-language reasons.
- **`accrual` default** — confirmed, and the reason is the sales tax, not GAAP: the liability
  generally arises on the date of the sale. Where a state allows cash-basis reporting it is an
  election, which is exactly what a per-tenant `taxationMethod` is.
- **Multi-state** — one rate per tenant stays the scope; nexus and rate lookup are the application's.
  Now stated where somebody choosing the pack will hit it (`pack-library/us-pack/README.md`) instead
  of only in a decisions memo.
- **`EXEMPT`** — closed, and it had been **built since 0.5.0**. The memo asked for a decision that
  had already been made and shipped, and nothing noticed for two months.
- **Naming** — `us` and `us-accounts-2026` confirmed. **`SALETAX` stays**, and this is the
  interesting one: US usage is "sales tax" without exception, so it reads like a typo, and this
  sign-off item existed to catch exactly that. Nine conformance fixtures *drive* the code as input
  while proving the shipped pack, so renaming it would leave nine behaviour-pinning fixtures
  describing a product that no longer exists — and those are argued with, never retired. **The lesson
  is the keeper:** an identifier under an open sign-off should not be pinned by a fixture until it is
  signed off, or the sign-off is theatre.

`knowledge/99-pack-docs/us-pack/offene-entscheidungen.md` was wrong about its own product — it
proposed six account numbers the pack never shipped and described `EXEMPT` emitting a `0.00` line and
the pack having no fixtures. Pre-build notes nobody reconciled afterwards; corrected.

### The audit trail is now *checkable*, not merely append-only (F-CORE-043, format 0.8)

Until now the trail was append-only **because no code path updates or deletes it** — the port offers
`append` and `all` and nothing else. That is a property of the procedure, not of the data: an auditor
could read the source, or trust the deployment, and `docs/gobd-conformance.md` §13 said plainly that
a direct `UPDATE` against a `summae_*` table left no trace at all.

Every audit record now carries `previousRecordHash` and `recordHash` (SHA-256 over canonical JSON,
RFC 8785), and the new projection **`auditTrailIntegrity`** walks the chain. Both languages compute
the same bytes; `make cross` proves it rather than assuming it.

Read the four counts apart, because collapsing them is how a check like this becomes useless:

- **`chained`** — verified: hashes to its own value and links to its predecessor.
- **`unchained`** — written before 0.8, so it has no hash. Explicitly **not** a break: a library that
  cried tampering over its own upgrade would be ignored within a week. They can only sit at the
  front; one appearing after a chained record is an insertion and *is* reported.
- **`redacted`** — see below.
- **`breaks[]`** — the rest, each with a named reason.

**Two limits are published rather than papered over.** No chain notices records dropped from the
**end** — hence `head`, to be kept outside summae and compared. And two concurrent appends can read
the same head and both link to it; that fork is reported as a break, truthfully, because from the
data alone a fork and a removal are the same picture.

### An erased audit record leaves a shell, not a hole

The trail has one deliberate erasure hole (`erasePartner`, F-CORE-040). A naive chain would make a
**lawful erasure indistinguishable from a manipulation** — and worse, break the chain there for good,
so every later verification would report tampering that never happened. A warning that is always on
is a warning nobody reads.

An erased record therefore keeps its row and both hashes and loses everything else: `actor`,
`objectType` and `action` carry the reserved value `redacted`, `objectId` points at the record
itself, `changes` is empty. Linkage stays provable; the shell's own content does not — which is
exactly what an erasure means, and why shells are counted separately instead of folded into
`chained`.

### Fixed: neither persistence adapter chained the trail

`knex` and `laravel` inserted records unchained and **deleted** rows on erasure, so an in-memory
trail and a persisted one disagreed while the whole suite stayed green — no fixture reached the
chain. `core/audit-hash-chain` now does, in both subjects, and it goes red without the adapter change
(checked by reverting it). Same shape as the missing `AuditWriter` of 0.12.0: what the adapters leave
out is invisible to tests that run against fakes.

### SPEC-022 is resolved by correcting its premise

It recorded the chain as blocked by a normative rule and offered two product decisions. The rule
reserves `previousEntryHash` on the **posting**; the obligation it was meant to serve asks for
tamper evidence on the **audit trail**. Two different chains had collapsed into one word. Nothing had
to be amended: the trail's chain is built, and the posting's field stays reserved until format 1.0 —
a chain every conforming reader is *instructed to ignore* would be evidence for nobody, and 1.0 is a
statement about stability that a hardening has no business forcing.

`datenformat.md` also gains its **0.7** section, which was never written: the schema shipped that
version while the normative document still described 0.6.

### The `de` pack now enforces the VAT correction on a reduced consideration (A-13, `de@2026.8`)

§ 17 Abs. 1 UStG says a reduced consideration corrects the tax owed, and sentence 2 says the input-tax
deduction is corrected with it. summae could not hold either, and the gap sat on the embedding
application's obligation list as **A-13**. `accountCombinationRules` gave it a shape three days ago;
what was still missing is that **no shipped pack declared such a rule**, and a capability nobody
ships is not a guarantee.

What made this worth building is that the incomplete entry is otherwise flawless: it balances, it has
a voucher, it is in the right period, and every account and the trial balance read correctly. The
only wrong figure is the one that gets filed — the one place nobody checks twice.

- `4020` (granted discount) must be met by an output-VAT account, `5010` by an input-VAT account,
  else `E_COMBINATION_REQUIRED`. Fixture `pack/de-pack/de-entgeltminderung-erzwungen` proves both
  refusals, both correct postings, and — the edge that matters — that a discount on a **tax-free**
  intra-community supply still goes through untouched.
- The chart gained `5010 Erhaltene Skonti und Nachlässe (vorsteuerpflichtig)`: the input side had no
  reduction account at all, so there was nothing for the obligation to hang on. `4020` was renamed to
  say that it is the *taxable* one. **Migration:** a tax-free reduction booked on `4020` is now
  refused and belongs on the revenue or expense account it reduces. The predicate sees one entry and
  can never ask whether the original sale carried tax, so the account name is what makes the question
  answerable — which is also why German charts have kept discount accounts per rate all along.

### Fixed: the pack format rejected a constraint module carrying only the second predicate

`format.schema.json` required `dimensionRules`, so a module with only `accountCombinationRules` did
not validate — an oversight from adding the second predicate. The first pack that needed exactly that
found it on the first run. A module now carries **at least one** of the two.

### The GoBD census stops being able to describe a product that moved

`docs/gobd-conformance.md` claimed the `de` pack lacked codes for the intra-community acquisition and
the exempt export. Both were built on 2026-08-23 — *hours after the row was written* — and the row
went on saying otherwise through five days of green builds, because nothing compared prose to
product.

The rows stay prose on purpose; a census reduced to a machine-readable list stops being readable by
whoever has to defend it. But the **facts quoted inside them** move into a table (§15) that
`GobdConformanceDocTest` / `gobd-conformance-doc.test.ts` holds against its sources: each pack's
shipped tax codes, the engine's registered mechanisms and tax-base kinds, and the account-combination
rule behind the A-13 ✅. Writing the table found the first defect immediately — the `us` code is
`SALETAX`, not `SALESTAX`.

`allTaxMechanisms()` / `allTaxBaseKinds()` are exported from the core for this; the PHP twins were
always reachable, so this is symmetry rather than new surface.

### Fixed: both CLIs reported the version they had at 0.1.0 (IMPL-035)

`summae --version` answered `0.1.0` in Node and `0.1.0-dev` in PHP. Both literals were written at the
first release and never again — the number had been wrong since 0.2.0 and stayed wrong through
fifteen releases, on a disk whose `package.json` said 0.15.0.

The stale number is the smaller half. The two implementations were stale *differently*, so the same
question put to the two CLIs got two different answers — the equivalence policy broken on the first
surface anybody touches. No cross-test could reach it: that test drives `journalExport` over a shared
database, and `--version` never opens a book.

Both constants are now asserted against the newest **dated** heading in this file
(`## X.Y.Z — YYYY-MM-DD`). Dating a section is what makes a release — `release-notes.yml` refuses to
publish without it — so the guard goes red inside the release commit, when the bumps are due. An
undated `unreleased` section deliberately does not move the anchor: between releases both CLIs keep
naming the last version that shipped, exactly as the published `package.json` does.

`ReleaseVersionTest` / `release-version.test.ts` pin it in both languages, and they went red on the
real values before the fix.

**It was not unguarded — it was guarded by the wrong test.** `SmokeTest::testAllPackagesAutoload`,
written at JOB-000 to prove the three packages autoload, reached the package markers through
`assertSame('0.1.0-dev', …)`. So the constants could not be bumped without turning red a test whose
stated subject is autoloading, and the red would have looked like a regression rather than a job.
That is the more useful half of this finding: a stale value survived fifteen releases *because*
something asserted it. The smoke test now asserts that the classes load, which is what it is for.

`CorePackage::VERSION` was stale the same way and had no reader at all besides that smoke test. It
is bumped and held to the same anchor rather than left standing as the stale twin of the constant
next to it. Nothing prints it; it is the declared version of a published package all the same.

### The tax expansion gets its second seam (F-TAX-010)

`core/src/CLAUDE.md` has carried this since the mechanism repertoire was closed on 2026-08-16, and it
was written as a diagnosis rather than a plan: the mechanism seam covers only *line assembly* — it
receives an already-computed, already-rounded tax amount — while **the variance that actually differs
between jurisdictions sits before it and had no socket at all**. `base × rate / 100` was written twice
inside `TaxService`, once per rounding granularity, and no pack could reach it. Every tax system that
quotes prices with the tax already inside was therefore inexpressible, and that is most of them.

A tax code version now carries `taxBase`:

- **`net`** — the amount handed in is the base. What every shipped pack means, and the default when a
  code says nothing, so nothing in `de`, `us` or `default` changes. All 183 existing fixtures stayed
  green through the change.
- **`inclusive`** — the amount handed in is the **gross**. `tax = amount × rate / (100 + rate)`.

**What makes it more than a division.** With an inclusive base the **net line moves too**: the split
is precisely what the caller could not do for themselves, and handing their gross back as a net line
would post the tax twice. Rounding happens **once**, on the tax, and the base is what remains — the
other order lets base and tax fail to add up to the amount actually posted, and in an inclusive
régime the gross is the fact while the split is arithmetic. Across several lines of one code the
group base is **allocated by largest remainder** rather than recomputed per line: two lines each
rounding half a cent up would otherwise produce a group a cent too large.

Unlike `mechanism`, which is deliberately an open string, `taxBase` is a **closed enum**. An unknown
value is refused with `E_TAXCODE_INVALID` rather than falling back to `net` — a misspelled base is a
wrong number in the books, not a missing feature.

**This does not reopen the closed-repertoire decision, and the reason is the useful part.** What
remains is not a base *function* at all: a **compound** base (Canadian PST on a GST-inclusive amount)
needs another code's result and therefore an ordering between codes, which a function handed one
amount and one rate cannot see; **tax at payment time** (withholding, split payment) is a timing
question; a **margin scheme** needs the purchase price of the thing sold, which is not in the posting.
A mechanism is still not describable as pure data, so `core/src/CLAUDE.md` keeps its "settled" — with
the paragraph rewritten to say which half moved.

`xx-9-tax-base-inclusive` pins all of it in both languages, including the rounding case that
distinguishes allocation from recomputation.

### The constraint socket gets a second word (F-CORE-042)

`docs/gobd-conformance.md` §14 item 6 has carried a ⚠️ since the constraint socket was built, and the
wording was exact: *the shape of the socket is settled, its vocabulary is not*. A pack could express
one thought — this account may not be posted without that dimension — and nothing else a jurisdiction
forbids. A socket with a single predicate is not visibly a socket; it might be a feature with a data
file beside it.

`accountCombinationRules` is the second word: which accounts must, or must not, appear in **one entry**
together. Per rule, `whenAccountIn` plus exactly one of `requireAccountIn` / `forbidAccountIn` — a rule
saying both would be two rules under one name. Violations are `E_COMBINATION_REQUIRED` and
`E_COMBINATION_FORBIDDEN`, two codes rather than one with a flag, because a script branching on the
exit code has to take opposite corrective actions for *you are missing a line* and *you have one line
too many*.

**The require case is A-13**, the obligation that has sat on the embedding application's list because
summae could not express it: a granted discount reduces the consideration and must carry its tax
correction. It is now declarable in a pack.

**Why "the entry" and not "the other side", which is the part worth keeping.** In the correct booking
the discount is a debit and so is the VAT correction, with the receivable on the credit — both required
lines sit on the *same* side. A predicate about sides would have missed the very case it was built for.
"Somewhere in the same entry" is also the weaker claim, and the weaker claim is the one a pack can
reason about without knowing how an application splits its lines.

**What it deliberately still cannot do**, stated because a socket's limits are part of its contract: it
sees one entry. No deadlines (§5 keeps those ➖ on purpose — they are German rules with exceptions, and
a hard block would make late but honest bookkeeping impossible). No reach across entries. And no rule
about a *settlement*: `settle` records an allocation and posts nothing, so there is no entry there to
constrain. A-13 is reached through the posting instead, which is where the books actually change — and
the GoBD row moves from ➖ to ⚠️ rather than to ✅, because the shipped `de` pack does not declare such a
rule yet. That is a product decision about accounts and reporting consequences, not a missing mechanism.

`tenantConfiguration` reports the rules in force, for the same reason it reports the dimension rules:
an embedding that offers a booking screen has to know which combinations will be refused.

### Added: `personalDataDescription`, and the address shape it needed (F-CORE-041)

The remaining two GDPR rows, closed together — and the second one not the way it was written.

`personalDataDescription` is the counterpart to `systemDescription`: that projection answers *what
does this system record, and about what*; this one answers *where can operator-supplied free text
come to rest in these books, and how much of it is actually here*. `fields[]` names every holder and
field with `freeText`/`required`/`present`, `addressKeys[]` says which address keys the tenant really
uses, `counts` gives partners, vouchers and distinct actors. It is **generated**, which is the whole
argument for it — §1 of the census is hand-written, and a hand-written inventory is the kind of list
that goes stale in silence.

**The axis held, and that is the reason this belongs in summae at all.** *Where* identifying fields
sit is mechanism: the partner has a name, the trail records an actor, a posting carries text, and
that is as true in the `us` pack as in the `de` pack. *Whether* a field counts as personal data is
not mechanism — a company identifier is personal data for a sole trader and not for a corporation —
so the projection **never classifies**, and says so in a `classification` field rather than letting a
reader assume. It also reports shape and never content: `present` counts partners with an address,
`addressKeys` names keys and not values. A tool built for a privacy obligation must not become the
convenient way to read everybody's data out.

**The address declaration went the other way from what the census proposed.** That row asked for the
fields to be declared so the format could support data minimisation. They are — `line1`, `line2`,
`postalCode`, `city`, `region`, `country` as ISO 3166-1 alpha-2 — but `additionalProperties` stays
**open**, deliberately. Closing it would make an export of lawful data invalid: books written before
the shape existed carry whatever they carry, and a schema that rejects them turns a privacy
improvement into a data-loss event. So the declaration says what to *write* and `addressKeys` says
what is *there*, which is the half a declaration can never supply and the half an inventory needs.
No street/houseNumber split — it does not survive contact with addresses outside the German-speaking
world, and `line1`/`line2` do.

### Not done: the audit hash chain, and why (SPEC-022)

`docs/gobd-conformance.md` §14 item 5c records the per-entry hash chain as *deferred, not rejected*.
Picking it up ran into something no amount of effort gets past: `datenformat.md` says of the reserved
fields, normatively, that **readers must ignore them and writers must not populate them in v0.x**.
`previousEntryHash` is one of them, and we are on format 0.7.

Writing the chain anyway would break the rule in both halves, and the second is the one that counts:
a conforming reader has been *instructed to ignore* the field, so a chain written today is tamper
evidence for nobody but us — an auditor's tool, another implementation and a future reader would all
be conforming precisely by ignoring it. Bumping the format to 0.8 does not help; 0.8 is still v0.x.

So nothing was built, on purpose: a chain that exists but is ignorable is worse than none, because it
reads like protection. The way out is a decision — amend the reserved-field rule for format 0.8, or
take it to 1.0 where the reserved fields were always meant to go live — and that is a product call,
not an engineering one. Recorded in full as SPEC-022, which is the first entry in the open register
since it was emptied. Manifest-level hashing (SHA-256 per stream, RFC 8785) is untouched and still
does what it always did.

### The Node persistence suite caught up with the PHP one (IMPL-036)

`implementations/node/CLAUDE.md` said the knex suite is the twin of `packages/laravel/tests` and
that the two are to be kept in step. They were not, and the uneven part is the finding: the
**hydrator and the schema installer had no Node tests at all** while having seven on the PHP side.
That is the worst place for a gap to sit — the hydrator is where the *shared* data format is
produced and consumed (PHP writes these documents, Node reads them, SF-15), and its defensive
branches never fire on the happy path the conformance runner walks. A wrong default there does not
crash; it silently drops data.

`hydrator-and-schema.test.ts` closes it, named after its PHP twin on purpose so that "are these in
step?" can be answered by listing both directories. Twelve cases: the money fallback, dimensions
and tax tags surviving a line (including an incomplete dimension being dropped rather than guessed),
the date half of a timestamp column, UTF-8 round-tripping unescaped, broken JSON refused instead of
read as empty, the schema created and dropped and dropped again, and the account number unique per
tenant rather than globally. Two more went into `adapter.test.ts`: `byId` refusing another tenant's
row — checked for listings and writes but never for the single most likely call — and the stored
JSON being the aggregate's own serialization rather than a shape the repository invented.

Building it surfaced a real API gap: **PHP had `SchemaInstaller::drop` and Node had no way to drop
the schema at all.** `dropSchema` now exists, idempotent, in reverse creation order.

**A correction worth publishing, because the number was in a report.** This gap was first sized as
"32 test methods against 15" by comparing PHP methods to a grep for `it(`. The real figures were 60
against 76, and the first pair overstated it about fourfold: PHPUnit data providers turn one method
into many cases, so counting across two frameworks measures the frameworks. Node is at 74 now.
Counting was the wrong instrument; *which modules have no test at all* was the right one, and it is
what found the hydrator.

### Added: `erasePartner` — the one place summae was doing something wrong (F-CORE-040)

The GDPR census listed three open rows; this closes the first, and it is the only one where summae
did not merely fail to *offer* something but actively kept data it had no basis to keep. A partner
that no voucher and no open item has ever named — one created by a typo — is outside every retention
duty, and the right to erasure applies to it undiminished. There was no way to remove it.

```
summae op erasePartner --input '{"partnerId":"…","actor":"datenschutz@example.test"}'
→ { "id": "…", "erasedAuditRecords": 1 }
```

**The scoping in the census row was wrong, and the way it was wrong is the interesting part.** It
proposed refusing when *any* record referenced the id, audit records included — and `createPartner`
always writes one, so the operation could never have succeeded. Worse, the naive version would have
erased nothing: that creation record holds the name and, if given, the address in `changes`, so
removing the partner row alone moves personal data to where nobody looks. The operation therefore
takes the trail's records **about that partner** with it, reports how many in `erasedAuditRecords`,
and appends a single record in their place — id, actor, moment, and `existed: true → false` as its
diff, with no personal payload at all. The trail keeps the fact that an erasure happened, which is
what an audit asks of it.

That last shape was **forced by a test rather than chosen**: the audit-trail contract requires every
record to carry a before/after diff, so an empty `changes` failed. The refusal was right — a diff
about existence is truthful, costs nothing and reveals nothing, while an exception would have been
the first record in the system exempt from a published invariant.

`E_PARTNER_IN_USE` when the books do reference the partner — deliberately not `E_PARTNER_UNKNOWN`,
because the partner exists and is kept on purpose — and `details` carries `vouchers`/`openItems` so
an application can give a data subject a reason rather than a bare no.

**This is the one hole in "the trail is append-only because no code path deletes from it",** and it
is reachable from this operation and nowhere else. `AuditTrail.eraseFor` and `PartnerRepository.remove`
are the only removing methods in the core; the journal, the entries and the trail's records about
them cannot be touched by any API summae offers.

**The jurisdiction guard caught the first draft.** The core comments cited § 147 AO and Art. 17(3)(b)
GDPR, and `NoJurisdictionTextTest` / `no-jurisdiction-text` went red — correctly. The line the core
knows is *referenced by the books or not*; which rule puts a record on which side of it, and under
what name, is documented in `docs/gdpr-conformance.md` and asserted nowhere in the substrate. The
litmus test worked on code written the same day by someone who had just re-read it.

Fixture `partner-erasure` in both languages, plus `PartnerErasureTest` / `partner-erasure.test.ts`
for what a fixture cannot reach: that `eraseFor` takes the records about one object and leaves every
other record standing, and that the refusal's details name what keeps the record.

### Also, found while building it

- **`--strict` never checked what the Makefile said it checked.** The target's comment claimed a
  newly green fixture without an entry in `runner/expected-green.txt` is an error. It is not:
  `--strict` means every fixture green plus a byte-identical double run, and the expected-green list
  is a regression guard consumed by a unit test, which nothing fails for omitting. Comment corrected;
  the new fixture added to both lists.
- **There is no way to read the partner list.** `partners` is not a projection, so an Art. 15 access
  request cannot be answered from the published surface without going through `journalExport`. Noted
  in the GDPR census rather than fixed here.

### Added: a GDPR census, because there was not one word

`docs/gdpr-conformance.md`, the twin of the GoBD document, with the same three statuses. It exists
because a search of this repository for *DSGVO*, *GDPR*, *Datenschutz*, *personal data* returned
nothing at all — in a library that stores `partner.name`, `partner.address` and `vatId`, records
which person performed every state change in `auditRecord.actor`, and exports all of it in
`journalExport`. The legal position is comfortable; the silence was not. A library whose selling
point is a written account of what it does and does not do had a census for one regulation and no
sentence for the other.

What it says, in short: **you are the controller and summae is not a processor** — it runs inside
your process, opens no connection, and nobody here ever holds your data, so no DPA is owed to us.
The right to erasure loses against the retention duty (Art. 17(3)(b) GDPR against § 147 AO), which
means the append-only journal is the technical form of a legal obligation rather than a problem to
solve. §1 inventories every field where personal data can end up, which is the part an Art. 30
record needs and the part most likely to be read in a hurry.

**Three open rows, honestly stated.** There is no `deletePartner` at all — right for a partner the
books reference, wrong for one created by a typo that no entry ever touched, where no retention duty
applies and the right to erasure is undiminished. `partner.address` is declared `{"type": "object"}`
with no properties, so the format cannot support data minimisation for a field whose contents it
does not know. And there is no generated Art. 30 building block, though `systemDescription` shows
the shape one would take — with a clean split along summae's own axis: *where* identifying fields
sit is jurisdiction-free mechanism, *whether* a field counts as personal data is answered
differently by the GDPR and the CCPA, so it is pack data.

**The document is gated like every other.** `GdprConformanceDocTest` / `gdpr-conformance-doc.test.ts`
check that every fixture it cites exists and still runs, that every requirement it names is really
covered, and that its status markers stay the three defined ones. One check the GoBD twin does not
need: every `record.field` in the §1 inventory is resolved against `format.schema.json`, so a
renamed field turns the build red instead of leaving a row that still reads correctly and is quietly
wrong. Both guards went red on a deliberately mistyped field name before being trusted.

### The Node gate reached the Makefile, and stopped being shorter than CI

`make check` ran the whole PHP gate in one word; the Node gate lived as five commands in a
CLAUDE.md — and that list was short by exactly one run. CI has always executed
`pnpm fixtures --subject=database --strict`; the documented local gate did not mention it, so
anybody following the file checked less than CI and found out after pushing. The run is not
redundant: adapters build the tenant themselves, and what they leave out is invisible to a test
against fakes, which is how a missing `AuditWriter` once reached CI green from a green desk.

`make check-node` now runs the Node gate, `make check-all` runs both plus the cross-test, and the
Definition of Green in `implementations/node/CLAUDE.md` names the database subject. A gate that is
easier to run on one side gets run more on that side.

### Also

- **`docs/proposals/` says on line one whether a memo is still a question.** Three decision memos
  lived on unmerged tracking branches since June and are now in the repository. Two of them were
  long since decided — the `ledger.ts` split was executed in both languages, the spec-vs-fixture
  audit was run and came back clean — and both still read as open questions, which is how a settled
  decision gets re-asked. The state is in each title, the differences between what was proposed and
  what was built are recorded, and `docs/proposals/README.md` indexes all three. Only the us-pack
  sign-offs are genuinely open.
- **The last German in the Node build config is gone.** `eslint.config.js` (including the message a
  developer sees when they breach the substrate boundary) and `packages/core/tsup.config.ts`, the
  one of three tsup configs still written in German. The Makefile came along with them. The
  remaining German comment in the suite quotes `api.md`, which is a German document, and stays.
- **The `branch-alias` trap is caught now.** RELEASING.md recorded that
  `extra.branch-alias.dev-main` must be bumped by hand in all three `composer.json`, that it was
  missed at 0.8.0, and that "nothing catches it". Same class of defect — a version string with no
  reader — so the same guard closes it: the PHP test derives `X.Y.x-dev` from the changelog and
  compares all three. The Node half does the same for the three published `package.json` versions,
  which `pnpm -r publish` all ships. The note in RELEASING.md was corrected.

## 0.15.0 — 2026-08-27

**The number you could only get by doing it wrong.** `appropriateResult` has known since v0.4 how
much of a result is still unappropriated — it refuses against that figure on every call — and there
was no way to ask for it. It left the library as the `available` detail of an
`E_APPROPRIATION_EXCEEDS_RESULT`, so an application pre-filling a resolution dialog had two routes:
provoke the error on purpose, or read the balance-sheet position carrying `includesNetIncome`, which
presupposes a mapping and knowing which position that is.

`unappropriatedResult` publishes it. The top-level figures describe the pot as a whole — the
`result_allocation` accounts say what was appropriated and never which year's profit it consumed —
and `byFiscalYear` says where the pot came from:

```json
{ "cumulativeResult": "1400.00", "appropriated": "900.00", "unappropriated": "500.00",
  "legalForm": "gmbh", "resolutionRequired": true, "resolutionBasis": "§ 42a Abs. 2 GmbHG",
  "byFiscalYear": [ { "fiscalYear": 2026, "result": "900.00", "available": "0.00",
                      "resolutionDueBy": "2027-11-30" }, … ] }
```

`available` is not a copy of the cap — the operation now asks the same projection, so the number on
a screen and the number in a refusal cannot drift apart.

### And when the resolution is due: `setEntityProfile` + the `legalForms` module kind

A resolution has a deadline, and neither half of it is the core's business: *whether* one is owed and
*by when* depend on the legal form as much as on the jurisdiction. So the pack carries a catalogue
and the core carries the arithmetic.

```
summae op setEntityProfile --input '{"legalForm":"gmbh","sizeClass":"small"}'
```

- **`de` ships `de-rechtsformen`** — eight forms. GmbH and UG owe a resolution within eight months of
  the year end and eleven when the entity is small (§ 42a Abs. 2 GmbHG), an AG within eight
  (§ 175 Abs. 1 AktG), a registered cooperative within six (§ 48 Abs. 1 GenG); sole proprietorships
  and partnerships owe none. The citation comes back untouched in `resolutionBasis`; nothing in the
  core knows a statute, and `NoJurisdictionTextTest` / `no-jurisdiction-text` keeps it that way.
- **`us` ships `us-legal-forms`** — five forms, none of which owes a statutory resolution, which is
  precisely why the module is shipped rather than left out. `false` ("this form resolves nothing")
  and `null` ("nobody has said what this company is") are different answers, and an application needs
  the difference to decide between showing a deadline, showing nothing, and asking a question.
- **`default` ships neither**, because a jurisdiction-free pack has no company law to ship, and says
  so: `setEntityProfile` refuses with *this pack declares none* and `tenantConfiguration` answers the
  same question with empty lists and no error at all.

**The size class is declared, not computed.** § 267 measures balance-sheet total, revenue *and*
average headcount — and no ledger holds a headcount. Say nothing and you get the regular deadline,
which is the conservative one. **Watching the date stays yours**: "the data must…" is the package,
"the user must by X…" is the app.

The profile is **stored** with the tenant, unlike `actorAuthentication`: it describes the company
whose books these are, not the installation running them, and the change is an audited event
(`entityProfile/changed`) with a date. Reopening reads it leniently — a pack that drops a form makes
the rule stop applying, never the tenant stop opening. `tenantConfiguration` reports it together with
the catalogue, so a "Rechtsform" field can be built from the tenant instead of a hard-coded list.

### Fixed: an appropriated year kept offering a phantom loss (IMPL-033)

Found while building the projection, and it could not have been found otherwise — the number it got
wrong was the one nobody could read. What a year may still appropriate was "the result earned through
it, minus everything appropriated", which is right until a resolution reaches a later year's profit:
appropriate 1200 of a 1400 profit naming 2027, and 2026's figure comes out at −300. The operation read
a negative figure as an unappropriated **loss**, flipped direction and would book up to 300 more
against a pot that held 200 — one profit of 1400, appropriated 1500.

The pot now decides the direction and the ceiling; the year figure only sizes it. Every case that does
not run past the pot is unchanged, and the three shipped appropriation fixtures were green before and
after. `appropriation-pot-direction` pins it in both languages.

### Fixed: the pack manifests were documented as products that do not exist (IMPL-034)

`manifest-de-complete.md` and `manifest-us-complete.md` described packs called `de-complete` and
`us-complete` at version 2026.1, bundling eight modules under ids renamed months ago. Copy from
either and you called `createTenant(de-complete)` and got `E_PROFILE_UNKNOWN`. Exactly IMPL-031's
defect in the half its guard did not reach — the guard walks the manifest's *modules*, the manifest
documents are not modules, and the repair pass followed the guard's shape rather than the folder's.
A guard does not only prove what it checks; it marks where the next reader stops looking.

All three are regenerated from the real manifests, `default` has the one it never had, and the guard
grew a fourth rule over manifest documents. It went red on all three packs before the documents were
written.

### Also

- `CalendarDate.plusMonths` in the substrate, clamping to the target month's last day. Written out
  rather than handed to `DateTime::modify('+n months')`, which overflows 31 January into 3 March in
  PHP and would have disagreed with Node.
- **`io/system-description-invariants` is superseded** by `io/system-description-claims`. It pinned
  the complete list of audited object types, so `systemDescription` could not admit to auditing a
  sixteenth — the same census its own predecessor retired one level up for the capability list. What
  it guarded is guarded better: the audit-trail contract test runs every state-changing operation and
  compares what it writes against what the description claims, in both directions and both languages.
- Four new fixtures for the legal form, one per pack plus a fictional one that pins the mechanism
  (a fiscal year ending 30 November, where plain month arithmetic is a day short of the deadline).
- `knowledge/50-spezifikation/datenformat.md` had drifted four module kinds behind the schema; the
  row now names all ten and says which file is authoritative.

## 0.14.0 — 2026-08-26

> Ships the 0.13.1 section below as well: the pack repair was written, gated and released-noted as
> its own change, and the work that followed reached the registry first. The section stays where it
> is rather than being folded in — what was fixed and why is a separate story from what was built.

**The pack learns a resolution.** Appropriating a profit was the last part of the bookkeeping where
an embedding still had to know account numbers. Everything else has long been a named operation —
an invoice with VAT names no tax account, an asset acquisition names no depreciation account,
because the pack supplies them and the core expands. Carrying a result forward did not: you booked
`2300 an 2100` by hand, and 0.13.1 is the release that showed what that costs, because the shipped
mapping quietly made those two lines cancel each other out.

`appropriateResult` closes it. You state the decision, the pack states the accounts:

```json
{ "fiscalYear": 2026, "entryDate": "2027-05-20", "voucherId": "…",
  "appropriations": [ { "target": "distribution", "money": { "amount": "400.00", "currency": "EUR" } },
                      { "target": "carryForward", "money": { "amount": "600.00", "currency": "EUR" } } ] }
```

**Why it is an operation and not something `closeFiscalYear` does**, which is the part worth keeping:
appropriating a result is a *resolution* — § 29 GmbHG, § 174 AktG and their equivalents — and which
part is distributed, reserved or carried forward is not derivable from the books. It is also dated
when the resolution is passed, normally in the *following* fiscal year, so a close that booked it
would have to invent a date it does not have. summae does not decide; it expands.

### New: the `resultAppropriation` module kind

A pack declares the account a resolution books against and the targets it offers:

```json
{ "kind": "resultAppropriation",
  "data": { "allocationAccount": "2300",
            "targets": { "carryForward": { "account": "2100", … },
                         "distribution":  { "account": "3500", … } } } }
```

Which targets exist is the **pack's** answer, not the core's — `de` offers both, `us` and `default`
offer `carryForward` only, because a jurisdiction that closes its income summary straight into
retained earnings has no second target to offer. Silence is a valid answer; half an answer is not,
which is why the resolver refuses a module whose target names an account that does not exist (I8).

`tenantConfiguration` reports `appropriationTargets[]` so a screen can build its menu from data
instead of provoking an error to find out. Same reason `dimensionRules` is reported there.

### ⚠ What changes

- **Two new error codes**, appended to the exit-code tables: `E_APPROPRIATION_UNSUPPORTED` (the pack
  offers no appropriation, or not this target — the error names what it *does* offer) and
  `E_APPROPRIATION_EXCEEDS_RESULT` (more than the books carry, or nothing to appropriate). Neither is
  `E_INPUT_INVALID`: the input is well-formed, it is simply not satisfiable, and a caller that cannot
  tell the two apart cannot tell a misconfigured pack from a mistyped amount.
- **`tenantConfiguration` gains `appropriationTargets[]`.** Additive.
- **All three packs move**: `de@2026.6`, `us@2026.5`, `default@2026.2`. Old versions stay resolvable
  under `versions/`.
- **`TenantConfigurationProjection` takes a fifth constructor argument** — relevant only to code
  constructing it directly. It has deliberately **no default**: an optional argument is exactly what
  hid a missing wiring during this work, where the projection answered "no targets" instead of
  failing to compile. Same lesson the audit writer taught in 0.12.0.

**What may be appropriated** is the result *not yet appropriated* — the cumulative result up to and
including the named year, minus what the `result_allocation` accounts already carry. That is the same
figure `balanceSheet` publishes, on purpose: the number on the screen and the number the operation
refuses against cannot drift apart. Appropriating less is fine; `remaining` says what is left. A loss
books the other way round and amounts stay positive either way — the direction follows the books, not
a sign the caller has to get right.

The entry is an ordinary posting: correctable, reversible, audited like any other, and — unlike
machine entries — **not** finalized on the spot, because it is a user's input rather than a run.

### The three open reports from the embedding app are closed

**`accountSheet` lines reach their own entry** (SPEC-021). Each line now carries `entryId` — the
identity `journal` already publishes — and `contraAccounts[]`, the accounts on the other side of the
same entry as `{account, name}`, deduplicated and sorted. A list rather than a field, because a tax
code puts two or more there and naming "the" counter account would invent a fact; the side is decided
**per line**, so one entry reads differently from the two sheets it appears on. Additive: the runner
compares subsets, so no existing fixture changed.

**The `default` pack says it ships no statements** (IMPL-032) instead of answering `balanceSheet
requires the parameter "mapping"`, which reads as *you forgot something*. It ships no mapping module
on purpose — a jurisdiction-free chart has no lawful gliederung to bring — and the refusal now says
so and carries `available`, the mapping ids this tenant could pass. `tenantConfiguration.mappings`
answers the same question without an error at all.

**The embedding can declare who is behind `actor`** (SPEC-020), and this is the one where the
library was right and the answer was still unusable. `actorIsAuthenticated: false` correctly says
summae authenticates nobody; an application putting it into a generated Verfahrensdokumentation
printed "Urheber geprüft: **nein**" about an installation that had since grown a login.

```json
// summae.json — read on every open
"actorAuthentication": { "declared": true, "method": "scrypt password login, signed session cookie" }
// → systemDescription.auditTrail
"actorAuthentication": { "byLibrary": false, "declaredByEmbedding": true, "method": "…" }
```

`byLibrary` can never go stale whatever an embedding does; `declaredByEmbedding` is the embedding's
own sentence, quoted and never endorsed. **`null` is not a "no"** — nothing declared and a denial
read differently to an auditor, and a malformed declaration is ignored rather than half-read into a
claim nobody made. Deliberately **not stored** with the tenant: it describes the running
installation, not the books, so dropping a login tomorrow must not leave yesterday's claim in a
record. `actorIsAuthenticated` is unchanged — it was never wrong, only easy to misread.

**The findings register is empty.** All five entries were closed in this release, and four of them
came from outside.

### The pack documentation describes the packs again

`knowledge/99-pack-docs/` is the reference work for building and auditing a pack, and nothing held
it against the modules. The drift was total rather than detailed: every one of the eight `de`
module documents named a module id the pack does not have, the `de` balance sheet listed positions
from a draft that predates the module, and the `us` balance sheet had the two sides of the chart
**swapped** — equity documented at 2000–2499, payables at 3000–3099, eleven of eleven rows wrong.
Five modules had no document at all and the `default` pack had no folder.

Headers, position tables and the folder indexes now come from the modules; the prose was kept.
`PackDocsTest` / `pack-docs.test.ts` hold it there in both languages — one document per shipped
module, the header stating the module's real kind, id and version (so a version bump cannot land
without the document being opened), and every mapping row naming the accounts its position really
claims. IMPL-031, closed.

### One fixture retired

`xx-6-pack-version-pinning` pinned both `contentDigest` values literally, so every field the resolved
bundle gains changed the hash — including one that is `null` for a pack declaring no such module.
That welds the engine's internal shape to the contract, the way a literal `formatVersion` once did.
The successor pins the mechanism with placeholders: a pinned version resolves to the *same* digest
every time, across `resolvePack` and `createTenant` alike. Register: `superseded.json`.

## 0.13.1 — 2026-08-26 (never tagged on its own; shipped inside 0.14.0)

**A mechanism nobody could reach, because the product data hid it.** One fix, and the report that
led to it is the kind worth keeping: an embedding application said "the result of a year is never
carried forward, and the next year's balance sheet says it was". Measured against 0.12.0 on books
with a result of 900.00, the 2027 income statement said `netIncome 0.00` while the 2027 balance
sheet reported a `Jahresergebnis` of 900.00 — the 2026 result, still sitting in the position that
promises "this year".

The engine was right and had been right since v0.3: a balance sheet is a snapshot, the position with
`includesNetIncome` reports the **cumulative** result, and that is what keeps it balancing without
closing entries. Carrying the result into equity is not something a close can do on its own —
appropriating profit is a resolution (§ 29 GmbHG, § 174 AktG), and which part is distributed, put
into reserves or carried forward is not something a library can know. So it arrives as an ordinary
entry, `result_allocation` account against retained earnings, and the balance sheet moves the amount
out of the result position. That has existed since v0.4 (F-CORE-024/SF-25).

**Both shipped packs made that entry invisible.** `de-bilanz` claimed 2000–2499 wholesale, which
swallowed the appropriation account 2300 right next to retained earnings 2100; `us-gaap-balance-sheet`
claimed 3000–3999, swallowing Income Summary 3300 next to Retained Earnings 3100. The two lines of a
correctly booked resolution then cancelled each other *inside one position*: the balance sheet did
not move, the only visible effect was a new zero row, and every following year kept reporting the
prior year's result as its own. Whoever followed the documented path saw nothing happen.

### ⚠ What changes

- **`de` is now `2026.5`, `us` is `2026.4`** (mappings `de-bilanz@2026.3`,
  `us-gaap-balance-sheet@2026.2`). The old module and manifest versions are kept under
  `versions/`, so a pinned `de@2026.4` or `us@2026.3` still resolves exactly what it always did.
- **The equity range is cut around the appropriation account.** `E_MAPPING_OVERLAP` forbids a number
  in two positions, which is presumably how this was missed in the first place: adding the account to
  the result position without cutting the range is an error, not a fix.
- **The result position is relabelled.** `Jahresergebnis` → `Jahresergebnis / nicht verwendete
  Ergebnisse`, `Net Income` → `Net Income (not yet closed to Retained Earnings)`. The label is part of
  the defect, not cosmetics: the position reports the result *not yet appropriated*, cumulative until
  somebody books the resolution, and a label promising "this year" is the sentence the report tripped
  over. A caller reading `label` sees new text; `key` is unchanged.
- **Books that already carry an appropriation entry will show different figures** — the ones they
  should have shown. Books that never booked one are unaffected in every figure.

No API change, no format change: the data format stays at **0.7** and the cross-test compares 107
byte-identical exports.

### Two guards, because neither alone would have caught it

`PackCompletenessTest` / `pack-completeness.test.ts` now require every `result_allocation` account to
sit in the position that carries the result — and in no other. Verified red against the old mapping in
both languages, with the identical message.

`de-profit-appropriation` drives the whole path over the **shipped** pack: two fiscal years, the
resolution booked with the date it is actually passed (which falls in the *following* year, and is why
`closeFiscalYear` could never do this on anyone's behalf). Every fixture covering SF-25 until now
brought a mapping of its own that got it right — which is exactly why a broken pack stayed green. The
lesson generalises: mechanism proven on inline data says nothing about the product data shipped with
it.

The manual gained the paragraph that was missing at `balanceSheet`. Before this release
`result_allocation` appeared in `docs/` not once, so the path existed and could not be found.

### The last mirror is retired

`pack-library/` was authored outside the repository and copied in by `make sync` (`rsync --delete`) —
the one mirror left after the conformance suite stopped being one on 2026-08-23. It cost exactly what
a mirror costs, and this release is the invoice: the defect above could not be repaired where it is
read. Source and repo copy were verified byte-identical before the switch;
`bin/sync-pack-library.sh` and the `sync` make target are gone. Several docs still claimed
`testing/testsuite/` was mirrored too, untrue since August 23 — corrected in the same pass.

## 0.13.0 — 2026-08-25

**What the library says about itself — and the guards that keep it honest.** The release began as
an embedding application's list and ended with the findings register empty: every open `SPEC-`
entry is decided. Two threads run through it. One is the **read side**: state summae held and did
not report — a tenant's whole configuration, who recorded a posting, an intra-community supply it
could not file. The other is the **contracts** that keep a published surface from lying: the input
contract now reaches *into* structures, the manual gate reaches the *vocabulary* and not just the
names, the audit trail is queried instead of materialised, and which VAT filing windows exist is
the pack's answer rather than the core's.

Three of those guards found defects the moment they were switched on — three silent inputs, 46
undocumented keys, and a capability an embedding had written off as impossible because one field
was published and never explained. That is the argument for guards, made by the guards.

### ⚠ What breaks

- **An undeclared key *inside* a structure is now `E_INPUT_INVALID`.** `netLines`, `lines`,
  `allocations`, `steps`, `rates` and the `voucher` object declare what is inside them, and
  `dimension` instead of `dimensions` on a posting line is refused rather than accepted-and-dropped.
  Same call the outer level made in 0.11.0: the ignoring was the defect. Errors name the path.
- **The `AuditTrail` port gains `find(criteria)`.** Only code that implements the port itself is
  affected — both shipped adapters and every projection are unchanged in behaviour.
- **`DatabaseTenantFactory` rehydrates a stored tax profile with `TaxProfile::restore`** instead of
  `fromData`. Relevant only to a caller that built one by hand.

**The data format stays at 0.7**, deliberately: no record gained a field and no export changed
shape. `packPolicy.vatPeriods` is pack *input*, whose modules declare their own version, and the
exported streams are byte-identical to 0.12.0 — the cross-test compares 107 of them.

### The tenant's configuration is readable (F-CORE-035)

0.12.0 gave the library a place to keep what a tenant is set up as — tax profile, dimension
master data, allocation scheme, imported mappings — and reported exactly one of the four back:
the tax profile, through `systemDescription`. The other three could be written and never read.

Storing them was half the fix. The seed rule from the same release is what makes the other half
matter: before it, an embedding passed its cost centres in on every open, so *its* copy was the
truth by construction. Since 0.12.0 the stored record wins and what a caller passes is ignored
from the second open on — summae's copy is the truth, the embedding's is a guess, and nothing let
it check. A screen with a cost-centre field could learn the accepted values only by posting and
reading `E_DIMENSION_INVALID`.

- **New projection `tenantConfiguration`.** No parameters: a tenant has exactly one configuration.
  Reports `taxProfile`, `dimensionTypes`, `dimensionValues`, `dimensionRules`, `allocationScheme`
  (raw, exactly as `setAllocationScheme` accepts it) and `mappings`.
- **It reports what is in force, not what is stored**, and the two places those differ are the
  point. `dimensionRules` — which accounts may not be posted without which dimension — are the
  pack's and stand in no record at all, so nothing could tell a form which field it must not leave
  empty. `mappings` lists the pack's alongside the imported ones; mirroring the record would
  answer "none" for a `de` tenant whose `balanceSheet`, `incomeStatement` and `cashBasisReport` all
  work.
- **Mapping identity only** (`id`, `kind`, `version`), never the positions. Those are the pack's,
  which the embedding pins and ships, and summae keeps no copy of it on purpose: two answers to
  "which rules is this tenant on" is one answer too many.
- **Identity is not repeated** — id, name, base currency and pack are `systemDescription`'s blocks
  and it already reports all four.
- A stored allocation scheme is reported **unapplied** when it has not been used yet. It may name
  production-cost treatments only the current pack answers, which is why `restoreAllocationScheme`
  defers applying it to first use; a projection is the wrong place to fail on that.
- New fixture `core/tenant-configuration`, red before the change in both languages, and the
  `tenant-configuration` regression scenario gained a final CLI invocation that reads the whole
  configuration back — the cross-process case no fixture can reach.

### The audit trail is audit-capable (F-CORE-014, F-CORE-036)

Four findings of one shape, from a pass over everything that touches the trail: it was written
well and could not be read, and two of its published claims were not held against reality by
anything.

**The completeness guard now runs against real persistence.** `AuditTrailContractTest` enumerates
all 32 state-changing operations from the *published* API surface and runs each for real — a strong
guard that was bound to `Tenant::inMemory` only, which is the one construction summae does not
ship. It therefore could not see the defect class that actually occurred: `DatabaseTenantFactory`
takes the `AuditWriter` as an **optional** argument and once left it off for three services, so the
tax profile, the asset events and the costing runs wrote no record at all behind a database while
every in-memory test stayed green (fixed in 0.12.0, unguarded until now). The enumeration moved to
one place per language (`audit-cases.ts`, an overridable `buildTenant`) and is bound twice:
`AuditTrailPersistedTest` and `packages/knex/test/audit-trail-contract.test.ts`. Wiring a new
service without its writer is red now — and every record those bindings assert has been through a
JSON column and come back.

**`auditLog` answers the question an auditor asks.** It took `from`/`to` and nothing else, so *what
happened to this posting*, *who touched this account* and *what did this user do* were not askable
through the API: the caller fetched the whole trail and filtered outside. New parameters
`objectType`, `objectId`, `actor`, `action` (AND-combined, absent filters nothing) and
`offset`/`limit` with `count` = matches **before** paging — the same contract `journal` already
publishes, in deliberately the same words. An absent `limit` still means everything from the offset
on; no default page size is invented. Additive: existing callers keep the shape they had.

**Creations record what was created.** The trail was inconsistent and nothing noticed: vouchers,
fiscal years, dimension types/values and costing runs wrote `{from: null, to: …}`, while accounts,
postings and partners wrote an empty diff — so the invariant `systemDescription` publishes ("actor,
timestamp, object *and before/after values*") was true of most records and not of all. All three now
record their identifying fields, and a guard asserts that **no** record carries an empty diff. The
diff is never a copy of the object: a posting's lines stay in the append-only journal, and
duplicating them would double the largest table in the system to create a second answer to what the
posting says.

**The published event list is guarded.** `systemDescription.auditTrail.events` is what an auditor
reads as "this is what the trail records" — a hand-kept literal that nothing compared to reality,
and one that had already fallen behind once (0.11.0). It is now held against the events the
operations actually write, in both directions and in both bindings. Closing it surfaced
`openItem/cancelled`: published, produced by `reverse` on a settled entry, and observed by no test.

New fixtures `core/audit-trail-creations` and `core/audit-log-filtered`, red before the change in
both languages. `docs/gobd-conformance.md` gains three rows and corrects a stale count.

### Four findings from the embedding application (F-TAX-014, F-CORE-037, F-IO-011)

The app's `FINDINGS.md` had four entries open. One closed with the tenant-configuration read side
earlier in this release; the other three are here, and the first of them was not the wall it looked
like.

**A consideration reduction reaches the VAT return through the ordinary API** (F-TAX-014).
`postVoucher`/`expandTax` take **`reduction: true`**: every line swaps sides — net, tax and the
gross contra line — and the tag carries a negative base, so the reporting key the supply was
reported under goes *down*. Same code, same rule version, same key; a reduction of a taxed supply
belongs in that key rather than in one of its own. A flag rather than a mechanism in the closed
repertoire, and deliberately: *whether* a cash discount, a credit note or a price reduction changes
the taxable base is jurisdiction law and the caller's decision (§ 17 UStG under the DE pack), while
*mirroring a taxed posting* is mechanism and identical everywhere.

The case was **already reachable**, which is the part worth stating plainly: a plain `post` with a
hand-written `taxTag` carrying a negative `baseMoney` does it, and `core/settlement-discount` has
pinned exactly that since v0.4. The application reported it as unbuildable because nothing said so —
`taxTag` appeared in the manual as "(object, no)", with no shape, no explanation that `vatReturn`
counts only tagged lines, and no word about the sign convention. That is a documentation defect
wearing a missing-feature costume. The manual now documents the field, and `reduction: true` exists
so nobody needs it: the old path asks the caller for the tag shape, the applied rule version and the
reporting key — library internals plus a German form number on an application's screen.

**`ecSalesList` reports what it cannot report** (F-IO-011). A supply whose partner has no VAT ID
produced no row and no warning: two postings, one with a VAT ID and one without, and the answer was
one row and nothing else. That is the dangerous direction — without the recipient's VAT ID the
supply is not exempt in the first place, so what dropped out was exactly the wrong case. New
`gapWarnings[]`, same shape as `vatReturn`'s, with `partner_without_vat_id` and
`supply_without_partner` told apart because the fix differs. The decision now happens on the
*line* — is this tagged as an intra-community supply — before the partner is looked at; deciding it
afterwards is what made a missing VAT ID indistinguishable from a posting that never was one.

**`journal` and `unfinalizedEntries` carry `actor`** (F-CORE-037) — who recorded the posting. The
entry has no author; the fact lives in the audit trail and nowhere else, so an application checking
**separation of duties** ("nobody may finalize a batch containing their own postings") read the
entire trail on every finalization and rebuilt the mapping itself: a check that scales with the age
of the books rather than the size of the batch. The trail stays the single source — the author is
deliberately *not* copied onto the append-only entry, where it could never be corrected. Honest
limit: building the map still reads the whole trail, because the audit port answers `all()` and the
store keeps `objectType`/`action` inside a JSON payload. The walk moved into the library, where one
map serves the whole projection; it did not become a database query, and making it one needs
indexed columns the idempotent installer cannot yet add.

New fixtures `tax/consideration-reduction`, `core/ec-sales-list-gap-warnings` and
`core/entry-author`, red before the change in both languages.

### The findings register is one file (docs)

`implementations/php/FINDINGS-OPEN.md` and `implementations/node/FINDINGS-OPEN.md` are now thin
pointers to a single [`FINDINGS-OPEN.md`](FINDINGS-OPEN.md) at the repository root. The
language-neutral findings had been living in both: seven `SPEC-` entries were byte-identical copies
and **SPEC-014 had already drifted** — the PHP copy carried the decision, its reasoning and a
related finding, the Node copy had shrunk to a summary ending in "full write-up on the PHP side".
A copy nothing compares drifts; that is the rule this project applies to every table and every
constant, and the file that records such failures had quietly become one. Nothing was lost in the
merge (verified by ID and by block), and which language a finding was found in is now a sentence in
the entry rather than a directory — most of them concern both.

Two findings from this release are recorded there:

- **SPEC-018 — the audit trail can only be read whole.** `auditLog`'s new filters and the author map
  behind `journal.actor` both run *after* `AuditTrail::all()`, because `objectType`/`action` live
  inside a JSON payload and nothing can be pushed down. The walk moved out of the embedding and into
  the library, which was the correctness half; the cost half needs indexed columns, and SPEC-014's
  idempotent install covers new *tables*, not new columns.
- **SPEC-019 — the documentation gate reaches names, not meanings.** `HandbookCoversTheApiTest`
  proves every published operation has a section; nothing proves a documented *field* says anything.
  `taxTag` stood in the manual as "(object, no)" and an embedding concluded that a capability
  working since v0.4 was impossible.

`docs/gobd-conformance.md` gains a row for **tamper evidence on the trail** — weighed and deferred,
with the reason — and loses a stale count that had claimed 25 audited operations where there are 32.

The register is also **split by state**: `FINDINGS-OPEN.md` holds the four open findings and
nothing else — 198 lines, short enough to read whole — while `FINDINGS-CLOSED.md` holds the
21 decided ones in full, with the status table over both. The reason is what happens when somebody
is told "we have open findings": reading the register should not mean carrying 1,600 lines of
settled history into the work. Closing a finding means moving its block across, which is the whole
bookkeeping — unlike the old split by *language*, a split by state cannot duplicate, because a state
changes once.

Resolved entries are kept rather than pruned, and the resolved file says why: 112 comments in the
source cite these IDs, the root `CLAUDE.md` uses `IMPL-025` as its worked example of the
jurisdiction litmus test, and `NoJurisdictionTextTest` explains itself with it. A resolved entry is
what "see IMPL-025" resolves to; delete it and the comment points at nothing. Keeping the text is
not the same as keeping it in the reader's way.

### The input contract reaches into structures (SPEC-017)

`api-parameters.json` declared every accepted key and checked it before routing — one level deep.
`netLines`, `lines`, `allocations`, `steps`, `rates` and the rest were declared `array` and nothing
looked inside the elements, so:

```json
{ "netLines": [ { "account": "6040", "money": {…}, "dimension": [ … ] } ] }
```

was accepted, booked correctly, and dropped the cost centre. Same defect as the one the contract was
built to end, one level in.

- **`element` and `fields`** on any declaration, checked by the same two rules as before: an
  undeclared key is `E_INPUT_INVALID`, a declared key of the wrong type is rejected rather than
  coerced. Requiredness stays with the operation, whose own error says more. Errors name the path —
  `post: unknown input "lines[0].dimension"`.
- **Recursive, not "one level deeper".** A fixed depth is a number somebody re-decides later; a
  recursion that stops where the *declaration* stops is a visible choice each time. `opaque` says
  the same thing with a reason, for a structure another schema owns (`importMapping.mapping` belongs
  to `format.schema.json`; a partner's `address` is free-form master data stored whole).
- **A guard makes it stay closed:** an `array` or `object` declaration with neither an inner shape
  nor an `opaque` reason fails the contract test, in both languages. Declaring today's inputs fixes
  today; without the guard the next array added would be structural and silent again.

**It found three silent inputs on its first run** — which is the argument for it, made by itself:
`lines[].openItem`, passed by fixtures since v0.2 and read by nobody (now declared without effect,
IMPL-029); a regression scenario declaring an overhead rate's `accounts` at rate level where the
parser reads `base.accounts`, so the rate had no base and the scenario still passed; and
`receivers[].costCenter` in both adapter suites where the parser reads `code`, so the receiver was
dropped and both tests stayed green.

**Breaking, deliberately:** a caller passing an undeclared key *inside* a structure now gets
`E_INPUT_INVALID` where it used to be ignored. Same call as F-9 made for the outer level — the
ignoring was the defect. New fixture `core/input-structure-contract`.

### The documentation gate reaches the vocabulary (SPEC-019)

The manual gate proved every published operation and projection had a section. Nothing proved a
documented **field** said anything — and `taxTag` stood in the manual as "(object, no)" for a year,
which is how an embedding concluded that a capability working since v0.4 was impossible and shipped
a screen without a discount field.

SPEC-017 closing made the fix possible: the contract now declares every input key at every depth, so
the manual is held against **the same list the dispatcher validates**. A declared key that is not
named in the section of the operation accepting it fails the build, in both languages. Still
deliberately weak in the same way the name check always was — appearing in prose is not being
explained well; it catches *declared, published, meaningless*, and leaves quality to review. One
exemption, kept as a list: `actor`, documented once for the whole section.

**It found 46 undocumented keys**, which answers whether `taxTag` was an accident: the entire
`voucher` vocabulary on `postVoucher` (`due`, `economicYear`, `issuer`, `kind`, `recurring`,
`serviceDate`, `servicePeriod`), every element key on `correct.lines`, the row fields of
`importChartOfAccounts`, `acquireAsset`'s `specialDepreciation` and `totalUnits`, `setTaxProfile`'s
`reason`, and the whole rate / production-cost vocabulary of `setAllocationScheme` — where
`base.accounts` lives, the key a regression scenario had been getting wrong for as long as nothing
documented it. All written now.

### The audit trail is queried, not materialised (SPEC-018) — **breaking for custom `AuditTrail` adapters**

`auditLog`'s filters and the author map behind `journal.actor` both ran *after* `AuditTrail::all()`,
so a question about one posting still read ten years of history. The port gains
**`find(criteria)`** — `objectType`, `objectId`, `objectIds`, `actor`, `action`, `from`/`to`,
`offset`/`limit`, returning the page and the count *before* paging — and the database adapters push
it into SQL.

**No column, no migration.** The four fields live inside the JSON payload and are read there
(`json_extract` on SQLite, `->>` on Postgres). Promoting them to columns is easy; *filling* them for
rows that already exist is a data migration, and neither language has a runner — an unfilled column
would make the filter miss exactly the history an audit is about. Extraction costs the index and
keeps correctness; an expression index is what remains, and it is now separable.

`EntryAuthors` asks for the ids on the page, so a journal view of forty postings reads forty
records. That was the half 0.13.0's first pass missed: it moved the embedding's walk into the
library without making it smaller.

**Two implementations of one rule, held together by a test.** SQL in the adapters, `AuditFilter` /
`applyAuditCriteria` in memory; `AuditQueryEquivalenceTest` and its Node twin drive every declared
filter — alone, combined, and at the paging edges — through both and compare. The empty id set is in
there deliberately: "these entries" with none of them is not "all of them", which is what a naive
`IN ()` answers.

**Breaking** only for code that implements the `AuditTrail` port itself: it needs a `find`. Every
projection, every fixture and both shipped adapters are unchanged in behaviour — 168 fixtures green
against the in-memory core, against SQLite and against Postgres, and the cross-test unmoved.

### The pack declares its VAT filing windows (SPEC-016)

Refusing an unknown `vatPeriod` — the right fix for the coercion defect — needed a list, and the
list was three constants in the jurisdiction-free core: `monthly`, `quarterly`, `yearly`. That is
the core saying *these are the filing periods there are*, and they are not. Ireland files
bi-monthly; several jurisdictions have four-monthly or half-yearly windows; some have no VAT at all.

**`packPolicy.vatPeriods`** now declares them, and **replaces** the substrate's list rather than
extending it — a pack whose jurisdiction has no quarterly filing does not get quarterly quietly
available. The substrate's three stay as a **default, not a definition**: they answer for a pack
that says nothing, which is what makes the change additive. No shipped pack had to change, no
inline bundle moves, and every tenant in the field behaves exactly as before.

The fallback for an absent `vatPeriod` follows whoever owns the list — the substrate default keeps
its documented `quarterly`, a declaring pack gets its own first window.

**`TaxProfile::restore` stops re-judging stored profiles.** The database factories rebuild a stored
profile instead of re-validating it: validation belongs at the boundary, and re-checking on the way
*out* of our own store would mean a tenant whose pack later drops a window can no longer be opened —
a rule change reaching backwards into books kept correctly under the old one. That hazard only
existed once the list became changeable.

Fixture `pack/conformance-xx/xx-7-pack-declares-filing-periods` (a fictional jurisdiction filing
bi-monthly, red before the change) plus `VatPeriodsFromPackTest` / `vat-periods-from-pack.test.ts`
for the half no fixture can express: a pack that *excludes* a window.

## 0.12.0 — 2026-08-25

**The second package an embedding application wrote** — and the round where our own tests were
found to have a blind spot they could not have covered. Eight of the nine entries on the app's
list are closed; the ninth is answered in the manual rather than in code, because a tenant
register is the embedding's and saying so is the deliverable.

Two of the defects were ours to find and had shipped: `postVoucher` dropped the cost centre of
every taxed line, and the CLI carried four configuration operations that reported success and
changed nothing that outlived the process. Neither could fail a fixture — a fixture builds one
tenant in one process, where an in-memory registry and a stored one are indistinguishable, and a
posting that loses a dimension still balances. That is a category gap, not a coverage one, and
closing it is why this release adds a scenario guard and two adapter suites rather than only
fixtures.

**Breaking:** `DatabaseTenantFactory.build` in Node takes `(db, clock, ids, options)`; `name` and
`baseCurrency` moved into `options` and became optional. In PHP they became optional leading
parameters, so existing calls keep working.


### The read side publishes what the write side owns

Four gaps of one shape, closed in one pass: state the library held and did not report, so an
embedding either could not build the screen or had to keep its own copy beside the books.

- **`costingRuns` — a new projection.** `costAllocationSheet`, `overheadRates` and `productionCost`
  all require a `runId` and nothing said where one comes from, so the only way to hold a valid id
  was to have kept the one `runCosting` returned. Reports what a run *is* (`runId`, `fiscalYear`,
  `period`, `version`, `status`, `method`), filterable by year and period, never what it computed.
  Reported as F-24.
- **`assetRegister` rows carry `specialDepreciation`** — `elected`, `allowance`, `remaining`. A
  screen can now tell which assets took the additional allowance instead of offering the form on
  every row and letting the engine refuse the rest. Reported as F-25.
- **`cashBasisReport` publishes `surplus`**, with `totalIncome`/`totalExpenses` beside it. The EÜR
  returned every figure it is built from and not the one it exists to produce, while
  `incomeStatement` hands out `netIncome` and `balanceSheet` both totals. Reported as F-20.
- **`systemDescription` reports the tax profile** the engine is running on. Second half of F-16.

All four are additive fields or a new name, so no existing expectation moves.

**One fixture was retired on the way** (`testing/testsuite/superseded.json`):
`system-description-current` pinned the full capability list, so summae could not gain a projection
without it going red — the same weld a shipped pack's version and account count were retired for,
one layer up. Completeness is guarded where it belongs, by the contract test that holds the
published list against the dispatcher's own routing table in both directions. The successor
`system-description-invariants` pins everything the description must be right about and leaves the
length of the catalogue to the product. The supersession guard now follows chains, since this is
the second retirement of the same ground.


### Two inputs that were accepted and quietly reinterpreted are now refused

Same class, one pass: a value the library could not make sense of used to become a plausible
default instead of an error.

**`TaxProfile` no longer coerces (F-TAX-003).** `taxationMethod` was `=== 'cash' ? 'cash' :
'accrual'` and `vatPeriod` was `=== 'monthly' ? 'monthly' : 'quarterly'`, so a typo, a `null` or an
object all arrived as a valid-looking profile that books differently. A misspelt taxation method
decided whether VAT falls due on invoice or on payment, silently. Both are now checked against
their documented values (`E_INPUT_INVALID`); an absent field still gives the documented default.
`vatPeriod` gains **`yearly`** — a caller who wrote it got quarterly. The field stays descriptive:
it names the window a tenant files in and selects none (`vatReturn` takes its own).
Reported as F-19 by an embedding application. The closed list of filing periods is itself a
jurisdictional claim in the substrate — deliberate for now, reasoned in **SPEC-016**.

**A partner's `accountNumbers` are checked against the chart (F-CORE-032).** A partner could be
linked to account 9999 in books whose chart stops at 3110: the operation succeeded, the link was
stored, and nothing ever reported it. Now `E_ACCOUNT_UNKNOWN` on `createPartner` and
`updatePartner` alike. Whole-list semantics unchanged — an empty list still clears the link. This
takes a refusal out of the embedding that had to write it in its own route with the chart already
in hand (its F-17), the same way `name` and `kind` moved here.

New fixtures `tax/tax-profile-input-validation` and `core/partner-account-link-validated`, red
before the change in both languages.


### `postVoucher` keeps the dimensions of its net lines (F-CORE-006)

The tax expansion rebuilt every input line as account/money/code, so anything else on it —
`dimensions` above all — was gone before the line reached the ledger. The posting succeeded, the
figures were right, the entry reached the journal with `dimensions: []`, and the cost centre had
disappeared with no error and no warning.

The case it broke is the ordinary one: **an operating expense with input tax is exactly how a cost
lands on a cost centre.** Only an untaxed posting — rent, wages, a bank charge — kept its
attribution, so cost accounting worked on the minority of postings. Reported by an embedding
application as its F-23.

- A net line's `dimensions` are carried onto the resulting posting line. The **derived tax line and
  the gross contra-account get none** — input tax belongs to the tax account and a payable to the
  creditor, not to a department.
- Passthrough, not interpretation: the ledger validates the values as it always has, so an
  undeclared cost centre is still `E_DIMENSION_INVALID` — now that the line arrives whole.
- Fixture `tax/voucher-net-line-dimensions` in both languages, covering all three: dimensions kept,
  absent dimensions not invented, unknown value refused.


### Tenant configuration is persisted (SPEC-015) — **breaking for direct factory callers**

Five operations changed configuration that no store kept: `setTaxProfile`,
`defineDimensionType`, `defineDimensionValue`, `setAllocationScheme` and `importMapping` returned
success, wrote a durable audit record, and lost the change with the process. Our own CLI shipped
with four of the five silently ineffective — it carried a hand-rolled write-back for
`importMapping` alone.

- **New table `summae_tenants`**, in both languages: the tenant's identity (id, name, base
  currency, pack provenance) plus its configuration. Added by the idempotent installer, so an
  existing workspace gains it without being recreated.
- **The stored record wins; what a caller passes is a seed** — written on the first open of a
  tenant with no row, ignored afterwards. An embedding no longer has to pass its cost centres in
  *and* declare them through `defineDimensionType`, which used to answer `E_DIMENSION_INVALID` for
  a code it was declaring for the first time.
- **`listTenants`** (Node: `@superheld/summae-knex`; PHP:
  `DatabaseTenantRecordRepository::listTenants`) answers which tenants a store holds, so an
  unknown `tenantId` is distinguishable from a new one. Not a projection — a projection is computed
  *on* a tenant, and this question has none to run on.
- **Breaking:** `DatabaseTenantFactory.build` takes `(db, clock, ids, options)` in Node; `name` and
  `baseCurrency` moved into `options` and are optional. In PHP they became optional leading
  parameters, so existing calls keep working.
- A stored allocation scheme is replayed **on first use**, not while the tenant is built: it may
  name production-cost treatments only the pack answers, and the pack arrives after construction.
- New guard `testing/scenarios/regression/tenant-configuration.json` — one CLI invocation per step,
  which is the only way this class of defect is visible at all. No fixture could ever have caught
  it: they build one tenant in one process, where an in-memory registry and a stored one are
  indistinguishable.
- Handbook: a new section states what summae stores and what the embedding stores.


## 0.11.0 — 2026-08-24

**The release an embedding application wrote.** Every item below started as a finding in the
`FINDINGS.md` of an app that builds screens on summae — fifteen of them, worked through in one
pass. That is the return on dogfooding, and it is also a verdict on our own tests: the worst of
the fifteen (**F-15**, below) left a credit balance standing on an asset account while every
invariant held, twelve asset fixtures stayed green, and nobody here had run a yearly depreciation
before a mid-year disposal.

Four more defects came out of the work that nobody had reported at all. summae's own audit-trail
test had been passing `usefulLifeYears` and `role: 'customer'` for months — neither key exists;
`systemDescription` under-reported what the audit trail records; the partner stream could not
validate against its own schema; and the cross-test compared against stale artifacts. Each of them
was invisible for the same reason: a contract surface without a guard of its own. Most of what this
release adds is that guard.

### ⚠ What breaks

- **The data format is 0.7.** The partner record gained `status` (`active`/`inactive`), so the
  schema moved and the version with it — `journalExport.manifest.formatVersion` and
  `systemDescription.formatVersion` now read `"0.7"`. An application that pins the format version
  has to follow, deliberately and visibly: that is what the field is for. Two long-standing schema
  defects in the same record are fixed on the way (see below), and older stored partners rehydrate
  as `active`, which is what they were.

- **`createPartner` requires a name.** It defaulted to `""`, so a request that forgot the name
  created a partner indistinguishable from the next one and impossible to pick out of a list. An
  empty or whitespace-only name is now `E_INPUT_INVALID`, and `kind` must be one of
  `customer`/`supplier`/`both` instead of any string. A caller that relied on either has to change;
  everything that already sent proper master data is unaffected.

### Changed

- **The DE pack can be extended without a statement losing the accounts** (`de@2026.4`). The trap
  was the finding, not the missing accounts: `de-guv` mapped position 6 by the **range** 6000–6099
  while `de-euer` position A5 listed explicit `numbers: ["6000","6700"]`, so an account added at
  6035 flowed into the income statement and vanished from the EÜR — same chart, same posting, two
  statements disagreeing, and nothing saying so. `de-euer` now maps by range like `de-guv`, carved
  around the three numbers the law treats individually (entertainment deductible / non-deductible,
  carrying amount on disposal). Seven operating-expense accounts follow (6030–6090: rooms, energy,
  telephone, vehicles, tools, insurance, bank charges), which is what an embedding app asked for and
  what is only safe *after* the mappings agree. Fixture `de-aufwandskonten-erweiterbar` pins the
  property rather than the account list. Superseded module files stay in `de-pack/versions/`, so
  `de@2026.3` keeps resolving to exactly what it always did.

- **The `de-pack` README stops overpromising SKR03/04.** "Remain loadable via
  `importChartOfAccounts`" was true in the narrow sense — the accounts get created — and false in
  the sense a reader takes: all three mappings reference *this* chart's numbers, so an SKR03 tenant
  gets a balance sheet, an income statement and an EÜR that find almost nothing. The README now says
  what the limitation is, and the extendable bands are documented alongside it.

- **The cross-test no longer compares against stale artifacts** (IMPL-028). `cross-export` wrote
  into `.cross-dbs/` without clearing it, so a fixture that stopped being exported left its database
  and its oracle behind and the read side kept comparing against them. It surfaced when the format
  moved to 0.7: three retired fixtures' old oracles still said 0.6 and failed a run that no longer
  happens. The export starts from an empty directory now.

- **Three fixtures superseded, none edited.** `de-jahresgang` and `de-wertpapierdepot` pinned
  `accountCount: 41` in passing — the same weld `de-pack-resolves` was retired for, and the reason
  the chart could not grow. `de-euer-mapping-gap` is the rarer case: the mechanism it pins (an
  account the mapping does not know is *reported*, not filed silently) still holds, but its example
  account 6050 became a mapped account when the pack grew. Its successor pins the same mechanism on
  a number that lies outside every DE mapping by design. Reasons in
  `testing/testsuite/superseded.json`.

### Added

- **Costing runs are persisted** (F-KLR-001/004). `CostingService` kept its runs in a private `Map`,
  so a run created in one process was gone in the next — and an application that builds a tenant per
  request could release a run and never read it again, while `costAllocationSheet` needs the runId.
  The requirements had said otherwise all along: runs are versioned per period, and the BAB and the
  rates are a projection *of a released run*. A run no later process can read satisfies neither.
  There is now a `CostingRunRepository` port with an in-memory and a database implementation in both
  languages, a `summae_costing_runs` table, and the per-period version comes from the store — it used
  to restart at 1 after every restart, so the second run of a period claimed to be its first.

- **The schema install is idempotent** (SPEC-014, decided). Both adapters created their tables
  exactly once at workspace initialisation and nothing upgraded an existing database — the first
  change that added a table would have meant recreating every workspace. `create` is now "ensure",
  guarded per table, and the costing table reached existing workspaces without one. The limit is
  stated rather than hidden: it covers **additive** changes and nothing else; a column that changes
  its type still needs a real migration, which neither language has.

- **A partner can be marked as no longer in use** (`deactivatePartner` / `reactivatePartner`,
  F-CORE-034). There is no `deletePartner` and there should not be — the books keep what they
  referenced — but a partner nobody trades with any more had nowhere to be recorded, so every
  application invented its own inactive-list beside the ledger. It is a **state, not a control**:
  an inactive partner refuses nothing, its open items still settle and a posting that names it is
  not rejected. Whether a picker still offers it is the application's workflow, which is also why
  the word is not "lock" — `lockAccount` does refuse postings, and the difference is deliberate.
  Both directions are audited with the status diff.

- **Two schema defects in the partner record, both latent, both fixed** (IMPL-027). The format
  declared `accountIds` (uuids) while the engine writes `accountNumbers` (strings), and
  `journalExport` wrote partners **without** stripping nulls, unlike accounts and vouchers — so a
  partner with no VAT id exported a `null` where the schema demands a string. Either one would have
  made a GoBD Z3 export fail its own schema; neither ever did, because no schema test had exported
  a partner. One does now, in both languages, and it exports the leanest partner there is.

- **`journal` — a journal read that is both cheap and lossless** (F-CORE-031). The plainest view a
  bookkeeping application has had two bad ways to be filled: `journalExport` is lossless and builds
  five streams with a SHA-256 each, with no date window and no paging — an archive format paid for
  on every page load; `datevExport` has the window and the weight but is DATEV-shaped and therefore
  **lossy for split entries**, so an expense with its input tax collapses into one row and the tax
  line disappears. The new projection takes `fiscalYear` with an optional `fromDate`/`toDate` window
  and `offset`/`limit`, and returns every line of every entry with account number *and* name.
  Paging counts **entries**, not lines — a page boundary inside a split entry would reproduce the
  very defect it exists to avoid — and `count` names the total in the window before paging, so a
  page header no longer costs an export.

- **`vatReturn.gapWarnings` — the silent tax gap says something now** (F-TAX-013). The return is
  built from tax-*coded* postings, so a hand-written `expense / input tax / bank` entry balances,
  satisfies every invariant, shows correct figures on the accounts and in the trial balance, and
  contributes nothing to the filing. The books looked right everywhere except the one place that
  decides what is filed — an embedding application's seed script fell into it on the first attempt.
  Every line in the filing window that touches a `tax_in`/`tax_out` account without a tax code is
  now listed with its posting, account, side and amount. Reported, never blocked: a correction
  posting legitimately touches those accounts, and refusing it would stop the repair along with the
  mistake.

- **`unlockAccount`** (F-CORE-033) — `lockAccount` had no counterpart, so a mis-clicked lock could
  only be repaired by abandoning the account and opening a second one under a new number, leaving
  the old one in the chart forever and moving nothing that was posted on it. The question that
  decided this was whether the irreversibility was *law*: it is not. What the German rules protect
  against unrecognisable change are **postings**; for master data they ask that the change be
  *logged* — which the audit trail does, in both directions, and no other jurisdiction answers it
  differently either, so nothing about it belongs in a pack. The lock keeps its teeth while it
  lasts, and unlocking changes nothing about the past. Both directions are audited (`locked` /
  `unlocked` with the status diff).

  Found on the way, and fixed with it: `systemDescription` under-reported what the audit trail
  records — five asset actions and both dimension object types were missing from
  `auditTrail.events`, so the description a Verfahrensdokumentation quotes claimed less than the
  software does. And the audit-completeness guard kept its own hand-written list of mutating
  operations, which had fallen behind by the same seven names as the published surface; it now
  reads `API_OPERATIONS` and covers all 32.

- **Partner master data can be corrected, not only entered** (F-CORE-032). Three gaps that only add
  up once a screen maintains partners: `accountNumbers` and `address` were create-only, so a wrong
  account link was permanent — the partner had to be abandoned and recreated under a new id while
  every open item stayed on the old one; `paymentTermsDays` could be set and never cleared, because
  it was read with a number check while `vatId` had always accepted `null` to clear — two fields,
  two behaviours, nothing saying so. `updatePartner` now takes `accountNumbers` and `address`
  (replacing wholesale, not merging) and `paymentTermsDays: null` clears the term. Still no
  `deletePartner`, deliberately: books keep what they referenced.

- **Operations declare their inputs, and an undeclared one is refused.** `PROJECTION_PARAMETERS`
  had declared every projection parameter since 0.7 while `execute()` read what it recognised out
  of an operation's input and ignored the rest. The asymmetry was the wrong way round: a typo in a
  read failed loudly, a typo in a **write** was silence plus a default — and the write is the one
  that ends up in the books. `testing/testsuite/schema/api-parameters.json` now carries an
  `operations` block next to `projections`, both languages hold it as a constant, a drift test per
  language asserts the two are equal, and `TenantOperations::execute` validates before routing. An
  undeclared input is `E_INPUT_INVALID`; a declared one of the wrong type is rejected rather than
  coerced; absent keeps its documented default and `null` counts as absent.

  Three defects had already come out of that silence, and the contract catches all three shapes:
  `usefulLifeYears` instead of `usefulLifeMonths` (accepted, ignored, the pack's lookup stayed in
  charge), `"30"` instead of `30` (not rejected but *dropped*, the default stood), and
  `proceeds: 2000` instead of Money (read with an is-object check, so a sale booked as a
  scrapping). Two of them were live **in summae's own audit-trail test**, which had been passing
  `usefulLifeYears: 5` and `role: 'customer'` for months; the new contract turned it red on the
  first run.

  Requiredness is deliberately not enforced here: an operation missing its subject already answers
  with `E_VOUCHER_UNKNOWN` / `E_ASSET_UNKNOWN` / `E_ENTRY_NO_VOUCHER`, which says more than a
  central `E_INPUT_INVALID` would.

  Two things the declaration itself uncovered: `reverse` accepts a `voucherId` that the manual
  never mentioned (documented now), and `setTaxProfile` accepts a `reason` that nothing records —
  declared as accepted-without-effect rather than quietly dropped, the way
  `importChartOfAccounts.format` already is.

- **Three reads the write side already owned.** An embedding application kept arriving at the same
  wall: it could change something and could not show it. Each time the only honest test left was to
  trigger a refusal and read the error code.
  - **`accounts`** (F-CORE-028) — the chart of accounts as a screen can afford to read it: number,
    name, type, `subtype`, `status`, ordered by number, no balances and no hashes. `subtype` is what
    identifies an account's role (bank, cash, receivable, payable) and lived only in
    `journalExport`, behind five streams with a SHA-256 each; `datevExport({kind:'accounts'})` is
    cheap but DATEV-shaped and stops at number, name and type. Applications were reading the
    **pack** instead — the chart the tenant started from, which one `createAccount` makes wrong.
    `status` is the read side of `lockAccount`, which had none.
  - **`fiscalYears`** (F-CORE-029) — years and their periods with `start`, `end` and `status`, the
    read side of `closePeriod` / `reopenPeriod` / `closeFiscalYear`. `auditLog` recorded every
    close, but a trail is not a state: replaying it makes an application rebuild library state from
    a log, and it is wrong the moment a period is closed elsewhere. The dates are what make a period
    *list* possible — a fiscal year running July to June has no twelve calendar months to invent.
  - **`openItems.partnerName`** (F-CORE-030) — the list could name the invoice and not the customer,
    and resolving the id meant a second projection inside one view. It is the name the partner has
    *now*, read from the master record: a renamed customer must not be dunned under its old name.

- **Cost allocation can solve mutual services (`method: "simultaneous"`).** The step ladder
  allocates in one pass and therefore cannot describe cost centres that serve each other — the power
  plant heats the workshop, the workshop maintains the power plant. Ordering the two is not a
  modelling choice but a wrong answer, which is why the step ladder refuses a cycle outright. The
  simultaneous-equation method solves all centres at once instead (x = p + Aᵀx), so a cycle is the
  ordinary case; only a *closed* one, where cost never reaches a centre that keeps it, is refused
  (`E_COSTING_UNSOLVABLE`). This closes the part of F-KLR-003 that was never built.

  Two details it needed and did not get for free. The elimination runs on exact fractions
  (`Rational`, new in the substrate), not on decimals: a solved share is routinely a fraction with
  no decimal form, and a solver that rounds mid-computation gives an answer that depends on where it
  rounded — something two implementations cannot agree on by construction. And turning the solution
  back into money is one largest-remainder step over the whole vector rather than one rounding per
  centre, so the sheet still says that allocation distributes and never creates.

  The direct method (*Anbauverfahren*) needs no mechanism of its own: it is the step ladder with a
  scheme that leaves the auxiliary-to-auxiliary edges out.

- **The cost allocation sheet says which method produced it.** Two procedures answer the same
  question differently; a sheet that does not name one cannot be checked against anything.

- **`overheadRates` — the calculation rates of a costing run.** F-KLR-004 asks for the allocation
  sheet *and* the calculation rates; only the sheet existed. Where the sheet says what a cost centre
  ended up carrying, a rate says how that attaches to a product. The numerator is the centre after
  allocation, the denominator is declared per rate as direct-cost `accounts`, other `costCenters`, or
  both — one primitive that covers the classic set without a special case, since cost of production
  is simply "the direct-cost accounts plus the two production centres". Direct costs are read per
  account rather than through the `costCenter` dimension, because that is what they are: costs of the
  product, not of a department.

  Rates are frozen into the run, so changing the scheme afterwards cannot change what a released run
  says. A rate whose base came out zero is `null` and the centre is named in `warnings` — undefined
  is not `0.0000`, and a zero returned there would be applied to products as though it meant
  something.

- **Declining-balance depreciation can now tell asset classes apart.** A pack may have two
  declining-balance regimes in force at once — Germany runs one for movables and another for new
  residential buildings over overlapping windows — and the core took whichever entry came first
  in the file. A building therefore inherited the movables entry, and the damage is not what the
  headline rates suggest: at a 400-month life the movables cap of 30 % never binds, so the rate
  came out at 3 × 2.9412 % = 8.8235 % and the first year booked 35,294.00 where 20,000.00 was
  due. No error, no crash, 76 % too much depreciation.

  A `decliningBalance` entry may now name the `assetClasses` it covers, and **a class-specific
  entry wins over a general one regardless of file order** — order-independence being the point,
  since a rule that changed meaning when someone appended a line above it would be a trap. An
  entry without the field still covers every class, so every pack written before this keeps
  computing exactly what it did.

- **The `de` pack carries § 7 Abs. 5a EStG**: 5 % of the residual value for new residential
  buildings acquired between 1 October 2023 and 30 September 2029. The useful life comes with the
  acquisition rather than from the pack's table, deliberately: for a residential building the
  straight-line rate depends on the year of completion, and the table has no date dimension, so
  one tabled figure would be wrong for every older building.

- **`productionCost` — what inventory may be carried at.** The one cost-accounting figure with
  balance-sheet effect, and the first module kind that is purely a legal table: the core adds
  components up, the new `productionCost` pack module says which ones **must** be capitalised, which
  **may** be (the preparer's election), and which **must not**. The `de` and `us` packs agree on full
  absorption of production cost and disagree about general administration — so identical books value
  at 126,000.00 under one and 114,000.00 under the other, with no branch anywhere in the core.

  Every configured component comes back, including the excluded ones, with its treatment and whether
  it was counted: a valuation that shows only its own total cannot be checked against the rule it
  claims to follow. Three refusals replace silent answers — an undeclared component
  (`E_PACK_INCOHERENT`), electing a forbidden one (`E_INPUT_INVALID`), and asking for the figure
  without configuring it. What it deliberately does not do is divide by a quantity: per-unit cost
  needs produced quantities, and the core carries none.

- **The `de` pack can record an exempt export (`AUSFUHR`).** The `exempt` mechanism has existed since
  0.5.0 and the German pack had no code using it: a business selling outside the EU had the
  intra-community supply and nothing for Switzerland or the United States — a different exemption on a
  different line. It reports under Kz 43 rather than Kz 41 and, unlike `igL`, stays out of the EC
  sales list, where an entry would be a false statement rather than a cosmetic error.

  Recorded, not resolved: SPEC-013. The German chart has an account for exempt intra-community
  supplies and none for exempt exports, and the pack cannot simply gain one — `de-pack-resolves` pins
  the number of accounts the shipped chart has. The fixture shows the `createAccount` a user has to
  do today.

- **The `de` pack can record an intra-community acquisition (`IGE19`, `IGE7`).** It shipped `igL` for
  the selling side and nothing for the buying side — the more common case for most businesses — so a
  German company buying goods from another member state could not record the transaction at all.

  The engine never needed anything: an acquisition is structurally § 13b, tax and input tax arising
  together and cancelling, and `reverse_charge` has expressed that since 0.5.0. What held it up was a
  misreading recorded in the backlog — that the acquisition has no separate figure for the *tax* (Kz
  89 carries the base and ELSTER computes 19 % of it) while the model appeared to require one. It does
  not, and the pack already proved it: Kz 81 for ordinary sales is likewise a base-only figure used as
  `reportingKey`. Kz 89 for 19 %, Kz 93 for 7 %, input tax on Kz 61, and the return comes out
  payload-neutral, which is what an acquisition with full deduction is.

- **`reportAssetUsage` — depreciation by output (`units_of_production`).** An asset that wears by use
  rather than by time — a lorry, a press, a copier — may in some jurisdictions be written off along
  its actual output, and that changes what a plan can be: the number comes from goods movements and
  meter readings that are not in the books. Such an asset has no schedule and `runDepreciation` passes
  it by; the caller reports the meter instead.

  The arithmetic is cumulative, which is the part that matters. Each report splits the cost between
  what the asset has now given and what it has not, and books the difference against what is already
  written off — so the report that reaches the total output lands on the cost exactly, where
  period-by-period rounding would drift. Outliving the estimate is not an error: the booking is capped
  at the book value and says `capped`. Once written off, further output is refused rather than booked
  as a silent `0.00`.

- **`bookSpecialDepreciation` — an additional allowance next to the plan.** Some jurisdictions let a
  business deduct an extra share of an asset's cost within its first few years, freely distributed
  over them (Germany: § 7g Abs. 5 EStG, 20 % until 2023 and 40 % from 2024, over five years — now in
  the `de` pack). It is not a depreciation method, which is why it could not be expressed before: the
  ordinary plan runs on unchanged on the original basis while the window is open. It is a budget, and
  the split is the taxpayer's, so it is an operation rather than a schedule.

  The part that had to come with it is the re-basing. When the window closes, part of the cost has
  left the plan and the plan would keep asking for its original yearly amount — removing that step
  turns the fixture's asset account to −12,000.00. The remaining book value is spread over the plan
  months still open, using the same code a write-down uses; two spreadings that drifted apart would
  be two answers to one question.

  What the core does not do is check entitlement. A profit limit and a share of business use are
  facts about the business, not about the books; it enforces the budget and the window, which is what
  it can actually know.

- **`writeDownAsset` — unplanned write-downs (impairment).** The planned schedule answers wear and
  tear and has nothing to say about a machine damaged in March. Where the loss is expected to last,
  writing the asset down is an obligation, not an option, and the only ways to express it were
  disposing of an asset that still exists or posting by hand past the asset register — after which
  the register and the ledger disagree about what the asset is worth.

  The part that is easy to leave out is what happens next: **the remaining plan is rewritten**, so
  what is left is spread over the plan months still open. Leaving the plan alone depreciates past
  zero (removing that re-spread turns the fixture's asset account to −1,800.00); stopping it finishes
  the asset early. A `reason` is required — an unplanned write-down that does not say why is not
  auditable.

- **The constraint policy kind has a pack socket (`constraint` module).** summae has always described
  itself as substrate plus three policy kinds — constraint, projection, expansion — and only two of
  them could be plugged from a pack. A jurisdiction could contribute rules and views but never a
  *prohibition*, so any rule that is a constraint had to go into the core, against the whole split.

  The mechanism existed: `DimensionRegistry` enforces mandatory dimensions per account range, and it
  was reachable only by constructing a tenant in memory — a tenant built from a pack got a registry
  with nothing in it. A `constraint` module now carries `dimensionRules`, and several such modules add
  up rather than replace, so module order in a manifest stays meaningless.

  One predicate is not a general socket, and the GoBD census says so: the shape is settled, the
  vocabulary is not. A pack still cannot express a rule about a settlement or a deadline.

- **`defineDimensionType` / `defineDimensionValue`.** Dimension master data was declarable only
  through the in-memory construction path, so **every tenant created from a pack started with an
  empty registry and rejected any posting carrying a cost centre** — cost accounting was unreachable
  on `de`, `us` and `default` alike, and nothing in the packs said so. Cost centres are the tenant's
  master data, not a jurisdiction's, so they are declared like accounts rather than shipped in a pack.

- **`contentDigest` on `resolvePack` and on a tenant's `pack`.** A SHA-256 over the canonical JSON of
  the whole resolution, byte-identical in both implementations. Two tenants carrying the same digest
  run on the same rules whatever their labels claim; the same version showing two digests means a
  published version changed underneath somebody. It is derived, so unlike a hand-written version
  number it cannot be forgotten — which is the whole reason it exists (see *Fixed* below).

### Fixed

- **Seven routed capabilities were not published, and nothing asked.** The dispatcher answered
  `writeDownAsset`, `bookSpecialDepreciation`, `reportAssetUsage`, `defineDimensionType`,
  `defineDimensionValue`, `overheadRates` and `productionCost` — all finished, documented and
  fixture-covered — while `systemDescription` named none of them. The contract test only ever asked
  one direction (every published name resolves to a handler), so a surface larger than its
  declaration passed a green suite in both languages. For an embedding application that validates
  its calls against the published list, an unpublished operation does not exist: the app that
  reported this had no außerplanmäßige Abschreibung, no Sonderabschreibung and no Leistungs-AfA on
  its fixed-asset screen, because the three operations were unreachable by contract.

  All seven are now published, and the contract test compares **both** directions in both
  languages — it reads the dispatcher's own source for the routed names, because a `switch`/`match`
  has no runtime shape to enumerate. The `system-description` fixture carries the larger surface, as
  it does whenever the API grows: a description that does not mention a capability the software has
  lies by omission.

- **The manual was missing four published names.** `cashJournal`, `unfinalizedEntries`,
  `systemDescription` and the `allocate` operation had no section in `docs/handbuch/README.md` —
  published, tested, and undiscoverable. All four are documented now, and a new guard in both
  languages fails the build when a published name has no heading in the manual. Coverage of the
  documentation, next to the walkthrough scenarios that already gate its correctness.

- **A yearly depreciation run before a mid-year disposal left the asset account below zero.**
  `runDepreciation({ fiscalYear })` books the whole year in one entry dated 31 December. A disposal
  on 30 September then read the carrying amount *as of the disposal date*, treated that entry as
  later than itself, and wrote off the full acquisition cost — on top of what the run had already
  written off. The books balanced, every invariant held, and the asset account carried a credit
  balance that nothing ever cleared. The disposal now reads the carrying amount from the whole
  ledger, like every other caller in the service: what leaves the account equals what stands on it
  (F-AST-004, IMPL-026). Found by an app embedding summae, not by our own suite — twelve asset
  fixtures, and none of them had ever run the two in this order. Fixture
  `disposal-after-yearly-depreciation`.

  The disposal year's depreciation is deliberately **not** re-apportioned to the disposal month: the
  year keeps its twelve months and the disposal takes the difference into its result. The income
  statement carries the same total either way, and whether the year of departure grants a full year,
  a half year or nine months is a jurisdiction's answer that belongs in a pack (same reasoning as
  IMPL-022).

- **A published pack version was not immutable.** `de@2026.2` named at least three different bundles:
  the manifest kept its version while `de-ust` moved 2026.2 → 2026.4, `de-afa` 2026.5 → 2026.7 and a
  whole module joined, and the old module files were overwritten rather than kept alongside. Whoever
  pinned that version got different books depending on the day they installed. `us@2026.2` had the
  same defect.

  The version could not move because three conformance fixtures pinned it — and pinned the account
  count with it, so the shipped charts could not grow either (SPEC-012 and SPEC-013, which turned out
  to be one defect). Those fixtures are **superseded**, not edited: the files stay byte-identical,
  `testing/testsuite/superseded.json` names the successor and the reason, and both runners skip them.
  Their successors pin the behaviour — the pack resolves, a tenant is built, the posting comes out
  right — and leave the product's numbers to the product. What they pinned about the *mechanism* moved
  to `xx-6-pack-version-pinning`, which brings its own pack and is frozen for good.

  Selecting a manifest is now one function in the core (`PackResolver::findManifest`), called by the
  runner and by `summae init` alike, and a request without a version resolves to the **highest**
  version rather than the first match — so old versions can live in the library beside new ones, and
  the answer does not depend on directory order. `de` and `us` are now `2026.3`.

  **Breaking for anyone pinning a version:** `resolvePack({ manifest: "de", version: "2026.2" })` now
  fails with `E_PACK_UNRESOLVED_REF`. That version was never reconstructed from today's modules — a
  frozen file claiming to be the old bundle would be a second lie on top of the first. Immutability
  starts here.

- **A database-backed asset never saw a change to its own master data.** `save()` wrote the state
  and never the payload, which was safe exactly as long as nothing in the payload could change. The
  depreciation schedule lives there, so the first operation that rewrites it — the write-down above —
  would have left a database tenant booking the old plan while the in-memory one booked the new: same
  input, two sets of books. Caught by `make fixtures-db`, which exists because of the audit-writer
  defect in 0.10.1 and has now paid for itself twice.

- **`setAllocationScheme` refused to admit it could not do what was asked.** It read `method`,
  echoed it back in its answer and then ignored it entirely, so asking for anything other than the
  step ladder returned step-ladder numbers labelled with the name of a different procedure. That is
  the worst shape a defect can take, because the reply asserts it did what was asked. An unrecognised
  method is now `E_INPUT_INVALID`, with the ones this core performs named in the message.

- **The v0.10.0 release notes now carry a warning.** That version's PHP `summae-laravel` package
  builds a database-backed tenant without an audit writer. Packagist has no per-version
  deprecation, so the warning sits where someone landing on that version actually reads it. The
  npm packages of 0.10.0 are byte-identical to 0.10.1 and are not affected.

## 0.10.1 — 2026-08-23

One fix, and it is the kind that only shows up where it matters: **with a real database, three
services wrote no audit records at all.**

### Fixed

- **`DatabaseTenantFactory` built the tax, asset and costing services without an audit writer.**
  All three take it as an *optional* argument, so leaving it off compiled, ran, and produced a
  tenant whose tax-profile changes, asset events and costing runs left no trace — while the
  in-memory tenant, which every unit test and every default fixture run uses, recorded all of
  them. The audit trail was thinner in exactly the setup you run in production, and nothing said
  so. `auditLog` returned 4 records where 6 were expected.

  This is GoBD-relevant: the trail is the centre of the immutability requirement, and "every
  state-changing operation leaves a trace" is a ✅ row in the conformance document. It held for
  the in-memory core and not for the adapter.

- **`taxRoundingGranularity` could not be passed to the database factory at all.** A pack asking
  for per-line rounding got per-voucher rounding as soon as it ran against a database — the two
  setups would have computed different tax from the same input. The default is unchanged, so
  nothing moves for a caller who does not pass it; what changes is that passing it is now
  possible.

### Changed

- **`make check` now runs what CI runs.** It claimed to and did not: the conformance suite ran
  in-memory only, and without `--strict`. The database run existed solely in the CI workflow, so
  a defect living in an adapter's own wiring could not be seen locally — which is exactly how the
  bug above survived. `make fixtures-db` is available on its own; `make fixtures` stays the quick
  loop for development.

  The lesson generalises beyond this bug: a fake-backed test cannot check what an adapter does
  when it builds its own object graph.

## 0.10.0 — 2026-08-23

A legal-conformance review against case law and current tax rules, then everything it found.
Six defects, and every one of them the quiet kind again: no crash, no error, just wrong numbers
in a direction that flatters the result. Depreciation carries most of it, the shipped `de` pack
carries the rest — and the pack turned out to be the more embarrassing half, because the engine
was right and the product data was not.

Each fix was verified by removing it again: 15 mutations, 15 red tests. A fix nobody can break
on purpose is not protected.

### ⚠ What breaks

- **A pack with a pool range must now declare `poolProRataInFirstYear`** next to `poolYears` and
  `poolReducedOnDisposal`, or you get `E_PACK_INCOHERENT`. The shipped `de` pack says `false`.
  Required rather than defaulted, for the third time in the same file and for the same reason:
  whether a pool's first year is shortened by the acquisition month is one jurisdiction's answer,
  not a property of pooling.
- **Pooled low-value assets acquired mid-year depreciate differently.** They used to be spread
  pro rata from the acquisition month; they are now dissolved in equal fiscal-year fractions.
  An asset bought in November moves from 2/60 of its cost in the first year to a full fifth, and
  the pool no longer runs into a sixth fiscal year. The old numbers were wrong, but they were
  your numbers — re-check any year in which you pooled an asset outside January.
- **All depreciation changes where the fiscal year is not the calendar year.** See *Fixed*
  below; if your fiscal year runs January to December, nothing here moves.
- **The DATEV batch marks reversals.** Rows gain `generalReversal`, and a reversal is no longer
  byte-identical to the posting it cancels. If you import our batches, re-import any period
  containing a reversal — the old file doubled the turnover instead of clearing it.
- **`reverse` now uses a `voucherId` you pass it.** It used to discard it and inherit the
  reversed entry's voucher. Passing none still inherits, so only callers who were already
  sending one are affected — and they were sending it because they wanted it used.
- **The `de` cash-basis mapping gained positions.** Small-business revenue, non-deductible
  expenses and the carrying amount on disposal now have their own lines (E5, A7, A8) instead of
  appearing under raw account names. Totals are unchanged; the grouping is not.

### Fixed

- **A pooled asset was dissolved pro rata instead of by fiscal year.** The core laid out
  `poolYears × 12` plan months starting in the month of acquisition, which is right for ordinary
  linear depreciation and wrong for a pool: where a jurisdiction dissolves it in equal
  fiscal-year fractions, the first year is not shortened and the term ends after `poolYears`
  years. Acquired 15 November, an asset wrote off **30.00 instead of 180.00** in its first year
  and carried the remainder into a sixth year that does not exist. Directional and silent: too
  little expense, too much profit, for the whole term. Every existing pool fixture acquires on
  1 January, where both models agree — `gwg-pool-period` even says so in its own description,
  having put the date there deliberately to isolate a different question. Fixture
  `gwg-pool-fiscal-year-fraction`.
- **Depreciation followed the calendar year, not the fiscal year.** The yearly run grouped plan
  months by calendar year and then matched that against the requested fiscal year. With a fiscal
  year 07/2026–06/2027 and an asset acquired in September 2026, the 2027 run booked the eight
  months of calendar 2027 — two of which belong to the *next* fiscal year — and the four months
  September to December 2026 **were booked by no run at all**, because no fiscal year is labelled
  2026. The asset kept a carrying amount permanently and profit was overstated for as long as it
  did. `deviating-fiscal-year` existed but only posts; it never ran depreciation. Fixture
  `depreciation-deviating-fiscal-year`.
- **A reversal was invisible as a reversal in the sheets people read.** `cashJournal` and
  `accountSheet` showed it as an ordinary opposite movement, so a reader saw +100.00 and −100.00
  and could not tell whether a mistake was corrected or a genuine receipt removed. That
  distinction alone decides whether books are formally sound, with no proof of manipulation
  required (BFH 29.07.2025, X R 23/21 and X R 24/21). Worse than it sounds, because this core
  reverses by *general reversal*: the cash book showed a negative amount on the debit side with
  nothing explaining it. Both views now carry `reversesEntry` / `reversedByEntry` as journal
  numbers. Fixture `reversal-visible-in-sheets`.
- **A reversal in the DATEV batch was a second copy of the original.** The row took its amount
  through `abs()` — correct, the batch carries "Umsatz ohne Soll/Haben-Kz" — and read the
  indicator from the unchanged lead line. Against general reversal the two cancelled out, so an
  import **doubled the turnover instead of clearing it**. Fixture `datev-general-reversal`.
- **`reverse` discarded a `voucherId` given to it**, silently: no error, no hint, and a posting
  pointing at the wrong document. Inheriting remains the default. Fixture `reverse-own-voucher`.
- **Three gaps in the shipped packs, none of them visible to any test.** `de-euer` assigned no
  position to four of its own accounts — including **4040, small-business revenue**, which is the
  most likely account a cash-basis filer uses, so the combination the pack exists for was the one
  it got wrong. `us-schedule-c` left one. And **not one `de-ust` tax code carried a `datevBu`**,
  so every exported batch line lost its tax entirely. Three fixtures existed around the first
  one and none could see it: `de-kleinunternehmer` posts to 4040 but checks only the trial
  balance, `de-euer` checks the statement but never touches 4040.
- **The cash-basis statement reported its gaps silently.** An account with no position falls back
  to its own name, which keeps the money visible — but this is the statement that gets copied onto
  an official form, and the income statement had warned about its gaps for ages while this one did
  not. The statement *without* diagnostics was the one that goes to the tax office. It now returns
  `gapWarnings`; nothing moves and totals are unchanged. Fixture `de-euer-mapping-gap`.
- **`openItems` published neither the partner nor the due date.** `partnerId` was accepted as a
  *filter* and dropped from the result, so a list could be narrowed to one debtor and then could
  not say which; the due date sits on the voucher, which the projection already loads to read the
  voucher number off it. Without it no maturity schedule can be built — and remaining terms are a
  disclosure obligation, not a convenience. Fixture `open-items-partner-and-due`.

### Added

- **Declining-balance depreciation, with the switch to straight line.** One calculation serves
  several rules, so the mechanism is in the core once and the numbers are pack data: factor, cap,
  and above all the validity window, which is the shortest-lived number a pack holds. Each year
  takes a percentage of what is left; the switch is taken automatically at the first year where
  straight line over the remaining life yields more, and the final year takes the remainder so the
  schedule sums to the cost exactly. `de` ships factor 3 capped at 30 %, for acquisitions from
  01.07.2025 to 31.12.2027. Asking for the method outside every declared window is
  `E_PACK_INCOHERENT` rather than a rate the library made up.
- **`acquireAsset` takes `usefulLifeMonths`.** A table of class averages cannot express a life
  proven for an individual asset, however complete it is — and without this an asset class the
  pack does not know was simply unusable. Refused, not ignored, on the routes that have no
  schedule of their own.
- **`vatReturn` takes `month`.** The projection served quarterly filers and not monthly ones,
  and monthly filing is not an edge case: it is mandatory above a turnover threshold that any
  mid-sized business passes. The workaround an app would have had to invent — two cumulative
  calls and subtract — is exactly the arithmetic it must not do, because that difference is not
  the period's figure once cash-basis taxation or a reversal is involved. Either `quarter` or
  `month`, never both; neither still means the whole year.
- **A completeness guard for shipped packs** (`PackCompletenessTest` in both languages). Every
  revenue and expense account must find a position in every statement that presents profit and
  loss — not every mapping, since a balance sheet legitimately touches none, a distinction the
  format already made through `mapping.kind`. And once a pack declares any `datevBu` it must
  declare them all: DATEV is a German format, so no pack is obliged to support it, but half an
  answer is not an answer. This is the guard the three pack gaps above needed; the schema check
  proved the packs parse, never that they were complete.
- **The `de` pack carries the official useful-life table** — ten classes instead of one, so a
  car, a lorry or office furniture can be capitalised at all.

### Changed

- `de-afa` 2026.5, `de-euer` 2026.3, `de-ust` 2026.2, `us-schedule-c` 2026.2.
- `docs/gobd-conformance.md` gains a row for reversal visibility, a minus row for the VAT
  correction on a discount (the app's, collected as A-13 in the app repo), and one **correction**:
  "costing runs are traceable" was ✅ and is now ⚠. The audit records are persisted, the runs
  themselves are not — there is no costing repository among the ports, so after a restart a
  durable record points at nothing. No books are wrong, but a green row that overstates is worse
  than an honest amber one.

### Known limits, stated rather than hidden

- **Intra-community acquisition has no tax code in the `de` pack.** The mechanism exists —
  an acquisition is structurally § 13b and `reverse_charge` expresses it — but unlike § 13b it has
  no separate reporting key for the tax amount, and that could not be settled with confidence
  here. A wrongly configured tax code produces silently wrong returns, which is worse than a
  missing one. Same reasoning for the reverse-charge and intra-community DATEV keys, which map
  onto several keys depending on the transaction and were left unset.
- **Costing runs still live in memory** (see above).
- **`due` on an open item comes from the voucher**, so all items from one voucher share it. An
  instalment plan with a date per part has nowhere to record that yet.
- **Depreciation falls back to the calendar year** for plan months beyond every fiscal year that
  has been set up — not a second opinion about the boundary, but so the weighting stays complete
  and the asset is not written off too fast. Set up the fiscal years an asset runs through.

## 0.9.2 — 2026-08-17

Release infrastructure only — no change to any package's behaviour, and nothing to re-check in
your books. It is tagged rather than left on the branch because the mechanism it adds can only be
proven by a real tag push.

### Added

- **The GitHub release writes itself from the CHANGELOG.** A `v*` tag now runs
  [`release-notes.yml`](.github/workflows/release-notes.yml), which extracts the matching
  `## X.Y.Z — <date>` section via `bin/changelog-section.sh` and publishes it as the release body.
  A missing section fails the workflow instead of publishing an empty release, and notes that
  already have content are never overwritten — improving them by hand afterwards stays safe.
  This exists because the step was reliably forgotten: **v0.3.0 through v0.8.1 shipped to npm and
  Packagist with no notes on GitHub at all**, for months, with nothing pointing it out. The notes
  now come from the file that has to be written anyway.

### Fixed

- **The "Latest" badge no longer follows publication order.** Backfilling the missing notes walked
  the tags oldest-to-newest, and `gh release create` marks whatever it published last as latest —
  so the front page announced 0.8.1 while 0.9.1 was already out. The workflow now compares the tag
  against the newest one in the repository and sets the flag explicitly; a manual run for an older
  tag can no longer take the badge off the current release.

## 0.9.1 — 2026-08-17

The dimension round trip in `packages/knex` had no test — the NF-023 hydration parser was
unwatched, and 0.9.0's CI said so after the tag had already shipped. Two tests now drive an asset
with and without dimensions through a real column and back; the knex coverage floors rose with
them (branches 56 → 60, lines 88 → 92). No behaviour change: the code was right, nothing proved it.

## 0.9.0 — 2026-08-17

Closing the gate gaps — the requirements that had no test. Six of them turned out to be defects
rather than missing tests, and all were the quiet kind: no crash, no error, just wrong numbers.
Fixed assets carry most of this release, because that is where the untested requirements sat.

### ⚠ Two things break

- **A pack with a pool range must now declare `poolReducedOnDisposal`** next to `poolYears`,
  or the resolver answers `E_PACK_INCOHERENT`. The shipped `de` pack says `false`; a pack of your
  own needs the line added. It is required rather than defaulted on purpose — see NF-025 below.
- **`disposeAsset` books different entries than it did.** It now writes off the carrying amount
  and books gain or loss, where before it booked only the proceeds. Balance sheet and income
  statement change for anyone who disposes of assets — the old numbers were wrong, but they were
  your numbers, so re-check any reports built on them.

### Fixed

- **A pooled asset kept its depreciation when it was disposed of (NF-019).** `runDepreciation`
  skipped every disposed asset. That is right for a single asset and wrong for a pooled one:
  F-AST-006 requires the pool to be written off on its fixed schedule *unaffected by disposals* —
  the jurisdiction behind the rule says the pool is not reduced when an item leaves. The error was
  directional and silent: **too little depreciation and too much profit, for every remaining year
  of the term.** Fixed in both languages; the disposal still books its proceeds. Fixture
  `pool-unaffected-by-disposal`, which also carries the counter-case (a single asset does stop).
- **`supplierTaxationMethod` could never be set (NF-020).** The field is declared in the data
  format (`enum ["accrual","cash"]`), documented against F-TAX-007, and carried by both `Voucher`
  classes — but nothing ever read it out of the input: PHP passed a literal `null`, Node left it
  out. It decides whether input tax is deductible on invoice or only on payment. It is now
  accepted on `createVoucher`/`postVoucher` and validated — an unknown value is `E_INPUT_INVALID`,
  because storing null silently reads as "supplier taxes on accrual", the answer that permits the
  earlier deduction.

- **An asset disposal now writes off the carrying amount (NF-021).** `dispose` booked only
  `bank → proceedsAccount`: the asset account was never relieved, so a disposed asset **stayed in
  the balance sheet at its carrying amount** and the proceeds counted as income in full instead of
  as a gain against book value — profit overstated by exactly the carrying amount. It now books the
  write-off plus the difference to the pack's `disposalProceedsAccount` (gain) or
  `disposalLossAccount` (loss) — two accounts the pack resolver had been *requiring* while nothing
  booked either. Pooled assets stay exempt (see NF-019 above). A fully depreciated asset scrapped
  for nothing books no entry rather than an empty one.

  ⚠ **Known limit (NF-022):** the write-off uses what has been *booked*. The yearly depreciation
  run books on 31 December, so disposing mid-year without running depreciation first writes off a
  stale carrying amount and overstates the loss by the pro-rata share. Run depreciation up to the
  disposal period first. Making `dispose` catch up on its own is a separate decision — it would
  make one operation write two economically different entries.

- **The pool-disposal rule left the core (NF-025).** Fixing NF-019 put § 6 Abs. 2a EStG straight
  into `runDepreciation` as `route !== 'pool'` — „a disposal does not reduce the pool" is not a
  property of pooling but **one jurisdiction's answer**, and the UK and Australia give the
  opposite one. It is now `poolReducedOnDisposal` in the depreciation module, conditionally
  required next to `poolMax` and refused rather than defaulted — the same treatment `poolYears`
  got for the pool period (F-004), one line further down in the same file. Two fixtures drive the
  identical sequence through both answers.
- **The disposal books the depreciation it owes first (NF-022).** Otherwise it wrote off a stale
  carrying amount, and the asset's last months of depreciation never happened at all —
  `runDepreciation` skips disposed assets. The expense landed as an inflated disposal loss instead
  of as depreciation: the income statement total was right, the split was not, and the fixed-asset
  schedule reported too little depreciation. Which months are due follows the schedule's existing
  convention, so no new rule enters the core. Still open by design: whether the month of departure
  counts as a whole month is a pack question.
- **A pooled asset no longer reports a carrying amount of zero (NF-024).** `bookValueAt`
  short-circuited for every route except `capitalize`. Correct for an immediately expensed asset,
  wrong for a pooled one — it sits on the pool account with a real book value, and the fixed-asset
  schedule (F-AST-005) understated the balance sheet it is supposed to explain.
- **An asset carries its dimensions, so depreciation can run at all (NF-023).** A tenant with a
  mandatory dimension on the depreciation account could not depreciate: `postMachineEntry` builds
  its own lines and had no dimension to give, so every run failed with `E_DIMENSION_INVALID`.
  `acquireAsset` now takes `dimensions`, the asset stores them, and acquisition, the depreciation
  run, the disposal catch-up and the disposal itself all book with them — both persistence
  adapters included, so a restart does not undo it. Exempting machine entries from the constraint
  would have been the easy fix and the wrong one: depreciation per cost centre is what cost
  accounting is for.
- **An unknown tax mechanism is refused instead of quietly booked as standard.** `mechanismFor`
  fell back to the standard mechanism for any unregistered name. Since the repertoire is closed —
  a pack picks one of the four and carries no code — an unlisted name is a typo or a pack built
  against a newer core, and both booked plain VAT without a word: `reverse-charge` instead of
  `reverse_charge` produced a normal tax line, on the normal account, in the normal VAT return
  box. It is now `E_PACK_INCOHERENT`, and because the resolver calls the same function, a composed
  pack fails at `resolvePack`/`init` rather than at the first posting.

### Added

- **Three fixtures for requirements that were built but unwatched.** `E_POLICY_INVALID` had no
  fixture although the resolver throws it in four places (`resolver-policy-invalid` covers all
  four); the trial balance's `openingBalance`/`debitTotal`/`creditTotal` columns had none although
  both languages emit them (`trial-balance-columns`, over two fiscal years — the only way the
  carry-forward is distinguishable from the period turnover); and F-TAX-007 got
  `supplier-taxation-method`. Plus `resolver-unknown-mechanism` for the hardening above and
  `pool-unaffected-by-disposal` for NF-019/NF-021. 105 fixtures now, cross-test 61/61 each way.

## 0.8.1 — 2026-08-16

Backlog cleanup — no behaviour change, no API change. It ships as a release of its own rather
than waiting, because one of the fixes is only effective once it is on a tag: `branch-alias`
went out wrong with 0.8.0, and the split repos Packagist reads are only updated by the tag
workflow. Nothing about the 0.8.0 *packages* was wrong — Composer takes the version from the
tag — but `dev-main` announced itself as `0.7.x-dev` while 0.8.0 was current.

### Added

- **The Laravel service provider has a test** (`ServiceProviderTest`, on `orchestra/testbench`).
  It was the last file in `packages/laravel` with no coverage, and the only one a Laravel user
  cannot avoid: auto-discovery, `artisan migrate`, `app(DatabaseTenantFactory::class)`. What it
  pins is the part that fails quietly rather than loudly — migrations that never register (a user
  migrates and gets no `summae_*` tables), a factory bound to the default connection while
  `summae.connection` names another, a config that stops being publishable. The package's
  coverage floor rose 95 → 98 with it (measured 99.11).

### Changed

- **The pack version is decoupled from 28 fixtures.** It was expected in 32 fixtures but is the
  actual subject in only four of them, so raising a pack version turned 17 unrelated fixtures red
  — ones about balance sheets, discounts, EÜR. Now only the fixtures that call `resolvePack`
  assert it; everywhere else the expectation is `"pack": { "id": "de" }`. Verified by raising the
  `de` version for real: one fixture red instead of seventeen, and that one is `de-pack-resolves`.
  Nothing about the checked behaviour changed — `expect` is a subset comparison.
- **`branch-alias` is part of releasing.** All three `composer.json` files still read
  `0.7.x-dev` after 0.8.0 shipped; it does not follow the tag and nothing catches it. Corrected
  to `0.8.x-dev`, and `RELEASING.md` now names the step.
- **The testsuite README stopped carrying frozen numbers.** Its status line claimed „58 fixtures,
  38 error codes" long after both had moved; it now points at the tools that know (`make
  fixtures`, `validate.py`) instead of a count that ages.

## 0.8.0 — 2026-08-16

A release about the seams between the pieces rather than about new capability. Nothing here
adds an operation or a report; what changes is that three contracts which had been maintained
by hand are now compared by a test, and that the largest class in the core stopped being one
class.

**Why this is a minor and not a patch:** five error codes that used to exit `1` now exit
49–53. A script that branches on the exit code will see different numbers for the same
failures — a correction, but a visible one. `ExitCodes::all()` / `allExitCodes()` are new;
nothing was removed or renamed.

Both languages stay byte-identical, and every gate (conformance `--strict` against both
subjects, cross-test, PHPStan max, typecheck/lint, coverage floors) is green.

### Fixed

- **Five error codes no longer exit `1` (NF-018).** `E_SETTLEMENT_EXCEEDS_ENTRY`,
  `E_PACK_UNRESOLVED_REF`, `E_PACK_INCOHERENT`, `E_POLICY_INVALID` and
  `E_AMOUNT_SCALE_MISMATCH` were in the error catalogue but not in the CLI's exit-code table, so
  they fell through to `1` — the code that means *unknown error*. A script branching on the exit
  could not tell a bad `summae init --pack …` or an over-claiming settlement from a summae crash;
  the JSON on stderr always named the code correctly. They are **appended** at 49–53, so no
  existing number moves. A new guard test in both languages (`ExitCodesTest`,
  `exit-codes.test.ts`) reads the catalogue and fails when a code in it has no exit code of its
  own — the comparison that was missing.
- **`E_NOT_IMPLEMENTED` reaches the error catalogue.** It was thrown, numbered (44) and
  documented in the handbook, but had no catalogue row, which made it invisible to every
  machine check. The catalogue's line is *everything a caller can rely on* — the reason the
  pure CLI code `E_WORKSPACE_INVALID` is in it — so the row was missing, not withheld. Both
  guards now compare catalogue and exit codes **as sets**, in both directions: 44 codes that
  cover each other exactly. `ExitCodes::all()` / `allExitCodes()` are new (additive) so the
  test can read the mapped list.

### Changed

- **The ledger orchestrator is split.** `Ledger` keeps the operations that write postings
  (`post`, `correct`, `finalize`, `reverse`) plus the line parsing they share, and is now a thin
  facade over `SettlementService`, `ChartAdminService` and `FiscalPeriodService`, with
  `AuditWriter` and `Lookups` carrying what all of them need. The public surface is unchanged —
  `TenantOperations`, the CLI and both persistence adapters see the same object as before.
  879 → 520 lines in Node, 1126 → 671 in PHP.
- **The handbook was brought level with what the code does**, and the status claims in the
  READMEs and CLAUDE files with it — dead job references, stale counts, and two release traps
  are gone. NF-018 was found during exactly that pass.
- **`make sync` refuses to leave a gate file behind.** Three files the gate tests read
  (`api-parameters.json`, `format.schema.json`, `fehlerkatalog.md`) come from the spec folder,
  not from the testsuite folder the mirror is named after. If that source ever fails to
  resolve, the sync used to drop them silently and five tests across both languages would stop
  checking; it now exits non-zero naming the files and where they come from.

### Decided

- **The tax-mechanism repertoire is closed.** New mechanisms are registered inside the core, in
  both languages, with a fixture; a pack selects one per tax code and never carries code. The
  reason is cross-language equivalence: a mechanism plugged in from outside would be different
  code in PHP than in Node, and the shared fixtures could not check it. What would reopen the
  question — the *base computation* becoming its own socket — is recorded in
  `implementations/<language>/packages/core/src/CLAUDE.md`.

## 0.7.0 — 2026-08-16

The release that closes the findings list. Every open item from 0.6.0 — F-004, NF-008,
NF-014, NF-017, NF-015 and the NF-005 remainder — is resolved, together with the twelve-item
backlog two adversarial review passes produced. **100 conformance fixtures green in both
languages** (87 at 0.6.0), byte-identical double run, PHPStan level max, and for the first
time a coverage floor on every package that ships.

Two of the fixes below stop the library from producing quietly wrong output rather than from
crashing, which is the failure shape this project cares about most: the persistence adapters
were handing out other tenants' rows, and a reversal left the invoice it cancelled standing in
the open-item list.

### Fixed — data safety

- **Both persistence adapters ignored `tenant_id` on every by-key path.** `byId`,
  `byOriginEntry` and `save` filtered by primary key alone, so a repository built for tenant A
  returned — and wrote over — tenant B's rows. Identical defect in PHP's `packages/laravel` and
  Node's `packages/knex`, identical fix. Nothing could have caught it before: the conformance
  runner builds one tenant per fixture and the cross test one per database, so an adapter that
  ignores `tenant_id` entirely passes both suites at 100 %. It surfaced the moment the adapters
  got tests of their own (see *Added*), with seven red tests per language on the first run.
- **A reversal left its open items standing** (NF-008). The trial balance showed the receivable
  at `0.00` while `openItems` still reported the same invoice as open — and settleable, so a
  payment could be booked against an invoice that no longer existed. `reverse` now clears them;
  the treatment follows established practice rather than invention, see *Changed*.

### Changed — breaking for callers who relied on lenient behaviour

Four operations that used to accept an instruction and produce an inconsistent result now
refuse it. In each case the ledger and the subledger had drifted apart silently.

- **`reverse` clears the open items of the reversed entry** and **refuses once one of them
  carries a settlement** (`E_ENTRY_HAS_SETTLED_ITEMS`). This is the line SAP draws with message
  F5308: a reversal clears the items it finds, unless one has already been cleared some other
  way. Cancelling a settled item would drop money that actually moved out of the open-item
  history while the ledger kept it; the correction goes through a credit note or refund
  instead. That also answers the NF-005 remainder — "settled, then reversed" can no longer
  occur, so the tax stays declared and the correction is its own cash-effective posting with
  its own date, which is what § 17 Abs. 1 UStG asks for.
- **`correct` refuses to change the *lines* of an entry that produced open items**
  (`E_ENTRY_HAS_OPEN_ITEMS`). The subledger used to keep naming an amount, an account and a due
  date from a posting that no longer existed. Correcting the *text* stays allowed; for amounts
  the GoBD-conform route is reversal and a new posting, which keeps both books together.
- **A settlement cannot claim more than the settling entry actually moves on that account**
  (`E_SETTLEMENT_EXCEEDS_ENTRY`). A partial payment of 500.00 could close an item of 1,190.00
  in full: the ledger then carried a receivable the open-item list no longer knew about, and
  under cash-basis taxation VAT was declared as received that never arrived. The bound is the
  account's *net* movement, so discounts and bad-debt cases stay valid.
- **A pack that opens a pool range without saying how long** is refused
  (`E_PACK_INCOHERENT`) rather than silently inheriting one jurisdiction's period — see *Added*.

### Changed — data format (additive)

- **`openItem.status` gains `cancelled`**, and settlements gain **`cause`** (`payment` |
  `cancellation`, absent means `payment`). `cancelled` and not `settled` on purpose: no money
  arrived. The marker is load-bearing rather than cosmetic — cash-basis VAT follows an item's
  settlements, so without it the reversal of a never-paid 1,190.00 invoice would have declared
  190.00 of VAT out of thin air. `vatReturn` skips cancellation settlements.
- **`$defs/openItem` now declares what the engine has always written** — `remaining`, `status`
  and the settlement `difference` were missing under `additionalProperties: false`. Latent,
  because nothing validated a stored open item against the schema.
- **`$defs/depreciationData`** is a real per-kind schema for `depreciation` modules, and it makes
  `poolYears` conditionally required wherever a `poolMax` is declared.

### Fixed — reports

- **An unmapped account no longer vanishes** (NF-014/NF-017). It used to disappear from
  `incomeStatement` while `balanceSheet` kept counting it, so the two reports disagreed about
  the same money and neither said so; on the balance sheet an unmapped balance account made the
  sheet stop balancing outright. Both now use the `_unassigned` catch-all plus `gapWarnings[]`,
  the treatment the error catalogue already prescribed and `importMapping` already applied.
- **`auditDataExport` starts income accounts at zero** for the fiscal year (R-2). They carried
  their lifetime balance as the opening figure, so a US audit-data export showed revenue
  brought forward into a year it did not belong to.
- **A one-cent invoice is bookable again** (R-11). Tax rounding to `0.00` produced a zero line,
  which the ledger rejects — a valid small invoice failed with a message about invalid amounts.
  Zero tax lines are dropped instead of posted.
- **`journalExport.format` and `costAllocationSheet.fiscalYear`/`period` have an effect.** They
  were declared, accepted and read by nobody.
- **The export manifest states the current format version** (0.6) instead of a hard-coded 0.4,
  guarded against drifting back by a test against the schema `$id`.
- **The pack resolver says which mapping, which position, which selector** when a reference
  goes nowhere, instead of naming only the module.

### Fixed — CLI

- `init` validates before it writes: `--pack` and `--rules` together are refused, the first
  fiscal year must be a plausible year, and a workspace whose creation fails is removed rather
  than left half-built where `init` refuses to run again (R-8/R-10).
- A workspace file with a missing or unusable field says so (`E_WORKSPACE_INVALID`). Every
  field used to fall back to a default and a missing `tenantId` was regenerated, so a damaged
  `summae.json` opened the same database under a different identity and reported empty books —
  indistinguishable from books never written (R-9).
- **An imported mapping outlives the process that imported it** (R-4). `importMapping` only
  touched the in-memory registry, so it answered `imported: true` and the next command behaved
  as though nothing had been imported.

### Added

- **The low-value-asset pool period is pack data** (F-004). `poolYears` sits on the
  depreciation module; `de-afa` declares 5, `us-macrs` `null`. A fixed five years used to be
  compiled into the core — one jurisdiction's rule in the law-free substrate, which every
  other jurisdiction with a pooled regime would have inherited without ever saying so.
- **The persistence adapters have their own test suites** (NF-015), in both languages: a
  round-trip written by one tenant instance and read back by a second one on the same
  connection, so every assertion has genuinely been through a column; the stored JSON checked
  against the aggregate's own serialization; tenant scoping with two tenants on one database;
  the hydrator's defensive branches, where a wrong default drops data instead of crashing.
  `packages/laravel` joins the coverage gate at a 95 % floor, `packages/knex` rises 84 → 88.
- **Four new error codes**, all appended: `E_ENTRY_HAS_OPEN_ITEMS`, `E_ENTRY_HAS_SETTLED_ITEMS`,
  `E_SETTLEMENT_EXCEEDS_ENTRY`, `E_WORKSPACE_INVALID`. No existing code shifted, so exit codes
  stay stable.
- **Thirteen conformance fixtures** (87 → 100), each pinning one of the defects above.
- **`de` and `us` packs move to `2026.2`.** Both had changed content several times while still
  claiming `2026.1` — and a tenant records the pack version it was built from, so an unmoved
  version means the books name a rule set that no longer exists. Modules version independently;
  only the six that actually changed moved.
- **Securities are their own balance-sheet item in the de pack**, per HGB § 266 Abs. 2 (A.III),
  with account 1250; the liquidity position no longer swallows two entire decades of account
  numbers.

### Dependencies

- **`brick/math` 0.13 → 0.18** — the money library was six minors behind, pinned there by
  `illuminate/database ^12`. `illuminate/*` now allows `^11|^12|^13`, which unblocked it.
  `RoundingMode` became an enum in that range, so every call site moved. Both ends of the
  declared range were tested: `--prefer-lowest` (brick 0.14.2 + Laravel 11) and `--latest`
  (0.18 + Laravel 13) produce 100 green fixtures with byte-identical output.
- `Currency` rejects a negative scale, which the stricter `BigDecimal::toScale` signature
  surfaced — it used to travel straight into the decimal library.
- Node: eslint, vitest, tsx, typescript-eslint, knex, `@types/node` current;
  `@types/better-sqlite3` was five majors behind; `better-sqlite3` 12 → 13, `commander` 12 → 15.
- Composer manifests: `branch-alias` still said `0.1.x-dev`, and the sibling constraints were a
  bare `*` that would have accepted any future major of our own core — now `self.version`.

### Findings

**None open.** Two things are deliberately parked rather than found:

- **TypeScript stays on 6.** `tsc`, `vitest` and `tsup` all pass on 7.0, but
  `typescript-eslint` refuses to load against the TS 7 API and lint is part of the green gate.
- **`SummaeServiceProvider` is the one uncovered file** in the Laravel adapter — framework glue
  that needs a booted application to exercise. The coverage floor is set with that hole
  included, so covering it later can only push the floor up.
- Every fixture that creates a tenant from a shipped pack asserts the pack *version*, which
  makes a pack content change a 27-file edit. Pinning it in the two `*-pack-resolves` fixtures
  and asserting only the id elsewhere would make it a two-file edit — a change to the oracle's
  shape, not a fix, so it waits for a decision.

## 0.6.0 — 2026-08-15

A correctness release, and the first one that **rejects input earlier versions accepted**.
Every fix below was found by building tests rather than by a bug report, and every one is
pinned by a fixture or a scenario that fails loudly if it comes back. 88 conformance
fixtures green in both languages, byte-identical double run, PHPStan level max.

### Changed — breaking for callers who relied on lenient behaviour

Until now a parameter that was present but not a valid value was quietly replaced by a
default. That is the worst failure shape a reporting library can have: the answer looks
authoritative and is wrong. All of it now raises `E_INPUT_INVALID` (exit code 45).

- **A numeric parameter must be a whole number.** `{"year": 2026.4}` is a caller mistake,
  not a value to round into shape — whoever meant "year 2026, period 4" has to say which.
  `2026` and `2026.0` remain the same number: JSON draws no int/float distinction that
  survives parsing, so a rule separating them could not be implemented identically in both
  languages, which is the whole point.
- **An undeclared parameter is rejected**, not ignored. A misspelled `fiscalYear` on
  `vatReturn` used to return a plausible **annual** figure where a quarter was asked for;
  `includeZeroBalance` (singular) was a flag that did nothing.
- **A required parameter must be present.** `trialBalance` without `fiscalYear` returned
  `{"rows":[]}` — the same shape empty books produce.
- `createFiscalYear` requires a positive whole year; a quoted `"2027"` used to create year
  0, addressable by nothing, so every later report for 2027 came back empty and plausible.
- `correct` must say what it changes: an unrecognized field (`txt` for `text`) was a silent
  no-op that still returned a **success** payload for a correction that never happened.
- `openItems`/`datevExport` reject an unknown `kind` instead of falling back. The first
  widened a filter instead of narrowing it — a payment run asking for payables got
  receivables mixed in.

Absent still means absent throughout: an optional parameter that is missing keeps its
documented default. Only *present-and-wrong* is an error.

### Fixed — cross-language divergences

The shared oracle compares the error code and, until this release, nothing else. These
slipped through 87 green fixtures in both languages simultaneously.

- **The same JSON produced different reports.** `{"year": 2026.0, "quarter": 2.0}` — what a
  serializer writes once a value has passed through a float type — gave Node a correct VAT
  return and PHP an empty one, because every numeric parameter was read as
  `typeof x === 'number'` there and `is_int()` here. 18 read sites per language, now one
  check at the dispatcher. `throughPeriod` was worse than empty: Node limited the report to
  the period asked for, PHP fell back to no limit, so the two printed different numbers
  under the same heading.
- **A fiscal year of `1e21` was created by Node and rejected by PHP** (`Number.isInteger`
  accepts it, PHP's int does not reach that far). Both now bound at 2^53-1.
- **Error `details` rendered differently per language** — `true` as `"1"` against `"true"`,
  an object as `null` against `"[object Object]"`. Both now echo back only strings and safe
  integers, the same line canonical JSON already draws, and drop the rest rather than
  guessing at it.
- **NF-009** `CalendarDate` disagreed on years 0000–0099 (host `Date` remaps two-digit
  years); the substrate no longer touches the host date type at all.
- **NF-010** `Money.of` enforces the data format instead of accepting whatever the decimal
  library would parse.
- **NF-011** a forged `taxTag` naming an unknown tax code was posted without complaint.
- **NF-012** `balanceSheet` ignored `fiscalYear` and always reported everything.
- **NF-013** any `direction` other than exactly `"input"` fell through to `"output"` and
  posted the mirror image — expense credited, liability debited.

### Fixed — model

- **NF-005** cash-basis VAT: reversing an entry whose open items are still outstanding is not
  a cash movement. An unpaid, cancelled invoice used to yield an input-tax refund for money
  that never moved.
- **NF-006 / NF-007** `cashBasisReport` without `year` raised an uncaught `InvalidValue`
  (breaking the CLI's JSON contract), and a missing mapping reported `E_MAPPING_OVERLAP` — a
  code stating the opposite of what happened. Both are `E_INPUT_INVALID` now.
- Both CLIs have a JSON error boundary: an unexpected exception leaves as
  `{"error":"E_UNEXPECTED",…}` instead of a stack trace on stdout.

### Added

- **`E_INPUT_INVALID`** (exit 45) — the caller-error code the cases above needed. Appended to
  the catalogue; no existing code shifted.
- **The projection parameter contract as data** — `testing/testsuite/schema/api-parameters.json`
  declares 39 parameters over 14 projections with their types. The core reads no files by
  design, so each language carries the table as a constant and a test per language asserts
  the constant equals the file: drift is mechanically impossible rather than reviewed for.
- **Per-package coverage floors** in both languages, replacing a single floor over the domain
  core while four other packages went unmeasured. Floors ratchet upward only.
- **One home for tests**: `testing/{testsuite,scenarios}` plus `testing/README.md`, which
  answers where each kind of test lives and which kind to write for a given change.
- Two conformance fixtures (`input-invalid`, `parameter-contract`) and two regression
  scenarios covering the input-validation and reversal defects.

### Findings (recorded, deliberately not fixed)

- **NF-014** an account outside a mapping's ranges vanishes from `incomeStatement` while
  `balanceSheet` still counts it. `gapWarnings[]` and the `_unassigned` catch-all exist at
  mapping *import* and are missing in the projections themselves. Next in line.
- **NF-015** `packages/laravel` has no tests of its own and is excluded from the coverage
  gate; it is reached only end-to-end. A green `make test` proves nothing about it.
- Three parameters are accepted and read by nobody (`journalExport.format`,
  `balanceSheet.incomeMapping`, `costAllocationSheet.fiscalYear/period`). Declared as
  `acceptedWithoutEffect` so the gap is visible instead of hiding behind a tolerant reader.
- The **NF-005 remainder**: an item settled and *then* reversed still needs a spec decision —
  leave the tax declared until a refund, or correct it at the reversal date.

## 0.5.1 — 2026-08-15

Documentation release: no API change, no behaviour change. The user documentation gained a
task-oriented half and — more importantly — stopped being able to rot: the walkthrough now runs
in both implementations' green gates, one scenario per shipped configuration.

### Added — CLI walkthrough (`docs/handbuch/cli-walkthrough.md`)
- Task-first companion to the handbook reference: empty directory to closed fiscal year —
  workspace and pack choice, outgoing invoice with tax expansion, payment and settlement,
  reversal, every report shape, `finalize`/`closePeriod`/`closeFiscalYear`, the three exports,
  error handling with exit codes, and a parameter cheat sheet. Every output in it is real CLI
  output. Written for developers **and** for AI agents driving the CLI, which is the surface
  with the smallest automation footprint (three commands, JSON in, JSON out).
- A copy-pasteable companion script, `docs/handbuch/examples/cli-walkthrough.sh`.

### Added — the documentation is gated
- **Walkthrough scenarios** (`docs/handbuch/examples/scenarios/*.json`, moved to `testing/scenarios/` after 0.5.1): one complete lifecycle
  per configuration we ship — `de`, `us`, `default`, and a free `rules.json` — including the
  error paths (unbalanced, already reversed, period out of order, locked account, closed period,
  settlement exceeding the item) with their exit codes.
- Both implementations read the **same** scenario files and pin the **same** expectations
  (`walkthrough.test.ts` / `WalkthroughTest.php`) — the shared-oracle mechanism applied to the
  CLI. Covers what the conformance fixtures cannot reach: the CLI surface, the workspace, the
  pack library, the documented parameter names.
- Two guards: every shipped pack must have a scenario, and every operation the `de` scenario
  pins must appear in the example script. **Shipping a pack now means shipping a scenario.**

### Changed
- Handbook caught up to 0.5.0: `auditDataExport` (AICPA ADS, three GL streams, signed amounts),
  the four tax mechanisms as a table with the rationale for `exempt`, the `us` pack, pack-format
  schema validation, and a warning that period parameters are not uniform across projections.
- `createVoucher` documented for the first time (§ 6.2) — the operation a plain `post` needs.
- CI actions bumped off the deprecated Node 20 runtime (checkout v7, setup-node v7,
  pnpm/action-setup v6); workflow step names and comments translated to English.

### Findings (documented, deliberately not fixed)
- **NF-005** — cash-basis VAT: reversing an *unsettled* open item counts immediately while the
  original still waits for a payment that will never come, so an unpaid-then-cancelled invoice
  yields an input-tax refund. Identical in PHP and Node, so a model question, not a parity
  defect; the accrual path has an explicit rule (F-011), the cash path has no counterpart.
- **NF-006** — `cashBasisReport` without `year` raises an uncaught `InvalidValue` instead of a
  `DomainError`, breaking the CLI's own JSON-output contract. The trigger is realistic: every
  other projection except `vatReturn` takes `fiscalYear`.
- **NF-007** — a missing or unknown mapping reports `E_MAPPING_OVERLAP`, a code that says the
  opposite of what happened. Current behaviour pinned in `default.json` so a fix is deliberate.

Each needs a spec decision (or an append to the error catalogue) before either language moves.

## 0.5.0 — 2026-06-24

US reach and a hardened core. A new US export (AICPA Audit Data Standard), an `exempt`
tax mechanism, the tax-mechanism socket realized as a registry, pack-format schema
validation, and a battery of structural guards — all green: PHP + Node `--strict`
(core **and** database subjects), byte-identical double run, SF-15 cross-test both directions.

### Added — US export (`auditDataExport`)
- **AICPA Audit Data Standard (General Ledger)** export — the US counterpart to
  `journalExport` (GoBD-Z3) and `datevExport` (DATEV), both German. The US has no statutory
  GL export format; the ADS is the voluntary standard a US auditor expects. Three streams
  (journals/GLDetail, trialBalance/GLAccountBalance, accounts/chart) with the standard's JSON
  field names; **signed** amounts (debit +, credit −). New requirement F-IO-009, conformance
  fixture, both languages 1:1.

### Added — `exempt` tax mechanism
- A tax-exempt sale is now postable. A plain rate-0 *standard* code expands to a 0.00 tax
  line the ledger rejects; the new `exempt` mechanism emits **no** tax line (tax-free, base
  tagged), so it posts cleanly. The us-pack `EXEMPT` code is wired to it. Resolves NF-004/F-010.

### Changed — tax-mechanism socket → registry (internal, byte-identical)
- The inline tax-mechanism switch in `TaxService` (`reverse_charge` / `intra_community_supply`
  / standard) is now an **addressable registry** of strategy objects in the policy layer — the
  "socket" the architecture calls for. The three projection/resolver sites that hard-coded
  mechanism *names* now query mechanism *metadata*. **No behavior change** (byte-identical,
  conformance + cross-test unchanged). A new mechanism (like `exempt`) is a registered strategy,
  not an edit scattered across sites.

### Added — pack-format schema validation
- Every shipped pack-library module + manifest is validated against `format.schema.json` in
  both languages (Node ajv / PHP opis); the `mapping` and `policy` kinds deeply against their
  `$defs`. The Node runner now also validates journalExport streams (parity with PHP).

### Added — structural guards & contract tests
- Determinism guard (no wall-clock/RNG in the core outside the injected Clock/Id seam),
  no-statute-citation guard, a `TenantOperations` contract test (every API operation/projection
  resolves; unknown → the defined error; identical surface PHP↔Node), and dedicated NF-6
  (sequence integrity) / NF-7 (performance) tests.

### Changed — core comments de-jurisdiction'd
- Statute citations (§ N UStG/EStG/HGB) and German abbreviations removed from the law-free
  core's comments; mechanism identifiers and real feature/format names (DATEV, GoBD-Z3) kept.

### Notes
- **journalExport stays German** (GoBD-Z3 is a German standard; its field descriptions serve a
  German auditor) — the dropped "translate to English" idea became the US export above instead.
- **Deferred** (does not block the green build): the `ledger.ts` orchestrator split (a
  taste/structure decision), per-kind schemas for the remaining pack kinds, and the US
  account-number sign-off.

## 0.4.0 — 2026-06-24

The **us-pack** (United States) — the second complete jurisdiction pack and the first real
paradigm beside Germany — plus a substrate cleanup that pulls the last jurisdiction text out of
the law-free core. Green throughout: PHP + Node `--strict`, core **and** database subject,
byte-identical double run, coverage ~90% both.

### Added — `us` pack (`createTenant(pack: "us")`)
- **Own US chart** (35 accounts, English) in the **common US small-business numbering**
  (1xxx assets · 2xxx liabilities · 3xxx equity · 4xxx revenue · 5xxx COGS · 6xxx expenses) —
  US-GAAP prescribes no statutory chart, so this follows the layout US users expect (distinct from
  the de-pack's class scheme; the two packs are self-contained and share no accounts).
- **Sales & use tax** (`us-salestax`): `SALETAX` (single-stage retail sales tax, no input-tax
  credit), `USETAX` (self-assessed use tax → cost + liability), `EXEMPT` (resale/interstate, rate 0).
- **US-GAAP mappings**: Classified Balance Sheet (by liquidity), Multi-Step Income Statement (by
  function), cash-basis **Schedule C**.
- **MACRS / de-minimis** depreciation (immediate expense ≤ 2,500 USD, no pool) + asset accounts.
- **US policy**: USD, half-up per voucher, scale 2; defaults `accrual` (GAAP) / quarterly.
- **11 conformance fixtures** (resolve, sales tax, use tax, exempt sale, balance/income,
  depreciation, end-to-end fiscal year, **sales-tax return**, **Schedule C cash-basis**,
  **contra-revenue**, **economic nexus / Wayfair**) + a `summae init --pack us` CLI smoke.

### Added — `de` pack
- **EÜR mapping** (`de-euer`, Anlage EÜR §4 Abs. 3 EStG) — the cash-basis profit/loss as a
  projection, the symmetric counterpart to the us-pack's Schedule C (the de manifest gains an
  8th module). Plus a **VSt7** (reduced input tax) conformance fixture.

### Changed — cash-basis tax labels are now pack-driven (core cleanup)
- The cash-basis projection no longer hard-codes German VAT strings (`Vereinnahmte USt` …) or the
  "VAT flows through" treatment in the law-free core. A tax account flows through the cash-basis
  result only where the pack's mapping maps it (label from the mapping leaf); unmapped tax is a
  neutral pass-through. **Behavior note:** running `cashBasisReport` on a de tenant now requires
  passing the `de-euer` mapping to get the VAT lines (previously hard-coded). Resolves NF-003/F-009.

### Quality gate
- **Contract-validation obligation** + **tests-ship-with-the-pack obligation** recorded in
  `CLAUDE.md` / `pack-library/CLAUDE.md`: behavioral fixture coverage isn't enough — contract
  surfaces (data/pack format, the API dispatcher, NF-6/NF-7) each need a guard, and every legally
  expected pack capability ships with its fixture.
- **Structural guard added**: "no hard-coded jurisdiction label text in the core" (PHP
  `SubstrateBoundaryTest` + Node `no-jurisdiction-text` test) — the regression guard for the
  class of bug the cash-basis labels were.

### Schema & docs
- `format.schema.json` `$defs/mappingPosition` now declares `includeNonCash` (NF-002/F-008).
- **Handbook**: documents Node DB persistence (the Knex adapter), parallel to the PHP Laravel
  adapter; stale `Summae\Core\Shared\` namespace fixed.

### Notes
- **Sign-off pending** (does not block the green build): the US account numbers, use-tax naming,
  default taxation method, multi-state strategy — see internal `99-pack-docs/us-pack/`.
- **Open engine items** (documented in both `SPEC-FINDINGS`): `EXEMPT` cannot be posted yet (its
  0.00 tax line is rejected — NF-004/F-010, argues for an `exempt` mechanism).

## 0.3.2 — 2026-06-23

Docs/comments only — **no API/behavior change** (conformance + SF-15 cross-test green, byte parity unchanged).

### Internationalization (English everywhere)
- All **code comments, docblocks, and exception messages** translated to English (PHP + Node, mirrored 1:1).
- All **CLAUDE files**, **package descriptions** (`package.json`/`composer.json`), the **CHANGELOG**,
  **RELEASING**, every **README** (packages, runtimes, pack library), both **SPEC-FINDINGS**, and the
  residual German in the **handbook** are now English. The working language in chat stays German; the
  `EÜR` abbreviation and the German chart-of-accounts data are kept as-is.
- **Self-contained repo:** references to the internal knowledge base (numbered paths) removed from
  tracked docs — the repo now stands on its own; the contract is the fixtures + schema.

### Drift fixed (caught during translation)
- `pack-library/README.md` described a non-existent shared `modules/` layout → corrected to the actual
  self-contained pack structure.
- The handbook documented a stale default reversal text `"Storno <seqNo>"` → corrected to
  `"Reversal <seqNo>"` (the actual code default).
- Package READMEs used the pre-0.3.1 `Summae\Core\Shared\` namespace → updated to `Substrate\`.

## 0.3.1 — 2026-06-23

Internal + docs — **no API/behavior change** (byte parity unchanged, still proven).

### Internal / maintainability
- **`core/src` structured along the architecture**: `substrate/` (substrate) · `ledger/`
  (orchestrator) · `records/` · `policies/{expansion,projection,constraint}/` ·
  `composition/` · `partner/` · ports/adapters. The substrate boundary („imports nothing
  from above") is **mechanically enforced** (Node eslint, PHP arch test).
- **Test coverage** as a metric + floor (core lines ≥ 88 %), **fixed in the test run** of both
  languages. PHP now runs the full conformance suite under PHPUnit too
  (`ConformanceTest`), so it counts toward coverage (pcov in the image).

### Docs
- User **handbook** and **developer docs** of both languages **in English** and brought up to
  date: architecture model **substrate → policy kinds (socket/plug) →
  pack**, dependency inversion (the core never imports a pack), the implemented
  directory structure. Hardcoded fixture counts removed.

## 0.3.0 — 2026-06-22

### Packs (cross-language, byte parity PHP↔Node)
- **New: pack composition.** A `PackResolver` (pure function) resolves a manifest +
  its modules into *one* `ruleModules` bundle that the engine eats. Tenant by
  pack choice, **once at creation, pinned, no override** — `createTenant(pack: "…")`.
- **New: shipped pack library** (`pack-library/`) with a content-based loader.
  Packs are **self-contained** — each holds its own modules (`pack-library/<pack>/`),
  no shared `modules/`, no building on each other.
- **New: `default-pack`** (neutral, account-sparse frame) and **`de-pack`** (Germany):
  own chart of accounts, VAT 19/7 · §13b reverse charge · intra-community supply · deemed
  supply · cash discount, balance sheet (§266) / income statement (§275), depreciation/low-value
  assets, accruals/deferrals, policy. Fully conformance-tested incl. end-to-end yearly cycle and VAT return.
- **`packPolicy`** parametrizes the engine jurisdiction-free: `currencyScale` → `Currency`,
  `taxRoundingGranularity` → `TaxService`.
- **New: `createVoucher` operation** — create a voucher without posting (attachment point e.g. for depreciation).

### CLI
- `summae init --pack <id>` selects a pack from the library (`--pack-library`,
  `--first-fiscal-year`) — pack choice from the frontend.

### Docs
- Language-neutral model **core/substrate → policy kinds → pack** with a clear
  `kind`→policy-kind mapping and a „write a pack by hand" guide; build conventions
  and quality gate in the CLAUDE files; Node `docs/` brought in line.

### CI
- Split-workflow token fix (subtree split runs turnkey via the workflow).

## 0.2.0 — 2026-06-20

### Node (M4)
- **New: `@superheld/summae-knex`** — database adapter (Knex as schema/query builder
  + better-sqlite3 / pg). Matches the shared `summae_*` schema of the PHP reference, so
  PHP and Node packages can **share the same data set**.
- **New: `@superheld/summae-cli`** — terminal tool (`summae init|op|report`),
  JSON input/output, persistent SQLite workspace.
- `@superheld/summae-core`: `Tenant.fromPorts` (tenant from arbitrary ports) +
  `restore` methods for FiscalYear/OpenItem/Asset.

### Cross-language
- **SF-15 cross-test (bidirectional)**: PHP↔Node on shared SQLite; `journalExport`
  **byte-identical in both directions** (`make cross`, enforced in CI).
- **F-CROSS-001 solved**: canonical timestamp format (UTC, RFC 3339, fixed
  milliseconds, `Z`) across all implementations.
- CI now covers **PHP + Node + cross-test** (previously PHP only).

### PHP
- **Breaking** (`superheld/summae-laravel`): adapter classes `Eloquent*` → `Database*`
  (named by role; they never used the Eloquent ORM, only the
  `illuminate/database` query builder). Runner subject `eloquent` → `database`.
- Timestamps in the canonical format (F-CROSS-001).

## 0.1.0 — 2026-06-18

- First public release. PHP reference (`superheld/summae-{core,laravel,cli}`)
  on Packagist + `@superheld/summae-core` (Node) on npm. 45/45 conformance fixtures,
  central handbook (`docs/handbuch`).
