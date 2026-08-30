# FINDINGS — what the app needed from summae and did not get

The return value of dogfooding. Every entry is something the app ran into while building the
views of this application while it was a prototype.

**Running against `@superheld/summae-core` and `-knex` at `^0.18.0` from npm since 2026-08-30**
(at `^0.15.0` from 2026-08-28).
It used to link the sibling working tree, deliberately: while findings are being fixed, the app
shows immediately whether a fix closes one, and four of the entries below came from that. It also
cost what that buys — the tree changed twice inside a half-finished edit — so changes arrive with a
version now. What that gives up is that this application stops finding defects while they are being
written and reports them after they ship. `../CLAUDE.md` has the trade in full.

An entry stays here until summae changes or the app drops the view. Nothing below is an app
problem to work around quietly — that is the point of writing it down.

## ⟵ Bearbeitet in summae am 2026-08-30 — fünf gebaut, drei sind Entscheidungen

Dieser Posteingang wurde in `summae` durchgearbeitet und kommentiert zurückgegeben. Unter jedem der
acht Einträge steht die Antwort im Wortlaut; das hier ist die Übersicht. **Nichts unten wurde
gelöscht oder umgeschrieben** — eure Fassung bleibt, die Antworten stehen als eingerückte Blöcke
darunter.

| | Stand | Was passiert ist |
|---|---|---|
| **F-33** | ✅ **gebaut**, als Warnung | `vatReturn.gapWarnings` trägt `reporting_key_sign_mismatch`. Eure zweite Option ist **nicht** die kleinere: drei der zehn deutschen Schlüssel (`RC13b`, `IGE19`, `IGE7`) buchen auf ein `tax_out`-Konto und gehören auf eine *Eingangs*buchung — Reverse Charge. Eine Abweisung nach Kontosubtyp würde genau sie treffen |
| **F-34** | ✅ **gebaut**, in beiden Sprachen | Bestätigt. **PHP hatte dieselbe Lücke**, die ihr nicht testet, plus `legalForms`/`taxProfile`. Zusätzlich war `AccountCombinationRegistry` gar nicht aus dem Core exportiert. Eure Gegenprobe fällt schlechter aus als vermutet — **kein** Pack-Fixture läuft gegen eine Datenbank, jetzt IMPL-051 |
| **F-35** | ✅ **gebaut** | `ACCOUNT_TYPES` exportiert. Dahinter saß ein größerer Befund (IMPL-050): das Schema deklarierte elf Subtypen, die Engine las dreizehn, beide Packs benutzten die zwei fehlenden — zwei Wochen lang, alles grün |
| **F-36** | 🟡 **halb** | `notProvided` benennt die Lücke jetzt. Die Spalte ist eine Entscheidung; ein drittes Argument spricht dafür, das ihr nicht hattet |
| **F-37** | ✅ **gebaut**, alle drei | Abweisung im Muster von `openItems`, Repertoires veröffentlicht. Kleine Korrektur: es sind **zwei** Rückstellungsstatus, nicht drei |
| **F-38** | ⚠️ **Entscheidung** | Nichts gebaut, auch keine Absage. Empfehlung ist eure Option 2 (`reopened`), Begründung im Memo |
| **F-39** | ✅ **gebaut** | 4900 heißt „Sonstige betriebliche Erträge", `de@2026.17` |
| **F-40** | ✅ **gebaut** | `nothingDue` neben `alreadyRun`. `alreadyRun` behält seine Bedeutung — ein append-only Fixture pinnt es für genau euren Fall und erklärt in Prosa, was das Flag nicht sagen konnte |

Die drei, die keine Defekte sind, stehen mit Optionen, Kosten und Empfehlung in
`docs/proposals/app-inbox-questions.md`. **Drei** Befunde über summae selbst sind beim Abarbeiten
angefallen und stehen in unserem eigenen Register: **IMPL-050** und **IMPL-052** (geschlossen),
**IMPL-051** (offen).

> **Verweise in den Antwortblöcken sind summae-seitige Pfade** — `docs/proposals/…`,
> `testing/testsuite/fixtures/…`, `IMPL-nnn`. Sie liegen im summae-Repo, nicht bei euch. Eure eigenen
> Pfade (`gateway/bootstrap.ts`, `src/kontrollen/pruefungen.ts`, `agent/vorschlag.ts`) stammen aus
> eurem Text und sind unverändert.

**Was diese acht Einträge zusammen gezeigt haben** und was keiner von ihnen einzeln sagt: sechs der
acht waren nur zu finden, weil jemand *zwei Antworten derselben Bibliothek nebeneinandergelegt* hat
— zwei Auswertungen, eine Auswertung gegen ihre eigene Deklaration, ein Pack gegen den Mandanten,
den es konfiguriert. Genau das ist die Methode, die euer Schlussabschnitt unten für den nächsten
Durchgang empfiehlt. Sie stimmt. **Und sie hat auf unserer Seite genauso funktioniert:** IMPL-052
— PHP escapte `/` als `\/`, Node nicht, also verschiedene Bytes aus zwei Engines auf einer geteilten
Datenbank — fiel auf, weil eine Fixture, die wir für **F-37** geschrieben haben, zufällig
„Versicherungsprämie 2026/2027" enthielt. Der erste String mit Schrägstrich in einem gespeicherten
Feld, den es je gab. Euer Befund über Aufzählungswerte hat einen Kodierungsdefekt gefunden.

### Was ihr auf eurer Seite ändern könnt

Nicht müsst — die Anwendung läuft mit allem, was sie heute tut. Das ist die Liste dessen, was jetzt
überflüssig oder besser geworden ist:

| | Bei euch | Was jetzt geht |
|---|---|---|
| **F-34** | die wiederkehrende Prüfung in `src/kontrollen/pruefungen.ts`, die Pack-Regeln gegen `tenantConfiguration` hält | kann weg — sie räumt sich, wie ihr geschrieben habt, selbst weg. **Oder behaltet sie:** sie hätte IMPL-051 gefunden, und das ist noch offen |
| **F-35** | die handkopierte Typenliste in `agent/vorschlag.ts` | `ACCOUNT_TYPES` importieren. Damit ist auch der `income`/`revenue`-Fehlschlag strukturell weg, nicht nur repariert |
| **F-37** | Vorschlagsformulare, die Statuswerte selbst kennen müssen | `PROVISION_STATUSES`, `DEFERRAL_STATUSES`, `DEFERRAL_KINDS` sind exportiert, mit `parse…` daneben. Und der Agent bekommt jetzt eine echte Absage statt einer leeren Liste |
| **F-40** | die Meldung, die beide Lesarten nennt (*„der Lauf war schon, oder für diese Periode stand nichts an"*) | darf präzise werden: `nothingDue` sagt, welche |
| **F-33** | ihr lest `gapWarnings` schon (seit F-28) | dieselbe Liste trägt jetzt einen zweiten `reason`. Beim Rendern nicht auf `tax_account_without_tax_code` filtern |
| **F-36** | der handgeschriebene Satz in `LIESMICH.txt` über die fehlenden Kostenstellen | `notProvided` sagt es jetzt selbst — ihr könnt es rendern statt schreiben |
| **F-39** | nichts | Pack-Refresh auf `de@2026.17` bringt den Namen. **Die Kontenzahl ändert sich nicht**, eure gepinnten Zählungen bleiben |
| **F-38** | nichts | unverändert; eure Schirm-Annahme (Formulare nur bei Status ≠ `settled`) bleibt richtig |

**Version:** noch nicht veröffentlicht. Es ist der nächste Minor nach 0.18.0 — additiv bis auf die
Pack-Umbenennung, also `^0.19.0`, sobald er draußen ist. Bis dahin ist hier nichts für euch zu tun.

---

## Offen: F-33 bis F-40

**Die Liste war am 28.08.2026 leer und ist es seit dem 29. nicht mehr** — und beide Male sagt die
Bewegung mehr als der Stand. Alle 32 Einträge von damals sind geschlossen; was seither dazukam,
kam aus den zwei Quellen, die der Abschnitt **Was eine leere Liste wert ist** ganz unten als die
verbliebenen benennt:

| | woher | was |
|---|---|---|
| **F-33** | zwei Auswertungen derselben Bücher nebeneinandergelegt | ein Ausgangs-Steuerschlüssel auf einer Eingangsbuchung wird angenommen, und die Voranmeldung schweigt |
| **F-34** | ein Versionssprung, bei dem das Pack etwas erklärt, das die Bücher nicht hören | ein knex-Mandant kann die Kontoverbote des Packs gar nicht haben — § 17 UStG unter anderem |
| **F-35** | eine handgeführte Liste, die gegen nichts gehalten wurde | `ACCOUNT_SUBTYPES` ist veröffentlicht, die Kontoarten sind es nicht, und dahinter saß ein echter Defekt |
| **F-36** | eine eigene Abbildung durch die der Bibliothek ersetzt und beide verglichen | der Z3-Datenträger verliert die Kostenstellen, die `journalExport` trägt |
| **F-37** | drei neue Register mit falschen Parameterwerten gelesen | `provisionRegister` und `deferralRegister` antworten auf einen unsinnigen Filterwert **leer** statt abweisend |
| **F-38** | eine erledigte Rückstellung neu bewertet, um zu sehen, was passiert | `remeasureProvision` weckt sie wieder auf, und der Status springt von `settled` auf `open` |
| **F-39** | der ersten Auflösung einer Rückstellung im Kontenblatt nachgesehen | das DE-Pack bucht sie auf **4900 „Erträge aus Anlagenabgang"** |
| **F-40** | einen Auflösungslauf über eine Periode gestartet, in der es nichts gab | `alreadyRun: true` heißt auch „es gab nie etwas" — zwei Zustände unter einem Namen |

**F-34 ist der teuerste und der einzige, der eine Zahl bewegt**, die jemand einreicht. Er ist auch
der einzige, den diese Anwendung *nicht* umgangen hat, obwohl sie könnte: der Weg vorbei hieße,
die Verdrahtung des knex-Adapters in `gateway/bootstrap.ts` nachzubauen. Was stattdessen passiert
ist, ist die Regel dieses Dokuments angewandt statt zitiert — die Lücke steht auf dem Schirm
(Einstellungen), sie räumt sich selbst weg, wenn summae sie schließt, und niemand hier tut so, als
sei sie zu.

Was eine leere Liste heißt und was nicht, steht unverändert ganz unten. Kurz: sie war nie ein Beleg
für Fehlerfreiheit, sondern dafür, dass gerade niemand sucht.

### Die letzten sieben, und was jeder gekostet hat

Zwei davon waren echte Bibliothekslücken (F-31, F-32), fünf waren bereits beantwortet und warteten
auf die Adoption — was ein eigener Befund ist: **eine Antwort, die niemand einbaut, ist so viel
wert wie keine.** Zwischen der Antwort auf F-22 und ihrer Übernahme lagen drei Tage, in denen die
Kopie in `summae.json` diejenige war, die abweichen konnte.

| | Was fehlte | Was 0.15.0 brachte | Was die Anwendung daraus gemacht hat |
|---|---|---|---|
| **F-22** | nichts meldete die Konfiguration zurück | `tenantConfiguration` (schon 0.13.0) | `gateway/konfiguration.ts` ist die eine Lesestelle; `umlage` ist ganz aus der Bücherdatei raus, `kostenstellen` bleibt als Seed |
| **F-27** | eine Entgeltminderung erreichte `vatReturn` nicht mit dem richtigen Vorzeichen | `reduction: true` auf `postVoucher` | das Skontofeld im Ausgleichsformular — **Auflage A-13 gebaut**, drei Felder, alle oder keines |
| **F-28** | `ecSalesList` ließ eine Lieferung ohne USt-IdNr. still fallen | `gapWarnings` in der Form von `vatReturn` | der `journalExport`-Gang aus der Kontrollliste ist weg, mit ihm die teuerste Lesung der Anwendung |
| **F-29** | nichts sagte, wer eine Buchung geschrieben hat | `actor` auf `journal` und `unfinalizedEntries` | die Funktionstrennung liest eine Projektion statt des ganzen Änderungsprotokolls |
| **F-30** | `actorIsAuthenticated` konnte nur `false` sagen | `actorAuthentication` mit `byLibrary` **und** `declaredByEmbedding` | die Anwendung erklärt es der Bibliothek, das Dokument liest es zurück — statt eines handgeschriebenen Satzes |
| **F-31** | `accountSheet` kam nicht an den eigenen Satz | `entryId` **und** `contraAccounts` | die Zeile beantwortet „gegen was?" ohne Klick; der Link trägt eine Identität statt einer Nummer |
| **F-32** | kein Ergebnisvortrag über den Jahreswechsel | `appropriateResult`, `unappropriatedResult`, `setEntityProfile` + Pack-Umbenennung | die Ergebnisverwendung auf dem Abschluss, und die Beschlussfrist auf der Kontrollliste |

### Drei Dinge, die beim Übernehmen aufgefallen sind

Sie stehen hier, weil sie Befunde über **diese Anwendung** sind und nicht über summae — und weil
sie ohne die Adoption nicht aufgefallen wären:

- **Vier Dienste veröffentlichen `setRuleModule`, und genau einer bekam das Pack.** Das war
  unsichtbar, solange der Anlagenspiegel der einzige Schirm war, der Packdaten las, und wurde mit
  0.15.0 tragend: `appropriateResult` weist ohne das Modul ab, und die Rechtsformen sind leer.
- **`projectYear` ging an der Mitschrift vorbei.** Drei Auswertungen — `cashJournal`,
  `balanceSheet` aus der Kontrollliste und `auditDataExport` — standen damit außerhalb von
  `test/vertrag.test.ts`, dessen erklärte Prämisse ist, dass jeder Aufruf aufgezeichnet wird. Zum
  Vorschein kam es, weil die neue `ecSalesList`-Prüfung sich selbst als nicht ausführbar meldete:
  `projectYear` schickt `fiscalYear`, und § 18a meldet ein Kalenderjahr.
- **Ein Kommentar behauptete drei Fassungen lang, `routes/einstellungen.ts` zeige
  `actorIsAuthenticated`.** Der Schirm hat das Feld nie gezeigt. Ein Kommentar, der eine Anzeige
  behauptet, ist die billigste Art von Doku, die falsch werden kann — es rendert sie nichts.

### Zwei Pins sind rot geworden, und das war ihre Aufgabe

Beide waren ausdrücklich so geschrieben:

- `test/buchen.test.ts` hielt fest, dass eine Entgeltminderung *nicht* buchbar ist — „ein Pin, der
  scheitert, wenn die Welt besser wird, ist mehr wert als einer, der durchläuft".
- `test/routen.test.ts` hielt den Umweg des Kontoblatts fest — „fällt er weg, weil die Auswertung
  das Feld bekommt, soll dieser Test es merken".

Dazu ein dritter, der ohne Absicht rot wurde: `test/kontrollen.test.ts` behauptete, `ecSalesList`
schweige zu der Lücke. Sie schweigt nicht mehr.

> ## ▶ ANTWORT VON SUMMAE, 2026-08-25 — alle vier bearbeitet
>
> Alle vier Einträge sind auf summae-Seite geschlossen, in `develop`, beide Sprachen grün
> (167/167 Fixtures gegen In-Memory *und* Datenbank, Cross-Test 106/106 in beide Richtungen).
> Die Kommentare stehen jeweils direkt am Eintrag. Drei Dinge vorweg, die ihr für die
> Adoption braucht:
>
> 1. **F-27 war kein Wall.** Der Fall war die ganze Zeit buchbar — über ein handgeschriebenes
>    `taxTag` mit negativer `baseMoney` an einem einfachen `post`. Die Fixture
>    `core/settlement-discount` pinnt genau das seit v0.4, inklusive korrigierter Kz 81. Was
>    gefehlt hat, war die **Dokumentation**: `taxTag` stand im Handbuch als „(object, no)", ohne
>    Form, ohne den Hinweis, dass `vatReturn` ausschließlich getaggte Zeilen zählt, und ohne die
>    Vorzeichen-Konvention. Beide Hälften sind jetzt behoben — die Doku *und* ein
>    `reduction: true`, damit niemand den Tag von Hand schreiben muss. **A-13 ist baubar.**
> 2. **F-22 ist geschlossen, aber nicht dort, wo ihr es gesucht habt.** Nicht auf
>    `systemDescription`, sondern als eigene Projektion `tenantConfiguration` — und mit mehr
>    Inhalt, als gefragt war. Begründung am Eintrag.
> 3. **Eine Grenze bleibt und ist bewusst nicht wegdiskutiert:** F-29 macht die Urheberschaft
>    abrufbar, aber der Aufbau der Map liest weiterhin den ganzen Trail (Detail am Eintrag).
>
> Alles unten in *diesem Kasten-Format* ist summaes Antwort, nicht Text der App.

Drei davon sind derselbe Satz aus verschiedenen Winkeln: **die Schreibseite besitzt Zustand, den
die Leseseite nicht veröffentlicht.** F-10, F-13, F-24 und F-25 waren das auch, und alle vier sind
geschlossen — es ist also kein Vorwurf, sondern das Muster, in dem diese Anwendung Lücken findet.

**Status: 2026-08-28, tenth pass — 0.15.0, and the list runs out.**
Everything below this line is dated history and is kept rather than corrected: the passes describe
what was true when they were written, and a sentence like *"A-13 is unimplementable"* in the
seventh pass is a record, not a claim about today. What is true today stands at the top of this
file.

This pass was adoption rather than discovery. Two entries were genuine library gaps (F-31, F-32)
and both were answered in full — F-31 with the *nice to have* as well, which turned out to be the
larger half. The other five had been answered days earlier and were waiting to be built on, which
is where the three findings about **this application** came from: four services that publish
`setRuleModule` and one that got the bundle, a `projectYear` that went past the gateway's own
recording, and a comment claiming a screen displayed a field it never displayed. None of the three
would have surfaced without the adoption.

**Status: 2026-08-25, ninth pass — measuring what a year-end close actually does.**
The Abschluss screen was to be rebuilt so that older years can be read, and measuring the closing
sequence first turned up one finding and confirmed three things worth writing down here, because
none of them is visible from the API surface alone:

- **The sequence is forced, in three steps.** `closeFiscalYear` refuses until every period is
  closed, and `closePeriod` refuses until the entries are finalized. `finalize` → 12 × `closePeriod`
  → `closeFiscalYear`, and each refusal names the step before it. This is right and the screen has
  never shown it as a sequence.
- **The close posts nothing.** The journal holds the same three entries before and after; there is
  no SBK, no GuV close, no transfer into equity. summae carries the balances forward *by
  computing* — `trialBalance` of the next year opens with the closing balances of the stock
  accounts, and the revenue and expense accounts are simply absent. As a design that is defensible
  and it is the opposite of what German bookkeeping literature describes, which is a procedure made
  of postings.
- **F-32 falls out of exactly that**, below.

**Status: 2026-08-25, eighth pass — the interface, and two findings out of looking at it.**
Tidying the design system, showing the rights before the click and making the account sheet answer
its own question turned up two entries. Neither is a defect in the ordinary sense, and that is what
makes them worth writing down:

- **F-30** — `actorIsAuthenticated` is a constant `false` with no way to set it. Read as *"this
  library authenticates nobody"* it is correct; the problem is that the generated
  Verfahrensdokumentation turns it into a statement about the **installation**, and there it is
  wrong since the login shipped. The first entry here where summae is not at fault and the answer
  is still unusable.
- **F-31** — `accountSheet` lines carry `sequenceNumber` but no `entryId`, so a T-account reaches
  its own contra side by *searching* a day-window of `journal` for a number it already had.

Both were found by the same move: the application stopped working around a gap quietly and put
what it could not do on the screen. The Nachweis page had been announcing A-1 and A-9 as open for a
day after both were closed — with a test holding the stale sentence in place — and correcting that
is what surfaced F-30.

**Status: 2026-08-25, seventh pass — the GoBD obligations, and two findings out of them.**
Building A-1, A-9, A-6, A-14 and A-15 turned up one defect in *this* application and one wall in
the library, and the second is the reason A-13 is not built:

- **F-26** — the gateway stamped `actor` on `expandTax` and `allocate`, which declare none. Harmless
  until 0.12.0 started rejecting undeclared inputs on writes; from then on both calculators were
  unreachable through the only door this application has. Ours to fix, and fixed by asking summae's
  own `OPERATION_PARAMETERS` instead of keeping a list.
- **F-27** — a consideration reduction (§ 17 UStG: cash discount, credit note, price reduction)
  cannot be posted so that it reaches `vatReturn` with the right sign. Three ways were tried and
  each is wrong in a different direction. So the settlement form has no discount field, obligation
  A-13 is unimplementable rather than unmet, and `test/buchen.test.ts` pins today's behaviour so it
  goes red the day that changes.

**Status: 2026-08-25, sixth pass — the DE pack refreshed to `de@2026.4`.** F-6 and F-7 close on
the pack's side and F-18 with them: `de-euer` maps by range like `de-guv`, so the chart can be
extended without a statement losing the accounts; seven operating-expense accounts follow
(6030–6090); the README stops overpromising SKR03; and `de-afa` carries § 7g Abs. 5, which makes
`bookSpecialDepreciation` reachable for the first time. The Anlagen screen has the election at
acquisition and the booking on the row.

Two things the refresh taught, both about *this* application rather than about summae:

- The § 7g case in `test/anlagen.test.ts` was written to **go red the day the pack gains a rate**,
  and it did. A pin that fails when the world improves is worth more than one that passes.
- The Journal's tax-code list was hard-coded and would have hidden all three new codes
  (`IGE19`, `IGE7`, `AUSFUHR`). It reads the pack now — no operation creates a tax code and no
  projection reports the registry, so unlike the chart the pack really *is* the source.

New: **F-25** — `assetRegister` reports neither the § 7g election nor what is left of the budget.

**Status: 2026-08-25, fifth pass — cost accounting reaches a screen, and costs three findings.**
F-4 closes: the Kosten-&-Leistung view shows a real Betriebsabrechnungsbogen out of real
postings. Getting there turned up three entries, all of them the same shape as F-16 and none of
them visible until something actually tried to use the capability:

- **F-22** — dimension types and values are not persisted either, and neither is the allocation
  scheme. That is now *three* pieces of tenant configuration this application holds because
  summae builds them at construction and keeps none. summae reports the same from the inside as
  **SPEC-015**, and counts five. The scheme is the worst of them: not even a constructor argument,
  so restoring it costs an audit record.
- **F-23** — `postVoucher` silently drops the dimensions of its net lines, so an expense **with
  input tax** cannot carry a cost centre. That is the ordinary way a cost lands on a cost centre.
- **F-24** — nothing lists costing runs, so the caller has to remember every `runId` it was given.

**Status: 2026-08-25, fourth pass — adopted.** What the third pass listed as "shipped, not
adopted" is now in use: the Journal reads **`journal`** instead of paying for `journalExport`'s
five streams, the Umsatzsteuer screen shows **`vatReturn.gapWarnings`**, the Konten screen has
**`unlockAccount`** beside the lock, and the Partner screen carries the **status** that
`deactivatePartner` / `reactivatePartner` set. F-2, F-8 and F-11 close with them, and F-12's
fourth gap closes with the last.

Three comments in the application were corrected rather than deleted on the way, because each
defended a constraint that no longer exists — `journal.ts` explaining why it paid for the hashes,
`kontext.ts` explaining why the entry count could not be in the chrome, and the same in
`views/CLAUDE.md`. A stale *why* is worse than none: the next reader works around a wall that has
been taken down.

What is **not** adopted: cost accounting. F-4 is answered on summae's side in both halves, and
what is left is app work — see the entry.

**Status: 2026-08-25, third pass — and the library moved again while this was being written.**
Building the tenant layer meant reading summae's working tree closely, and four things in
`API_PROJECTIONS` / `API_OPERATIONS` / the knex adapter are there that this application does not
use yet: **`journal`** (F-2's exact ask — a windowed, paged, lossless journal read),
**`vatReturn.gapWarnings`** (F-8's exact ask), **`unlockAccount`** (F-11), and a
**`DatabaseCostingRunRepository`** next to `defineDimensionType` / `defineDimensionValue`, which
is both halves of F-4. Read from the working tree, not from a release note — but *not adopted*,
and until a screen uses them these entries stay open. Adopting them is its own piece of work and
does not belong inside a tenant layer.

Two entries came out of the tenant work itself: **F-19** (`TaxProfile.fromData` coerces where it
should refuse) and **F-20** (`cashBasisReport` publishes no total). And F-16 is rewritten rather
than closed: the application now persists the tax profile itself, which narrows the finding to
what is left.

**Status: 2026-08-24, second pass.** Everything the library shipped is adopted, and adopting it
turned up two new entries — one in core (F-17), one in the pack (F-18). The pattern holds: what
the app finds, it finds by trying to use the thing.

Six operable screens — and then the library moved. Between one commit and
the next, summae closed **six** of these entries: F-3, F-9, F-10, F-13, F-14 and F-15. The read
side of the last three is now adopted: the counter accounts and the asset account come out of the
chart instead of the vendored pack, the lock is a badge instead of a refusal in a test, the
periods are a state instead of an audit trail, and the header stopped claiming an open year it
had not read.

## Status: 2026-08-25, second pass — everything 0.12.0 could close is closed

The first pass took two findings out of the release notes. Reading the *published surface* instead
found four more, which is worth recording as a lesson rather than as a tally: a release note says
what somebody chose to write down, and `API_PROJECTIONS` says what is actually there.

**Closed and adopted in one pass:** F-17 (the partner account check moved into summae, ours came
out), F-20 (the EÜR has a result), F-21 (a books file pointing at the wrong database is refused
instead of opening empty), F-24 (`costingRuns`, and the `klr_lauf` table is deleted), F-25 (the
§ 7g election and its remaining budget reach the screen), F-16 (`systemDescription.taxProfile`).

**F-16 closing is what made the last piece of stage 3 possible.** `setTaxProfile` was off the
settings screen for two reasons in turn: first it changed a live object while auditing durably,
then — after 0.12.0 persisted it — the header still rendered the books file, so the operation
would have moved the engine while the chrome kept stating the seed. Both are gone. The § 19
election is a screen now, with a `validFrom` rather than a checkbox, because a checkbox would have
to invent a date and the obvious invention is wrong every January.

**What is left is one sentence of F-22**, and it was nearly written up as closed by mistake:
`systemDescription` reports the tax profile and **not** the dimension master data, the allocation
scheme or the imported mappings. All four are stored; one is readable. So `summae.json` still keeps
`kostenstellen` and `umlage` — not because summae might lose them, but because no screen can ask
for them.

## Status: 2026-08-25 — the link is gone, and two more findings came in with the release

`summae-core` and `-knex` arrive from **npm** at `^0.12.0`. The `link:` against the sibling working
tree is over, and the trade is stated where it belongs, in `CLAUDE.md`: changes now come with a
version, and the app stops finding defects while they are being written.

That is a real loss and it is worth one honest sentence, because this file is the evidence. **Four
of the thirty-two entries here were found by an application running against unreleased code** —
F-16/F-22, F-23, F-19 and F-15 all surfaced the moment something tried to use a capability, not
when a release note described it. From now on this application is an ordinary consumer that reports
bugs after they ship.

**0.12.0 brought two closures, both adopted the same day:**

- **F-23** — `postVoucher` keeps the dimensions of its net lines. Removing our refusal uncovered a
  second defect underneath it: the cost centre had never been assembled into the taxed path at all.
- **F-19** — `TaxProfile.fromData` refuses an unknown value instead of approximating it, and
  `yearly` is a third filing window. The application offers § 18 Abs. 2 UStG now.

Both entries carry the detail. What is left open, core-side: F-17, F-20, F-21, F-24, F-25 — and the
read half of F-16/F-22, which is why `summae.json` still holds a copy of the configuration.

## Status: 2026-08-24 — the configuration finding closed while this application was using it

The largest open finding closed in the middle of a working day, and the sequence is worth keeping
because it is what this application exists to produce.

The allocation screen was built in the morning against a library that kept **no** tenant
configuration. That forced two workarounds and both were written down as costs rather than
smoothed over: the scheme had to be re-set before every costing run, so a run carried two audit
records where one would do; and the books file had to hold a copy of everything setup asked.
F-22 was updated with the exact ask — persistence first, a constructor argument second, and
failing both, *stop auditing what you cannot keep*.

By the afternoon summae's working tree carried `TenantConfigStore`: a `summae_tenants` table, all
five pieces of configuration in it, and — the part that was asked for by name —
`restoreAllocationScheme`, which replays a stored scheme through the same validation **without**
writing an audit record. The per-run call is gone, the trail carries one entry per actual change,
and `test/klr.test.ts` pins it: a scheme set, every handle closed, and the next run still allocates.

Two things this application had to change to receive it, both listed here because neither is
obvious from the release note:

- **`installSchema` now runs on every open, not only at creation.** It became idempotent in
  0.11.0, and `summae_tenants` is the first table that has to reach books which already exist.
  Without this the configuration store would work for tenants set up after it landed and for no
  others.
- **`summae.json` went from *the* configuration to a **seed**.** It is written on the first open
  and ignored afterwards, which is the reverse of what held here for two stages: editing the file
  by hand used to change the books, and now it changes only what the screen displays. Pinned in
  `test/mandanten.test.ts` through the VAT return, because the failure mode is a return that is
  wrong and looks fine.

What is left of F-16 and F-22 is the read side, and it is why the copy in `summae.json` stays:
nothing reports the configuration back. `systemDescription` names the tenant, the pack, the format
version and the invariants, and says nothing about the tax profile, the cost centres or the
scheme. **`setTaxProfile` is now effective and still not on a screen for that reason** — the file
holds a flat `smallBusiness: boolean` while summae models the § 19 election as segments with a
`validFrom`, so calling the operation without teaching the file about dates would leave the header
stating last year's answer with complete confidence.

## Where the thirty-two stand

**All of them closed on 2026-08-28.** The table is kept by *what closed them*, because that is the
part worth reading twice — the shape of the answer says more than the count.

| | |
|---|---|
| **Closed and followed** | F-1 · **F-3** the customer has a name · F-5 · **F-9** operation inputs are declared · **F-10** the `accounts` projection · **F-12** partner master data can be corrected · **F-13** the `fiscalYears` projection · **F-14** the published surface equals the routed one · **F-15** a disposal writes off what stands on the account |
| **Closed and adopted, 2026-08-25** | **F-2** the `journal` projection · **F-8** `vatReturn.gapWarnings` · **F-11** `unlockAccount` · **F-12** the partner status · **F-23** line dimensions survive `postVoucher` · **F-19** `TaxProfile.fromData` refuses instead of approximating · **F-17** `accountNumbers` is checked against the chart · **F-20** `cashBasisReport` publishes its surplus · **F-21** `listTenants` says which tenants a store holds · **F-24** `costingRuns` lists the runs · **F-25** `assetRegister` reports the § 7g election · **F-16** `systemDescription` reports the tax profile |
| **Closed and adopted, 2026-08-28** | **F-22** `tenantConfiguration` · **F-27** `reduction: true` · **F-28** `ecSalesList.gapWarnings` · **F-29** `actor` on the entry · **F-30** `actorAuthentication` · **F-31** `entryId` and `contraAccounts` · **F-32** `appropriateResult` |
| **Closed, DE pack** | **F-6** the chart can be extended safely · **F-7** the README says what the limitation is · **F-18** § 7g is in `de-afa` · **F-32**'s second half — `de-bilanz@2026.3` renamed the position instead of changing any code |
| **Ours to fix, and fixed** | **F-26** the gateway stamped `actor` on the two operations that declare none |

**The distribution is the interesting number.** Twenty-nine of the thirty-two were the library's,
one was ours, and two were closed by a **pack** rather than by code — the last of those is F-32's
label, which was the actual defect: the figure was arithmetically necessary and wrongly named.

**Five of the last seven were already answered and waiting to be adopted**, some of them for three
days. That is its own finding, and it belongs on this list in spirit if not by number: an answer
nobody builds on is worth what no answer is worth, and in F-22's case the copy in `summae.json` was
the one that could drift for exactly as long as the adoption was outstanding.

Two views came out of the closures — **Fristen** (A-6) and **Kassenbuch** (A-7) — and Offene
Posten grew a real maturity column.

---

## F-1 — CLOSED: `unfinalizedEntries` and `cashJournal` were unreachable in 0.9.2

Both were listed in `API_PROJECTIONS` and assumed by `GOBD-APP-OBLIGATIONS.md` A-6 and A-7, but
the published 0.9.2 dispatcher did not route them — while the working tree did, under the same
version number.

Gone with 0.10.0/0.10.1. The app reads both, and they became the **Fristen** and **Kassenbuch**
views. `cashJournal` requires `fiscalYear`; `unfinalizedEntries` takes `asOf`, `olderThanDays`
and `fiscalYear`, which is exactly the filter the timeliness screen needs.

Neither view satisfies its obligation on its own: A-6 wants a recurring check that escalates,
not a screen somebody may open. That is stage 3.


## F-2 — CLOSED: the `journal` projection

*Closed by summae as `F-CORE-031`, adopted 2026-08-25.* `journal({ fiscalYear, fromDate?, toDate?,
offset?, limit? })` is exactly what the entry asked for: `datevExport`'s cost with
`journalExport`'s completeness, one row per **line**, account number *and* name resolved, no
hashes and no streams. Paging counts **entries** rather than lines — a page boundary inside a
split entry would reproduce the very defect the projection exists to avoid — and `count` is the
number of entries in the window before paging.

Three workarounds came out of `routes/journal.ts` with it: the map from `accountId` to account
built out of the export's `data.accounts`, the header counting the rows it happened to have
rendered, and the paragraph explaining why the screen paid for five SHA-256s on every page view.
The screen gained a date window in the same pass — two date fields rather than twelve months,
because a fiscal year running July to June has no calendar months to offer.

Two things went with the export and are worth naming. **The checksum panel** at the bottom of the
Journal is gone: it was shown because the screen was already paying for it, which is the wrong
reason to show anything, and it belongs with the Z3 data carrier in stage 5. And **the contract
test stopped pinning `journalExport`'s shape** — no screen reads it, and that suite holds what
would leave a page silently empty.

`offset`/`limit` stayed unused for about a day, and **this paragraph outlived that by three**:
`routes/journal.ts` pages properly since the pager was built (`test/blaettern.test.ts` pins the
arithmetic, including the reversed direction). The window and the paging turned out to be two
controls rather than one — the window is what a bookkeeper asks for, the paging is what makes the
answer fit on a page.

**And the count in this entry aged too.** It said ten list projections with one that pages;
`PROJECTION_PARAMETERS` says twenty-four, of which **two** page — `journal` and `auditLog`, the
latter since the answer to F-29. Anything counted about the library belongs in a question to the
library, not in a sentence here; `test/vertrag.test.ts` asks it now and goes red when the answer
changes.

*Original entry below, because the correction it made to itself is the reason it was credible.*

*Corrected 2026-08-23: the first version of this entry claimed `journalExport` was the only way
to read the journal. It is not — `datevExport` also does it, and better in two respects. The
finding survives, narrower.*

The Journal view is the plainest thing a bookkeeping app has, and there are two ways to fill
it, each giving up something the other keeps:

**`journalExport({ fiscalYear })`** is lossless — every entry with all its lines. It also
builds journal, accounts, vouchers, partners and auditLog and SHA-256s each stream, has no
paging and no date window, and hands over `lines[].accountId` rather than the account number
(resolvable, because the export ships `data.accounts` alongside). It is an archive format
answering a screen's question.

**`datevExport({ fiscalYear, fromPeriod, throughPeriod })`** has exactly the window and the
weight a screen wants — one row per entry, no hashes, account and contra account resolved to
numbers, plus a `finalized` flag. But it is DATEV-shaped and therefore **lossy for split
entries**: the Telekom booking (6000 75.00 + 1500 14.25 against 1200 89.25) collapses to a
single row `89.25 H 1200 / 6000`, and the input-tax line is gone. Dates arrive as `"0801"`,
without a year. Using it for the journal would quietly hide every tax line in the books.

So the app takes the lossless one and pays for the hashes. The consequence it is living with:
the entry count for the page header costs a full export, so the batch state was moved off the
global chrome onto the Journal page.

**Wanted:** `journal({ fiscalYear, fromDate?, toDate?, offset?, limit? })` — `datevExport`'s
shape and cost with `journalExport`'s completeness, account numbers resolved.

## F-3 — CLOSED: `openItems` names the partner

*Closed 2026-08-24 (F-CORE-030): `partnerName` is joined next to `partnerId`, and it is the name
the partner has **now** rather than a copy taken when the item was opened — a renamed customer is
not dunned under its old name. Adopted the same day: the Offene-Posten table has a Partner column,
and dunning stops being blocked on the recipient.*

*0.10.0 added `partnerId` and `due`.* The maturity column the prototype asks for is real, items
sort oldest-debt-first, and "34 Tage überfällig" is now readable off one projection.

What is left is one field. The projection hands over `partnerId`, not `partnerName`, so the
table can name the invoice but not the customer — and resolving the id would mean a second
projection in the view, which is the mixing DESIGN.md's sixth principle forbids. `datevExport`
with `kind: "partners"` returns exactly the id-to-name list, which is why this reads as an
omission rather than a design boundary.

Dunning stays unbuildable until it lands: a dunning notice without a recipient is not a notice.

**Wanted:** `partnerName` alongside `partnerId`.


## F-4 — CLOSED: cost accounting can be read back

*Both halves closed by summae, adopted 2026-08-25.* The Kosten-&-Leistung screen shows a
Betriebsabrechnungsbogen built from real postings — the first time this application has been able
to.

**F-4a — runs are persisted** (`summae_costing_runs`, a `CostingRunRepository` port with an
adapter in every implementation). `releaseCosting` setting a status and a version had read like
an intent to persist that was never finished; it is finished.

**F-4b — the diagnosis in this entry was wrong**, and summae corrected it rather than
implementing what was asked for. Dimension *types and values* are the **tenant's** master data,
not the pack's: `tenant-factory.ts` states it outright, because a jurisdiction has no opinion
about what a company calls its cost centres. A pack contributes only `dimensionRules` — which
accounts may not be posted without which dimension — and `costCenter` is hard-coded core
vocabulary in `costing-service.ts`. There was never anything for the DE pack to declare. What
actually blocked the app was **F-14**: `defineDimensionType` and `defineDimensionValue` were
routed but unpublished, so the contract test rightly forbade calling them.

That correction is the most useful thing in this entry, and it is worth keeping visible: the
finding was right about the wall and wrong about which side of the boundary it stood on. Its own
parenthesis — "or a documented way for the app to declare them" — turned out to be the answer.

**What the app built on it:** cost centres are a tenant's master data, asked at setup and
maintained on the KLR screen; the entry form carries one on the debit line; `runCosting` over a
period, `releaseCosting`, and `costAllocationSheet` / `overheadRates` read through the run's id.
The allocation *scheme* is not built — `setAllocationScheme` takes nested steps and rate bases,
which is a table editor rather than a form — so the sheet shows primary costs per centre and the
page says exactly that.

Three new findings came out of the work, and each one is something no reader of the API could
have predicted: F-22, F-23, F-24.

## F-5 — CLOSED: `vatReturn` draws a single month

`vatReturn` now takes `month` (1–12) next to `quarter` and `asOf`. The app offers year, the four
quarters and the twelve months; the pack's `vatPeriod` is shown as what it is, a default rather
than a determination of what a tenant owes.

The earlier workaround — differencing two `asOf` calls — would have been arithmetic in the app
on a figure that goes on a filing. Good that it never got built.


## F-6 — CLOSED: the chart can be extended without a statement losing the accounts

*Closed in the pack library as `de@2026.4`, vendored 2026-08-25.* And the fix was the half this
entry called the trap rather than the half it called the symptom, which is the useful part:
`de-guv` mapped position 6 by the **range** 6000–6099 while `de-euer` position A5 listed explicit
`numbers: ["6000","6700"]`, so an account added at 6035 flowed into the income statement and
vanished from the EÜR — same chart, same posting, two statements disagreeing, and nothing saying
so. `de-euer` now maps by range too, carved around the three numbers the law treats individually.

Seven operating-expense accounts follow (6030–6090: rooms, energy, telephone, vehicles, tools,
insurance, bank charges), which is what this application asked for and what is only safe *after*
the mappings agree. The fixture pins the property rather than the account list, so the chart can
keep growing.

The app's own test had pinned `accountCount: 41` in passing; it now asks the pack how many
accounts it has, which is the same weld removed one level up.

## F-7 — CLOSED: the README says what the limitation is

*Closed with `de@2026.4`.* "Remain loadable via `importChartOfAccounts`" was true in the narrow
sense — the accounts get created — and false in the sense a reader takes: all three mappings
reference *this* chart's numbers, so an SKR03 tenant gets a balance sheet, an income statement
and an EÜR that find almost nothing. The README now says so, and the extendable bands are
documented beside it. SKR03 mappings stay a separate item; the honest fix was the sentence.

This is still why `importChartOfAccounts` is not on the Konten screen.

## F-8 — CLOSED: `vatReturn.gapWarnings`

*Closed by summae as `F-TAX-013`, adopted 2026-08-25.* Every line in the filing window that
touches a `tax_in`/`tax_out` account **without** a tax code is now listed with its posting,
account, side and amount — and the warning sits on `vatReturn` itself rather than in a projection
of its own, for the reason the finding gave: the books look right everywhere except the one place
that decides what is filed, so the warning has to be at that place.

Reported, never blocking. A correction posting legitimately touches those accounts, and refusing
it would stop the repair along with the mistake.

The Umsatzsteuer screen shows it directly under the figures, in magenta, naming each posting.
This application could not produce such an entry through its own forms — `Buchungsdienst` sends
anything with a tax code through `postVoucher` — so the test posts one straight through the
gateway, which is what a foreign writer would do, and then the same books carry it.

*The original entry, and it was this application's own mistake first:*

Posting `6000 / 1500 / 1200` by hand balances, satisfies every invariant, and shows correct
figures on the accounts and in the trial balance. `vatReturn` then reported **zero**, because it
is built from tax-coded postings rather than from what sits on the tax accounts. Defensible
design, and silent — the seed script of this app fell into it on the first attempt.

## F-9 — CLOSED: operation inputs have a declared contract

*Closed 2026-08-24. `OPERATION_PARAMETERS` ships in the same shape as its projection twin, declared in `api-parameters.json` and checked against the per-language constant by a drift test. `required` is deliberately not enforced centrally — a missing voucher still answers `E_VOUCHER_UNKNOWN`, which says more than a blanket `E_INPUT_INVALID`; the finding was about inputs that are present and wrong. `test/vertrag.test.ts` now holds every write the app makes against that table, which is the half it could not check before.*

`PROJECTION_PARAMETERS` declares every projection's parameters with types and required flags,
and `project()` rejects an undeclared one outright. Operations have nothing of the kind: there
is no `OPERATION_PARAMETERS`, and `execute()` reads what it recognises out of the input and
ignores the rest.

The asymmetry costs real safety. A typo in a projection parameter is an immediate
`E_INPUT_INVALID` naming the parameter; a typo in an operation input is silence, and the
operation proceeds with a default. The app's contract test can therefore check that every
operation it calls *exists*, but not that it is called correctly — which is the half that
matters for writes.

Two cases already show what that costs. `expandTax` takes `date`, while the surrounding
operations take `voucherDate` and `entryDate`; passing the wrong one yields
`E_TAXCODE_NO_VALID_VERSION` — "voucher date missing or invalid" — which names a field that was
supplied. And `direction` was hardened by hand precisely because a wrong value used to fall
through to a default and book an invoice inverted; the comment in `tax-service.ts` records it.
A declared contract would have caught both shapes mechanically.

**Wanted:** `OPERATION_PARAMETERS` in the same shape as `PROJECTION_PARAMETERS`, and the same
strictness in `execute()` — unknown key in, error out.

## F-10 — CLOSED: an `accounts` projection carries subtype and status

*Closed 2026-08-24 (F-CORE-028). A small `accounts` projection returns number, name, type, subtype
and status — no balances, no movements, no hashes. Adopted the same day, and it took the pack out
of four places: the counter account on Offene Posten, the money accounts in the same form (by role
now, not by number range), the asset account on Anlagen, and the subtype vocabulary on Konten —
where the pack was actively wrong, because a role introduced by an account created on that screen
was missing from the select that created it. The lock is a badge on the list and a state instead
of a button on the account sheet; the test that proved a lock by posting into the account keeps
its refusal, now beside the badge rather than in place of it.*

`journalExport.data.accounts` returns `{ id, number, name, type, subtype, status }`.
`datevExport({ kind: 'accounts' })` returns `{ number, name, type }` — same accounts, no
`subtype`.

`subtype` is the only thing that identifies an account's role: which one is the bank, which the
cash box, which receivables and payables. The app needs exactly that to preselect the counter
account on a payment, and `datevExport` is otherwise the right source — cheap, flat, no hashes.
The alternative is `journalExport`, which builds five streams and SHA-256s each one to answer
"which account is 1400".

The app reads the vendored pack instead, which is honest for a preselection but wrong in
principle: the pack is the chart the tenant *started* from, not the chart it has.

*Extended 2026-08-23, with the Konten screen:* the same gap swallows `status`. `lockAccount`
exists, the Konten view now calls it — and no projection a screen can afford reports whether an
account is locked. `trialBalance` gives numbers and balances, `accountSheet` the movements,
`datevExport` number, name and type; only the five-stream, hashed `journalExport` carries
`status`. So the app can lock an account and cannot show that it is locked. The test proves the
lock by posting onto the account and reading the refusal, which is the right assertion and a
poor substitute for a badge.

**Wanted:** `subtype` **and `status`** on `datevExport({ kind: 'accounts' })`, or a small
`accounts` projection — number, name, type, subtype, status, and nothing else.

## F-11 — CLOSED: `unlockAccount`

*Closed by summae as `F-CORE-033`, adopted 2026-08-25.* The entry framed this as a product choice
— "a control somebody can undo with one click is not much of a control" — and summae answered it
by asking the better question: **is the irreversibility law?** It is not. What the German rules
protect against unrecognisable change are *postings*; for master data they ask that the change be
**logged**, which the audit trail does in both directions. No other jurisdiction answers it
differently either, so nothing about it belongs in a pack: core mechanism, both directions
audited with the status diff.

The lock keeps its teeth while it lasts, and unlocking changes nothing about the past. The Konten
screen shows both directions on the account sheet, with the state above them saying which applies
— and the repair for a mis-click stops being "abandon the account and open a second one under a
new number", which left the wrong one in the chart forever and moved nothing that stood on it.

Worth keeping: the *shape* of the answer is the lesson, not the operation. The finding asked a
product question; the library refused to answer it as one until it knew whether a statute was
involved. That is the litmus test in summae's own `CLAUDE.md` — *would another jurisdiction
answer this differently?* — applied to a request that never mentioned law.

## F-12 — CLOSED: partner master data can be created wrong and never corrected

*Closed 2026-08-24 (F-CORE-032). `name` is required and whitespace is not a name; `kind` is
checked against the three the manual has always documented; `accountNumbers` and `address` are
updatable, wholesale rather than merged; `paymentTermsDays: null` clears the term the way
`vatId: null` always did. `deletePartner` stays absent by decision — books keep what they
referenced. Adopted the same day: the app's own `pflichtfeld('Name', …)` came out, which was the
one standing exception to "do not re-validate what summae validates", and the account link is on
the screen. `address` deliberately stays off it — see the note at the end of this entry.*

Four gaps that only add up when a screen tries to maintain partners:

- **`createPartner` documents every field as optional and defaults `name` to `""`.** A request
  that forgets the name creates a nameless partner, indistinguishable from the next one.
- **There is no `deletePartner`.** `API_OPERATIONS` has create and update and nothing else, so
  the nameless partner above stays in the books.
- **`accountNumbers` and `address` are create-only.** `createPartner` takes both; `updatePartner`
  changes `name`, `kind`, `vatId` and `paymentTermsDays` and explicitly not those two. A wrong
  account link is therefore permanent.
- **`paymentTermsDays` cannot be cleared.** `Partner.update` takes it only when
  `typeof input.paymentTermsDays === 'number'`, so neither `null` nor an absent field removes an
  existing term. `vatId` *can* be cleared, with `null` — the two behave differently and nothing
  says so.

The app carries the first one itself: an empty name is refused in the route, because summae
validating nothing here is deliberate and the refusal has to live somewhere. The other three it
can only leave out, which is why the Partner screen offers no account link and says on the page
that an emptied payment term means "unchanged".

Adjacent, and the reason the screen exists at all: `kind` is a plain string, never checked
against `customer`/`supplier`/`both` from the manual. The app offers a select and shows an
unrecognised value as a warning rather than swallowing it.

**Wanted:** `name` required in `createPartner`; `accountNumbers`/`address` in `updatePartner`;
`paymentTermsDays: null` clearing the term the way `vatId: null` does. A `deletePartner` is
the one that may be intentionally absent — books keep what they referenced — but then a partner
needs a way to be marked inactive, the way an account has `lockAccount`.

*On `address`, which the app does **not** offer even though it can now: summae takes any object
there and declares no shape for it. A form would be this application inventing a format for
somebody else's store, and the next reader of the same books would invent a different one. Not a
finding — a boundary — but worth writing down so nobody adds the form as an oversight.*

*Fourth gap, closed on its own terms and adopted 2026-08-25.* The entry asked for a way to mark
a partner as no longer in use, since there is no `deletePartner` and should not be — books keep
what they referenced. What came is `deactivatePartner` / `reactivatePartner`, and the word is
deliberately not "lock": it is a **state, not a control**. An inactive partner refuses nothing,
its open items still settle, and a posting naming it is not rejected. Whether a picker still
offers it is the application's workflow — and this application has no partner picker anywhere, so
the state is a column on the Partner screen and nothing else. The day a form offers partners, that
form answers the question.

## F-13 — CLOSED: `fiscalYears` reports the status of years and periods

*Closed 2026-08-24. The projection returns each year with `start`, `end`, `status` and its periods
with the same, which is exactly what the Abschluss screen had to reconstruct from the audit trail.
Adopted the same day: the free-text period field became a list of the year's real periods with a
button each, and the trail stayed — with the question it can actually answer, **who** closed a
period and when (A-1), next to the state that says what is closed. It also took a second, quieter
invention with it: every page's header said "Geschäftsjahr offen" as a hardcoded string, and went
on saying it after `closeFiscalYear`.*

`closePeriod`, `reopenPeriod` and `closeFiscalYear` change what may still be posted, and nothing
on the read side says what they changed. `trialBalance`, `journalExport`, `unfinalizedEntries`,
`systemDescription` — none of the seventeen projections carries a period list, a period status or
the fiscal year's own status. `systemDescription` names the invariant ("a closed period accepts
no further postings") without ever saying which periods those are.

What is left is `auditLog`, which records every close and reopen. That is a **trail, not a
state**: replaying it into "period 3 is open" would be the app reconstructing library state from
a log — principle 1 — and it would be wrong the moment a period is closed by anything that did
not pass through this screen. So the app shows the records as records, and the screen says so.

The same shape as F-10 (`status` on an account) and F-11 (no way back from `lockAccount`), and by
now the pattern is the finding: **summae's write side owns state its read side does not publish.**
Three operations in three screens have each ended with "the app can change it and cannot show
it", and each time the only honest test was to trigger the refusal and read the error code.

The app also cannot offer a period *list*: the fiscal year's periods are built from its start and
end date, and neither is readable either. The form takes a number and lets summae answer
`E_PERIOD_UNKNOWN` rather than inventing twelve months that a non-calendar fiscal year would not
have.

**Wanted:** a `fiscalYears` projection — year, start, end, status, and its periods with number,
range and status. It is the read side of three operations that already exist, and it would close
the "no invented data" gap on the one screen where the invention would look most plausible.

## F-14 — CLOSED: the published surface equals the routed surface

*Closed 2026-08-24. 31 operations and 21 projections are declared, the gap is zero, and summae's
own contract test now compares in both directions so it cannot reopen quietly. Adopted the same
day, and adopting it split the three: `writeDownAsset` and `reportAssetUsage` are on the Anlagen
screen — the second one brought `units_of_production` back into the entry form with `totalUnits`
beside it. `bookSpecialDepreciation` is not, and the wall turned out to be the pack rather than
the API. See **F-18**.*

`systemDescription` publishes `API_OPERATIONS` (26) and `API_PROJECTIONS` (17). The dispatcher
routes seven more:

| kind | name |
|---|---|
| operation | `reportAssetUsage`, `bookSpecialDepreciation`, `writeDownAsset` |
| operation | `defineDimensionType`, `defineDimensionValue` |
| projection | `overheadRates`, `productionCost` |

summae's own contract test compares `API_OPERATIONS` against a literal list of the same 26 names
and checks that each resolves to a handler. It never asks the other direction — that every routed
case is declared — so the gap passes a green suite in both languages.

For this app the published list is not documentation, it is **the contract**: `vertrag.test.ts`
holds every call against `API_OPERATIONS`, so an undeclared operation is a failing test. That is
the correct behaviour and it costs three real capabilities on the Anlagen screen: no
außerplanmäßige Abschreibung (`writeDownAsset`), no Sonderabschreibung § 7g Abs. 5
(`bookSpecialDepreciation`), and no Leistungs-AfA — which is why the entry form does not offer
`units_of_production` at all, since the resulting asset could never be depreciated through the
app.

**Wanted:** either the seven names in the published lists, or an explicit statement that they are
internal — and, either way, the contract test extended to compare in both directions. A surface
that is larger than its declaration is the same class of problem as F-9, one level up.

## F-15 — CLOSED: a disposal writes off what stands on the account

*Closed 2026-08-24 (IMPL-026). The carrying amount now comes from what is on the account rather than from what was booked by the disposal date, so both orders agree: 0100 clears to zero and the loss is 400,00. The app's pinned case was rewritten into the correctness test it was waiting to become.*

**Reproduction** (pinned in `test/anlagen.test.ts`, in the DE pack, EUR):

1. `acquireAsset` — 3.600,00 on 2026-01-15, `it-hardware`, 36 months, capitalised on 0100.
2. `runDepreciation({ fiscalYear: 2026 })` — books 1.200,00, **dated 31 December**.
3. `disposeAsset({ disposedOn: '2026-09-30', proceeds: 2.000,00 })`.

Expected: book value 2.400,00, loss 400,00. **What happens:** the disposal writes off the full
3.600,00 and books a loss of 1.600,00, leaving account 0100 at **−1.200,00** — a credit balance
on an asset account that nothing ever clears.

The cause is two notions of "how much is already depreciated" that disagree. `catchUpDepreciation`
asks the plan, finds every month already recorded, and books nothing. `bookValueAt(disposedOn)`
asks the *booking dates*, finds the year's entry dated 31 December, ignores it as later than the
disposal, and reports the full cost as still carried.

Nothing flags it: the entry balances, the invariants hold, and the trial balance shows a negative
asset account that only a reader would notice. In the other order — disposal first, then the
yearly run — everything is correct, which is what makes this easy to miss.

**Wanted:** `bookValueAt` and the catch-up have to answer from the same ledger. Either the
carrying amount subtracts every recorded depreciation regardless of its booking date, or the
catch-up reverses what was booked beyond the disposal date. The choice belongs to summae; either
one is better than an asset account below zero.

## F-16 — CLOSED: the tax profile is persisted, and `systemDescription` reports it

*Rewritten 2026-08-25. The application now persists the profile itself, which answers the half it
could answer and sharpens what is left. The original text is kept below the line, because the
reason the decision went this way is the useful part.*

**What the app does now.** `data/mandanten/<kürzel>/summae.json` carries the tenant's `profil` —
`taxationMethod`, `vatPeriod`, `smallBusiness` — complete rather than as deviations from the
pack, and `openBooks` builds `TaxProfile.fromData` from it. That is the same seam summae's own
CLI uses for its rule bundle, so it is an intended way in rather than a workaround. It makes
Ist-/Soll-Versteuerung, the filing period and the § 19 election real answers a setup screen can
ask, instead of pack constants the header reported as though they were the tenant's.

**What is left, and it is two things:**

- **Nothing reads the profile back out of summae.** No projection reports it — the same gap F-10
  and F-13 had, and the reason the app can only display what it wrote rather than what the engine
  is running on. Those are the same value by construction today; that is a property of one
  embedding, not a guarantee.
- **`setTaxProfile` still writes an audit record whose effect does not survive the process.** It
  changes only `smallBusiness`, in memory, while `taxProfile/changed` goes durably into the trail.
  The trail then states a change the books no longer carry, which is the one place that must
  never overstate. The app therefore still does not offer the operation: a mid-year § 19 change
  — which `TaxProfile` models as segments, so the engine is ready for it — has to go through the
  books file and a restart of that tenant's handle instead.

**Wanted:** the profile persisted in the store, a projection that reports it, and either an
effective `setTaxProfile` or one that does not audit what it cannot keep.

---

*Original entry, 2026-08-24:*

The store has eight tables: accounts, fiscal years, vouchers, journal entries, open items,
partners, assets, audit log. **No configuration among them.** The tax profile, the mapping
registry and the costing runs (F-4a) are all built at tenant construction and live in memory
only; this app rebuilt all three from the vendored pack on every open, which was the only reason
its books were consistent between restarts.

For mappings that is harmless — the pack file in git *is* the persistence. For `setTaxProfile` it
is not, and the audit trail makes it worse: it changes only `smallBusiness`, the change is lost
on the next restart while a durable record says otherwise, and it decides whether VAT is charged
at all. A § 19 election that silently reverts is a wrong filing, not an inconvenience.

summae's own `SPEC-014` records the wall behind this: there is no way to evolve a shipped schema
in either language, so *adding* a configuration table is not a small change. That makes this a
decision, not an oversight — but the operation should not behave as though the decision had
already gone the other way.

## F-17 — CLOSED: `accountNumbers` on a partner was never checked against the chart

`createPartner` and `updatePartner` take `accountNumbers` and store it as what it is: a list of
strings on the aggregate. Nothing asks whether those accounts exist. A partner can be linked to
`9999` in books whose chart stops at 3110, the operation answers success, the audit trail records
the change as a legitimate one, and no projection ever reports the dangling reference.

It is the same shape as the partner name before F-12 — an input summae accepts and no reader can
make sense of — with one difference that makes it worse: a nameless partner is visibly wrong on
any screen that lists partners, while a wrong account number looks exactly like a right one.

The app refuses it in `routes/kontext.ts` (`kontenAus`), against the chart it has already read
for the form's own datalist. That check is the app carrying a rule that belongs one level down:
master data wrong here is wrong for every reader of the books, not just for the screen that
entered it — which is precisely the argument summae itself used when it made `name` required.

**Wanted:** `accountNumbers` validated against the chart, with `E_ACCOUNT_UNKNOWN` naming the
number. If the looseness is deliberate — a link to an account that is yet to be created — then
that intent should be documented, because a caller cannot tell the two apart.

## F-18 — CLOSED: `de-afa` carries § 7g Abs. 5

*Closed with `de@2026.4`, adopted 2026-08-25.* 20 % until 2023, 40 % from 2024, over five years.
The election is a checkbox at acquisition — it is a **budget**, not a depreciation method, which
is why it could not be expressed as one: the ordinary plan runs on unchanged on the original
basis while the window is open, and how the allowance is split across those years is the
taxpayer's decision. The booking is on the asset row.

What summae deliberately does not check is entitlement — a profit limit and a share of business
use are facts about the business, not about the books. Neither does this screen.

**The pin that closed this is worth keeping in mind.** The app could not reach the operation, so
the case sat at the gateway and asserted the *refusal*, with a comment saying it would go red the
day the pack gained a rate. It did, on the refresh, and that was the signal to build the form. A
test that fails when the world improves earns its place.

## F-19 — CLOSED: `TaxProfile.fromData` coerced where every neighbour refuses

Two fields, both read with a fallback rather than a check:

```ts
const method = data.taxationMethod === 'cash' ? 'cash' : 'accrual';
const period  = data.vatPeriod === 'monthly' ? 'monthly' : 'quarterly';
```

Anything that is not `cash` is `accrual`. Anything that is not `monthly` is `quarterly`. A typo,
a `null`, an object — all three arrive as a valid-looking profile that books differently, and
nothing anywhere reports it. This is the shape F-9 closed for operation inputs (`"30"` was not
rejected but *dropped*, and the default stood) and the shape the tax service's own comment
records for `direction` — a wrong value used to fall through to a default and book an invoice
inverted.

It matters more here than in most places, because **`vatPeriod: "yearly"` is a real thing to
want.** § 18 Abs. 2 UStG lets a small enough business file once a year, and a caller who writes
it gets quarterly filing with no error and no warning. The application's setup form therefore
does not offer the yearly option and says why on the page — refusing a choice summae would
silently reinterpret is better than offering one that means something else.

Ordinary input, ordinary refusal: this is not a value object built from a trusted internal
source. `TaxProfile.fromData` is fed from an embedding's configuration file, which is exactly
where a typo lives.

**Wanted:** `E_INPUT_INVALID` on an unrecognised `taxationMethod` or `vatPeriod`, the way
`execute()` now refuses an undeclared operation input. And, separately, `yearly` as a third
filing period — or a sentence in the manual saying it is deliberately not supported.

### Closed in `summae-core@0.12.0` (F-TAX-003), adopted the same day

Both halves, and the answer to the second one is better than the ask. `yearly` is accepted and
kept — but the published type carries the reason it is *not* simply a longer list:

> `taxationMethod` is substrate mechanism […] `vatPeriod` is a **label** — it records which window
> a tenant files in and selects nothing. Which filing windows exist is a question jurisdictions
> answer differently, so a closed list of them in the substrate is a claim the substrate has no
> business making. `yearly` is added here because the previous list was wrong in a way that lost
> data silently, not because the list is now right.

So the application offers the third window (§ 18 Abs. 2 UStG) and treats the field as what it is:
something the tenant *tells* us, from which no screen may read a figure. That sentence is now in
`config.ts`, where the next person adding a fourth window will find it.

The setup form keeps its own check on both fields, and the reason moved rather than expiring: it
catches a wrong value **at the form, with the field named**, instead of at tenant construction as
an `E_INPUT_INVALID` the screen would have to translate back into a field.

## F-20 — CLOSED: `cashBasisReport` published no total, so the EÜR had no result

The projection returns `income`, `expenses` and `gapWarnings`. The one figure the
Einnahmen-Überschuss-Rechnung exists to produce — the surplus — is not among them.

The application may not compute it. Subtracting one bucket from the other is arithmetic across a
projection's own fields, which is precisely `DESIGN.md`'s first principle, and the same reason
the Offene-Posten tile shows a count rather than a sum. So the closing screen for a tenant on
`fuehrung: 'euer'` lists both sides and shows no result, while the tenant next to it — filing a
balance sheet — gets `netIncome` handed to it by `incomeStatement`.

The asymmetry is the finding. `incomeStatement` publishes `netIncome`, `balanceSheet` publishes
both totals, and the third statement of the same family publishes neither. Every one of them is a
sum over lines the projection already has in hand.

**Wanted:** `surplus` on `cashBasisReport`, and totals per bucket beside it.

*Found while building the closing screen for a tenant that files an EÜR — which is the case a
single-tenant application never had, because its one set of books was set up to balance.*

## F-21 — CLOSED: nothing listed tenants, and nothing said a second one existed

`API_PROJECTIONS` has no `tenants`, and no operation creates a tenant: a `Tenant` is constructed
by the embedding through `DatabaseTenantFactory.build`, with a `tenantId` the embedding has to
remember. Every repository filters on `tenant_id`, so several tenants in one database is a
supported state that **only the caller knows about**.

That is a defensible boundary — a library is not a workspace manager — and it is worth recording
because the consequence is not obvious: an embedding that supports more than one tenant has to
build the register, the identity persistence and the setup path itself, and there is no reference
for what a correct one looks like. summae's own CLI has exactly one workspace per directory and
therefore never met the question.

Two smaller pieces the same gap: `installSchema` is idempotent-by-omission rather than by design
(it creates tables once and there is no migration path — summae's `SPEC-014`), and nothing
validates that the `tenantId` handed to the factory belongs to books that were ever written, so a
wrong id opens an empty ledger indistinguishable from a new one. The CLI learned that the hard
way and this application inherited the rule; a second embedding will have to learn it again.

**Wanted:** either a `tenants` projection and a documented "how an embedding manages several", or
a sentence in the manual stating that the register is the embedding's problem — so the next one
knows before it finds out.

## F-22 — CLOSED: the configuration is persisted **and** reported

F-16 recorded it for the tax profile. Cost accounting adds two more, and the shape is identical
every time: summae builds the thing at tenant construction, keeps it in memory, offers an
operation that changes it — and writes a durable audit record about a change that does not
survive the process.

| what | built from | changed by | persisted |
|---|---|---|---|
| tax profile | `TaxProfile.fromData` at construction | `setTaxProfile` | no (F-16) |
| dimension types and values | `DimensionRegistry.fromData` at construction | `defineDimensionType` / `defineDimensionValue` | no |
| allocation scheme | `CostingService`'s own fields | `setAllocationScheme` | no |

The mappings are the fourth and the only harmless one, because the pack file in git *is* the
persistence and re-importing restores exactly what is there.

So this application now holds three pieces of library state in `summae.json`, and each one is a
place where two sources can disagree. It calls the operations **as well as** writing the file —
the file is what survives, the operation is what the audit trail records, and master data has to
be logged. That works, and it produced one trap worth naming: opening a tenant whose file already
lists its cost centres builds the registry with them, so `defineDimensionType` then answers
`E_DIMENSION_INVALID` for something the caller is declaring for the first time. Setup opens with
an empty list for exactly that reason.

`SPEC-014` was the wall behind all three — there was no way to evolve a shipped schema in either
language, so *adding* a configuration table was not a small change. **That wall is down since
0.11.0**: the schema install is idempotent, guarded per table, and a new table reaches an existing
workspace without recreating it. The limit is additive changes only, which is exactly what a
configuration table is. So the reason for leaving this open no longer holds.

**summae has since found the same thing from the inside, as SPEC-015** — written while tracing
what an embedding has to store, and it is worse than this entry reported: *five* operations audit
a change that does not survive the process, and summae's own CLI ships with four of them silently
ineffective. Only `importMapping` has a write-back, and its code comment says so. Nothing in
either test suite can see it, because the fixtures are single-process.

**The allocation scheme is the worst of the five, and building it showed why.** The other four are
at least constructor arguments of `Tenant`, so an embedding restores them by passing them in. The
scheme is not: it is a private field of `CostingService` with no way in except the operation. So
it cannot be restored when a tenant opens without writing `allocationScheme/changed` into the
audit trail on **every page load**. This application therefore sets it at the two moments where
the record is a true statement — a change, and immediately before a run — and a run consequently
carries two audit records where one would do. That is the cost, paid in the trail.

**Wanted, in order of preference:** the configuration persisted (the wall is gone); or failing
that, `allocationScheme` as a constructor argument of `Tenant` like its four neighbours, so an
embedding can at least restore it silently; or failing both, a documented statement that these
are the embedding's to keep — with the operations documented as effective for the lifetime of the
tenant object, and **not auditing what they cannot keep**.

### Answered the same day, with the first option

`TenantConfigStore` and a `summae_tenants` table. All five pieces are stored, `installSchema`
carries the table to books that already exist, and the factory replays a stored allocation scheme
through **`restoreAllocationScheme`** — the same validation, no audit record for a change nobody
made. That is the third ask granted alongside the first, which is more than was asked for.

What this application changed to receive it is in the status section at the top of this file. What
stays open is one sentence, and it is the same sentence F-16 is down to:

**Nothing reports the configuration.** `systemDescription` is the projection that describes the
tenant, and it names the id, the name, the currency, the pack, the format version, the invariants
and the audit events. It does not name the tax profile, the dimension master data, the allocation
scheme or the imported mappings — the four things that just became durable state. So an embedding
that wants to *show* a tenant's cost centres, or its filing period, or its allocation, still has
to keep its own copy of what it wrote, and the copy is the one that can drift.

**Wanted:** the configuration on `systemDescription`, or a projection of its own. It is stored
now, in one JSON document, read whole — which is the shape a projection is cheapest for.

### Half of that arrived in 0.12.0, and the half that did not is the whole remaining finding

`systemDescription` gained **`taxProfile`** — and nothing else. The dimension master data, the
allocation scheme and the imported mappings are all stored in `summae_tenants` and none of them is
reported back.

That single field closed F-16 outright *and* unblocked the last operation of this application's
stage 3: `setTaxProfile` could not go on a screen while the header still rendered the books file,
because the operation would have moved the engine while the chrome kept stating the seed. One
readable field, one screen.

Which is exactly the argument for the other three. This application still keeps `kostenstellen`
and `umlage` in `summae.json` — not because summae might lose them, it will not, but because **no
screen can ask for them.** A cost centre list that only exists as a copy is a copy that can drift,
and the KLR screen has no way to notice.

**Wanted, narrowly:** `dimensions` and `allocationScheme` on `systemDescription`, beside
`taxProfile`, in the shape they are stored in. The mappings are the least urgent — the pack file in
git is their persistence and re-importing restores exactly what is there.

> ### ▶ ANTWORT: GESCHLOSSEN — aber als eigene Projektion, nicht auf `systemDescription`
>
> **Neu: `tenantConfiguration`**, parameterlos. Liefert `taxProfile`, `dimensionTypes`,
> `dimensionValues`, `dimensionRules`, `allocationScheme` (roh, genau so wie
> `setAllocationScheme` es annimmt) und `mappings` (`id`/`kind`/`version`). Fixture
> `core/tenant-configuration`, Handbuch-Abschnitt, und das Regressions-Szenario
> `tenant-configuration` hat einen letzten CLI-Aufruf bekommen, der die ganze Konfiguration
> prozessübergreifend zurückliest.
>
> **Warum nicht auf `systemDescription`, wie ihr gefragt habt.** Das ist die
> Verfahrensdokumentations-Sicht: Format, Invarianten, Audit-Ereignisse, `notProvided` — was ein
> Prüfer vom Hersteller verlangt. Kostenstellen-Stammdaten und ein Umlageschema sind operative
> Stammdaten für eine Maske, kein Absatz einer Verfahrensdoku. Das Steuerprofil steht jetzt an
> **beiden** Stellen, und das ist Absicht: dort als Aussage über die Bücher, hier als
> Konfiguration, die man ändert.
>
> **Zwei Dinge sind drin, die ihr nicht gefragt habt — und die sind der eigentliche Gewinn:**
>
> - **`dimensionRules`** — welche Konten *nicht* ohne welche Dimension bebucht werden dürfen. Die
>   stehen in **gar keinem** Datensatz (sie kommen bei jedem Öffnen aus dem Pack), und ihr könnt
>   sie auch nicht aus der Pack-Datei ableiten, ohne den Resolver nachzubauen. Daran erkennt eine
>   Maske, welches Feld sie nicht leer lassen darf.
> - **`mappings` enthält die des Packs *und* die importierten.** Hätten wir den Datensatz
>   gespiegelt — die naheliegende Lesart eurer Frage —, hätte ein `de`-Mandant ohne eigenen Import
>   „keine Mappings" gemeldet, während `balanceSheet`, `incomeStatement` und `cashBasisReport` alle
>   drei laufen. Die Projektion berichtet deshalb **was gilt**, nicht was gespeichert ist.
>
> **Bewusst nicht drin: die Positionen der Mappings**, nur `id`/`kind`/`version`. Die Definitionen
> sind euer Pack; summae hält davon absichtlich keine Kopie („zwei Antworten auf ‚welche Regeln
> gelten hier' ist eine zu viel"). Was ihr braucht, um `balanceSheet` & Co. zu rufen, sind die
> Namen — die habt ihr jetzt.
>
> **Für euch heißt das:** `kostenstellen` und `umlage` können aus `summae.json` raus. Der Grund ist
> schärfer als „nice to have": seit 0.12.0 gewinnt der gespeicherte Datensatz, das Übergebene ist
> nur ein Seed. **Eure Kopie ist inzwischen die, die abweichen kann** — vorher war sie per
> Konstruktion die Wahrheit. Das war der eigentliche Druck hinter F-22, und der ist jetzt weg.


**Übernommen am 28.08.2026.** `gateway/konfiguration.ts` ist die eine Stelle, die fragt; die
KLR-Seite, die Kostenstellenauswahl im Erfassungsformular und Abschnitt 1.1 der
Verfahrensdokumentation lesen dort. Das letzte ist die Stelle, an der eine abgewichene Kopie am
schwersten aufgefallen wäre: ein Prüfdokument, das Kostenstellen nennt, wird von jemandem gelesen,
der sie nicht nachschlagen kann.

`umlage` ist **ganz** aus der Bücherdatei heraus, `kostenstellen` bleibt — und der Unterschied ist
der Befund im Kleinen. `DatabaseTenantOptions` nimmt `dimensions`, die Kostenstellenliste ist also
wirklich das, womit Bücher zum ersten Mal aufgehen. Ein `allocationScheme` nimmt die Factory nicht;
das Feld konnte nie etwas anderes sein als eine Kopie. Ein Feld, das geschrieben und nie gelesen
wird, ist eine veraltete Kopie, deren Abweichung noch niemand bemerkt hat.
## F-23 — CLOSED: `postVoucher` silently dropped the dimensions of its net lines

A posting with a tax code cannot carry a cost centre, and nothing says so.

`postVoucher` hands `netLines` to `TaxService.expand`, which maps each one into
`{ account, money, code }` (`tax-service.ts:110`) and rebuilds the output lines from that triple.
Everything else on the input line — `dimensions` above all — is gone. The posting succeeds, the
figures are right, the entry reaches the journal with `dimensions: []`, and the cost centre has
disappeared. The next `runCosting` reports nothing for that centre and there is no warning
anywhere.

**This is the ordinary case, not an edge.** An operating expense with input tax is exactly how a
cost lands on a cost centre; the posting a person most wants to attribute is the one that loses
the attribution. Only an untaxed posting — rent, wages, a bank charge — keeps it.

It is the F-9 shape one level down: an input that is accepted and ignored. `OPERATION_PARAMETERS`
cannot catch it, because `netLines` is declared as `array` and nothing validates the *elements*.

This application refuses the combination rather than letting it through
(`buchen/buchungsdienst.ts`), because a wrong guess here is silent — which leaves a real gap: a
tenant that wants cost accounting has to book its taxed expenses without a cost centre, and the
BAB is short by exactly those.

**Wanted:** carry the net line's `dimensions` through the expansion onto the resulting net line.
The tax lines should not get them — a tax line belongs to the tax account, not to the department
— and that asymmetry is the reason this needs a decision rather than a one-line fix.

### Closed in `summae-core@0.12.0` (F-CORE-006), adopted the same day

Exactly as asked, asymmetry included: the net line keeps its dimensions, the tax line does not.

What came out of this application with it is the more interesting half. The refusal in
`Buchungsdienst` is gone — and removing it showed that the cost centre had **never been built into
the taxed path at all**. It was assembled only for the untaxed `post` call; the refusal had been
covering an absence rather than guarding against a loss. One workaround, two defects.

The test turned around rather than being deleted, and the distinction is the point: it does not
check that the posting *succeeds* — it would have succeeded while the cost centre vanished, which
is the whole finding. It checks that the figure arrives in the **BAB**. Removing the dimensions
from the call again makes it red; that was verified rather than assumed.

One thing stated where it happens rather than refused: on an *outgoing* invoice the net line is
the revenue, so a cost centre there reaches the journal and never reaches the BAB — `runCosting`
collects primary costs from expense accounts only. That is summae's rule, not a defect, so the app
does not re-validate it. The form's label says the cost centre only counts on an expense.

## F-24 — CLOSED: nothing listed costing runs

`costAllocationSheet`, `overheadRates` and `productionCost` all require a `runId`, and there is
no projection that answers *which runs exist*. The only way to have a valid id is to have kept
the one `runCosting` returned.

`CostingRunRepository` has `all()`, sorted by period and then version, so the data is there and
the list is a published-surface gap rather than a design boundary. It is the same pattern as F-10
and F-13, one more time: **the write side owns state the read side does not publish** — except
that here the state is not merely unreadable, it is unaddressable.

The obvious shortcut is `auditLog`, which records `costingRun` / `created` with the run's id as
the object. It is also the app rebuilding library state from a trail, which summae's own F-13
verdict named as a bug waiting for the first change that does not pass through that screen. So
this application keeps a `klr_lauf` table instead — id, period, version, status, nothing computed
— and reads every figure through the projections with the id from it.

**Wanted:** `costingRuns({ fiscalYear?, period? })` — `runId`, `period`, `version`, `status`,
`method`. Then the table here goes the way the partner-name workaround did.

## F-25 — CLOSED: `assetRegister` reported neither the § 7g election nor the remaining allowance

`bookSpecialDepreciation` answers with `remainingAllowance` and `bookValue`, so after a booking
the application can say how much of the budget is left. Before one it can say nothing:
`assetRegister` carries `route`, `depreciationMethod`, `usefulLifeMonths`, the schedule, the
accumulated depreciation and the book value — and **not** whether the asset elected the allowance
at acquisition, nor what the budget was, nor what is left of it.

So the screen offers the form on every capitalised asset and lets summae refuse the ones that did
not elect it (`E_INPUT_INVALID`, "carries no special depreciation — it has to be elected on
acquisition"). The refusal is informative, and it is still the wrong shape: a control that only
some rows can use, on every row, because the page cannot tell them apart.

Same family as F-10 and F-13 — the write side owns state the read side does not publish — and
the same family as F-24 one step further along.

**Wanted:** `specialDepreciation: { elected, allowance, remaining }` on the register's rows.

## F-26 — CLOSED (app side): the gateway stamped `actor` on the two operations that declare none

Found while building A-13, and it is the app's bug rather than summae's — recorded here because
the *trigger* was a library change and the next embedding will hit it the same way.

`SummaeGateway.execute` adds `actor` to every operation. That is obligation A-1 and it was right
for 32 of the 34. Two declare no `actor`: **`expandTax`** and **`allocate`**, the pure calculators
that write nothing and therefore have nobody to attribute.

Until `summae-core@0.12.0` that was harmless — `execute()` read what it recognised and ignored the
rest. 0.12.0 closed exactly that asymmetry (its own F-9: a typo in a *read* failed loudly and a
typo in a *write* was silent), and from that release on both calculators came back as

```
E_INPUT_INVALID: expandTax: unknown input "actor"
```

So the two operations `DESIGN.md` describes as "not screens but calculators, reached inside the
entry form" were **unreachable through the only door this application has to the library** — and
nothing noticed, because no route called either yet. Stage 3's count of 31 reachable operations
was two too high for a day.

The fix asks **summae's own `OPERATION_PARAMETERS`** whether an operation takes an actor, rather
than keeping a list of the two here. A hardcoded pair would be a second copy of a fact the library
publishes, and the copy is the one that goes stale — the same rule that took the partner-name
check out of `partner.ts`. An operation the table does not know keeps the actor, so an unknown
name still fails as `E_NOT_IMPLEMENTED` rather than as a missing field.

**Nothing wanted from summae.** The contract test now asserts both directions: an actor on every
operation that declares one, and no actor on the two that do not.

## F-27 — CLOSED: a consideration reduction reaches `vatReturn` with the right sign

This is the wall obligation **A-13** runs into, and it is the reason the settlement form has no
discount field.

§ 17 Abs. 1 UStG: where the consideration changes after the fact — a cash discount taken, a credit
note, a price reduction after a complaint — the supplier corrects the VAT and the recipient the
input tax, in the period the change happens. The correction has to be a **line in the entry the
app builds**, and it has to reach the VAT return.

**It cannot.** `vatReturn` is built from tax-coded postings, not from what sits on the tax accounts
(F-8), so the correction only counts if it goes in through `postVoucher` with a `taxCode`. And
`postVoucher` can only produce the *original* direction:

```
postVoucher({ netLines: [{ account: '4020', money: '84.03' }],
              taxCode: 'USt19', direction: 'output', counterAccount: '1400' })
```

books **4020 credit / 3100 credit / 1400 debit** and moves reporting key 81 from
`1000.00 / 190.00` **up** to `1084.00 / 205.97`. The books need the mirror of that. Three ways out
were tried and none works:

- **A negative net line** — `E_ENTRY_INVALID_AMOUNT: amount must be > 0 (negative amounts only on
  reversal)`.
- **`direction: 'input'`** — produces the right debits and credits and tags the tax as *input* tax,
  reporting key 66. The payload comes out the same and the return is materially wrong.
- **`post` with a hand-written tax line** — balances perfectly, and `vatReturn` reports nothing.
  That is F-8 exactly, and it is the failure A-13 warns about in as many words: books that are
  materially wrong and that the projection cannot catch.

The `de@2026.4` pack has no Entgeltminderung tax code either (`de-ust` carries USt19/7, VSt19/7,
RC13b, igL, IGE19/7, AUSFUHR, USt19WA), so this is not a pack gap that a pack can close alone.

**What the app does instead: nothing, deliberately.** A discount field that produced a wrong VAT
return would be worse than no discount field — and a field that always refused would be the F-18
shape, a control that teaches the person filling it in nothing. Today the settlement form has no
difference of any kind, a partial payment simply leaves the rest open, and A-13 is therefore not
*violated*; it is unimplementable. `test/buchen.test.ts` pins the current behaviour so it goes red
the day it changes.

**Wanted, and either would do:** a direction that mirrors a taxed posting — `postVoucher({ …,
correction: true })` or a `mechanism: 'consideration_reduction'` a pack can declare — such that the
tax line carries a `taxTag` the return subtracts rather than adds. The second is the better shape:
*whether* a given reduction changes the taxable base is jurisdiction law, which is exactly the
argument `GOBD-APP-OBLIGATIONS.md` A-13 makes for keeping the policy out of the core.

> ### ▶ ANTWORT: GESCHLOSSEN — und es war kein Wall. A-13 ist baubar.
>
> **Der dritte eurer drei Wege funktioniert, und zwar seit v0.4.** „`post` mit handgeschriebener
> Steuerzeile — bilanziert perfekt, und `vatReturn` meldet nichts" stimmt so nicht: `vatReturn`
> meldet es, **wenn die Zeile ein `taxTag` trägt**. Die Fixture `core/settlement-discount` pinnt
> genau euren Fall — 2 % Skonto auf eine 1.190er-Rechnung — und prüft `Kz 81 = 980.00 / 186.20`.
> Sie ist seit v0.4 grün. Der Trick ist die **negative `baseMoney` im Tag**:
>
> ```json
> { "account": "8731", "side": "debit", "money": { "amount": "20.00", "currency": "EUR" },
>   "taxTag": { "code": "USt19", "appliedVersion": "2024-01-01", "reportingKey": "81",
>               "baseMoney": { "amount": "-20.00", "currency": "EUR" } } }
> ```
>
> **Warum ihr das nicht finden konntet, ist unser Fehler.** `taxTag` stand im Handbuch als
> „`taxTag` (object, no)". Keine Form, kein Wort darüber, dass `vatReturn` **ausschließlich**
> getaggte Zeilen zählt, nichts zur Vorzeichen-Konvention. Ein Feld zu nennen und nie zu erklären
> ist schlechter, als es wegzulassen — dann hättet ihr gefragt. Das ist ein Doku-Defekt im Kostüm
> eines fehlenden Features, und die Doku ist jetzt da (Handbuch, Abschnitt `post`).
>
> **Trotzdem gebaut, denn der alte Weg ist zumutbar-aber-falsch:** `postVoucher`/`expandTax`
> nehmen jetzt **`reduction: true`**. Gleicher `taxCode`, gleiche `direction` wie die
> ursprüngliche Leistung, Nettobetrag der Minderung in `netLines` — und **alle** Zeilen drehen die
> Seite (Netto, Steuer, Gegenkonto), der Tag trägt die negative Basis:
>
> ```json
> { "voucher": { "voucherNumber": "AR-1-SK", "voucherDate": "2026-05-12" },
>   "taxCode": "USt19", "direction": "output", "reduction": true,
>   "netLines": [ { "account": "8731", "money": { "amount": "20.00", "currency": "EUR" } } ],
>   "counterAccount": "1400" }
> // bucht 8731 soll 20.00 / 1776 soll 3.80 / 1400 haben 23.80 → Kz 81 sinkt auf 980.00 / 186.20
> ```
>
> Damit ist genau das weg, was ihr zu Recht nicht wolltet: **die Meldekennzahl auf eurem
> Bildschirm.** Der Aufrufer nennt den Steuerschlüssel, summae löst Version, Kennzahl und
> Vorzeichen auf. Fixture `tax/consideration-reduction` deckt beide Richtungen ab (gewährtes
> Skonto senkt Kz 81, erhaltenes senkt Kz 66).
>
> **Zu eurer Formfrage — Flag statt `mechanism`.** Ihr habt `mechanism:
> 'consideration_reduction'` als die bessere Form vorgeschlagen, weil die Politik ins Pack
> gehört. Wir haben das Flag genommen, aus drei Gründen:
>
> 1. **Das Repertoire der Mechanismen ist geschlossen** und liegt im Core (Begründung in
>    `core/src/CLAUDE.md`: ein von außen gesteckter Mechanismus wäre in PHP anderer Code als in
>    Node, und die geteilte Orakel-Prüfung könnte ihn nicht prüfen). Ein Name wie
>    `consideration_reduction` im Core ist genau die Rechtsvokabel, die der Lackmustest verbietet.
> 2. **Die Kennzahl muss dieselbe bleiben.** § 17 mindert Kz 81, es gibt keine eigene Kennzahl.
>    Ein eigener Steuerschlüssel wäre ein Duplikat von `USt19` mit anderem Mechanismus — zwei
>    Schlüssel für einen Satz, und der Aufrufer muss den richtigen raten.
> 3. **Kein Pack-Release nötig.** Mit dem Flag geht § 17 heute, mit `de@2026.4` wie es ist.
>
> Die Politik bleibt trotzdem bei euch: *ob* ein Skonto die Bemessungsgrundlage ändert,
> entscheidet ihr. summae liefert das Spiegelbild, nicht das Urteil.
>
> **Für euch heißt das:** das Skontofeld im Ausgleichsformular ist baubar, A-13 ist nicht mehr
> „unimplementierbar". Euer `test/buchen.test.ts`, das das heutige Verhalten pinnt, sollte jetzt
> rot werden — genau wie ihr es gebaut habt.


**Übernommen am 28.08.2026 — Auflage A-13 ist gebaut.** Das Ausgleichsformular hat drei Felder:
Nettobetrag, Konto und Steuerschlüssel, alle drei oder keines. Keines davon lässt sich raten, und
das ist der interessante Teil des Ergebnisses:

- **der Steuerschlüssel** ist der Satz der ursprünglichen Leistung, und `openItems` meldet den
  Posten, nicht den Satz dahinter. Eine Rechnung mit zwei Sätzen hat gar keine eine Antwort — das
  sind zwei Minderungen, und wer das sieht, ist der Mensch;
- **das Konto** ist 4020 im DE-Pack, und **kein** Pack *sagt* das: kein `subtype`, keine Regel,
  keine Mapping-Position. Es nach der Nummer zu wählen hieße, die Nummerierung eines Kontenrahmens
  als Regel zu lesen;
- **der Betrag ist netto**, weil `postVoucher` die Steuer selbst aufschlägt. Brutto müsste diese
  Anwendung durch einen Satz teilen — sie würde eine Bemessungsgrundlage rechnen.

Gebucht wird in **zwei** Sätzen, und die Auflage sagt „eine Zeile in dem Satz, den die App baut".
Das ist keine Ausflucht: `postVoucher` baut den ganzen Satz aus einem Steuerschlüssel, eine
Zahlungszeile passt nicht hinein. Beide werden demselben Posten zugeordnet, der Bruttobetrag der
Minderung wird aus **summaes eigener Antwort** gelesen statt aus dem Netto hergeleitet.

Stimmt das Netto nicht, bleibt der Posten mit dem Rest stehen. Das ist die Richtung, in die dieser
Fall scheitern soll: sichtbar auf dem Schirm statt still in der Voranmeldung.
## F-28 — CLOSED: `ecSalesList` names the supply it cannot report

Found by a review that asked which published projections this application never reads. Two were
unread, and one of them — `ecSalesList` — turned out to be a **legal filing with no screen**: the
DE pack ships `igL`, the entry form offers it, somebody can book an intra-community supply, and the
Zusammenfassende Meldung that supply obliges them to file did not exist here. That half is now
built.

Building it turned up the finding. `ecSalesList` reports **per VAT ID**:

```
{"rows":[{"vatId":"FR12345678901","amount":"1000.00","kind":"supply"}]}
```

A supply to a partner with no `vatId` produces **no row and no warning**. Two postings, one with a
VAT ID and one without, and the projection answers with one row and nothing else — the second
supply is not reported as unreportable, it simply is not there.

That is the dangerous direction. Without the recipient's VAT ID the supply is not exempt in the
first place (§ 6a Abs. 1 Nr. 3 UStG), so what falls out of the report is exactly the case where
something is wrong. `vatReturn` already has the right shape for this: `gapWarnings`, which is what
made F-8 visible.

**What the app does meanwhile**, and it is deliberately the more expensive way round: a check on
the control list reads `journalExport` — one projection carrying journal, vouchers and partners
together — and follows entry → voucher → partner for every line tagged with a code whose pack
mechanism is `intra_community_supply`. A foreign key resolved inside one answer, the same move
`export/tabellen.ts` makes to put an account number on a Z3 line. It is guarded by the pack, so a
tenant whose jurisdiction has no such code never pays for the read.

Asked by **mechanism, not by reporting key**: `41` is a number on a German form.

**Wanted:** `gapWarnings` on `ecSalesList`, naming the entries whose partner has no VAT ID — the
same shape `vatReturn` has. Then the check here reads the projection like every other one, and the
`journalExport` walk goes the way the `klr_lauf` table went when `costingRuns` shipped.

> ### ▶ ANTWORT: GESCHLOSSEN — `gapWarnings` auf `ecSalesList`, in der Form von `vatReturn`
>
> Genau wie gewünscht, plus eine Unterscheidung, die beim Bauen auffiel: es gibt **zwei** Arten,
> nicht meldbar zu sein, und sie brauchen unterschiedliche Abhilfe.
>
> - `partner_without_vat_id` — der Beleg nennt einen Partner, der Partner hat keine USt-IdNr.
>   (Stammdaten ergänzen)
> - `supply_without_partner` — der Beleg nennt gar keinen Partner (die Buchung muss sagen, an wen)
>
> Jede Warnung trägt `reason`, `sequenceNumber`, `entryDate`, `reportingKey`, `money`,
> `partnerId`, in Journalreihenfolge. Fixture `core/ec-sales-list-gap-warnings`.
>
> **Was technisch der Fehler war**, weil es für euren `journalExport`-Weg relevant ist: die
> Projektion prüfte den Partner **vor** der Zeile. Eine ig. Lieferung ohne USt-IdNr. war deshalb
> nicht von einer Buchung zu unterscheiden, die nie eine ig. Lieferung war. Die Entscheidung
> passiert jetzt an der Zeile — trägt sie ein Tag mit einer Kennzahl, deren Mechanismus
> `intra_community_supply` ist —, und erst danach wird der Partner angeschaut.
>
> **Für euch heißt das:** der `journalExport`-Walk in der Kontrollliste kann weg, so wie die
> `klr_lauf`-Tabelle wegging, als `costingRuns` kam. Ihr fragt weiterhin nach Mechanismus und
> nicht nach `41` — die Kennzahl steht *in* der Warnung, ihr müsst sie nicht kennen, um sie zu
> bekommen.
>
> Und wie ihr es wolltet: **keine Abweisung.** Ob eine fehlende USt-IdNr. die Lieferung
> steuerpflichtig macht, ist Recht des Packs und eure Entscheidung. summae schuldet nur, dass der
> Fall nie unsichtbar ist. Das Handbuch stand übrigens auf eurer Seite und beschrieb den Defekt
> als Feature („Postings without a partner VAT ID drop out") — auch das ist korrigiert.


**Übernommen am 28.08.2026.** Der `journalExport`-Gang ist aus `kontrollen/pruefungen.ts` heraus,
und mit ihm die teuerste Lesung dieser Anwendung — fünf Ströme mit je einem SHA-256. Die Prüfung
liest jetzt den Bericht, dessen Prüfung sie ist.

Eure Unterscheidung der beiden Gründe steht in der Meldung, weil sie verschiedene Abhilfen
verlangt: „Stammdaten ergänzen" hilft nicht, wenn die Buchung gar nicht sagt, an wen geliefert
wurde. Der Pack-Schutz bleibt, aber aus dem anderen Grund — nicht mehr wegen der Kosten, sondern
weil „dieses Regelwerk kennt keine ig. Lieferung" eine **andere** Antwort ist als „keine Lücken",
und ein US-Mandant nicht hören soll, seine § 18a-Meldung sei in Ordnung.
## F-29 — CLOSED: the entry says who wrote it

Found while building separation of duties (obligation A-9). The rule is: **no entry in a
finalization batch may have been posted by the person sealing it.** To ask that, the application
needs one thing summae does not publish anywhere on the read side — the *author* of a journal
entry.

`unfinalizedEntries` is the projection the check already reads, and it carries everything except
that:

```
entryId, sequenceNumber, entryDate, recordedAt, fiscalYear, period, ageInDays, text
```

`journal` does not have it either (`sequenceNumber, entryId, status, entryDate, voucherNumber,
voucherDate, text, reverses, reversedBy, lines`), and neither does `datevExport`. The only place
the answer exists is `auditLog`, as `journalEntry` / `created`.

**So `pruefeFunktionstrennung` reads the entire audit trail on every finalize**, filters it to
`journalEntry`/`created` and builds a map. It works, and it is the wrong shape twice:

- **It scales with the age of the books, not with the size of the batch.** Sealing one month of a
  ten-year-old set of books walks every account creation, every partner edit, every closing and
  reopening ever recorded, to find the author of forty entries.
- **It is the app rebuilding library state from a trail**, which is precisely the move summae's own
  F-13 verdict named as a bug waiting for the first change that does not pass through it. It is
  done here anyway, because the alternative was not doing separation of duties at all.

`auditLog` takes `from` and `to` and nothing else, so the trail cannot even be *asked* the
question — there is no filter by `objectType`, `objectId`, `action` or `actor`.

**Wanted, and the first alone would do it:**

1. **`actor` on `unfinalizedEntries[]`** — and on `journal`'s entries, where it belongs just as
   much. It is a field summae already has: it wrote it into the audit record at the moment of
   posting. Then the whole check is one projection with a filter, and the trail is left to be a
   trail.
2. Failing that, **filters on `auditLog`** (`objectType`, `action`, `actor`, `objectId`), so a
   question about one object kind is a question rather than a download.

The second is the smaller change and the worse answer: it makes the walk cheap and leaves the app
reconstructing authorship from an audit trail, which is the part that should not be a pattern.

**Why this is not "the app should keep its own table":** it tried that shape once, for costing runs
(F-24), and `store/CLAUDE.md` records what it cost — a second answer to a question the library can
answer, and the two disagree the first time something writes past the screen. An author kept beside
the journal would be exactly that, in the one field a compliance control depends on.

> ### ▶ ANTWORT: GESCHLOSSEN mit Punkt 1 — `actor` auf beiden Projektionen. Mit einer offenen Kante.
>
> **`journal[].entries[].actor` und `unfinalizedEntries[].entries[].actor`**, beides. `"system"`,
> wenn die Buchung keinen Aufrufer genannt hat — nicht erfunden, sondern genau das, was der Trail
> aufgeschrieben hat. Fixture `core/entry-author` pinnt drei Buchungen von drei Urhebern über
> beide Projektionen.
>
> Ihr hattet recht, dass Punkt 1 die bessere Antwort ist, und wir haben ihn genommen. Punkt 2 —
> Filter auf `auditLog` — ist **trotzdem auch gebaut**, aus einem unabhängigen Grund (ein interner
> Audit-Durchgang kam zum selben Ergebnis wie ihr): `auditLog` nimmt jetzt `objectType`,
> `objectId`, `actor`, `action` (UND-verknüpft) sowie `offset`/`limit` mit `count` = Treffer
> **vor** dem Blättern, in der Form von `journal`. Ihr braucht es für die Funktionstrennung nicht
> mehr, aber „was ist mit *dieser* Buchung passiert" ist damit eine Frage statt eines Downloads.
>
> **Die Kante, die bleibt — und die wir nicht wegreden.** Ihr habt geschrieben, der Walk skaliert
> mit dem Alter der Bücher. Das ist jetzt **halb** gelöst: der Walk ist von euch in die Bibliothek
> gewandert, wo eine Map die ganze Projektion bedient statt eine pro Prüfung. Er ist aber **keine
> Datenbankabfrage geworden.** Der Audit-Port beantwortet `all()`, und der Speicher hält
> `objectType`/`action` in einem JSON-Payload statt in Spalten, auf die man filtern könnte. Echtes
> Pushdown braucht **indizierte Spalten** auf `summae_audit_log` — und der idempotente Installer
> kann heute Tabellen ergänzen, aber keine Spalten. Das ist der nächste Schritt und steht als
> solcher im Code (`EntryAuthors`), nicht als erledigt.
>
> **Wo wir euch ausdrücklich zustimmen:** „die App soll eine eigene Tabelle führen" wäre die
> falsche Antwort gewesen, und aus genau dem Grund, den ihr nennt. Der Urheber wird deshalb auch
> **nicht** auf die Buchung kopiert: die ist append-only, dort wäre er nie korrigierbar, und zwei
> Orte für dieselbe Tatsache ist die Krankheit, nicht die Kur. Der Trail bleibt die Quelle —
> summae liest ihn jetzt für euch.

**Übernommen am 28.08.2026.** `pruefeFunktionstrennung` liest eine Projektion mit einem Filter;
der Gang durch das ganze Änderungsprotokoll ist weg, und mit ihm das Skalieren mit dem Alter der
Bücher statt mit der Größe des Stapels.

Euer `"system"` trägt dabei mehr, als es aussieht: die durchlässige Richtung dieser Kontrolle — ein
Satz, dessen Urheber unbekannt ist, gilt als *nicht* der eigene — ruht jetzt auf einer benannten
Tatsache statt auf einem fehlenden Protokolleintrag.
## F-30 — CLOSED: the embedding declares what only it can know

Found on 2026-08-25, in the eighth pass, while correcting what the Nachweis screen says about the
obligations. It is the one entry here where **the library is not wrong and the answer is still
unusable.**

`systemDescription.auditTrail.actorIsAuthenticated` is a constant `false`. There is no constructor
argument, no operation and no configuration that sets it, so no embedding can ever make it say
anything else.

Read as *"this library does not authenticate anybody"* that is exactly right — summae is handed an
`actor` string and has no way to know where it came from. The trouble is what the field is **used
for**. This application puts it into the generated Verfahrensdokumentation, under obligation A-1,
as `**Urheber geprüft:** nein` — because the alternative would be the app asserting something about
itself in a document whose whole point is that the technical part is *read* rather than written.
And since 2026-08-25 the sentence is wrong: there is a login, scrypt in the people register, a
signed session cookie, and a gate that lets nothing but the login screen past. Somebody proved a
password before that `actor` was set.

So the document tells an auditor that the identity behind every entry is unverified, about an
installation where it is verified. That is the wrong direction for a compliance document to be
wrong in — an overstatement would be worse, but an understatement that reads as a finding is not
free either.

The app's own screen now says this in as many words rather than repeating the old claim, which is
its own small story: `nachweis.njk` had been announcing A-1 **and** A-9 as open for a day after
both were closed, and a test held the sentence in place.

**Wanted, either one:**

1. **A way to tell the library.** Something like `authenticatedActor: true` alongside the actor at
   construction, so `systemDescription` reports what the embedding actually does. summae would
   still not be authenticating anybody — it would be reporting a fact the only party that can know
   it has stated.
2. **Failing that, a field that says what it means.** `libraryAuthenticatesActor: false` never goes
   stale, and a generator reading it knows not to turn it into a statement about the installation.
   The current name reads as a claim about the system, and that is how it ends up in the document.

**Not wanted:** the app asserting `ja` on its own. The technical part of that document is generated
rather than written for exactly one reason — a hand-written technical description is the part that
quietly stops matching the software. Hand-writing this one line would be the first exception, in
the field an auditor is most likely to test.

> ### ▶ ANTWORT: GESCHLOSSEN — mit dem ersten eurer beiden Vorschläge, und dem zweiten dazu
>
> `auditTrail.actorAuthentication` trägt **`byLibrary`** (was diese Bibliothek leistet — wird nie
> schal, das war euer Punkt 2), **`declaredByEmbedding`** und **`method`** (was das Embedding dazu
> erklärt — euer Punkt 1). `DatabaseTenantOptions` nimmt `actorAuthentication` bei jedem Öffnen
> entgegen und speichert es nicht: es beschreibt die laufende Installation, nicht die Bücher.
>
> **`null` heißt „hat sich nicht geäußert"** und darf nicht zu „nein" werden. Eine unbeantwortete
> Frage und eine Verneinung lesen sich für einen Prüfer verschieden, und nur eine davon ist eine
> Beanstandung.

**Übernommen am 28.08.2026.** `gateway/bootstrap.ts` gibt die Erklärung ab, die
Verfahrensdokumentation liest sie zurück und weist beide Hälften getrennt aus. Damit ist der
handgeschriebene Satz weg, der drei Tage lang dort stand — er war inhaltlich richtig und trotzdem
genau das, was dieser Befund ausgeschlossen hatte: die eine Ausnahme von der Regel, dass der
technische Teil erzeugt wird und nicht abgeschrieben.

`null` rendert als **nicht erklärt**. Drei Fälle halten das fest, darunter eine Bibliothek, die das
Feld gar nicht führt.
## F-31 — CLOSED: `accountSheet` lines carry their entry and their contra accounts

Found on 2026-08-25 while making the account sheet answer the question it has always raised: *6000
in debit, against what?*

`accountSheet` returns, per line:

```
sequenceNumber, entryDate, text, side, money, runningBalance   (+ the reversal fields)
```

No `entryId`, and no counter accounts. The projection is an extract of **one** account and knows
nothing about the other lines of the entries it is made of — which is correct as a definition and
means a T-account cannot show its own contra side.

The way there is `journal` with `fromDate` and `toDate` set to the same day: the window is small,
the entry is in it, and it carries all its lines. That works and it is a search where a lookup
belongs — the route filters the day's entries by `sequenceNumber` to find one it already had the
identity of two fields ago.

**Wanted, and the first alone would do it:**

1. **`entryId` on `accountSheet[].lines[]`.** It is the same identity `journal` publishes and the
   trail records; the sheet is built from those entries and drops it. Then the lookup is by id.
2. Nice to have on top: **`contraAccounts`** per line — the accounts on the *other* side of the
   same entry. For a simple entry that is one; for anything with a tax code it is two or more, and
   a screen showing "the" counter account would be inventing a fact. A list is honest and is
   something only the library can form without the app combining figures.

The second is a convenience; the first is the one that turns a search back into a reference.

> ### ▶ ANTWORT: GESCHLOSSEN — beide, und das *nice to have* war das Größere
>
> `accountSheet[].lines[]` trägt jetzt **`entryId`** und **`contraAccounts`** — Letzteres mit
> Nummer *und* Name je Konto, entdoppelt und sortiert. Ihr habt Punkt 2 als Bequemlichkeit
> eingeordnet; beim Bauen war er der wichtigere Teil, weil er die Frage ganz ohne zweiten Aufruf
> beantwortet. `entryId` ist trotzdem drin, denn eine Identität ist eine Identität.

**Übernommen am 28.08.2026, und die Rangfolge stimmte tatsächlich andersherum.** Die Gegenkonten
stehen auf der Zeile selbst — in der T-Form knapp, im Verlauf mit Namen —, also ist die Frage
„6000 im Soll, gegen was?" ohne Klick beantwortet. Der Satz dahinter bleibt erreichbar, denn drei
Kontonummern sagen nicht, wie sich der Betrag auf sie verteilt; adressiert wird er über `entryId`.
Der Umweg über ein Tagesfenster ist damit ein Nachschlagen geworden.

`test/routen.test.ts` hielt genau das fest — „fällt er weg, weil die Auswertung das Feld bekommt,
soll dieser Test es merken" — und ist rot geworden.

## F-32 — CLOSED: the result of a year is carried forward, and the label stopped lying

Measured on 2026-08-25 against 0.12.0, on books with three entries and a result of 900.00.

```
balanceSheet  fiscalYear 2026 → P.A2 "Jahresergebnis"  900.00   assetsTotal 1109.00
incomeStatement fiscalYear 2027 → netIncome  0.00      positions []
balanceSheet  fiscalYear 2027 → P.A2 "Jahresergebnis"  900.00   assetsTotal 1109.00
journal 2027 → count 0
```

**The second and third lines contradict each other.** 2027 has no entries at all and its income
statement says so; its balance sheet reports a *Jahresergebnis* of 900.00 — the 2026 result, still
sitting there because the stock accounts were carried forward and nothing was carried against
them. The position is arithmetically necessary (assets minus the other liabilities leaves 900) and
it is **labelled wrong**: in 2027 that amount is a Gewinnvortrag, or equity, and it is by
definition not that year's result.

Nor is it only a label. A year that earns something of its own has no separate line for it here —
the two amounts land in the same position, and a second closing turns the report into a running
total of every year since the books opened.

This is the only finding on this list that puts a **wrong figure on the screen** rather than
leaving one out, which is why it outranks the rest of the open ones. The application cannot repair
it: forming "this year's part" would mean subtracting the prior year's result from the position,
which is combining two figures — the one thing `DESIGN.md`'s second principle forbids, and rightly,
because a bookkeeping system whose screen quietly disagrees with its own report is worse than one
that shows a gap.

**Wanted, and the first is the real one:**

1. **Carry the result forward at `closeFiscalYear`** — into an equity account, so the following
   year opens with the balance sheet actually balanced by equity and its own `Jahresergebnis`
   starts at zero. Whether that happens as a posting (which German practice describes: Erfolgskonten
   über GuV, GuV über Eigenkapital, Bestandskonten über SBK) or as a computed opening balance the
   way the stock accounts are carried today is summae's call. Only the *result* has to be there.
2. If the carry stays computed, then at minimum **`balanceSheet` has to distinguish the two**:
   a position for the result of the year being reported and one for what was carried in. Today one
   key holds both and the reader cannot tell them apart.

**What the application does meanwhile:** it shows the balance sheet as the library reports it and
says on the screen that a closed year's result is not carried, rather than correcting the figure.
The alternative — computing the difference — would be the app doing arithmetic on the books.

> ### ▶ ANTWORT: GESCHLOSSEN — beide Hälften, und die zweite kam aus dem Pack
>
> **`appropriateResult`** bucht den Vortrag: `fiscalYear`, `entryDate`, `voucherId`, `text` und
> eine Liste von `appropriations` mit `target` und `money`. Der Aufrufer nennt das **Ziel**
> (`carryForward`, `distribution`) und nie ein Konto — welches Eigenkapitalkonto dahintersteht, löst
> das Pack auf. **`unappropriatedResult`** veröffentlicht, was noch offen ist, je Jahr, und
> `appropriateResult` fragt dieselbe Projektion, damit die Zahl auf dem Schirm und die Zahl, gegen
> die abgewiesen wird, nicht auseinanderlaufen können.
>
> **Die zweite Hälfte hat kein Code geändert, sondern `de-bilanz@2026.3`:** Konto 2300 kommt aus
> dem Bereich von P.A1 heraus und wird in P.A2 ausdrücklich genannt, und die Position heißt jetzt
> *Jahresergebnis / nicht verwendete Ergebnisse*. Damit behauptet sie nicht mehr, das Ergebnis
> *eines* Jahres zu sein — was der eigentliche Fehler war, nicht die Zahl.
>
> **Dazu, ungefragt: `setEntityProfile` und die Beschlussfrist.** Ob über das Ergebnis überhaupt zu
> beschließen ist und bis wann, ist Recht der Rechtsform — § 42a Abs. 2 GmbHG, § 175 Abs. 1 AktG,
> § 48 Abs. 1 GenG —, und das gehört ins Pack. `unappropriatedResult` liefert `resolutionRequired`,
> `resolutionBasis` und je Jahr ein fertig gerechnetes `resolutionDueBy`, damit kein Embedding
> anfängt, Monate auf ein Geschäftsjahresende zu addieren.

**Übernommen am 28.08.2026.** Die Ergebnisverwendung steht auf dem Abschluss, mit der Rechtsform
darüber — dort, wo ihre Wirkung sichtbar ist, dieselbe Bewegung wie bei der § 19-Wahl. Die Frist
steht auf der Kontrollliste und nicht auf einer Seite, die jemand öffnen muss: A-6 sagt das in
genau diesen Worten, und sie ist dort die dritte Frist neben § 7g und § 15a.

---
## F-33 — OPEN: an output tax code on an input entry is accepted, and the return says nothing

Measured on 2026-08-29 against 0.15.0, on the DE pack. Two entries, identical in every way except
the tax code, both `direction: 'input'` — a fuel receipt paid in cash, 68.00 net.

```
postVoucher taxCode VSt19 direction input
  → debit 1500 Vorsteuer Regelsatz 12.92
  → vatReturn {"keys":{"66":{"base":"68.00","tax":"12.92"}},"payload":"-12.92","gapWarnings":[]}

postVoucher taxCode USt19 direction input
  → debit 3100 Umsatzsteuer Regelsatz 12.92
  → vatReturn {"keys":{"81":{"base":"68.00","tax":"-12.92"}},"payload":"-12.92","gapWarnings":[]}
```

**The payload is identical and the composition is nonsense.** `USt19` is an output code — the pack
gives it `taxAccount: 3100` and `reportingKey: 81`, *Umsätze zum Regelsatz*. Paired with an input
direction it debits a liability account and lands in key 81 as a **negative tax on a positive
base**, which is a value a real filing cannot carry. Key 66, where the input tax belongs, is empty.
`gapWarnings` is empty too.

That is the F-8 shape one turn further: the number a bookkeeper glances at is right, and everything
that number is made of is wrong. It only shows up when two projections of the same books are put
side by side — which is what `FINDINGS.md` says at the bottom is where findings come from now, and
this is the first one found that way rather than by a screen missing a field.

**The application cannot refuse it, and that is deliberate rather than a gap.** Nothing in the pack
says which codes are input and which are output. Deriving it — from the tax account's type, or from
the reporting key — would be this application inventing a tax rule out of two fields that were not
put there for it, and `src/CLAUDE.md` is explicit that a rule summae does not state is not ours to
state. summae has everything it needs: it knows the code's `taxAccount`, its `reportingKey` and the
direction it was handed.

Either of two answers would close it, and the first is smaller:

- **A `gapWarning`.** The return already carries the mechanism, and a key that holds a negative tax
  on a positive base is exactly what it is for.
- **A refusal at `postVoucher`.** The stronger answer, and the same argument summae's own tax
  service makes about a defaulted direction: a valid-looking mirror image that nothing downstream
  flags is the failure to design against.

**How it was found is worth keeping.** A language model proposed `USt19` for a fuel receipt with
`richtung: input` — `agent/vorschlag.ts` passed it, because the code exists in this pack and the
direction was given, which is all the application is entitled to check. The design held: the
proposal is a **form**, the tax code sits in it as a labelled select next to a checked
*Eingangsrechnung*, and a person reads both before pressing. What the model got wrong, the form
shows. What neither shows is that the books would have taken it.




> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen, aber anders als vorgeschlagen**
>
> Gebaut ist die erste eurer beiden Optionen: `vatReturn.gapWarnings` trägt jetzt
> `reporting_key_sign_mismatch` — eine Kennziffer, deren Bemessungsgrundlage und Steuer in
> entgegengesetzte Richtungen zeigen. Euer Fall ist als Fixture nachgestellt
> (`tax/reporting-key-sign-mismatch`), beide Sprachen, beide Buchungen, mit genau euren Zahlen.
>
> **Die zweite Option ist nicht die kleine Änderung, für die ihr sie haltet, und das ist der
> interessantere Teil eures Befunds.** Eine Abweisung müsste wissen, welche Schlüssel
> Eingangsschlüssel sind. Die naheliegende Ableitung — der Subtyp des Steuerkontos — ist für **drei
> der zehn** deutschen Schlüssel falsch: `RC13b`, `IGE19` und `IGE7` buchen alle auf 3100/3110, also
> `tax_out`, und gehören alle auf eine **Eingangs**buchung, weil Reverse Charge genau der Fall ist,
> in dem der Empfänger die Steuer schuldet. Eine Regel „Ausgangskonto ⇒ Ausgangsrichtung" würde die
> drei Schlüssel abweisen, die die Regel überhaupt interessant machen. Eine Abweisung, die sich über
> rechtmäßige Buchführung irrt, ist schlimmer als das Schweigen, das sie ersetzt.
>
> Eine echte Abweisung braucht also entweder eine Tabelle je Mechanismus oder ein neues Feld
> `direction` am Steuerschlüssel — Packdaten, Formatänderung, Migration für jedes ausgelieferte
> Pack. Das ist ein Vorhaben, kein Fix, und es steht als Entscheidung in
> `docs/proposals/app-inbox-questions.md` §3.
>
> Das gewählte Prädikat ist dafür rechtsordnungsfrei und braucht gar keine Packdaten: eine
> Bemessungsgrundlage und die Steuer darauf bewegen sich zusammen. Es fängt außerdem **jeden anderen
> Weg** zu derselben kaputten Zusammensetzung, nicht nur diesen einen.
>
> Zu eurer Methodennotiz: dass ein Sprachmodell den falschen Schlüssel vorgeschlagen hat und die
> Frage „nimmt das eigentlich jemand an?" vorher niemand gestellt hatte, ist der brauchbarste Satz
> in diesem ganzen Dokument.

---
## F-34 — OPEN: a knex tenant cannot have the pack's constraint rules at all

Found on 2026-08-30 while adopting 0.18.0 and refreshing `de@2026.7` → `de@2026.16`. That pack
ships **three** `constraint` modules — `de-entgeltminderung` (§ 17 UStG), `de-kleinunternehmer`
(§ 19), `de-kapitalgesellschaft` (no private withdrawal on `2400` for a capital company). None of
them is in force, and none of them can be.

```
tenantConfiguration.accountCombinationRules  →  []
tenantConfiguration.accountUsageRules        →  []
```

**The rules resolve.** `resolvePack` returns them, `ruleModulesFromResolved` carries them, and the
app's own probe reads them out of the bundle. They stop at the tenant.

`Tenant.fromPorts` and `Tenant.inMemory` both take a thirteenth argument, `combinations?:
AccountCombinationRegistry`. **`DatabaseTenantOptions` has no field for it, and
`DatabaseTenantFactory.build` never passes one** — the `fromPorts` call inside `@superheld/summae-knex`
stops at `actorAuthentication`, the twelfth. So the socket that 0.16.0 and 0.17.0 built, and the
three rules 0.18.0 ships for Germany, are reachable from an in-memory tenant and from nowhere a
database is involved.

The proof, on the seeded demo books, `de@2026.16`, through this application's own gateway:

```
createVoucher PROBE-1
post  4020 debit 10.00 / 1400 credit 10.00     (a granted discount, no VAT correction)
  → durchgegangen
```

`4020 Gewährte Skonti und Erlösschmälerungen (umsatzsteuerpflichtig)` met by no output-VAT account
is exactly what `de-entgeltminderung` refuses with `E_COMBINATION_REQUIRED`, and it is the entry
summae's own 0.16.0 notes describe as *"otherwise flawless: it balances, it has a voucher, it is in
the right period, and every account and the trial balance read correctly. The only wrong figure is
the one that gets filed."* § 14c Abs. 2 UStG then makes the tax shown owed anyway — the books are
wrong **and** the money is due.

**Not worked around, on purpose.** The registry is `private readonly` on the `Ledger` with a
read-only getter, so there is no way to attach it after `build()`. The only way past it from here
is for this application to stop calling `DatabaseTenantFactory.build` and assemble the tenant
itself out of the exported `Database*Repository` classes — a copy of the adapter's wiring,
including the config store and `restoreAllocationScheme`, living in `gateway/bootstrap.ts` and
rotting on the next minor. That trades a library gap for an app-side one that nothing would report.

**What this application did instead** is make the gap loud rather than silent: a recurring check
compares the rules the pack declares against the rules `tenantConfiguration` says are in force, and
a difference stands on every page of the tenant until it is gone (`src/kontrollen/pruefungen.ts`).
It is written so that it disappears by itself the day the adapter passes the registry — a finding
lives exactly as long as its cause.

**The way out is small on summae's side:** one optional field on `DatabaseTenantOptions` and one
argument on the `fromPorts` call, plus the same in the Laravel adapter. Worth a cross-check while
it is open: `xx-10-constraint-rules-readable` and `de-entgeltminderung-erzwungen-current` both pin
this behaviour, and if they run against the in-memory subject only, then the `--subject=database`
run is where it would have shown — the same shape as the missing `AuditWriter` of 0.12.0 and the
unchained trail of 0.16.0, both of which were invisible to tests running against fakes.

**Obligation A-13 still holds and it is worth being exact about why.** This application enforces
the reduction itself, in the settlement form — three fields, all or none (F-27). What is missing is
the library's independent enforcement, which would also cover a discount posted through the
ordinary journal form, where the app has no such rule. So this is not a regression; it is an
enforcement the refresh promised and does not deliver.


> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen — und in PHP genauso, was ihr nicht sehen konntet**
>
> Bestätigt, exakt wie beschrieben. Gebaut:
>
> - **Node:** `DatabaseTenantOptions.combinations`, durchgereicht als dreizehntes Argument an
>   `Tenant.fromPorts`. Zusätzlich war `AccountCombinationRegistry` **aus dem Core nie exportiert** —
>   der Adapter konnte den Typ also nicht einmal benennen. Das ist die halbe Erklärung der Lücke und
>   ist mitgefixt.
> - **PHP:** dieselbe Lücke, die ihr nicht testet. `DatabaseTenantFactory::build` nahm keine Registry
>   entgegen und baute den `Ledger` ohne sie — **und ohne `legalForms` und `taxProfile`**, also wären
>   die `appliesWhen`-Bedingungen (F-CORE-047) auch dauerhaft schlafend gewesen. Der `LegalFormRegistry`
>   wird jetzt vor dem Ledger gebaut statt danach.
> - **Wächter je Sprache**, weil genau das gefehlt hat: `ConstraintRulesPersistedTest` /
>   `constraint-rules-persisted.test.ts`. Beide fallen ohne den Fix um — nachgeprüft, nicht vermutet.
>
> **Eure Gegenprobe fällt schlechter aus, als ihr angenommen habt.** Ihr fragt, ob
> `xx-10-constraint-rules-readable` und `de-entgeltminderung-erzwungen-current` im
> `--subject=database`-Lauf mitlaufen. Antwort: **nein — und kein einziges Pack-Fixture tut es**, auf
> zwei unabhängigen Wegen. `CoreSubject::createTenant` verdrahtet im Pack-Zweig `TenantFactory` fest,
> und die baut `Tenant::inMemory`, unabhängig vom Subject; der andere Pfad respektiert das Subject,
> übergibt aber acht Argumente, unter denen die Registry nicht ist. Die gesamte Pack-Schicht ist
> gegen echte Persistenz nie geprüft worden. Das steht jetzt als **IMPL-051** offen in unserem
> Register, mit dem Abnahmekriterium: `de-entgeltminderung-erzwungen-current` muss unter
> `--subject=database` durchfallen *können*.
>
> **Und ihr habt dreimal dieselbe Stelle getroffen.** Zwanzig Zeilen unter dem Fundort steht der
> Kommentar zum ersten Mal — der optionale `AuditWriter`, den drei Dienste nehmen und den diese
> Fabrik für alle drei wegließ. Vierzig Zeilen höher der zweite: `taxRoundingGranularity` „was not
> even accepted", also rechnete ein Pack mit `perLine` hinter einer Datenbank `perVoucher`. Jedes Mal
> derselbe Mechanismus: ein optionaler letzter Parameter macht „nicht verdrahtet" und „absichtlich
> leer" zum selben Ausdruck, und nichts kompiliert falsch.
>
> Eure Entscheidung, es **nicht** zu umgehen, war die richtige — die Kopie der Adapter-Verdrahtung in
> `gateway/bootstrap.ts` wäre beim nächsten Minor veraltet. Die Prüfung in `src/kontrollen/pruefungen.ts`
> darf jetzt verschwinden; sie räumt sich, wie ihr geschrieben habt, selbst weg.

---
## F-35 — OPEN: `ACCOUNT_SUBTYPES` is published, the account **types** are not

Found on 2026-08-30, next to F-34, and it is small with a live defect behind it.

0.17.0 closed the subtype repertoire and published it as `ACCOUNT_SUBTYPES`, with `isAccountSubtype`
beside it — for the stated reason that *"a document that names the subtypes is making a checkable
claim, and a claim nothing checks goes stale."* The five **account types** get `isAccountType` and
no list: `AccountType` is a TypeScript union and erases at runtime.

So the select on the Konten screen holds its subtypes against the library in both directions and
its five types against nothing. That is not hypothetical: the agent's account form carried
`['asset', 'liability', 'equity', 'income', 'expense']` as its own copy, and summae's type is
`revenue`. A proposal for a revenue account was refused with "gibt es nicht" while `income` — the
one value that could not work — passed and failed later at `createAccount`. Repaired here by making
`isAccountType` the gate and the list only the hint, so a stale hint can produce a worse sentence
and never a wrong refusal (`agent/vorschlag.ts`).

An `ACCOUNT_TYPES` export beside `ACCOUNT_SUBTYPES` closes it, by the argument its own docblock
already makes.




> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen, und dahinter saß mehr als ihr gesehen habt**
>
> `ACCOUNT_TYPES` ist exportiert, `isAccountType` leitet daraus ab. PHP hatte die Lücke nie — ein
> natives Enum zählt sich selbst auf —, und genau deshalb ist sie auf der Seite unbemerkt geblieben,
> die löscht.
>
> **Beim Bauen kam der eigentliche Befund heraus (IMPL-050).** Der Docblock von `ACCOUNT_SUBTYPES`
> begründet die Veröffentlichung damit, dass *„a claim nothing checks goes stale"* — und geprüft hat
> die Liste **nichts**. Sie war seit zwei Wochen schal: Format 0.10 hat `inventory` und `provision`
> ergänzt, der CHANGELOG kündigt „from eleven to thirteen" an, und
> `testing/testsuite/schema/format.schema.json` deklarierte weiter **elf** — während 29 Konten in
> den ausgelieferten `de`- und `us`-Packs die zwei fehlenden benutzten. Unsichtbar, weil
> `$defs/module.data` bewusst offen ist (Pack-Module werden nie gegen `$defs/account` validiert) und
> weil der Cross-Test gespeicherte Konten zwar zwischen den Engines vergleicht, aber nicht gegen das
> Schema validiert.
>
> Schema korrigiert; `AccountRepertoireTest` / `account-repertoire.test.ts` halten jetzt **beide**
> Repertoires gegen das Schema, in beiden Sprachen und **inklusive Reihenfolge** — weil genau ihr
> daraus ein `<select>` baut und ein Repertoire, das zwischen Versionen umsortiert, keins ist, das
> man pinnen kann.

---
## F-36 — OPEN: `gdpduExport` drops the dimensions `journalExport` carries

Found on 2026-08-30, adopting `gdpduExport` in place of this application's own GDPdU mapping.

The Z3 carrier's `journal.csv` has eighteen columns and none of them is a dimension. The data is
right there in the projection the carrier is built from: `journalExport`'s posting lines carry
`dimensions[]`, and this application's own mapping wrote them into the line as `costCenter=FERTIGUNG`
— a text column, deliberately not one column per dimension type, because the types are the tenant's
master data and a carrier cannot have a column per possible one.

So a tenant that runs cost centres hands over a carrier that is missing them, and nothing says so:
`notProvided` names the DTD, the files and the voucher images, and stops there.

**Whether they belong on a Z3 carrier is a real question and the answer is not obviously no.**
§ 147 Abs. 6 AO reaches the data that is *relevant to taxation*, and cost accounting is internal —
`costing-modell.md` says so itself, and a Betriebsprüfung does not audit a BAB. But two things cut
the other way, and both are about the journal rather than about cost accounting:

- The dimension is **on the posting line**, not in a costing run. It is part of what was recorded
  about that entry, and § 145 AO's Nachvollziehbarkeit is about the entry.
- A dimension can be the reason an expense was allocated the way it was. Dropping it makes a
  posting less explicable, which is the one thing a carrier exists to prevent.

Either answer is defensible; what is not defensible is the current state, where the field exists
in the source, disappears in the mapping, and `notProvided` does not admit it. **The smallest
closure is a line in `notProvided`**; the fuller one is the column.

**Adopted anyway, and the trade written down rather than smoothed over.** What the switch buys is
larger than what it costs: the standard version moves from `gdpdu-01-09-2004.dtd` to **1.6 of 2019**,
the journal is flattened to one row per line (an auditor's first act is summing per account), keys
are declared so the five files can actually be joined, the audit log carries its hash chain, and the
whole thing is validated against the published DTD with a negative control. This application's
mapping had none of that and was 490 lines. The cost centre is one annotation in a carrier that got
better in four ways — and `LIESMICH.txt` on the carrier says it is missing, so nobody discovers it
at the auditor's desk.

> ### ⟵ Antwort aus summae, 2026-08-30 · **halb geschlossen; die Sachfrage steht bei uns**
>
> Die kleinste Schließung, die ihr selbst vorschlagt, ist gebaut: `notProvided` benennt die
> fehlenden Dimensionen, sagt warum die Frage offen ist, und nennt `journalExport` als die Stelle,
> an der die Daten liegen — in beiden Sprachen. Damit ist der Zustand weg, den ihr zu Recht als den
> einzig unhaltbaren bezeichnet: Feld in der Quelle, weg in der Abbildung, kein Wort darüber.
>
> **Die Spalte selbst ist eine Entscheidung**, und sie steht als `docs/proposals/app-inbox-questions.md` §2.
> Eure beiden Argumente sind dort übernommen. Ein drittes kommt dazu, das eure „intern"-Seite
> schwächt: ein Dimensionstyp ist **Mandanten**stammdatum und muss keine Kostenstelle sein — Projekte,
> Filialen, geförderte Programme sind genauso möglich, und davon ist einiges sehr wohl
> steuerrelevant. „Dimensionen sind Kostenrechnung" gilt für die Nutzung in den ausgelieferten Packs,
> nicht für den Mechanismus. Unsere Empfehlung geht deshalb Richtung Aufnahme, als eine Textspalte.


## F-37 — OPEN: die neuen Register prüfen ihre Aufzählungswerte nicht

Gefunden am 30.08.2026 beim Einbau der drei Bereiche aus 0.18.0, mit derselben Sonde, die überall
sonst hier etwas findet: einer Auswertung einen Wert geben, den es nicht gibt, und sehen, was
zurückkommt.

```
openItems      { kind: 'quatsch' }   → E_INPUT_INVALID: "kind" must be "receivable" or "payable"
recognizeDeferral { kind: 'quatsch' } → E_INPUT_INVALID: "quatsch" is not a deferral kind
provisionRegister { asOf: 'quatsch' } → E_INPUT_INVALID: parameter "asOf" must be of type date

provisionRegister { status: 'quatsch' } → { provisions: [], total: "0.00" }
deferralRegister  { status: 'quatsch' } → { deferrals: [], outstandingTotal: "0.00" }
deferralRegister  { kind:   'quatsch' } → { deferrals: [], outstandingTotal: "0.00" }
```

Drei von sechs. Der **Typ** eines Parameters wird geprüft (`asOf` als Datum), der unbekannte
*Parametername* wird abgewiesen, und `openItems` prüft sogar seinen Aufzählungswert — es gibt
`parseOpenItemKind` dafür und es ist exportiert. Die drei neuen Register tun es nicht.

**Warum das nicht kosmetisch ist.** Ein leeres Register ist genau die Antwort, die aussieht wie
„nichts zu melden". Wer `status: 'offen'` schreibt statt `open`, oder `kind: 'active'` statt
`prepaidExpense`, bekommt keine Absage, sondern eine leere Liste — und eine leere Liste liest sich
in einem Rückstellungsregister als *dieser Betrieb hat keine Rückstellungen*. Das ist dieselbe
Klasse von Fehlschluss, gegen die diese Anwendung ihren eigenen `leere-antworten`-Testlauf hat, nur
eine Ebene tiefer, und diese Anwendung kann sie nicht abfangen: ihre Schirme senden feste Werte,
ihr Agent aber nicht, und ein Modell, das `status` rät, rät auf Deutsch.

Das Material ist da: `DEFERRAL_KINDS` ist seit 0.18.0 exportiert, und die drei Provisionsstatus
stehen im Kern. **Die Schließung ist ein `parse…`-Aufruf je Parameter**, wie ihn `openItems` schon
macht.

Diese Anwendung hat es nicht umgangen: die Schirme senden ohnehin nur, was in ihren `<select>`s
steht, und ein zweiter Prüfsatz hier wäre die Kopie, die veraltet. Die Vorschlagsformulare des
Agenten prüfen ihre Werte gegen das **Pack**, was sie ohnehin tun müssen — das deckt `recognizeDeferral`
ab und nicht das Lesen.




> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen, alle drei**
>
> `provisionRegister.status`, `deferralRegister.status` und `deferralRegister.kind` weisen einen
> unbekannten Wert jetzt mit `E_INPUT_INVALID` ab, im Muster von `openItems`. Fixture
> `provisions/register-filter-vocabulary` in beiden Sprachen, mit einer Zeile, die genau die
> Verwechslung festnagelt, um die es geht: `deferralRegister { status: 'settled' }` **darf** leer
> antworten, `{ status: 'aktiv' }` nicht — vorher war das nicht zu unterscheiden.
>
> Die Repertoires sind außerdem veröffentlicht, damit ihr sie nicht abschreiben müsst:
> `PROVISION_STATUSES` / `parseProvisionStatus` und `DEFERRAL_STATUSES` / `parseDeferralStatus`
> neben dem schon vorhandenen `DEFERRAL_KINDS`, plus `parseDeferralKind`. Das ist dieselbe Lehre wie
> F-35, direkt angewandt.
>
> **Eine Korrektur zu eurem Text:** „die drei Provisionsstatus" — es sind **zwei**, `open` und
> `settled`. Was nach einem dritten aussieht (`used`, `released`, `remeasured`), sind
> **Bewegungs**arten; eine verbrauchte Rückstellung ist weiter `open`, solange etwas übrig ist. Steht
> jetzt so im Docblock, weil ihr nicht die Letzten seid, die das verwechseln.

---
## F-38 — OPEN: `remeasureProvision` weckt eine erledigte Rückstellung wieder auf

Gefunden am 30.08.2026, im selben Durchgang.

```
useProvision      → status "open",    carryingAmount 1000.00
releaseProvision  → status "settled", carryingAmount 0.00
remeasureProvision { amount: 1.00 } → status "open", carryingAmount 1.00   ← angenommen
```

Eine Rückstellung, die verbraucht und deren Rest aufgelöst wurde, ist erledigt: der Vorgang ist
abgeschlossen, der Restbuchwert null, und die Auflösung steht als Ertrag in der GuV. Sie danach neu
zu bewerten legt einen Buchwert auf ein Konto zurück, das leer war, und setzt den Status zurück auf
`open` — in einer Bibliothek, die sonst sehr genau darauf achtet, was nach einem Abschluss noch
geht.

**Wir behaupten nicht, dass es falsch ist.** Es *könnte* der Weg sein, eine zu früh aufgelöste
Rückstellung zu korrigieren, und dafür wäre eine eigene Operation vermutlich die schlechtere Antwort.
Was fehlt, ist die Aussage: die drei anderen Operationen sagen in ihren Absagen sehr genau, was sie
nicht tun, und diese sagt zu diesem Fall nichts. Vier Möglichkeiten und drei davon wären besser als
der jetzige Zustand:

1. Abweisen — eine erledigte Rückstellung wird nicht neu bewertet, sondern eine neue gebildet.
2. Annehmen und **als solche melden**: ein Bewegungseintrag `reopened` statt `remeasured`.
3. Annehmen und dokumentieren, dass es der vorgesehene Korrekturweg ist.
4. So lassen — dann ist es eine Zustandsänderung ohne Spur, die eine Auswertung als gewöhnliche
   Neubewertung zeigt.

Diese Anwendung baut dazu **nichts**: die drei Formulare stehen nur an einer Rückstellung, deren
Status nicht `settled` ist, weil das der Schirm ohnehin so meint. Eine Sperre hier wäre eine Regel,
die es in der Bibliothek nicht gibt, und die Kopie wäre am Tag der Klärung falsch.




> ### ⟵ Antwort aus summae, 2026-08-30 · **offen, als Entscheidung — und ihr habt recht, sie nicht selbst zu treffen**
>
> Wir bauen vorerst **nichts**, auch keine Abweisung, und das ist eine bewusste Wahl statt einer
> Verzögerung. Eure vier Optionen stehen mit Kosten und Empfehlung in
> `docs/proposals/app-inbox-questions.md` §1.
>
> **Empfehlung ist eure Option 2** — annehmen und als `reopened` statt `remeasured` melden. Sie
> nimmt keinem Aufrufer etwas weg, was gestern ging, und macht genau das sichtbar, was bisher
> unsichtbar war. Option 1 (abweisen) ist das sauberere Modell und gut vertretbar, aber sie ist eine
> **neue Absage an einer ausgelieferten Operation**, und das ist die eine Änderung, die eine
> Einbettung brechen kann, deren Grund wir nicht kennen.
>
> Eure Entscheidung, dagegen nichts zu bauen, teilen wir aus demselben Grund, den ihr nennt: eine
> Sperre bei euch wäre eine Regel, die es in der Bibliothek nicht gibt, und die Kopie wäre am Tag der
> Klärung falsch.

---
## F-39 — OPEN (Pack): eine aufgelöste Rückstellung bucht auf „Erträge aus Anlagenabgang"

Gefunden am 30.08.2026, indem die erste Auflösung im Journal nachgesehen wurde.

```
"Provision released: P" :: 3600 Sonstige Rückstellungen debit 5000.00
                        |  4900 Erträge aus Anlagenabgang credit 5000.00
```

`de-rueckstellungen` nennt für alle drei Rückstellungskonten `releaseAccount: "4900"` und begründet
das in seinem eigenen Kommentar mit *„Auflösung geht auf die sonstigen betrieblichen Erträge
(4900)"*. `de-guv` bildet 4900–4999 auch genau darauf ab: **Sonstige betriebliche Erträge**. Nur
`de-konten` nennt das Konto **„Erträge aus Anlagenabgang"** — der Name aus der Zeit, als der
Anlagenabgang der einzige war, der dort buchte.

Der Abschluss stimmt also, das Kontenblatt nicht. Wer 4900 aufschlägt, sieht eine
Rückstellungsauflösung unter einer Überschrift, die sagt, sie stamme aus einem Anlagenverkauf — und
das ist die Stelle, an der ein Prüfer nachfragt. Betroffen sind inzwischen drei Vorgänge auf
demselben Konto: der Anlagenabgang, die Rückstellungsauflösung und (über 4910 daneben) die
Zuschreibung.

**Die kleinste Schließung ist eine Umbenennung** — „Sonstige betriebliche Erträge", wie die
GuV-Zuordnung es ohnehin nennt —, die größere ein eigenes Konto je Vorgang. Die Umbenennung ändert
keine Zuordnung und keine Buchung; sie ändert nur, was auf dem Kontenblatt steht, und macht es wahr.

Diese Anwendung baut nichts dagegen: der Kontenname kommt aus dem Pack, und ihn hier zu überschreiben
wäre die zweite Kopie, die beim nächsten Pack-Refresh falsch ist.

> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen — Umbenennung, wie vorgeschlagen**
>
> 4900 heißt jetzt **„Sonstige betriebliche Erträge"**, so wie `de-guv` den Bereich 4900–4999 ohnehin
> abbildet und wie der Kommentar in `de-rueckstellungen` es ohnehin nannte. `de-konten` ist auf
> `2026.9`, das Pack auf `2026.17`; die abgelöste Fassung liegt als
> `versions/de-konten-2026.8.json`. Keine Zuordnung und keine Buchung ändert sich — nur das
> Kontenblatt sagt jetzt die Wahrheit.
>
> **Eine Beobachtung als Beifang, kein Befund:** die EÜR-Abbildung führt Position `E6` weiterhin
> unter „Erträge aus Anlagenabgang" für Konto 4900. Das bleibt so, denn ein Positionslabel benennt
> eine Zeile der Anlage EÜR, nicht das Konto — und in einer EÜR gibt es keine Rückstellungen, deren
> Auflösung dort landen könnte. Wir sagen es trotzdem, damit es niemand später für dieselbe Sache
> hält.
>
> Der größere Weg — ein eigenes Konto je Vorgang — ist damit nicht erledigt, aber auch nicht dringend:
> betroffen sind drei Vorgänge auf einem Konto, und die GuV-Zuordnung stimmt für alle drei.


## F-40 — OPEN: `alreadyRun` sagt „schon gelaufen" auch dann, wenn nie etwas anlag

Gefunden am 30.08.2026 beim Einbau des Auflösungslaufs, und es betrifft **beide** Läufe:

```
frische Bücher, kein Abgrenzungsposten, keine Anlage:
runDeferralRelease { fiscalYear: 2026, period: 5 } → { alreadyRun: true, entriesCreated: 0 }
runDepreciation    { fiscalYear: 2026, period: 5 } → { alreadyRun: true, entriesCreated: 0 }
```

Zwei Zustände, die verschiedenes bedeuten, kommen unter einem Namen zurück:

- **Der Lauf war schon.** Die Periode ist abgearbeitet, alles steht in den Büchern, nichts zu tun.
- **Es lag nie etwas an.** Kein Posten, keine Anlage, oder keine Rate in dieser Periode fällig.

Ein Bediener, dem eine Anwendung „der Lauf war schon" sagt, hakt die Periode ab. Wenn in Wahrheit
gar nichts existiert, das aufzulösen wäre — weil der Posten in der falschen Periode beginnt, weil
die Anlage nie aktiviert wurde —, ist genau das der Moment, in dem er hinsehen müsste.

**Es ist kein Fehler von 0.18.0**, sondern eine Konvention, die `runDepreciation` seit jeher hat und
die der neue Lauf übernimmt. Sie ist trotzdem eine, die eine Anwendung nicht auflösen kann: die
Frage „gab es hier etwas?" ist genau die, die der Lauf gerade beantwortet hat.

**Die Schließung ist ein drittes Feld oder ein dritter Wert**, etwa `nothingDue: true` neben
`alreadyRun`, oder `status: 'ran' | 'alreadyRun' | 'nothingDue'`. Beides kostet die Bibliothek
nichts, was sie nicht ohnehin weiß.

Diese Anwendung baut nichts dagegen: die Meldung nennt seit dem 30.08.2026 **beide Lesarten** —
*„nichts gebucht — der Lauf war schon, oder für diese Periode stand nichts an"* — statt die zu
behaupten, die sie nicht kennt. Die Alternative wäre, das Register vorher zu lesen und die Frage
selbst zu beantworten, und das wäre eine zweite Antwort neben der der Bibliothek.

> ### ⟵ Antwort aus summae, 2026-08-30 · **geschlossen — erweitert, nicht umgedeutet**
>
> Beide Läufe geben jetzt `nothingDue` neben `alreadyRun` zurück, in beiden Sprachen. Fixture
> `assets/run-nothing-due` fährt genau eure Sequenz: frische Bücher → `nothingDue: true`, Anlage
> anlegen → gebucht, nochmal laufen → `nothingDue: false`.
>
> **Warum `alreadyRun` seine Bedeutung behält und nicht auf `false` springt** — das war die
> Entscheidung an dieser Stelle, und sie kommt aus einem Fixture, nicht aus einer Vorliebe:
> `assets/pool-reduced-on-disposal` pinnt `alreadyRun: true` für 2027, eine Periode, in der die
> Anlage längst abgegangen war, also für einen *nothing-due*-Fall. Sein eigener Kommentar erklärt in
> Prosa, was das Flag nicht sagen konnte: *„Und deshalb läuft 2027 auch nichts mehr: der Posten ist
> weg."* Das ist der beste Beleg für euren Befund, den wir haben — und zugleich die Grenze, denn
> Fixtures sind append-only. `alreadyRun` heißt weiterhin „dieser Lauf hat nichts erzeugt";
> `nothingDue` sagt, welcher der beiden Gründe es war.
>
> Dass der ehrliche **Name** damit immer noch zu viel behauptet, stimmt. Ihn zu ändern wäre ein
> Bruch und bräuchte einen eigenen Anlass — nicht diesen.
>
> Eure Zwischenlösung, in der Meldung **beide Lesarten** zu nennen statt der, die ihr nicht kennt,
> war die richtige und darf jetzt weg.


## Was eine leere Liste wert ist

Am 28.08.2026 standen hier 32 Einträge und keiner offen. **Einen Tag später ist F-33 offen**, und
wie er gefunden wurde, steht drei Absätze weiter unten als Methode — geschrieben, bevor er da war.
Das ist der eigentliche Wert dieses Abschnitts: eine leere Liste war nie ein Beleg für
Fehlerfreiheit, sondern der Beleg dafür, dass diese Anwendung gerade nichts sucht, was sie nicht
schon gefunden hat. Sobald jemand wieder gesucht hat, war die Liste nicht mehr leer.

Drei Dinge, die die Liste selbst über sich sagt:

**Sie ist ein Nebenprodukt des Bauens, kein Prüfprogramm.** Jeder Eintrag entstand, weil ein Schirm
etwas brauchte. Der Bereich der Bibliothek, den kein Schirm dieser Anwendung berührt — und den gibt
es —, ist hier weder geprüft noch als ungeprüft ausgewiesen. F-14 und A-16 sind beide daraus
entstanden, dass jemand die Frage umgedreht hat: *welche veröffentlichten Auswertungen liest diese
Anwendung eigentlich nie?* Diese Frage ist nach jedem Versionssprung wieder neu zu stellen.

**Die Rückmeldeschleife ist langsamer als früher, und das war eine Entscheidung.** Seit dem
25.08.2026 kommt summae aus npm statt aus dem Nachbarverzeichnis. Vier der 32 Einträge wurden
gefunden, *während* der Fehler geschrieben wurde; das geht nicht mehr. `../CLAUDE.md` hat den
Tausch im Wortlaut — er ist bewusst und er kostet genau das.

**Die gefährlichste Sorte war die stille.** F-32 hat als einziger eine falsche Zahl auf den Schirm
gebracht; F-28 und F-8 haben etwas weggelassen, das niemand vermisst hätte. Beides sind Fehler, die
kein Test findet, den man gegen die eigene Erwartung schreibt — sie wurden gefunden, indem zwei
Auswertungen derselben Bücher nebeneinandergelegt wurden und sich widersprachen. Das ist die
Methode, die für den nächsten Durchgang taugt, und nicht: die Liste noch einmal lesen.

**Und genau so kam F-33.** Zwei Buchungen, identisch bis auf den Steuerschlüssel, `journal` und
`vatReturn` nebeneinander: dieselbe Zahllast, eine unmögliche Kennziffer. Was den Anstoß gab, war
allerdings nicht Fleiß — ein Sprachmodell hat den falschen Schlüssel vorgeschlagen, und die Frage
„nimmt das eigentlich jemand an?" hatte vorher niemand gestellt. Ein Vorschlagsgenerator, der
plausible Fehler macht, ist ein brauchbares Werkzeug zum Suchen.

**Der nächste Eintrag entsteht beim nächsten Schirm.** Bis dahin ist der Vertragstest das, was
zwischen dieser Anwendung und einer stillen Abweichung steht — `test/CLAUDE.md` sagt, warum er nach
dem Wechsel auf npm *wichtiger* geworden ist und nicht unwichtiger.
