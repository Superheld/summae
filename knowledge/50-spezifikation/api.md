# API-Spezifikation v0.5 (Entwurf)

Sprachneutral: Operationen, Eingaben, Invarianten, Fehlercodes. Jede Runtime-Implementierung (erste: PHP ✅, dann Node, Python) setzt sie idiomatisch um (Methodennamen-Casing etc. nach Sprachkonvention), Semantik und Namen sind bindend. Schreiboperationen sind die einzigen Wege, Daten zu ändern, und erzwingen alle Invarianten.

## Zwei Lesarten dieser API

Die Abschnitte unten sind nach **Bounded Context** gegliedert (Ledger, Tax, Assets, Costing) — die Struktur für Implementierer. Quer dazu ist jede Operation **eine Politiksorte** (NF-5.3): **Substrat** (`post`, `correct`, Journal/Saldo), **Expansion** (`expandTax`, `postVoucher`, `settle`, `runDepreciation`, `acquireAsset`-GWG, `disposeAsset`, `reverse`), **Projektion** (eigener Abschnitt unten) oder **Constraint** (siehe „Constraints/Invarianten" bei der Prüfreihenfolge). Der vollständige Politiksorten-Zensus steht in `40-domaenenmodell/jurisdiction-profil.md` — diese Spec wiederholt ihn nicht, sondern verweist, damit es eine einzige Quelle gibt. Der **Pack-Resolver** (unten) liegt **vor** dieser Achse: Er ist keine Politiksorte, sondern die Auflösungsschicht, die das **Pack** (Träger der Constraint-/Projektions-/Expansions-*Daten*) aus Modulen zusammensetzt — die Politiksorten-Mechanik selbst bleibt Kern und unverändert (`jurisdiction-profil.md` § Komponierbare Packs).

## Konventionen

- Jede Operation läuft im Kontext eines Mandanten (`tenant`).
- Jede lesende Operation, die rechnet, nimmt ein **Bezugsdatum** (`asOf`, Default: heute) — NF-5.1/F-CORE-016.
- Fehler sind Teil des Vertrags: gleicher Verstoß → gleicher Fehlercode in allen Implementierungen. Format: `E_<BEREICH>_<GRUND>`.

## Ledger

| Operation | Eingabe → Ergebnis | Wichtigste Fehler |
|---|---|---|
| `post` | Buchungsentwurf (Positionen, voucherId, Daten, Dimensionen) → JournalEntry (mit sequenceNumber) | `E_ENTRY_UNBALANCED`, `E_ENTRY_NO_VOUCHER`, `E_PERIOD_CLOSED`, `E_ACCOUNT_LOCKED`, `E_ACCOUNT_UNKNOWN`, `E_DIMENSION_INVALID` |
| `correct` | entryId + geänderter Entwurf (nur Status `entered`) → JournalEntry; Audit-Eintrag | `E_ENTRY_FINALIZED`, `E_ENTRY_UNKNOWN` |
| `finalize` | entryId \| `finalizeUntil(date)` → Anzahl festgeschrieben | `E_ENTRY_UNKNOWN` |
| `reverse` | entryId (+ Datum, Text, `taxPeriod`) → Storno-JournalEntry mit Rückverweis; gleicht die offenen Posten der stornierten Buchung aus | `E_ENTRY_ALREADY_REVERSED`, `E_PERIOD_CLOSED`, `E_ENTRY_UNKNOWN`, `E_ENTRY_HAS_SETTLED_ITEMS` |
| `settle` | Zahlungs-entryId + Zuordnungen [(openItemId, money)] → OpenItem-Stände | `E_SETTLEMENT_EXCEEDS_ITEM`, `E_SETTLEMENT_DIFFERENCE_INVALID`, `E_OPENITEM_UNKNOWN` |
| `closePeriod` / `reopenPeriod` | periodRef → Periodenstatus | `E_PERIOD_OUT_OF_ORDER`, `E_FISCALYEAR_CLOSED` |
| `closeFiscalYear` | fiscalYear → Status (Voraussetzung: alle Perioden geschlossen UND alle Buchungen festgeschrieben) | `E_PERIOD_OUT_OF_ORDER`, `E_FISCALYEAR_UNFINALIZED_ENTRIES` |
| `appropriateResult` | Geschäftsjahr + Beschlussdatum + Verwendungen je Ziel → Buchung (Ergebnisverwendung, F-CORE-024/SF-25) | `E_APPROPRIATION_UNSUPPORTED`, `E_APPROPRIATION_EXCEEDS_RESULT` |
| `createAccount` / `lockAccount` | Kontodaten → Account | `E_ACCOUNT_NUMBER_TAKEN` |
| `importChartOfAccounts` | Kontenrahmen-Daten (DATEV-kompatibel) → Anzahl Konten | `E_COA_FORMAT_INVALID` |
| `post` (Beleg) | … | zusätzlich `E_VOUCHER_UNKNOWN` (voucherId gesetzt, Beleg fehlt) |
| `createTenant` | Name, Währung, Profil → Tenant (sofort buchbar, SF-01) | `E_PROFILE_UNKNOWN` |
| `createVoucher` | `voucher`-Objekt (dieselben Felder wie bei `postVoucher`, **unter** `voucher` geschachtelt) → `{id, voucherNumber}`; legt den Beleg an, **ohne** zu buchen (Vorstufe zu `post`, das einen vorhandenen Beleg verlangt) | `E_ENTRY_NO_VOUCHER` (Belegdatum fehlt/ungültig), `E_PARTNER_UNKNOWN`, `E_INPUT_INVALID` |
| `unlockAccount` | Kontonummer → Account (Gegenstück zu `lockAccount`) | `E_ACCOUNT_UNKNOWN` |
| `defineDimensionType` / `defineDimensionValue` | Dimensions-Achse (`code`) bzw. Wert (`type` + `code`) → Stammdatum der Dimensions-Validierung. **Mandanten-, nicht Pack-Daten** — eine Kostenstelle ist eine Tatsache über *eine* Firma, keine über eine Jurisdiktion; ein Mandant startet ohne Dimensionen | `E_DIMENSION_INVALID` (unbekannter Typ, leerer Code, bereits definiert) |

**Maschinell erzeugte Buchungen werden sofort festgeschrieben** (v0.5/SPEC-009): Buchungen aus generierenden Operationen (`acquireAsset`, `disposeAsset`, `runDepreciation` und künftige Läufe) entstehen direkt im Status `finalized`, nicht `entered`. Andernfalls scheiterte `closeFiscalYear` an scheinbar offenen Buchungen, die kein Anwender je manuell festschreibt. GoBD-konform (Maschinenbuchungen sind unmittelbar verbindlich) und Voraussetzung dafür, dass der Jahresabschluss-Guard (`E_FISCALYEAR_UNFINALIZED_ENTRIES`) nur echte Entwurfsbuchungen meint.

**`reverse` räumt die offenen Posten mit ab** (v0.6/IMPL-008): Ist aus der stornierten Buchung ein offener Posten entstanden, erhält dieser einen Ausgleich über den Restbetrag, der auf die Storno-Buchung zeigt und `cause: "cancellation"` trägt — abgeleiteter Status `cancelled`, weg aus der OP-Liste, Historie bleibt (append-only, es wird nichts gelöscht). Trägt einer der Posten bereits einen Ausgleich, wird das Storno mit `E_ENTRY_HAS_SETTLED_ITEMS` **verweigert**; die Korrektur läuft dann über Rückzahlung/Gutschrift als eigene Buchung. Begründung und der §17-Bezug stehen im Fehlerkatalog (Abschnitt `E_ENTRY`).

**Storno einer Zahlung öffnet, was sie ausgeglichen hat** (0.11/IMPL-074): jeder Ausgleich der stornierten Buchung bekommt ein Gegenstück (`cause: "payment_reversed"`, negativer Betrag), der Posten steht wieder in der OP-Liste, das Protokoll führt `openItem`/`reopened`. Danach ist auch die Rechnung selbst wieder stornierbar. `settle` mit einer stornierten Buchung oder einem Storno ist `E_ENTRY_ALREADY_REVERSED`; `correct` mit `lines` an einer Buchung, die etwas ausgeglichen hat, ist `E_ENTRY_HAS_OPEN_ITEMS`.

**`acquireAsset` kennt Nutzungsdauer und Methode je Zugang** (2026-08-23): `usefulLifeMonths` (ganze Monate ≥ 1) schlägt die Klassen-Tabelle des Packs — der Fall „im Einzelfall nachgewiesene abweichende Nutzungsdauer", den eine Tabelle von Klassendurchschnitten prinzipiell nicht abbilden kann; er macht zugleich eine dem Pack unbekannte Klasse nutzbar. `depreciationMethod` wählt `straight_line` (Default) oder `declining_balance`. Beide gelten **nur** für die kapitalisierte Route: beim Pool kommt die Dauer aus `poolYears`, bei Sofortabschreibung gibt es keinen Plan — deshalb `E_INPUT_INVALID` statt stillem Verwerfen, und deshalb leitet keiner der beiden Parameter eine Route ab. Die degressiven Zahlen (Faktor, Deckel, Gültigkeitsfenster) sind Pack-Daten (`decliningBalance`); fehlt eine Regel zum Anschaffungsdatum, ist die Methodenwahl `E_PACK_INCOHERENT`. Der Wechsel auf linear ist Mechanik und geschieht automatisch am optimalen Punkt.

**`reverse` nimmt einen eigenen Stornobeleg** (2026-08-23): Ein mitgegebenes `voucherId` wird verwendet (Prüfung wie überall, `E_VOUCHER_UNKNOWN`); ohne Angabe erbt die Stornobuchung den Beleg der stornierten. Vorher wurde ein mitgegebener Beleg kommentarlos verworfen.

**`reverse` sagt, in welchen Meldezeitraum die Steuer gehört** (2026-12-24): `taxPeriod` ist `reversal` (Vorgabe: Zeitraum der Stornobuchung — etwas hat sich geändert) oder `original` (Zeitraum der stornierten Buchung — sie war nie richtig, die abgegebene Meldung ist zu berichtigen). Ein Storno eines solchen Stornos folgt ihm weiter. Gilt für `vatReturn` **und** `ecSalesList`, die beide über dieselbe Regel (`TaxDates`) zuordnen; andere Werte → `E_INPUT_INVALID`. Rechtsfrei: welcher Fall vorliegt, weiß der Aufrufer, nicht der Kern.

**`reverse` ist statusunabhängig** (v0.5/SPEC-002): auch eine Buchung im Status `entered` darf storniert werden; `E_ENTRY_NOT_FINALIZED` existiert nicht (frühere offene Frage 5 damit geschlossen). **`closePeriod` ist unabhängig von der Festschreibung** — eine Periode kann geschlossen werden, während Buchungen noch `entered` sind; die Festschreibungspflicht wird erst beim `closeFiscalYear` erzwungen (sowie GoBD-seitig spätestens mit der USt-VA, App-getrieben über `unfinalizedEntries`).

## Projektionen (lesend, deterministisch, `asOf`-fähig)

`accounts` (Kontenrahmen) · `accountSheet` (Kontoblatt) · `assetRegister` (Anlageverzeichnis) ·
`assetSchedule` (Anlagengitter, § 268 Abs. 2 — zwölf Größen je Gut und je Anlagekonto; `transfers`
ist strukturell `0.00`, weil es keine Umgliederung zwischen Anlagepositionen gibt, und wird
*gemeldet* statt weggelassen) · `auditDataExport` (AICPA ADS) · `auditLog` (Änderungshistorie) ·
`auditTrailIntegrity` (Hash-Kette geprüft; zählt Schalen aus `erasePartner` getrennt, damit eine
Löschung nie als stiller Durchlauf gelesen wird) · `balanceSheet` (Bilanz) ·
`cashBasisReport` (EÜR, Regeln R1–R7) · `cashJournal` (Kassenbuch) · `costAllocationSheet` (BAB) ·
`costingRuns` (welche Abrechnungsläufe es gibt) · `datevExport` (Buchungsstapel) ·
`deferralRegister` (welche Abgrenzungen laufen, über wie viele Perioden, wie weit) ·
`destinationTaxReturn` (Steuer, die in anderen Ländern geschuldet wird; Grundlage der One-Stop-Shop-Meldung) ·
`duplicateVouchers` (derselbe Beleg zweimal erfasst) ·
`ecSalesList` (Zusammenfassende Meldung) · `fiscalYears` (Geschäftsjahre und Periodenstatus) ·
`gdpduExport` (Z3-Datenträger mit `index.xml`, Beschreibungsstandard 1.6 — F-IO-012) ·
`incomeStatement` (GuV) · `inventoryValuation` (was bewertet wurde, woraus und in welcher Version) ·
`journal` (gefenstertes Journal) · `journalExport` (GoBD Z3) ·
`measurementConsistency` (Bewertungsstetigkeit, § 252 Abs. 1 Nr. 6: unter welcher Basis jeder
freigegebene Lauf gerechnet wurde und wo sie wechselt — **meldet**, verweigert nicht, weil dieselbe
Vorschrift die begründete Abweichung erlaubt) · `openItems` (OP-Liste) ·
`overheadRates` (Kalkulationssätze) · `partners` (Geschäftspartner mit Stammdaten) · `personalData` (alles über eine Person, Art. 15 DSGVO) · `receivablesValuation` (wie die Forderungen bewertet wurden) · `personalDataDescription` (wo vom Betreiber gelieferter
Freitext sitzt, inkl. der tatsächlich belegten `address`-Schlüssel — Art. 30 DSGVO) ·
`productionCost` (Herstellungskosten) · `reconciliationBridge` (Abstimmbrücke: vom Ergebnis der Bücher zum Betriebsergebnis) ·
`provisionRegister` (welche Rückstellungen bestehen, wofür,
und was mit ihnen geschah — die Bewegungsliste, die ein saldiertes Konto nicht zeigen kann) ·
`systemDescription` (technische Systembeschreibung) · `tenantConfiguration` (womit dieser Mandant
aufgesetzt ist) · `trialBalance` (SuSa) ·
`unappropriatedResult` (noch nicht verwendetes Ergebnis je Geschäftsjahr) ·
`unfinalizedEntries` (noch nicht festgeschriebene Buchungen) · `vatReturn` (USt-VA-Kennzahlen)

> Diese Liste ist **die vollständige**, und sie muss es bleiben: `systemDescription` veröffentlicht
> dieselbe Aufzählung als `capabilities.projections`, und ein Contract-Test hält sie gegen die
> Routing-Tabelle des Dispatchers — in beide Richtungen, in beiden Sprachen. Eine Projektion, die
> hier fehlt und dort existiert, ist derselbe Defekt wie eine, die hier steht und nirgends
> geroutet ist.
>
> **Bis 2026-08-29 hat diese Behauptung sich selbst widerlegt.** Der Contract-Test hielt
> `systemDescription` gegen den Dispatcher — *diese Liste* hielt niemand gegen irgendetwas. Sie war
> zehn Projektionen im Rückstand (`assetSchedule`, `auditTrailIntegrity`, `deferralRegister`,
> `duplicateVouchers`, `gdpduExport`, `inventoryValuation`, `measurementConsistency`,
> `personalDataDescription`, `provisionRegister`, `tenantConfiguration`), die Operationstabellen
> sechzehn Operationen, und zwei Namen (`writeDown`, `writeUp`) trug keine Implementierung je. Eine
> Liste, die sich selbst „die vollständige" nennt, ist die gefährlichste Sorte Dokumentation, wenn
> nichts sie prüft. Seit 2026-08-29 tut es `ApiSpecDocTest` / `api-spec-doc.test.ts`: jede in
> `testing/testsuite/schema/api-parameters.json` deklarierte Operation und Projektion muss in diesem
> Dokument vorkommen — in beiden Sprachen, so wie `DataFormatDocTest` es für `datenformat.md` tut
> (IMPL-037).

Alle: Zeitraum/Stichtag + Optionen rein → strukturierte Daten raus. Kein Zustand, keine Seiteneffekte; gleiche Eingabe → byte-identisches Ergebnis (nach Kanonisierung) in allen Implementierungen.

### Zeitraum-Semantik (verbindlich, v0.3 — schließt Review-Befund G1)

- **Bestandskonten (asset/liability/equity): kumulativ ab Datenbestand-Beginn.** Der Saldovortrag ist implizit — es gibt keine Saldenabschluss-/Eröffnungsbuchungen (SBK/EBK). `trialBalance {fiscalYear, throughPeriod}` zeigt für Bestandskonten den kumulierten Saldo *bis einschließlich* dieser Periode (inkl. aller Vorjahre), für Erfolgskonten nur die Verkehrszahlen *des angegebenen Geschäftsjahres*.
- **Erfolgskonten (expense/revenue): je Geschäftsjahr.** Im neuen Jahr starten sie bei null — per Definition der Projektion, nicht per Buchung.
- **`balanceSheet {asOf}`:** kumulativ zum Stichtag; Position mit `includesNetIncome: true` enthält die **kumulierten** Jahresergebnisse aller Jahre bis zum Stichtag (Bilanzidentität by construction).
- **`incomeStatement {fiscalYear}`:** genau ein Geschäftsjahr.
- **`cashBasisReport {year}`:** Kalenderjahr; bei abweichendem Geschäftsjahr → `E_CASHBASIS_DEVIATING_FISCAL_YEAR` (EÜR ist kalenderjahrgebunden). Nicht zahlungswirksame Kategorien nach R7 (`includeNonCash` im cash-basis-Mapping: AfA, unentgeltliche Wertabgaben). **Geldkonto (R1) := Konto mit subtype ∈ {`bank`, `cash`}** — `cash` ergänzt die Subtype-Liste (GoBD: Trennung barer/unbarer Vorgänge; Kassen-*Führung* bleibt App-Sache).
- **`vatReturn`:** Bemessungsgrundlagen je Kennzahl auf **volle Euro abgerundet**, Steuerbeträge centgenau (amtliche VA-Konvention; determinismuskritisch).
- **`closeFiscalYear`:** Statuswechsel mit Voraussetzungen (alle Perioden geschlossen, alle Buchungen festgeschrieben) — **keine** fachliche Buchungswirkung. Wertändernde Abschlussbuchungen (AfA-Lauf etc.) sind davor als normale Buchungen zu erfassen.
- **`appropriateResult` (2026-08-26):** Die Ergebnisverwendung ist ein **Beschluss**, keine Rechnung — wer entscheidet und ob ausgeschüttet, in Rücklagen eingestellt oder vorgetragen wird, kann eine Bibliothek den Büchern nicht entnehmen; sie ist außerdem auf den Beschlusstag datiert, der regelmäßig im **Folgejahr** liegt. Deshalb bucht sie kein Jahresabschluss, sondern eine eigene Operation: der Aufrufer nennt die Entscheidung (`appropriations[]` mit `target` + Betrag), das **Pack** liefert die Konten (`resultAppropriation`-Modul: `allocationAccount` + `targets`). Welche Ziele es gibt, ist die Antwort des Packs — `de` bietet `carryForward` und `distribution`, `us` und `default` nur `carryForward`; ein nicht angebotenes Ziel ist `E_APPROPRIATION_UNSUPPORTED` und nennt die angebotenen. Verwendbar ist das **noch nicht verwendete** Ergebnis: kumuliertes Ergebnis aller Jahre ≤ `fiscalYear` minus Saldo der `result_allocation`-Konten über den ganzen Bestand — dieselbe Zahl, die die Bilanzposition mit `includesNetIncome` ausweist. Mehr ist `E_APPROPRIATION_EXCEEDS_RESULT`, weniger ist erlaubt (`remaining` sagt, was bleibt). Die Richtung folgt den Büchern: Gewinn → Verwendungskonto im Soll, Verlust umgekehrt; Beträge sind immer positiv. Die entstehende Buchung ist eine **normale** Buchung (korrigierbar, stornierbar, auditiert) — anders als Maschinenbuchungen wird sie **nicht** sofort festgeschrieben, denn sie ist die Eingabe eines Anwenders.
- **`unappropriatedResult` + `setEntityProfile` (2026-08-27):** Die Zahl, gegen die `appropriateResult` prüft, existierte nur im Fehlerfall — sie verließ die Bibliothek als `available`-Detail einer Absage. Die Projektion `unappropriatedResult` veröffentlicht sie: den Topf als Ganzes (`cumulativeResult`/`appropriated`/`unappropriated`) und je Geschäftsjahr dessen Herkunft samt `available` — **derselben Funktion**, die die Operation prüft, nicht einer zweiten Implementierung davon. `setEntityProfile` setzt dazu Rechtsform und Größenklasse gegen den Pack-Katalog (Modulsorte `legalForms`), und die Projektion meldet daraus `resolutionRequired` und `resolutionDueBy` je Jahr. `false` (diese Form beschließt nichts) und `null` (niemand hat gesagt, was diese Firma ist) sind verschiedene Antworten. Überwacht wird die Frist außerhalb — „die Daten müssen…" ist Paket, „der Nutzer muss bis X…" ist App.

### Ausgleich mit Differenz (v0.3 — schließt Review-Befund G2)

`settle`-Zuordnungen: `{ openItemId, money, difference?: { money, kind: "discount" | "bad_debt" | "minor" } }`. `money` = ausgeglichener OP-Betrag *einschließlich* Differenz; die Differenz selbst MUSS als Buchungszeile(n) in der ausgleichenden Buchung enthalten sein (Erlösschmälerung/Aufwand + USt-Korrektur per Steuerschlüssel, § 17 UStG) — sichtbar, belegt, GoBD-konform. Ungültige Differenz (`kind` unbekannt, Betrag ≤ 0 oder > Restbetrag) → `E_SETTLEMENT_DIFFERENCE_INVALID`.

**Zahlung und Ausgleich** sind zwei Aufrufe: `postVoucher` mit fertigen `lines` (inkl. Differenz- und Steuerkorrektur-Zeilen), dann `settle`. Eine Komposition `settleVoucher` stand hier bis 2026-12-24 als „Teil der Spec“; gebaut war sie nie, und sie kann nichts, was die beiden nicht können. Wer beides nur zusammen will, klammert es (`tenant.atomically`).

Mischbelege: `expandTax` akzeptiert den Steuercode **je Position** (`netLines[].taxCode`, globaler `taxCode` als Default); Rundung weiterhin pro Beleg *je Steuersatz*.

Schlüssel **ohne Bemessungsgrundlage** (`taxBase: none`): der Betrag der Position *ist* die Steuer. `account` darf fehlen (es steht im Schlüssel); ein anderes Konto ist `E_INPUT_INVALID`. **Kleinunternehmer:** keine Steuerzeilen auf eigene Umsätze; Steuer, die er selbst schuldet (Reverse Charge, `none` mit `direction: output`), wird gebucht, bei Reverse Charge mit Zusatzzeile je Position, weil sie nicht abziehbar ist. `none` mit `direction: input` ist für ihn `E_INPUT_INVALID`.

### v0.4-Ergänzungen (Buchhalter- + StB-Review)

- **`expandTax` wählt die Regelversion nach dem Leistungsdatum** (`serviceDate`, Fallback voucherDate) — § 27 UStG. `vatReturn` ordnet bei Soll-Versteuerung nach Leistungsdatum zu. Bei Ist-Versteuerung gilt die Zahlung nur für Schlüssel, deren `taxPoint` nichts anderes sagt (Vorsteuer und § 13b folgen im `de`-Pack dem Beleg).
- **Partner-Operationen:** `createPartner` / `updatePartner` / `deactivatePartner` / `reactivatePartner` / **`erasePartner`** (alle mit Audit); unbekannte `partnerId` am Beleg → `E_PARTNER_UNKNOWN`. `erasePartner` (F-CORE-040) entfernt Partner **und** die Audit-Sätze über ihn und meldet `erasedAuditRecords`; nennt ihn ein Beleg oder ein offener Posten → `E_PARTNER_IN_USE` mit `vouchers`/`openItems` in `details`. Projektionen: `openItems` filtert nach `partnerId`; **`ecSalesList`** (ZM-Grundlage: ig. Umsätze je USt-IdNr. und Zeitraum).
- **`createFiscalYear {year, start, end, periods?}`** (Buchhalter-M: fehlte als Operation); Überschneidung mit bestehendem Jahr → `E_FISCALYEAR_OVERLAP`.
- **`trialBalance`-Zeilen verbindlich:** `openingBalance` (kumulierter Saldo vor dem GJ; 0 bei Erfolgskonten), `debitTotal`/`creditTotal` (Verkehrszahlen des Zeitraums), `balance` — die SuSa-Spalten der Praxis.
- **`incomeStatement {fiscalYear, fromPeriod?, throughPeriod?}`** — Monats-/Quartalsauswertung (BWA-Grundlage, Buchhalter-G5); DATEV-BWA Form 01 ist ein Mapping-Regelmodul (Lieferaufgabe, kein Modellthema).
- **`unfinalizedEntries {olderThanDays}`** — Projektion für die Festschreibe-Frist (GoBD: spätestens mit VA); Erinnern ist App-Sache, die Abfrage liefern wir.
- **`systemDescription`** (in v0.4 als `systemDocumentation` angekündigt, so heißt sie nirgends) — generiert die technische Systembeschreibung (Baustein der Verfahrensdokumentation, GoBD Rz. 151 ff.): Formatversion, aktive Regelmodule + Versionen, Mandanten-Betriebsparameter, Unveränderbarkeits-/Exportmechanik (StB-3).
- **`runDepreciation`** unterstützt AfA-Methode `declining` inkl. automatischem Wechsel zu linear (StB-4); Sätze/Zeiträume aus dem Regelmodul.

## Tax

| Operation | Eingabe → Ergebnis | Fehler |
|---|---|---|
| `expandTax` | Belegdaten + taxCode + Datum + TaxProfile → vollständige Positionserweiterung | `E_TAXCODE_UNKNOWN`, `E_TAXCODE_NO_VALID_VERSION`, `E_INPUT_INVALID` |
| `setTaxProfile` | Versteuerungsart/KU-Status mit `validFrom` → TaxProfile | `E_PROFILE_RETROACTIVE_CONFLICT` |
| `adjustInputTax` | `originalInputTax` + `originalSharePercent` + `currentSharePercent` + `assetKind` + `reason` + `date` → gebuchte Vorsteuerkorrektur `{due, amount, correctionYears, sharePointsChanged, reportingKey, entryId}` (§ 15a UStG). **Expansion, keine Projektion:** sie liest kein Journal — jede Eingabe kommt von außen — und bucht die Korrektur, statt eine Zahl zurückzugeben | `E_PACK_INCOHERENT` (das Pack kennt diese `assetKind` nicht — nie ein Default, fünf Jahre statt zehn halbieren jede Korrektur), `E_ACCOUNT_UNKNOWN`, `E_INPUT_INVALID` |

**Die Grenze bei § 15a läuft mitten durch die Regel** (2026-08-29): Das *Verzeichnis* — welche
Güter im Berichtigungszeitraum stehen und bis wann — bleibt bei der App, und zwar aus einem Grund,
der die Prüfung übersteht: Auslöser ist eine **Nutzungsänderung**, und die wird nie gebucht. Die
*Arithmetik* ist umgekehrt nichts, was jede App nachbauen sollte — eine falsch gerechnete Zahl sieht
genauso amtlich aus wie eine richtige. Alle Zahlen (Zeitraum je `assetKind`, beide Bagatellgrenzen
nach § 44 UStDV, Konten, Kennzahl) sind Pack-Daten. Eine Schwellen-Antwort ist `due: false` **mit
genannter Schwelle**, kein Betrag `0.00`: „keine Korrektur geschuldet" und „wir haben keine
gerechnet" sind verschiedene Antworten.

## Assets

`acquireAsset` (optional `dimensions[]` — Kostenstelle o. Ä. am Anlagegut; **jede** maschinelle Buchung dazu erbt sie, sonst wäre bei Pflichtdimension auf dem AfA-Konto gar keine Abschreibung buchbar) · `disposeAsset` (bucht die bis zum Abgangsdatum fällige AfA nach, schreibt dann den **Restbuchwert** vom Anlagekonto ab und stellt die Differenz zum Erlös als Gewinn (`disposalProceedsAccount`) oder Verlust (`disposalLossAccount`) ein; ein Gut, dessen Pack den Pool beim Abgang nicht vermindert, wird **nicht** ausgebucht — dort läuft die Pool-Rate weiter) · `runDepreciation({fiscalYear} | {fiscalYear, period})` — Jahres- oder Monatslauf; Monatsraten per `allocate` über die Gesamtlaufzeit (determinismus.md §2), idempotent je Lauf-Ziel (Wiederholung: No-op mit `alreadyRun: true`) · `writeDownAsset` (außerplanmäßige Abwertung; ohne eigenes Pack-Konto fällt sie auf das AfA-Konto zurück — weniger aussagekräftig, nicht falsch) · `writeUpAsset` (Zuschreibung nach § 253 Abs. 5 HGB, **zwei** Deckel: nie mehr als je abgewertet wurde (`E_ASSET_WRITE_UP_EXCEEDS_WRITE_DOWN`) und nie über die **fortgeführten AHK** (`E_ASSET_WRITE_UP_EXCEEDS_CEILING`); dafür führt das Anlagegut einen **Schattenplan** — eine Abwertung senkt auch jede Restrate, der Buchwert steigt also über den unberührten Plan hinaus, und eine volle Rückgängigmachung führte Jahre später über die Anschaffungskosten. Das Ertragskonto ist **Pflicht**, anders als beim Abwerten: das einzige naheliegende Ausweichkonto wäre der Abgangsgewinn, und eine Zuschreibung ist keiner) · `reclassifyAsset` (Umgliederung auf ein anderes Anlagekonto zum Buchwert; kein Abgang, kein Zugang, der Plan läuft weiter; nur für aktivierte Güter und nicht vor der letzten Buchung zum Gut) · `bookSpecialDepreciation` (Sonderabschreibung neben dem Plan, § 7g Abs. 5 EStG; einmal bei `acquireAsset` gewählt, Satz und Fenster aus dem Pack — ohne Regel `E_PACK_INCOHERENT` statt erfundenem Satz) · `reportAssetUsage` (Leistungsabschreibung, § 7 Abs. 1 Satz 6 EStG: gemeldete Ausbringung seit der letzten Meldung; ein solches Gut hat **keinen** Plan, `runDepreciation` geht daran vorbei. Kumulativ gerechnet, damit die letzte Meldung exakt auf den AHK landet; über die Schätzung hinaus wird auf den Buchwert gedeckelt (`capped`), danach abgewiesen statt still `0.00` gebucht)

**Die Namen sind bindend, auch hier:** bis 2026-08-29 standen an dieser Stelle `writeDown` und
`writeUp`. So heißen die Operationen nirgends — der Dispatcher kennt sie als `writeDownAsset` /
`writeUpAsset`. Ein Spec-Name, den keine Implementierung trägt, ist schlimmer als ein fehlender.

## Bilanzierung: Vorräte, Rückstellungen, Rechnungsabgrenzung

Die drei Bewertungsgegenstände, die der HGB-Zensus (`docs/hgb-conformance.md`) am 2026-08-29 als
Löcher in § 266 gefunden hat. Alle drei sind **Expansionen** (Absicht → ausbalancierte Buchungen,
Sockel Kern + Stecker Pack) und tragen je ein **persistiertes Aggregat**, weil eine Engine, die eine
Bestandsänderung bucht und nicht sagen kann, wie sie auf die Zahl kam, genau das täte, was sie einer
App verbietet.

| Operation | Eingabe → Ergebnis | Wichtigste Fehler |
|---|---|---|
| `valuateInventory` | `fiscalYear` + `period` + `valuationDate` + `categories[]` (`account` mit `subtype: inventory`, `quantity`, `unitCost?`, `marketValue?` — Mengen und Werte als **Dezimal-Strings**, nicht als JSON-Zahlen) + optional `runId`/`producedQuantity` → `{valuationId, version, closingTotal, change, posted, entryId}`. Ohne `unitCost` kommt der Wert aus einem **freigegebenen** Costing-Lauf (Herstellungskosten ÷ `producedQuantity`). Mit `marketValue` gilt der niedrigere Wert, und die Zeile sagt welcher (`unitValue`, `writtenDownToMarket`). Gebucht wird die **Differenz** zum Buchwert, eine Buchung je Bewertung, sofort festgeschrieben; Wiederholung = neue `version`, kein Idempotenz-Schlüssel | `E_INVENTORY_ACCOUNT_INVALID` (Konto ist kein Vorratskonto — die Buchung ginge auf, der Betrag stünde in der falschen Bilanzposition), `E_COSTING_RUN_NOT_RELEASED` (eigener Code neben `E_COSTING_RUN_UNKNOWN`, weil die beiden **entgegengesetzte** Korrekturen verlangen), `E_COSTING_RUN_UNKNOWN`, `E_ACCOUNT_UNKNOWN`, `E_PACK_INCOHERENT`, `E_INPUT_INVALID` |
| `valuateReceivables` | `valuationDate` + `generalRate` + optional `items[]` (`openItemId`, `rate`, `reason`) → `{valuationId, valuationDate, version, items, generalRate, generalBase, specific, general, allowanceTotal, change, entryId}`. Sätze sind Prozent als Dezimal-String und gelten für den **Nettobetrag**; die Steuer kommt aus der Ursprungsbuchung. Einzeln beurteilte Forderungen fallen aus dem allgemeinen Satz heraus, auch mit `rate: "0"`. Gebucht wird die **Differenz** zum Stand der beiden Wertberichtigungskonten, die Forderungen selbst bleiben offen. Ein Sockel ohne Stecker bucht nichts | `E_OPENITEM_UNKNOWN`, `E_INPUT_INVALID` (Satz über 100, Forderung an dem Tag nicht offen, ohne Grund), `E_PACK_INCOHERENT` |
| `recognizeProvision` | `account` (`subtype: provision`) + `reason` + `amount` (**undiskontierter** Erfüllungsbetrag) + `recognizedOn` + `dueDate?` + `discountRate?` → `{provisionId, settlementAmount, carryingAmount, discounted, discountRate, entryId}` | `E_PROVISION_ACCOUNT_INVALID`, `E_PROVISION_DISCOUNT_RATE_REQUIRED`, `E_PACK_INCOHERENT` |
| `useProvision` | `provisionId` + `amount` + `date` + `settlementAccount` → Verbrauch (die Rückstellung wird in Anspruch genommen). **Eine höhere Rechnung als geschätzt wird nicht abgewiesen**, sondern als Aufwand des laufenden Jahres gebucht — das ist der Normalfall, kein Fehler | `E_PROVISION_UNKNOWN` |
| `releaseProvision` | `provisionId` + `amount` + `date` → Auflösung als **Ertrag** | `E_PROVISION_EXCEEDS_CARRYING` (mehr auflösen als getragen wird, wäre erfundener Ertrag), `E_PROVISION_UNKNOWN` |
| `remeasureProvision` | `provisionId` + `amount` + `date` + `discountRate?` → neu bewertet | `E_PROVISION_UNKNOWN`, `E_PROVISION_DISCOUNT_RATE_REQUIRED` |
| `recognizeDeferral` | `kind` (`prepaidExpense` \| `deferredIncome`) + `reason` + `counterAccount` + `amount` + `recognizedOn` + `firstFiscalYear` + `firstPeriod` + `periods` → `{deferralId, kind, amount, periods, entryId}`. Das RAP-Konto nennt das **Pack**, das Gegenkonto der Aufrufer (welcher Aufwand/Ertrag gemeint ist, ist eine Tatsache über den Vorgang, keine über die Jurisdiktion) | `E_INPUT_INVALID` (eine dritte `kind` wäre eine dritte Buchungsrichtung, keine Variante), `E_ACCOUNT_UNKNOWN`, `E_PACK_INCOHERENT` |
| `runDeferralRelease` | `fiscalYear` + `period` → `{entriesCreated, totalReleased}` bzw. `{alreadyRun: true}`. **Bewusst die Form des AfA-Laufs**, bis zur Antwort: eine Periode je Lauf, idempotent, und ein Lauf ist kein Nachholen (Periode 4 löst 2 und 3 nicht mit auf). Idempotent, weil jede Abgrenzung mitschreibt, **welche Perioden sie freigegeben hat** — nicht, weil ein Saldo geprüft wird, was nach einem Neustart doppelt buchte | `E_PERIOD_UNKNOWN`, `E_INPUT_INVALID` |

**Vier Rückstellungs-Operationen statt einer `adjustProvision`**, weil § 249 Abs. 2 Satz 2
*Verbrauch* und *Auflösung* unterscheidet und die Konten es auch tun: eine Auflösung ist Ertrag, den
das Unternehmen nie zahlen musste. **Die Abzinsungs-Naht ist geteilt** (§ 253 Abs. 2): die **Regel**
(ab welcher Restlaufzeit, mit Fundstelle) ist Pack-Datum, der **Satz** ist Eingabe je Vorgang — er
wird monatlich neu veröffentlicht, ein Zahlenwert in einer Pack-Datei wäre veraltet, bevor ihn jemand
aktualisiert, und ein veralteter Rechtssatz, der amtlich aussieht, ist schlimmer als ein fehlender.


## Regelmodul-Verwaltung

`importMapping` — validiert beim Import: Überlappung (ein Konto in zwei Positionen) → `E_MAPPING_OVERLAP`; Lücken (Konto ohne Position) → kein Fehler, Rückgabe `gapWarnings[]` mit Auffangposition.

`resolvePack` — löst ein Manifest (kuratierte Modulliste) gegen den Modulbestand zu
einem `ResolvedPack` auf und prüft referentielle Integrität; **scheitert laut**
(`E_PACK_UNRESOLVED_REF`/`E_PACK_INCOHERENT`/`E_POLICY_INVALID`). Vollständige Semantik
im eigenen Abschnitt **Pack-Resolver** unten.

## Pack-Resolver

Ein **Pack** ist kein Monolith, sondern eine **aufgelöste Komposition von Modulen**
(`jurisdiction-profil.md` § Komponierbare Packs; Daten- und Schema-Form in
`datenformat.md` § Modul-/Manifest-Format). Diese API spezifiziert die *Auflösung*:
ein **Manifest** (kuratierte Modulliste + Overrides + `packPolicy`-Kopie) wird gegen
einen Modulbestand zu einem `ResolvedPack` aufgelöst — genau die Struktur, die der
Mandanten-Aufbau (`createTenant`) sonst als hand-gereichtes Regelmodul-Bündel bekommt.

Der Resolver fügt **keine Engine-Fähigkeit** hinzu — er ist eine Auflösungsschicht
*vor* dem, was die Engine schon kennt (Kontenrahmen, `taxCodes`, Mappings,
`assetAccounts`, `packPolicy`). Er erfindet nichts; er wählt, prüft und faltet
vorhandene Daten zu genau der bestehenden Mandanten-Eingabe.

| Operation | Eingabe → Ergebnis | Wichtigste Fehler |
|---|---|---|
| `resolvePack` | Manifest (`id`+`version`) + Modulbestand → `ResolvedPack` | `E_PACK_UNRESOLVED_REF`, `E_PACK_INCOHERENT`, `E_POLICY_INVALID` |

`resolvePack` ist **rein und seiteneffektfrei** und **deterministisch**: gleiches
Manifest + gleicher Modulbestand → byte-identischer `ResolvedPack` (eiserne Invariante
Determinismus, NF-2.3). `createTenant` referenziert ein Manifest per `id`+`version`,
löst es **einmal beim Aufbau** auf und pinnt das Ergebnis — Modul-/Pack-Updates wirken
nicht rückwirkend, das Upgrade ist explizit (dieselbe Pinning-Semantik wie bisher beim
Profil, `datenformat.md`).

**fail-loud.** Der Resolver gibt **entweder** einen vollständig integren `ResolvedPack`
zurück **oder** genau **einen** `E_PACK_*`/`E_POLICY_*`-Fehler — **kein** partieller
Pack, **keine** Warnung als Schummel-Erfolg (`jurisdiction-profil.md` § Resolver:
„scheitert laut statt still falsch zu rechnen"). Einzige Ausnahme sind die bestehenden
Mapping-`gapWarnings` (Regelmodul-Verwaltung oben) — eine Mapping-Lücke ist eine
Auffangposition, kein Bruch. Wie überall gilt die Fehlerkatalog-Konvention: in Fixtures
wird nur der `code` geprüft, der Wortlaut ist frei; `details` (beteiligte `{kind, id}`,
Konto-`number`, `code`) sind diagnostisch, nicht vertraglich.

### Auflösungsreihenfolge (deterministisch)

Der Resolver arbeitet in fester Reihenfolge — die Reihenfolge ist normativ, weil sie
festlegt, **welcher** Fehler bei mehreren Verstößen gewinnt:

1. **Effektive Modulliste bilden** — `modules` nehmen, `overrides` anwenden (`remove`
   vor `replace`, in Array-Reihenfolge). Jeder Override MUSS greifen.
2. **Modul-Referenzen auflösen** — jede `{kind, id, version?}` gegen den Modulbestand.
   Fehlt `version`, gilt die höchste verfügbare Version je `(kind, id)` nach
   **segmentweisem Vergleich**: an `.` getrennt, numerisch wo beide Segmente Zahlen sind,
   sonst Codepoint; ein fehlendes Segment ist kleiner als ein vorhandenes (`2026.1` vor
   `2026.1.1`). Explizit und reproduzierbar, kein semver-„neuer als"-Raten. Modul/Version
   nicht gefunden → `E_PACK_UNRESOLVED_REF`.
   *Bis 2026-08-28 wurde die ganze Zeichenkette per Codepoint verglichen — damit sortierte
   `2026.10` **unter** `2026.9`, und die zehnte Veröffentlichung eines Packs hätte
   veröffentlicht ausgesehen, während jeder Mandant ohne Pin die neunte weiter auflöst
   (F-CORE-048).*
3. **Abhängigkeits-DAG bilden** aus `dependsOn`, topologisch sortiert über `(kind, id)`
   mit stabiler Tie-Break-Ordnung (Codepoint). Eine `dependsOn`-Referenz, die in der
   effektiven Liste fehlt → `E_PACK_UNRESOLVED_REF`. **Zyklus** → `E_PACK_INCOHERENT`.
4. **In topologischer Reihenfolge falten** — Beiträge je `contributes`-Sorte in die
   `ResolvedPack`-Felder einspeisen (`accounts` zuerst, weil `tax`/`mapping`/
   `assetAccounts` sie referenzieren). Kollidierende Beiträge → `E_PACK_INCOHERENT`
   (siehe „Override- und Kollisions-Semantik").
5. **Referentielle Integrität prüfen** (I1–I8 unten) auf dem gefalteten Stand.
6. **`packPolicy` abgleichen** — die denormalisierte Manifest-Kopie MUSS mit dem
   aufgelösten `policy`-Modul übereinstimmen, sonst `E_POLICY_INVALID`. Policy-Werte
   gegen ihren Wertebereich prüfen (Enums; `currencyScale` 0–4; für ISO-Währungen
   Übereinstimmung mit dem ISO-Exponenten) — sonst `E_POLICY_INVALID`.

**Vorrangregel (eindeutige Fehlerklasse je Manifest):** Referenz-Existenz (Schritte
2/3) **vor** Kohärenz/Integrität (4/5) **vor** Policy (6). Träfen mehrere Codes zugleich
zu, gewinnt der **früheste** Schritt — `E_PACK_UNRESOLVED_REF` hat Vorrang vor
`E_PACK_INCOHERENT`, dieses vor `E_POLICY_INVALID`. So liefert jedes Manifest genau
einen, reproduzierbaren Fehlercode (Parität mit der Buchungs-Prüfreihenfolge unten).

### Referentielle-Integritäts-Prüfungen

Auf dem gefalteten Stand (Schritt 5), jede als eigene Prüfung mit eigenem Code:

| # | Prüfung | Verletzung → Code |
|---|---|---|
| I1 | Jeder `taxCode.versions[].taxAccount` (und bei `mechanism: reverse_charge` auch `inputTaxAccount`) existiert im gefalteten Kontenrahmen. | `E_PACK_UNRESOLVED_REF` |
| I2 | Jeder `mapping.positions[].accounts`-Selektor (Einzelkonto/Bereich) trifft ≥ 1 existierendes Konto. I2 feuert **nur**, wenn ein Selektor **vollständig** ins Leere zeigt (0 Treffer); Teiltreffer / unabgedeckte Konten bleiben `gapWarnings` (bestehende Regel, unberührt). | `E_PACK_UNRESOLVED_REF` |
| I3 | Jedes der **fünf** `assetAccounts.*Account` (`acquisitionCounterAccount`, `depreciationExpenseAccount`, `gwgExpenseAccount`, `disposalProceedsAccount`, `disposalLossAccount`) + alle `perClass`-Overrides existiert im Kontenrahmen. | `E_PACK_UNRESOLVED_REF` |
| I4 | Jeder `taxCode`, den ein **Profil/Manifest** referenziert (`packManifest.taxCodes` → synthetisiertes Profil, reale `profile.taxCodes`-Form), wird von einem aufgelösten `tax`-Modul **bereitgestellt**. Mapping-frei: kein `vat-report`-Mapping, keine `reportingKey`→`taxCode`-Relation — die Kennzahl lebt an der `taxCodeVersion`. | `E_PACK_UNRESOLVED_REF` |
| ~~I5~~ | **Zurückgestellt** (kommunal, nicht v1): `dimensionRules[].accounts` existieren im Kontenrahmen. Setzt die nicht-normierte `dimensionRules`-Feldform voraus — in Gate 0 nicht aktiv. | — |
| I6 | Konto-`number` ist **eindeutig** über alle `accounts`-Module hinweg. | `E_PACK_INCOHERENT` |
| I7 | `taxCode.code` eindeutig, `mapping.id` eindeutig, **höchstens ein** Modul je Sorte, die sich nicht addiert (alle außer `accounts`, `tax`, `mapping`, `constraint`; bis 0.19 nur für `policy` geprüft, IMPL-085). | `E_PACK_INCOHERENT` |
| I8 | Mapping-intern: ein Konto fällt in **genau eine** Position. | `E_MAPPING_OVERLAP` (bestehend) |

**Die Trennlinie der zwei Resolver-Codes** (der Knackpunkt der Komposition):

- **`E_PACK_UNRESOLVED_REF`** = eine Referenz **zeigt ins Nichts**: Modul/Version nicht
  gefunden (Schritt 2/3), Konto / Selektor-Ziel / referenzierter `taxCode` existiert nicht (I1–I4).
  *„Ich suche X und finde X nicht."*
- **`E_PACK_INCOHERENT`** = die Referenzen existieren, aber das Bündel ist **in sich
  widersprüchlich**: Abhängigkeits-Zyklus (Schritt 3), Identitäts-Kollision (I6/I7),
  kollidierender oder ins Leere greifender Override, unbekanntes `kind`.
  *„Alles da, aber es passt nicht zusammen."*

`E_POLICY_INVALID` (Policy-Wert oder -Kopie falsch) und `E_MAPPING_OVERLAP`
(mapping-intern) sind **eigene, bestehende** Codes — der Resolver erfindet sie nicht
neu, er löst sie an der Kompositions-Naht aus.

### Override- und Kollisions-Semantik

Ein Manifest darf Module **weglassen** oder **ersetzen** (`overrides`, Nutzungsweg 2 in
`jurisdiction-profil.md`) — bewusst nur ganze Module (`remove`/`replace`), **kein**
feldgranularer Patch (das unterliefe Modul-Versionierung und Determinismus). Einzelne
eigene Konten/Schlüssel legt die App **über** den aufgelösten Pack (F-CORE-007), nicht
im Manifest.

- **Kein stilles Überschreiben.** Zwei Module, die dieselbe Identität beitragen (gleiche
  Konto-`number`, gleicher `taxCode.code`, zwei `policy`- oder `depreciation`-Module), sind **kein** „letzter
  gewinnt", sondern `E_PACK_INCOHERENT` (I6/I7). Die Absicht zu ersetzen wird **explizit**
  über `overrides` ausgedrückt, nie implizit über die Listenreihenfolge — das macht
  Komposition reviewbar und deterministisch.
- **Overrides greifen vor der Faltung** (Schritt 1). Nach Override-Anwendung ist die
  effektive Liste kollisionsfrei *gemeint*; bleibt eine Kollision, ist sie ein echter
  Fehler (`E_PACK_INCOHERENT`), kein „vergessenes Override". Ein `replace` auf ein nicht
  gelistetes Modul oder ein Doppel-Override auf dieselbe `ref` → `E_PACK_INCOHERENT`.

## Costing

`setAllocationScheme` · `setReconciliationRules` · `runCosting(period)` → Version (draft) · `releaseCosting(runId)` ·
Projektionen: `costingRuns` (welche Läufe es gibt — der Weg zu einer `runId`), `costAllocationSheet`
(BAB), `overheadRates` (Zuschlagssätze), `productionCost` (Herstellungskosten § 255 Abs. 2 HGB).

`setReconciliationRules` (Abgrenzungsrechnung, F-KLR-002/F-KLR-005): `rules` ersetzt den ganzen Satz.
Ohne Regel ist Aufwand gleich Kosten (übernehmen). `exclude` nimmt neutrale Konten heraus, `replace` zählt
einen anderen Betrag als den gebuchten (Anderskosten), `add` zählt einen, den die Bücher nicht haben
(Zusatzkosten). Beträge gelten je Periode und Kostenstelle und kommen vom Aufrufer; der Kern rechnet keine
kalkulatorischen Zinsen aus. `validFrom`/`validTo` einschließlich, maßgeblich ist der erste Tag der Periode.
Die Regeln wirken beim `runCosting` und frieren mit dem Lauf ein; ins Journal kommt nichts, und die
Herstellungskosten werden aus den gebuchten Beträgen gerechnet, nötigenfalls mit einer eigenen Umlage.
→ `E_RECONCILIATION_RULE_INVALID`, `E_ACCOUNT_UNKNOWN`. `reconciliationBridge(runId)` ist die
Abstimmbrücke: Ergebnis der Bücher, je Regel ein Posten mit `effect`, Betriebsergebnis; beide Enden kommen
unabhängig voneinander aus den Buchungen.

> `costObjectReport` stand hier bis 2026-12-24 als Zielzustand und ist gestrichen: eine
> Kostenträgerrechnung braucht Mengen und Produkte, und die hat die einbettende App
> (`docs/proposals/library-boundary.md`). Die Zuschlagssätze dafür liefert `overheadRates`.

## Anwendungsschicht-Komposition (Teil der Spec!)

Der Standard-Buchungsfluss SF-02/03 („ein Aufruf") ist eine spezifizierte Komposition: `postVoucher(belegdaten, taxCode, …)` = `expandTax` → ggf. Pre-Posting-Hooks (später Budgeting) → `post` → ggf. OpenItem-Anlage. Jedes Package liefert diese Komposition mit — sie ist der Haupteinstiegspunkt für Apps und die CLI.

## Constraints / Invarianten (Politiksorte „Constraint", gesammelt)

Die Prädikate, die beim Schreiben gelten MÜSSEN — eine benannte Sammlung der Politiksorte *Constraint* (NF-5.3), damit sie nicht nur in Prüfreihenfolge und Fehlerkatalog verstreut sind:

- **Σ Soll = Σ Haben** (`E_ENTRY_UNBALANCED`) · **Belegpflicht** `voucherId` (`E_ENTRY_NO_VOUCHER`/`E_VOUCHER_UNKNOWN`) · **≥ 2 Positionen, Betrag > 0** (`E_ENTRY_TOO_FEW_LINES`/`E_ENTRY_INVALID_AMOUNT`)
- **Periode offen** (`E_PERIOD_CLOSED`/`E_PERIOD_UNKNOWN`); **Festschreibung unveränderbar** (`E_ENTRY_FINALIZED`); **Jahresabschluss-Guard** (`E_FISCALYEAR_UNFINALIZED_ENTRIES`)
- **Dimensions-Validierung** (Mechanik Kern + Pack-`dimensionRules`, `E_DIMENSION_INVALID`) · **Belegpflichtfelder** je Pack (z. B. USt-IdNr. bei igL)
- **Journalnummer-Lückenlosigkeit** je Geschäftsjahr (NF-6) · **EÜR nur bei Kalenderjahr** (`E_CASHBASIS_DEVIATING_FISCAL_YEAR`)

Constraints werden beim *Schreiben* erzwungen (NF-2.2), nicht beim Lesen geprüft. Zustandsverwaltende Operationen (`closePeriod`/`reopenPeriod`/`closeFiscalYear`) ändern, *ob* ein Constraint („Periode offen") gilt. Voller Politiksorten-Zensus: `40-domaenenmodell/jurisdiction-profil.md`.

## Prüfreihenfolge (deterministische Fehlercodes)

Verletzt eine Eingabe mehrere Invarianten, gewinnt der **erste** Fehler dieser Reihenfolge — alle Implementierungen MÜSSEN identisch melden:

1. **Struktur:** Positionszahl (`E_ENTRY_TOO_FEW_LINES`), Betragsformat/-vorzeichen (`E_ENTRY_INVALID_AMOUNT`)
2. **Referenzen:** Beleg (`E_ENTRY_NO_VOUCHER`), Konto unbekannt (`E_ACCOUNT_UNKNOWN`), Konto gesperrt (`E_ACCOUNT_LOCKED`), Dimension (`E_DIMENSION_INVALID`)
3. **Bilanzgleichung:** `E_ENTRY_UNBALANCED`
4. **Zeitlicher Kontext:** Periode unbekannt (`E_PERIOD_UNKNOWN`), geschlossen (`E_PERIOD_CLOSED`)

Es wird nur der erste Fehler gemeldet (kein Fehler-Sammeln im Kern — Mehrfachvalidierung für UI-Zwecke ist App-Sache).

Ergänzte Operation: `closeFiscalYear` (alle Perioden geschlossen → Jahr abgeschlossen; sonst `E_PERIOD_OUT_OF_ORDER`).

Dieselbe „erster Fehler gewinnt"-Disziplin gilt **innerhalb der Pack-Auflösung**, auf
einer eigenen Achse (siehe Abschnitt **Pack-Resolver**): Referenz-Existenz
(`E_PACK_UNRESOLVED_REF`) vor Kohärenz (`E_PACK_INCOHERENT`) vor Policy
(`E_POLICY_INVALID`). Diese Reihenfolge betrifft die **Komposition** eines Packs
(Manifest+Module), nicht die Buchungsvalidierung (1.–4. oben) — die beiden Achsen sind
unabhängig: Pack-Auflösung geschieht beim Mandanten-Aufbau, Buchungsvalidierung beim
`post`.

## Fehlerkatalog

Vollständige Liste mit Bedeutung, auslösender Invariante und Fixture-Referenz: `fehlerkatalog.md` (alle Codes abgedeckt). Neu mit der Pack-Komposition: `E_PACK_UNRESOLVED_REF`, `E_PACK_INCOHERENT`, `E_POLICY_INVALID` (Resolver, siehe **Pack-Resolver**) sowie `E_AMOUNT_SCALE_MISMATCH` (Betrag im **Bestand** ≠ deklarierte `currencyScale` — Reader/Writer-Prüfung in der Persistenz, kein Resolver-Fehler und **nicht** die Eingabeprüfung: einen vom Aufrufer angebotenen Betrag beurteilt `E_ENTRY_INVALID_AMOUNT`). Weitere Festlegungen: Storno eines Stornos ist zulässig (normale Buchung mit `reverses` auf die Stornobuchung); Überzahlung ist App-Muster (Verrechnungskonto/neuer OP) — der Kern weist nur Über-Zuordnung ab (`E_SETTLEMENT_EXCEEDS_ITEM`).

## Offene Punkte

- Paginierung/Streaming-Konvention für große Projektionsergebnisse.
- Berechtigungsmodell: bewusst NICHT in der API (App-Sache) — nur Audit-Identität (`actor`) wird bei Schreiboperationen durchgereicht.
- Idempotenz-Schlüssel für `post` (Netzwerk-Wiederholungen in verteilten Apps)?
