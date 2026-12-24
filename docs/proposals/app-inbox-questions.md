# Three questions the app inbox left open — none of them a defect — ✅ DECIDED

**State: decided, 2026-12-24.** §1: a settled provision that gets an amount again is recorded as
`reopened` (option 2). §2: the dimensions are on the carrier, as one text column. §3: the refusal is
not built, the warning is the answer. The arguments below are as they were written on 2026-08-30.

The app inbox (`docs/FINDINGS.md` in the summae-app repository) is the return value of dogfooding:
an embedding application's register of what it needed from summae and did not get. Eight entries were open when
it arrived. Five were defects and were fixed. **These three were not defects**, and building the
first plausible answer to any of them would have been worse than leaving them open — which is why
they are here rather than in the findings register.

> **Why a memo and not three census rows.** A census row says what is missing. Each of these has an
> options list where more than one option is defensible, and the *reason* one was picked matters
> more than the pick. That is a memo. Mixing the two turns a census into a to-do list of whatever
> was convenient to find.

---

## 1. `remeasureProvision` on a settled provision (app finding F-38)

**Decided 2026-12-24: option 2, built.** The movement and the audit record say `reopened` when a
provision that carried nothing carries something again; a look that finds it still at zero stays
`remeasured`. Pinned by `provisions/provision-reopened`.

```
useProvision      → status "open",    carryingAmount 1000.00
releaseProvision  → status "settled", carryingAmount 0.00
remeasureProvision { amount: 1.00 } → status "open", carryingAmount 1.00   ← accepted
```

A provision that has been used and whose remainder was released is finished: the carrying amount is
zero and the release stands as income in the P&L. Re-measuring it afterwards puts a carrying amount
back onto an account that was empty and moves the status from `settled` back to `open` — in a
library that is otherwise precise about what remains possible after a closing.

**The application was right not to call it wrong, and right not to build around it.** It *could* be
the intended way to correct a provision released too early, and for that a separate operation would
probably be the worse answer. What is missing is not the behaviour, it is the statement: the other
three provision operations say precisely what they refuse, and this one says nothing about this case.

**Four options, and three of them beat the present state:**

1. **Refuse.** A settled provision is not re-measured; a new one is recognised. Cleanest to reason
   about, and the answer most consistent with the rest of the library.
2. **Accept and report it as what it is** — a movement of kind `reopened` rather than `remeasured`.
   Keeps the correction path and makes it legible in the register and in the audit trail.
3. **Accept and document** that this is the intended correction path.
4. **Leave as is** — a state change with no trace, which any register shows as an ordinary
   re-measurement.

**Recommendation: 2.** It preserves whatever the current callers do — nothing is refused that was
accepted yesterday — while making the one thing that was invisible visible. Option 1 is defensible
and is the tidier model, but it is a refusal added to a shipped operation, and a refusal is the one
change that can break an embedding that had a reason we have not heard.

**Why nothing was built meanwhile.** Every option except 4 changes what a caller sees, and picking
one to be going on with would make the decision by shipping it. The application built nothing
either, for the matching reason: its three forms only appear on a provision whose status is not
`settled`, which is what the screen means anyway — a hard block there would be a rule the library
does not have, and the copy would be wrong on the day this is answered.

---

## 2. Dimensions on the Z3 carrier (app finding F-36)

**Decided 2026-12-24: included, built.** One text column `dimensions` at the end of `journal.csv`,
present when at least one exported line carries a dimension — the way `partners.csv` is present when
there are partners. That condition is not only thrift: `io/gdpdu-data-carrier` pins the bytes of a
carrier without dimensions, and those books get exactly that carrier still. Pinned by
`io/gdpdu-dimensions`.

`gdpduExport`'s `journal.csv` has eighteen columns and none of them is a dimension. The data is in
the projection the carrier is built from: `journalExport`'s posting lines carry `dimensions[]`, and
the application's own GDPdU mapping — the one `gdpduExport` replaced — wrote them into the line as a
text column (`costCenter=FERTIGUNG`), deliberately not one column per dimension type, because the
types are tenant master data and a carrier cannot have a column per possible one.

**Both answers are defensible, which is what makes it a decision.**

*Against including them:* § 147 Abs. 6 AO reaches the data **relevant to taxation**. Cost accounting
is internal — `costing-modell.md` says so itself — and a Betriebsprüfung does not audit a BAB.

*For including them:* the dimension is on the **posting line**, not in a costing run. It is part of
what was recorded about that entry, and § 145 AO's Nachvollziehbarkeit is about the entry. A
dimension can also be the reason an expense was allocated the way it was, and dropping it makes a
posting less explicable — the one thing a carrier exists to prevent.

**A third consideration neither side raised, and it weakens the "internal" argument:** a dimension
type is *tenant* master data and need not be a cost centre at all. A tenant may run dimensions for
projects, branches or funded programmes, some of which are squarely tax-relevant. "Dimensions are
cost accounting" is true of the shipped packs' usage, not of the mechanism.

**What is not defensible is the state this was found in**, where the field exists in the source,
disappears in the mapping, and `notProvided` does not admit it. That half is closed: `notProvided`
now names the omission and says where the data can be had, in both languages. The column itself
waits for the decision.

**Recommendation:** include them as one text column, on the § 145 argument plus the third
consideration. But it is a scope call about what a data carrier owes an auditor, and that is not a
call to make inside a bug-fix pass.

---

## 3. Refusing an output tax code on an input entry (app finding F-33)

**Decided 2026-12-24: the refusal is not built.** The warning reaches every route to the impossible
composition; a refusal would cost a pack-format change and be strict in one place the warning already
covers. If a second jurisdiction needs it, `direction` on the tax code version is the shape.

Two entries, identical but for the tax code, both `direction: 'input'`:

```
VSt19 → debit 1500 Vorsteuer   → key 66  base 68.00  tax  12.92
USt19 → debit 3100 Umsatzsteuer → key 81  base 68.00  tax -12.92
```

Same payload, and the second composition is nonsense: a negative tax on a positive base in the key
for taxable turnover, while key 66 — where the input tax belongs — stays empty.

**The application proposed two closures and called the refusal "the stronger answer". Checking it
against the shipped pack shows it is also much the larger one.** A refusal has to know which codes
are input codes, and the obvious derivation — the tax account's subtype — is wrong for three of the
ten German codes:

| code | mechanism | taxAccount | subtype | belongs on |
|---|---|---|---|---|
| `RC13b` | `reverse_charge` | 3100 | `tax_out` | an **input** entry |
| `IGE19` | `reverse_charge` | 3100 | `tax_out` | an **input** entry |
| `IGE7` | `reverse_charge` | 3110 | `tax_out` | an **input** entry |

Reverse charge is precisely the case where the recipient owes the tax, so an output tax account on
an input entry is not the anomaly there — it is the point. A rule reading "output account implies
output direction" would refuse the three codes that make the rule interesting, and a refusal that is
wrong about legitimate bookkeeping is worse than the silence it replaces.

**So a refusal needs a per-mechanism direction table, or a new `direction` field on the tax code —
pack data, a format change, and a migration for every shipped pack.** That is a project, not the
small change it looked like.

**What shipped instead is the first closure, and it is not a placeholder:** `vatReturn.gapWarnings`
gains `reporting_key_sign_mismatch` — a reporting key whose base and tax point in opposite
directions. The predicate is jurisdiction-free and needs no pack data at all: a base and the tax on
it move together, a credit note takes both negative, a correction moves both. Opposite signs are not
a case, they are an artefact. It catches the reported entry, and it catches every other route to the
same broken composition rather than only this one.

**Recommendation: leave the refusal undecided until a second jurisdiction asks for it.** The warning
covers the damage; the refusal costs a pack-format change and buys strictness in one place the
warning already reaches. If it is built, `direction` on the tax code version is the right shape —
the mechanism table is a lookup that would live in the core and be wrong for the fourth jurisdiction.

---

## What these three have in common

All three arrived as "summae accepts something it should not" and all three turned out to be
questions about **where the sentence belongs** — in a refusal, in a warning, in a document, or
nowhere. The application got each of them right in the same way: it wrote the finding, built nothing
against it, and said why the workaround would be worse than the gap. A copy of a rule the library
does not have is wrong on the day the library decides — which is the whole argument for a register
like that one existing at all.
