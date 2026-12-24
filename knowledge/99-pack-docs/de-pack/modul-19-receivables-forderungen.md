# Modul 19 — Wertberichtigung auf Forderungen DE (§ 253 Abs. 4 HGB) (`receivables`)

```
kind: receivables · id: de-forderungen · version: 2026.1 · formatVersion: 0.11
contributes: ["receivables"] · dependsOn: [{ kind: accounts, id: de-konten }]
data = { specificAllowanceAccount, generalAllowanceAccount, expenseAccount, incomeAccount }
```

## Zweck

Auf welche Konten `valuateReceivables` (F-CORE-059) bucht. Forderungen sind Umlaufvermögen und stehen mit dem
Wert in der Bilanz, der ihnen am Stichtag beizulegen ist (§ 253 Abs. 4 Satz 2 HGB).

| Feld | Konto | |
|---|---|---|
| `specificAllowanceAccount` | 1480 | Einzelwertberichtigungen |
| `generalAllowanceAccount` | 1490 | Pauschalwertberichtigung |
| `expenseAccount` | 6710 | Einstellungen |
| `incomeAccount` | 4920 | Herabsetzungen |

Beide Wertberichtigungen liegen in der Bilanzposition A.II und mindern sie. Auf der Passivseite stehen sie
nicht: § 266 HGB kennt dort keinen Posten für sie.

## Was der Kern rechnet

- **Vom Nettobetrag.** Die Umsatzsteuer ist erst zu berichtigen, wenn die Forderung uneinbringlich ist (§ 17
  Abs. 2 Nr. 1 UStG), bei einer nur zweifelhaften ist sie noch nicht verloren.
- **Einzeln oder pauschal, nie beides.** Eine einzeln beurteilte Forderung fällt aus der Pauschale heraus,
  auch wenn sie mit 0 % beurteilt wurde.
- **Gebucht wird die Differenz** zum Stand der beiden Konten.

## Was der Aufrufer entscheidet

Die Sätze. Welcher Teil einer Forderung ausfällt, ist eine Einschätzung, und ein Pauschalsatz muss zu den
Ausfällen des Betriebs passen. Das Pack nennt deshalb keinen, auch keinen Vorgabewert.

**Steuerlich gilt weniger.** In der Steuerbilanz ist nur eine voraussichtlich **dauernde** Wertminderung
abziehbar (§ 6 Abs. 1 Nr. 2 Satz 2 EStG). summae führt eine Bilanz; weicht die steuerliche ab, gehört der
Unterschied in die Überleitung (§ 60 Abs. 2 EStDV).

In der Einnahmen-Überschuss-Rechnung gibt es keine Wertberichtigung: was nicht zufließt, war nie Einnahme.
