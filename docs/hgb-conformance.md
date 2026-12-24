# HGB conformance — can these books be *valued* correctly?

**Status: 2026-08-29.** Reference: HGB, Drittes Buch (§§ 238–289f), in the version in force on
that date, with the tax provisions that govern the same figures named where they diverge
(EStG §§ 5–7g).

This document exists for a situation the other two censuses do not cover, and the gap was
structural rather than accidental. [`gobd-conformance.md`](gobd-conformance.md) answers *"is this
bookkeeping orderly, traceable and unalterable?"* — process. [`gdpr-conformance.md`](gdpr-conformance.md)
answers *"what personal data is in here?"*. Neither ever asks **"is the balance sheet right?"**,
which is a different body of law, and so nothing in this repository asked it either. Every ⚠️ row
below was invisible on 2026-08-28 with both other censuses essentially closed and every gate green.

Status vocabulary, identical to its two siblings:

| Status | Meaning |
|---|---|
| ✅ **verified** | A named fixture or test fails if this stops being true. |
| 🟡 **partial** | The parts are there and the mechanism that keeps them right is not. Says which half is which. |
| ⚠️ **open** | summae should do this and does not. Named and scoped, never hidden. |
| ➖ **not verifiable here** | Cannot be discharged by a library — an organizational or application obligation. Listed so it is not mistaken for covered. |

> **The rule that governs this file:** a ✅ means a *machine* checks it. A ⚠️ is deleted only when
> it is built, never because it is inconvenient. And a 🟡 is the most useful status here: it marks
> the places where a chart of accounts carries the right account and nothing carries the *rule*,
> which is the exact shape most of the findings below have.

> **Scope of the claim.** summae is a bookkeeping library. It can hold what the books must hold and
> compute what the law fixes. It cannot count a warehouse, sign a balance sheet, or judge whether a
> provision is probable. Those are ➖ and they are not defects.

---

## 1. Bookkeeping and inventory (§§ 238–241)

| Obligation | Status | Where |
|---|---|---|
| § 238 Abs. 1 — the transactions and the state of assets are ascertainable | ✅ | `core/post-and-invariants`, `core/journal-projection`; balances are always recomputed, never stored |
| § 239 Abs. 2 — complete, correct, timely, ordered | ✅ | `core/period-ordering`, `core/unfinalized-entries`; the deadline is reported, never enforced — see `gobd-conformance.md` §5 |
| § 239 Abs. 3 — no change without the original remaining ascertainable | ✅ | `core/finalize-reverse-period`, `core/audit-hash-chain` |
| § 240 Abs. 1 — inventory: **fixed assets** | ✅ | `assetRegister`; `assets/gwg-and-depreciation`, 16 fixtures in `assets/` |
| § 240 Abs. 1 — inventory: **receivables and payables** | ✅ | `openItems`; `core/open-items-settlement`, `core/open-items-partner-and-due` |
| § 240 Abs. 1 — inventory: **cash and bank** | ✅ | `cashJournal`, `trialBalance`; `core/money-transit` |
| **§ 240 Abs. 1 — inventory: stock (Vorräte)** | ✅ | `valuateInventory`, `inventoryValuation`; `inventory/stock-valuation`, `pack/de-pack/de-vorraete`. The `inventory` subtype is the twelfth in the closed repertoire and the first value added on the condition F-CORE-046 named for reopening it. **What is deliberately absent stays absent:** summae values and books stock, it does not keep a stock ledger — quantities are input to one act and are not carried forward. Permanent inventory therefore still needs a system that counts (§ 241 below). |
| § 240 Abs. 3 — Festwert (fixed quantity carried at a fixed value) | 🟡 | Expressible, not supported: a fixed quantity at a fixed value is `valuateInventory` with the same `quantity` and `unitCost` every period, which books nothing after the first — arithmetically right, and nothing in summae *knows* it is a Festwert or enforces the three-year re-count. A simplification, not a duty; kept as it is (2026-12-24). |
| § 240 Abs. 4 — Gruppenbewertung (weighted average for like items) | 🟡 | The mechanism is there — a category *is* a group, valued at one `unitCost` — and nothing computes the weighted average for you. That computation needs the entry-value history summae deliberately does not keep, which is the same wall as § 256 (row 6). |
| § 241 — stocktaking simplifications (sampling, permanent, shifted) | ➖ | These are procedures for *counting*, and counting happens in the warehouse. **Permanente Inventur is the exception that is not purely ➖**: it requires a continuous stock record, and summae deliberately keeps none (see `proposals/library-boundary.md`). Whoever runs it needs a system that does. |

## 2. The annual accounts (§§ 242–245)

| Obligation | Status | Where |
|---|---|---|
| § 242 Abs. 1 — balance sheet at the start and end of the business | ✅ | `balanceSheet`; `projections/balance-sheet-mapping`, `core/opening-balance-takeover` |
| § 242 Abs. 2 — income statement | ✅ | `incomeStatement`; `projections/monthly-income-statement` |
| § 243 Abs. 2 — clear and well arranged | ➖ | The arrangement comes from the pack's mapping. summae guarantees no account is dropped (`projections/balance-sheet-gap`, IMPL-017) but cannot judge whether a layout is *klar und übersichtlich*. |
| § 244 — German language, Euro | 🟡 | The labels come from the pack, and the shipped `de` mappings are German. The currency is the tenant's own setting. summae does not refuse a `de` tenant in another currency: § 244 is about the annual accounts, and the books may be kept in the currency of the business. Whoever does that converts the accounts themselves, because there is no currency conversion here (§ 256a). |
| § 245 — signature by the merchant | ➖ | An act by a person. The application's. |

## 3. Recognition (§§ 246–251)

| Obligation | Status | Where |
|---|---|---|
| § 246 Abs. 1 — completeness: **all** assets, debts, prepayments, expenses and income | ✅ | `projections/balance-sheet-mapping`, `pack/de-pack/de-bilanz-guv`, `inventory/stock-valuation`, `provisions/provisions`. Both main positions that were missing on 2026-08-28 — stock and provisions — are in, with an operation behind each. What remains open elsewhere in this document is measurement detail, not a class of thing the balance sheet cannot hold. |
| § 246 Abs. 2 — **prohibition of offsetting** (assets against liabilities, expenses against income) | 🟡 | `projections/mapping-offsetting`. A balance-sheet position may no longer draw from both sides — resolver invariant I11 in a pack, `E_MAPPING_SIDE_MIXED` at `importMapping`. Checked on the account *type*, not the balance: an overdrawn bank account is still an asset account and offsets nothing, and a rule over balances would refuse ordinary books. **Still 🟡 and not ✅** because the provision has a second half this does not reach — expenses against income. An income statement has no sides to check, so the same guard has nothing to bite on; a caller who nets a revenue against an expense before posting is beyond what a mapping can see. |
| § 247 Abs. 1 — fixed assets, current assets, equity, debts, prepayments shown separately | ✅ | `projections/balance-sheet-mapping`, `pack/de-pack/de-bilanz-guv`. The current-asset side now carries stock (`A.Ia`) beside receivables, securities and cash. |
| § 248 Abs. 1/2 — capitalisation prohibitions; the option for internally generated intangibles | 🟡 | **Decided 2026-12-24.** The option can be used: `acquireAsset` takes what was capitalised, against own work capitalised (`4200`). What may be capitalised at all is a judgement about the asset, and the caller makes it. summae does not know that something is a brand or a customer list, so it cannot refuse it. |
| **§ 249 — provisions (Rückstellungen)** | ✅ | `recognizeProvision`, `useProvision`, `releaseProvision`, `remeasureProvision`, `provisionRegister`; `provisions/provisions`, `pack/de-pack/de-rueckstellungen`. Four operations rather than one "adjust", because § 249 Abs. 2 Satz 2 distinguishes *use* from *release* and the accounts do too: a release is income the business never had to pay. The register keeps the movement list, which is what a netted account balance cannot show. |
| § 250 — prepaid and deferred items (RAP) | ✅ | `recognizeDeferral`, `runDeferralRelease`, `deferralRegister`; `core/deferral-release`, `pack/de-pack/de-rechnungsabgrenzung`. The accounts were never the gap — the plan was. The release run has the depreciation run's shape on purpose, down to `alreadyRun`, and is idempotent because each deferral records which periods it has released rather than inferring it from a balance. |
| § 251 — contingent liabilities below the balance sheet | ➖ | **Decided 2026-12-24.** They are stated below the balance sheet *because* they are not in the books, and corporations state them in the notes (§ 268 Abs. 7). No figure here can produce them; the application writes them under the statement. |

## 4. Measurement (§§ 252–256a)

| Obligation | Status | Where |
|---|---|---|
| § 252 Abs. 1 Nr. 1 — opening balance equals prior closing balance | ✅ | `core/opening-balance-takeover`, `core/two-year-carryover` |
| § 252 Abs. 1 Nr. 3 — individual measurement at the reporting date | 🟡 | Assets are measured individually (`assets/*`), and each one carries its own plan, write-down and write-up. **Stock is not:** `valuateInventory` values a *category* at one unit value, which is § 240 Abs. 4 group measurement rather than individual measurement — the sentence that stood here until 2026-08-29 (*"untestable for stock while stock does not exist"*) went stale the day stock was built. Whether the unit value came from an individual measurement is decided where the goods movements are, and summae records which basis was used rather than reproducing the count. |
| § 252 Abs. 1 Nr. 4 — prudence, realisation, **imparity** | ✅ for what is in scope | Its three carriers: provisions (`provisions/provisions`), the lower value for stock (`inventory/stock-valuation`) and for receivables (`receivables/receivables-valuation`). A loss that nobody enters is not found by any of them. Foreign currency (§ 256a) is out of scope. |
| § 252 Abs. 1 Nr. 5 — accrual (expense and income in the period they belong to) | ✅ for what the books can carry | `core/deferral-release`. Both directions are mechanised: a prepaid expense and a deferred income, each with a plan the machine remembers. What summae still cannot do is *notice* that something ought to be accrued — that judgement is the preparer's, and no library makes it. |
| § 252 Abs. 1 Nr. 6 — **consistency of measurement methods** (Bewertungsstetigkeit) | ✅ | `measurementConsistency`; `costing/measurement-consistency`. It walks the released costing runs, states the basis each was computed under (`included` / `elected`) and reports every change with `acrossFiscalYears`. **Half of this was already built and the earlier ⚠️ overstated the gap:** a released run has always *frozen* its components with the pack's treatment, so the record existed — what did not exist was anybody comparing two records. It **reports** rather than refuses, and that is Abs. 2 rather than leniency: the same provision that demands consistency permits a justified departure, so a refusal would enforce half a rule. Electing a component with no base configured is now `E_INPUT_INVALID` instead of silently inert. |
| § 253 Abs. 1 — recognition at acquisition or production cost | ✅ | `acquireAsset` (`assets/gwg-and-depreciation`); production cost components `costing/production-cost` |
| § 253 Abs. 2 — discounting of provisions with more than a year to run | ✅ | `provisions/provisions`. The split is *not* the one this row predicted, and the correction is worth recording: the **rule** is pack data (from what remaining term, with its citation), the **rate** is an input per act. It is published monthly, so a number in a pack file would be stale before anybody upgraded — and a stale legal rate that looks authoritative is worse than an absent one. A provision that must be discounted and carries no rate is refused by name (`E_PROVISION_DISCOUNT_RATE_REQUIRED`), never booked undiscounted. |
| § 253 Abs. 3 — scheduled and unscheduled depreciation of fixed assets | ✅ | `runDepreciation`, `writeDownAsset`; `assets/asset-write-down`, `assets/declining-balance-depreciation`, `assets/special-depreciation` |
| § 253 Abs. 4 — **strict lower-of-cost-or-market for current assets** | ✅ | **Stock:** `valuateInventory` takes a `marketValue` per unit and carries the lower of it and the cost; `inventory/stock-valuation`. **Receivables, since 2026-12-24:** `valuateReceivables` has a specific and a general allowance on the net amount, keeps the reason for each and books the difference (F-CORE-059); `receivables/receivables-valuation`, `pack/de-pack/de-forderungsbewertung`. The rates are the caller's. |
| § 253 Abs. 5 — **write-up when the reason for a write-down ceases** | ✅ | `writeUpAsset`; `assets/asset-write-up`. Two caps: nothing may be written back that was not written down, and the book value may not exceed the **amortised acquisition cost**. The second needed a shadow plan on the asset, which the census did not foresee and which is the interesting part — a write-down also lowers every remaining instalment, so the book value drifts *above* the untouched plan and a full reversal years later would carry the asset over its cost. Whether the reason has ceased stays an appraisal and therefore an input; the ceiling is arithmetic and is enforced. |
| § 254 — hedging units (Bewertungseinheiten) | ➖ | **Decided 2026-12-24.** They join an underlying item with a financial instrument, usually against currency or interest risk. summae keeps neither instruments nor foreign currencies, so there is nothing here to join. Returns with § 256a if that is ever built. |
| § 255 Abs. 1 — acquisition cost, including incidental costs and reductions | ✅ | `acquireAsset`; `core/settlement-discount` for the reduction side |
| § 255 Abs. 2/3 — **production cost**: mandatory parts, options, prohibitions | ✅ **for the figure** | `costing/production-cost`, `pack/de-pack/de-herstellungskosten`, `pack/us-pack/us-inventory-costing`. The treatment table is the model case of this project's layering — the core adds up, the pack says what may enter. |
| § 255 Abs. 2/3 — **and the figure reaches the balance sheet** | ✅ | `inventory/stock-valuation`. `valuateInventory` takes a **released** run's production cost and a produced quantity, derives the unit value, books the change to the stock account and the account the pack names — and the figure lands in `A.Ia` of `de-bilanz` and in position `1a` of `de-guv`. The handbook's claim about *"the one cost-accounting figure that reaches the balance sheet"* is true now; until 2026-08-29 it was true only if the embedding application posted it to an account it invented. |
| § 255 Abs. 2a — development costs separated from research | 🟡 | As § 248 Abs. 2. The costs of development can be collected on a cost object and capitalised from there; where research ends is the caller's call. If the two cannot be told apart, nothing may be capitalised. |
| § 256 — **consumption sequence (Fifo, Lifo)** | ⚠️ | Follows the stock work, and is the hard part of it: a consumption sequence needs the history of entry values, which needs a stock record. See §7 for the first cut and what it defers. |
| § 256a — **foreign currency translation at the reporting date** | ➖ | **Out of scope for now, decided 2026-12-24.** summae holds one currency per tenant; `Money` refuses arithmetic across currencies. A business with foreign-currency invoices cannot represent them here, and the README says so. What would reopen it: [`proposals/open-decisions.md`](proposals/open-decisions.md) §3. |

## 5. Presentation for corporations (§§ 264–278)

Applies to Kapitalgesellschaften. A sole trader or partnership below the § 241a thresholds
owes none of it, which is why these rows are separated rather than mixed into §§ 3 and 4.

| Obligation | Status | Where |
|---|---|---|
| § 264 Abs. 1 — notes (Anhang) and management report | ➖ | Documents about the business, not derivable from the journal. The application's, and they need figures this library can supply. |
| § 266 Abs. 2/3 — **the prescribed balance-sheet layout** | ✅ for the main positions | `pack/de-pack/de-bilanz-guv`, `provisions/provisions`. Stock arrived as `A.Ia` (2026.4) and provisions as `P.B` (2026.5). Two things are worth recording about *how*. Stock was inserted with a letter suffix rather than by renumbering what follows it, because a mapping key is an identifier somebody may have stored while the *order* of the statement comes from the order of the array — renumbering would have made the statement right and every stored reference silently wrong. Provisions needed no such trick: `P.B` had been left free from the beginning, because the liabilities side already followed § 266's own letters. Whoever left that gap was working for this day. Equity has the five items of Abs. 3 A. since 2026.6 (§ 272). What is still not § 266 in full is the *depth* of the other positions. |
| § 268 Abs. 2 — **the fixed-asset movement schedule (Anlagengitter)** | ✅ | `assetSchedule`; `assets/asset-schedule`, `assets/asset-reclassification`, `assets/asset-schedule-matches-the-accounts`. Thirteen figures, per asset and per asset account. Reclassifications have their own columns since `reclassifyAsset` (2026-12-24), and the schedule is held against the balances of the asset accounts, also with a fiscal year from July to June. |
| § 272 — equity, shown by its components | ✅ | `pack/de-pack/de-eigenkapital`. Subscribed capital with contributions not called in deducted openly, capital reserve, revenue reserves, profit or loss carried forward, result (`de-bilanz` 2026.6). The resolution on the result can move parts into the reserves. Treasury shares (Abs. 1a) have no account. |
| § 268 Abs. 3 — a deficit not covered by equity goes to the end of the assets side | 🟡 | The projection shows negative equity on the liabilities side. The sum is right and the place is not; moving it is left to whoever prints the statement. |
| § 275 Abs. 2 — **income statement, Gesamtkostenverfahren** | ✅ for a business without financial assets | `pack/de-pack/de-guv-vollstaendig`. Thirteen positions now: changes in inventory (Nr. 2), own work capitalised (Nr. 3), interest received and paid, income taxes and other taxes. What is still absent is the block around financial assets — income from participations and securities, write-downs on financial assets (Nr. 9–11, 13) — and that is not a mapping gap: the shipped `de` chart has no financial-asset accounts for them to point at. A pack that adds those accounts adds those positions with them. |
| § 275 Abs. 3 — Umsatzkostenverfahren | ➖ | **Decided 2026-12-24.** § 275 lets the business choose one of two formats, and the pack offers the other one. This one sorts expenses by function (production, selling, administration), and an account does not say that. It can be had with a chart of one's own that separates them, and a mapping through `importMapping`. |
| § 277 Abs. 3 — unscheduled depreciation shown separately | ✅ | `pack/de-pack/de-ausserplanmaessige-abschreibung`: account `6590`, position `5a`. **This row used to be wrong:** it said the shipped `de` pack names an account for write-downs. It did not until 2026-12-24, and they were added to the ordinary depreciation. A pack that names none still does that. |

## 6. What the tax accounts add (EStG)

Named because they govern the same figures and diverge, not to claim tax scope — summae does no
tax determination beyond VAT.

| Provision | Status | Where |
|---|---|---|
| § 5 Abs. 1 — authoritativeness of the commercial balance sheet | ➖ | A relationship between two balance sheets. summae keeps one. |
| § 6 Abs. 1 Nr. 1b — the § 255 Abs. 2 Satz 4 election must match in both | ➖ | A relationship between two balance sheets, like § 5 Abs. 1 above; summae keeps one. What it *can* now do is state the election a given run used (`measurementConsistency`), which is the input somebody comparing the two needs — the comparison itself is not reachable here and is not claimed. |
| § 6 Abs. 1 Nr. 2a — Lifo permitted for tax | ⚠️ | Follows § 256. |
| § 7 — depreciation, straight-line and declining balance | ✅ | `assets/declining-balance-asset-class`, `assets/useful-life-override` |
| § 7 Abs. 1 Satz 6 — depreciation by output | ✅ | `assets/units-of-production` — and the reason the quantity on an asset is bookkeeping data rather than an exception |
| § 7g Abs. 5 — special depreciation | ✅ | `assets/special-depreciation`, `assets/asset-register-special-depreciation` |
| § 7g Abs. 1/2 — Investitionsabzugsbetrag | ➖ | Outside the balance sheet entirely; it never touches these books. Carried by the application (`GOBD-APP-OBLIGATIONS.md` A-15). |
| § 15a UStG — input-tax adjustment | ✅ | `adjustInputTax`; `tax/input-tax-adjustment`, `pack/de-pack/de-vorsteuerberichtigung`. The register and the deadline stay with the application — the trigger is a change of use, which is never posted — and the arithmetic came here, with the periods, both de-minimis thresholds, the accounts and the reporting key as pack data. Built as an **expansion**: it reads no journal, and the correction is booked rather than handed back. |

---

## 7. The open list, in one place

Ordered by what unblocks what, not by severity.

| # | Item | Size | Why it is where it is |
|---|---|---|---|
| ~~**1**~~ | ~~**Bewertungsstetigkeit (§ 252 Abs. 1 Nr. 6)**~~ — **built 2026-08-29** | — | `measurementConsistency` + `costing/measurement-consistency` (F-CORE-049). The row stays rather than being deleted, for what it got wrong: it said a run does not record its election. A run has recorded it since runs were persisted; the missing half was the *comparison*. The size estimate was right for the wrong reason, which is an argument for reading a census row against the code before believing it. |
| ~~**2**~~ | ~~**Stock: recognition, measurement, posting**~~ — **built 2026-08-29** | — | `valuateInventory` + `inventoryValuation` + the `inventory` subtype + `de-vorraete`/`us-inventory-accounts` + the two mapping positions (F-CORE-050). Built as sketched, with one thing the sketch did not foresee: the valuation had to become a **persisted aggregate**, not just a posting. An engine that books a change in stock and keeps no record of how it reached the number does exactly what this project refuses to let an embedder do, one level down. § 256 Fifo/Lifo stays deferred and stays row 6. |
| ~~**3**~~ | ~~**Provisions (§ 249, § 253 Abs. 2)**~~ — **built 2026-08-29** | — | Four operations, a register, an aggregate with its movement list, the `provision` subtype and `de-rueckstellungen` (F-CORE-051). The row's guess about the discount rate was wrong in an instructive way — see § 253 Abs. 2 above: the rule is pack data, the rate cannot be, because it is republished monthly. |
| ~~**4**~~ | ~~**Write-up obligation (§ 253 Abs. 5)**~~ — **built 2026-08-29** | — | `writeUpAsset` (F-CORE-052). Called "small" here and it was not: the amount and the reversal are trivial, the *ceiling* is not. It needed a shadow depreciation plan stored on the asset, because after a write-down rebases the live plan the original instalments are recoverable from nothing else. Third row in a row whose size estimate was wrong for an interesting reason. |
| ~~**5**~~ | ~~**Release schedule for prepaid/deferred items (§ 250, § 252 Abs. 1 Nr. 5)**~~ — **built 2026-08-29** | — | `recognizeDeferral` + `runDeferralRelease` + `deferralRegister` (F-CORE-053). The size estimate was right this time, and the reason is worth noting after three rows where it was not: the pattern really did transfer whole, because the *shape* of the problem — an amount spread over known periods, booked one period at a time — was identical. Where the estimates went wrong before, it was because the row described the missing feature and not the state it had to be reconciled with. |
| **6** | **Consumption sequence (§ 256, § 6 Abs. 1 Nr. 2a EStG)** | ~~open question~~ **decided 2026-08-29: not built** | Closed by deciding rather than by building, which is what the row asked for. The criterion settles it: § 256 **permits** a consumption sequence as a simplification of individual measurement, it does not require the books to keep a stock record — so summae does not hold one. The unit value stays an input, and `measurementConsistency` catches the year somebody switches basis without saying so. The cost is named rather than discovered: a business whose only stock system *is* its accounting system cannot run Fifo inside summae. Full argument, and what would reopen it, in [`proposals/open-decisions.md`](proposals/open-decisions.md) §1. |
| ~~**7**~~ | ~~**Offsetting prohibition (§ 246 Abs. 2)**~~ — **half built 2026-08-29** | small | The balance-sheet half is done (F-CORE-054, resolver invariant I11 plus `E_MAPPING_SIDE_MIXED`). The row stays, reduced, for the half that is not: **expenses against income** has no equivalent surface — an income statement has no sides, and netting before a posting is invisible to a mapping. Whether that half is reachable at all is worth deciding rather than leaving as an unremarked gap. |
| ~~**8**~~ | ~~**Anlagengitter (§ 268 Abs. 2)**~~ — **built 2026-08-29** | small, in the end | `assetSchedule` (F-CORE-055). The row was right that the data was all present; "medium" was pessimistic because nothing new had to be *stored*. The column for reclassifications followed on 2026-12-24 with `reclassifyAsset` (F-CORE-058). |
| ~~**9**~~ | ~~**§ 275 Abs. 2 completeness** in the shipped `de-guv`~~ — **built 2026-08-29** | — | Five accounts and five positions, all data. What the row did not say, and what is worth keeping: the *remaining* absence is the financial-asset block, and it is absent for a reason rather than an oversight — the German chart this pack ships has no financial assets, so there is nothing for those positions to select. A position pointing at nothing is a resolver error (I2), not a courtesy. |
| ~~**10**~~ | ~~**§ 272 equity components**, **§ 277 Abs. 3 separate disclosure**~~ — **built 2026-12-24** · **§ 275 Abs. 3**, **§ 251**, **§ 254**, **§ 248 Abs. 2 / § 255 Abs. 2a**, **§ 240 Abs. 3/4** — **decided 2026-12-24** | — | The reasons are in the rows above. In short: two of them are not in the books by their nature, one is a choice of format, one needs foreign currency first, and the last two work with what is there. |
| ~~**11**~~ | ~~**Foreign currency (§ 256a)**~~ — **decided 2026-12-24: out of scope for now** | — | One currency per tenant, stated in the README. Building it without a concrete case would fix the design around a guess: which rate, whose date, per line or per entry. The argument and what reopens it: [`proposals/open-decisions.md`](proposals/open-decisions.md) §3. |
| ~~**12**~~ | ~~**§ 15a UStG arithmetic**~~ — **built 2026-08-29** | — | `adjustInputTax` (F-CORE-056), exactly as the row described it. The one thing the row did not say is that it had to be an **expansion**: as a projection it fits nothing, because it reads no journal — every input comes from outside. Booking the correction rather than returning a number is the better design that fell out of getting the policy kind right. |

## 8. The facts this document asserts, held against the product

Everything above is prose, and prose is where a census rots. Its two siblings each learned that the
hard way — §4 of the GoBD census named two tax codes as missing that had been built hours earlier and
went on saying so through five green builds. The rows are argued in prose deliberately; the **facts
inside them** do not have to be.

`HgbConformanceDocTest` / `hgb-conformance-doc.test.ts` parses this table and compares every row
against its real source. Values are separated by spaces and the order must match the source.

**This table is inverted relative to its siblings, and that is the whole point of it.** The GoBD and
GDPR censuses are mostly ✅, so their facts table guards claims of *presence*. This one is mostly ⚠️,
so most of what it asserts is **absence** — that the engine has no `valuateInventory`, that the German
balance sheet has five asset positions and none of them is stock. An absence nothing checks is how a
census becomes a wish list: somebody builds the thing, nobody opens this file, and the row goes on
describing a hole that was filled. Here the opposite happens. **Building any row below turns this gate
red**, and the only way back to green is to open this document and move the row to ✅ with its
evidence named. The gate does not merely notice progress; it refuses to let progress go unrecorded.

| Claim | Source | Value |
|---|---|---|
| engine account subtypes | `AccountSubtype::all()` / `allAccountSubtypes()` | `bank` `cash` `transit` `ar` `ap` `tax_in` `tax_out` `result_allocation` `inventory` `provision` `fixed_asset` `opening_balance` `private` |
| operations the engine does not have | `testing/testsuite/schema/api-parameters.json` → `operations` | — |
| projections the engine does not have | `testing/testsuite/schema/api-parameters.json` → `projections` | — |
| `de` balance sheet, asset positions | `pack-library/de-pack/mappings/de-bilanz.json` | `A.I` `A.Ia` `A.II` `A.III` `A.IV` `A.V` |
| `de` balance sheet, liability positions | `pack-library/de-pack/mappings/de-bilanz.json` | `P.A1` `P.A1a` `P.A1b` `P.A1c` `P.A1d` `P.A2` `P.B` `P.C` `P.D` |
| `de` income statement positions | `pack-library/de-pack/mappings/de-guv.json` | `1` `1a` `1b` `2` `3` `4` `5` `5a` `6` `6a` `6b` `6c` `6d` |
| `de` chart, subtypes actually used | `pack-library/de-pack/accounts/de-konten.json` | `ap` `ar` `bank` `cash` `fixed_asset` `inventory` `opening_balance` `private` `provision` `result_allocation` `tax_in` `tax_out` `transit` |
| `de` pack, module kinds | `pack-library/de-pack/de.json` → `modules` | `accounts` `assetAccounts` `constraint` `deferrals` `depreciation` `inputTaxAdjustment` `inventory` `legalForms` `mapping` `policy` `productionCost` `provisions` `receivables` `resultAppropriation` `tax` |

This paragraph has now been rewritten twice in one day, both times because the gate refused to go
green until it was — which is the mechanism doing exactly what it exists for. On the morning of
2026-08-29 it read *eleven subtypes with no `inventory`, five asset positions with no stock, ten
module kinds with no provision*. All three sentences are obsolete. Both the operations row and the projections row are now **empty**, and the empty cells are the
assertion: on the morning of 2026-08-29 they named nine names between them, every one of which was
something the census said the balance sheet needed and the engine did not have. What the remaining
rows say is that the German pack bundles fifteen module kinds, its chart uses thirteen subtypes,
and its balance sheet has both of § 266's main positions.

---

## 9. What this document is not

It is **not a claim that summae is unsuitable for bookkeeping** — and on the day it was written that
sentence had to do more work than it does now. It then read: every ⚠️ concerns a business that holds
stock, forms provisions, invoices in foreign currency, or files under § 266. Three of those four are
✅ as of the same day. The one that starts at the substrate, foreign currency, is out of scope since
2026-12-24.

**What the document looks like after 2026-08-29, stated once so the rows above do not have to be
counted.** Ten of the twelve open rows were built; two were decided rather than deferred (Fifo/Lifo
not built, with the criterion applied; the offsetting prohibition half built, with the other half
shown to have no surface). Foreign currency (§ 256a) was decided out of scope on 2026-12-24. On the
same day the allowance on receivables, equity by its components and the separate line for unscheduled
depreciation were built, and the rest was decided. What remains are 🟡 rows where the shape is complete and
one part is left to the caller, and two parts that are not built: netting expenses against income cannot be
noticed (§ 246 Abs. 2), and uncovered losses are not moved to the assets side (§ 268 Abs. 3).
Each is named above and none of them is a class of thing the balance sheet cannot hold.

It is **gated** since 2026-08-29, in the shape its two siblings already had:
`HgbConformanceDocTest` / `hgb-conformance-doc.test.ts` check that every fixture named above exists
and still runs, that no fifth status symbol appears, and that every fact in §8 matches its source.
What that gate cannot say is whether the *law* is stated correctly — only that the document is not
wrong about the product it describes.
