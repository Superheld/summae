# Modul 2 — USt Deutschland 2026 (`tax`)

```
kind: tax · id: de-ust · version: 2026.5 · formatVersion: 0.6
contributes: ["taxCodes"] · dependsOn: [{kind: accounts, id: de-konten}]
data.taxCodes[]  (TaxCode = {code, versions[], datevBu?}; tax-modell.md §1)
```

## Zweck

Die deutschen Steuerschlüssel als versionierte Regeldaten. Jeder Code bündelt Satz +
Konten + VA-Kennzahl(en) + Mechanismus. Konten werden **per `number`** im DE-Konten-Modul
(Modul 1) referenziert. `mechanism` stammt aus dem geschlossenen Repertoire des Cores.

## TaxCode-Version — Felder (aus datenformat.md)

`validFrom`, `validTo` (nullbar), `rate`, `taxAccount`, `reportingKey` (nullbar),
`mechanism` (Default `standard`), `inputTaxAccount`, `inputReportingKey`,
`baseReportingKey` (alle nullbar). Optional `datevBu` (DATEV-BU-Alias) am Code.

## Die Codes (Kennzahlen gegen Fixtures verifiziert)

| Code | Satz | mechanism | taxAccount | Kz (reportingKey) | input-Konto / Kz | base-Kz | Fixture |
|---|---|---|---|---|---|---|---|
| **USt19** | 19,00 | standard | 3100 | **81** | — | — | `tax/vat-return`, `mixed-tax-rates` |
| **USt7** | 7,00 | standard | 3110 | **86** | — | — | `tax/mixed-tax-rates` |
| **VSt19** | 19,00 | standard | 1500 | **66** | — | — | `tax/vat-return` |
| **VSt7** | 7,00 | standard | 1510 | **66** | — | — | Profil `de-freiberufler-euer` ⚠ |
| **RC13b** | 19,00 | reverse_charge | 3100 | **47** | 1500 / **67** | **46** | `tax/reverse-charge` |
| **igL** | 0,00 | intra_community_supply | — (null) | **41** | — | — | `core/partner-and-ec-sales` |
| **USt19WA** | 19,00 | standard | 3100 | **81** | — | — | `tax/non-cash-benefit` |
| **RC13b2** | 19,00 | reverse_charge | 3100 | **85** | 1500 / **67** | **84** | `de-ust-ohne-bemessungsgrundlage` |
| **EUSt** | — (`taxBase: none`) | standard | 1500 | **62** | — | — | `de-ust-ohne-bemessungsgrundlage` |
| **USt14c** | — (`taxBase: none`) | standard | 3100 | **69** | — | — | `de-ust-ohne-bemessungsgrundlage` |
| **igS** | 0,00 | intra_community_service | — | **21** | — | — | `de-umsaetze-ohne-inlandssteuer` |
| **igD** | 0,00 | intra_community_triangular | — | **42** | — | — | `de-umsaetze-ohne-inlandssteuer` |
| **USt13b** | 0,00 | exempt | — | **60** | — | — | `de-umsaetze-ohne-inlandssteuer` |
| **STFREI** | 0,00 | exempt | — | **48** | — | — | `de-umsaetze-ohne-inlandssteuer` |
| **NSTB** | 0,00 | exempt | — | **45** | — | — | `de-umsaetze-ohne-inlandssteuer` |
| **OSSW**, **OSSD** | vom Aufrufer | destination | 3150 | **45** | — | — | `de-one-stop-shop` |

- Alle Kennzahlen entsprechen exakt den Fixtures (geprüft: 81, 86, 66, 47/67/46, 41).
- **Vorsteuer-Kennzahl 66** bündelt abziehbare Vorsteuer satzunabhängig → VSt19 **und**
  VSt7 melden auf 66. ⚠ VSt7 ist in keiner Fixture belegt, nur im Profil gelistet — beim
  Build mit Fachstand bestätigen.
- `igL`: steuerfrei, **kein** `taxAccount` (null); nur Bemessungsgrundlage auf Kz 41. Erlös
  bucht auf Konto **4030** (Modul 1).
- **Kennzahlen gegen den amtlichen Vordruck USt 1 A 2026 geprüft** (BMF-Schreiben vom 29.12.2025):
  46/47 = sonstige Leistungen eines **EU**-Unternehmers (§ 13b Abs. 1), 84/85 = alle anderen Fälle des
  § 13b Abs. 2, also auch Dienstleister im Drittland. Beide Schlüssel buchen gleich und melden getrennt.
- `EUSt` und `USt14c` haben **keine Bemessungsgrundlage**: der übergebene Betrag *ist* die Steuer
  (Zollbescheid; zu viel oder zu Unrecht ausgewiesene Steuer, § 14c UStG). Das Konto der Position darf
  fehlen, es steht im Schlüssel. Gegenkonto bei `USt14c` ist der Aufwand, nicht die Forderung.
- **Zeitpunkt (`taxPoint`):** Die Ist-Versteuerung (§ 20 UStG) betrifft nur die Steuer auf eigene Umsätze.
  Vorsteuer (`VSt19`, `VSt7`, `EUSt`), § 13b, ig. Erwerb, § 14c und ig. Lieferungen (§ 18b Satz 2 UStG)
  folgen dem Beleg (`voucher`). Für
  Rechnungen, die **nach dem 31.12.2027 ausgestellt** werden, hängt der Abzug bei `VSt19`/`VSt7` an der
  Zahlung, wenn der Lieferant nach vereinnahmten Entgelten versteuert (`supplier`; § 15 Abs. 1 Satz 1
  Nr. 1 Satz 2, § 27 Abs. 41 UStG i. d. F. Art. 27 JStG 2024, BGBl. 2024 I Nr. 387). Solche Rechnungen
  tragen den Hinweis „Versteuerung nach vereinnahmten Entgelten“ (§ 14 Abs. 4 Satz 1 Nr. 6a UStG); wer ihn
  liest, setzt `supplierTaxationMethod: cash` am Beleg. Fixture `de-vorsteuer-zeitpunkt`.
- **Kleinunternehmer** schulden Steuer nach § 13b Abs. 5 und § 14c UStG trotz § 19 (Anleitung zum
  Vordruck). Die Expansion bucht sie; die nicht abziehbare Vorsteuer wird Teil der Kosten.
- **Umsätze ohne deutsche Steuer** (seit 2026.5): Die Voranmeldung fragt auch nach ihnen. `igS` (§ 3a Abs. 2,
  § 18b Satz 1 Nr. 2 UStG) und `igD` (§ 25b) stehen zusätzlich in der Zusammenfassenden Meldung und folgen der
  Leistung, nicht der Zahlung (§ 18b Satz 3).
- **One-Stop-Shop** (§ 18j): `OSSW` für Waren, `OSSD` für Dienstleistungen. Die Umsätze gehören in **Kz 45**, dort
  nennt die Anleitung zur Voranmeldung 2026 die innergemeinschaftlichen Fernverkäufe ausdrücklich; die Steuer
  des Bestimmungslands steht nicht in der Voranmeldung. Land und Satz kommen mit der Buchung: Eine Tabelle für
  26 Länder müsste bei jeder Änderung am selben Tag nachgezogen werden, und ein veralteter Satz fiele niemandem auf.
- `RC13b`: erzeugt **zwei** Steuerpositionen aus einem Sachverhalt — USt (3100, Kz 47,
  credit) **und** Vorsteuer (1500, Kz 67, debit), `baseReportingKey` 46; Zahlbetrag = Netto.

## Offene Entscheidung — RC13b- und WA-Steuerkonten

Die Tabelle kollabiert §13b und Wertabgabe auf die **Standard-USt/VSt-Konten** (3100/1500)
und trennt sie nur über die Kennzahlen (47/67 bzw. 81). Die Fixtures nutzen demgegenüber
**eigene SKR-Konten** (§13b: 1787/1577; WA: 1779).

→ **Sign-off nötig:** eigene DE-Konten anlegen (z. B. 3120 USt §13b, 1520 VSt §13b, 3130 USt
Wertabgabe) **oder** bei der Kennzahl-Trennung auf 3100/1500 bleiben. Funktional ist die
Kennzahl-Trennung VA-korrekt; eigene Konten sind nur buchhalterische Sichtbarkeit. Details:
`offene-entscheidungen.md`.

## Versionierung / Rechtsstand

- `validFrom` der aktuellen Sätze: `2024-01-01`, `validTo: null` (Rechtsstand 06/2026).
- Satzwechsel = neue `version` im `versions[]`-Array (nie still überschreiben). Die
  anzuwendende Version folgt dem **Leistungsdatum** (`serviceDate`, Fallback `voucherDate`)
  — § 27 Abs. 1 UStG (datenformat.md v0.4).
- **Kleinunternehmer (§19):** kein eigener Code — bucht **ohne** USt; der Wechsel ist eine
  Profil-/Defaults-Sache (`smallBusiness`), nicht ein Steuerschlüssel. Beleg:
  `tax/small-business-switch`.
