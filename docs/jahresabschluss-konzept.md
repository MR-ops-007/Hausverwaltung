# Jahresabschluss der Mieteingänge – Konzept

Stand: 2026-12-03 · Status: **Konzept, noch kein Code** · Bezug: `docs/ux-konzept.md`,
`docs/p6-6-mieterhoehungs-erinnerungen.md` (Vorbild für zentral gespeicherte Entscheidungen),
`docs/access-control.md`

## 1. Ziel in einem Satz

Nach dem Jahreswechsel zeigt die App für jeden Vertrag, dessen Mietzahlungen im abgelaufenen Jahr
nicht genau aufgegangen sind (**Guthaben** oder **Rückstand**), einen Hinweis. Die Person, die den
Abschluss macht, hält ihre Entscheidung mit einem Klick und einer kurzen Notiz fest. Die
Entscheidung liegt zentral im Backend und ist auf allen Geräten gleich.

## 2. Was bereits entschieden ist (Product Owner)

| Punkt | Entscheidung |
| --- | --- |
| Hinweis | Nach dem Jahreswechsel, wenn ein Mieter im Vorjahr mehr als die Jahressumme gezahlt hat. Unterzahlung wird mit betrachtet. |
| Fachliche Abbildung | **Keine.** Die Software verrechnet, bucht und zahlt nichts. Sie hält nur fest, *was* entschieden wurde (Auswahl + Freitext). |
| Wer entscheidet | Rolle `admin` und eine neue Rolle `abrechnung`. |
| Speicherort | Zentral im Backend (Google Sheet), ein globaler Stand, kein `localStorage`. |
| Gleichzeitigkeit | Konflikte bei gleichzeitiger Bearbeitung werden erkannt, nichts wird still überschrieben. |
| Umfang | Guthaben ist bei den heutigen Liegenschaften ein Randfall → bewusst schlank. |

## 3. Was die Software **nicht** tut

- keine automatische Verrechnung mit Januar-Mieten oder Nebenkosten,
- keine Buchung einer Auszahlung oder eines Übertrags in der Tabelle `Zahlungen`,
- keine Änderung des Monatsstatus (bezahlt/offen) im Folgejahr,
- keine rechtliche oder steuerliche Bewertung.

Will die Person das Guthaben tatsächlich auszahlen, erfasst sie das wie heute als **Erstattung**
im Zahlungsdialog. Das ist eine eigene, bereits vorhandene Handlung und bleibt davon getrennt.

## 4. Was als „Jahressaldo“ gilt

Die Rechnung ist eine reine Anzeige aus Daten, die die Mieteingangskontrolle heute schon kennt
(`payment-ui.js`, gemeinsame Regeln in `apps-script/PaymentRules.js`). Sie läuft **je Vertrag und
Kalenderjahr**, nicht je Einheit: Bei einem Mieterwechsel im Jahr hat jeder Vertrag seinen eigenen
Saldo.

| Größe | Herkunft |
| --- | --- |
| **Soll** | Summe von `summarizeMonth(...).due` über die zwölf Monate des Jahres. Monate vor Mietbeginn oder nach Mietende zählen 0; Mietänderungen wirken über die bestehende Soll-Historie. |
| **Gezahlt** | Summe der Miet- und Nachzahlungen, deren Mietmonat im Jahr liegt, **plus** bewusst als Guthaben stehen gelassene Beträge (ohne Mietmonat), deren Eingang im Jahr liegt – dieselbe Regel wie die heutige Kachel „Guthaben / Überzahlungen“. |
| **Erstattungen** | Werden **abgezogen** (Vorschlag, siehe Frage F3). Damit ist ein bereits ausgezahltes Guthaben kein Guthaben mehr. |
| **Saldo** | Gezahlt − Erstattungen − Soll. Positiv = Guthaben, negativ = Rückstand. Beträge unter 0,01 EUR gelten als ausgeglichen. |
| **Kaution** | Bleibt außen vor. Sie hat ihre eigene Anzeige. |

Damit die Rechnung nur an **einer** Stelle steht (Grundsatz aus P6.6), kommt sie als reine
Funktion `jahresSaldo(vertrag, jahr, zahlungen)` neben die bestehenden Monatsregeln; die
Oberfläche rendert nur das Ergebnis.

**Unsicheres Soll:** Ist ein Monat als geschätzt, unvollständig oder widersprüchlich markiert
(`dueHistoryEstimated` usw.), erscheint am Saldo „Soll unsicher – bitte Vertrag prüfen“. Eine
Entscheidung bleibt möglich, die Markierung wird mitgespeichert.

**Späte Zahlungen:** Eine Dezembermiete, die am 5. Januar eingeht, gehört über den Mietmonat zum
Vorjahr. Deshalb ist der Abschluss jederzeit **wieder änderbar**, und eine Entscheidung wird
automatisch „veraltet“, sobald sich der Saldo danach noch ändert (siehe 6.3).

## 5. Ablauf

1. **Ab 1. Januar** (Vorschlag; siehe F2) erscheint für `admin` und `abrechnung` ein Hinweis
   „Jahresabschluss 2026: 2 Guthaben, 1 Rückstand offen“ – auf der Startseite (UX-7, Bereich
   **Jetzt zu tun**) und, solange es die noch nicht gibt, oben in **Mieteingänge**.
2. Ein Tipp auf **Ansehen** öffnet die Mieteingänge mit Jahr **2026** und klappt den Abschnitt
   „Jahresabschluss 2026“ auf. Das Standardjahr der Seite bleibt sonst unverändert das aktuelle
   Jahr (Regel aus PR #88).
3. Je Vertrag mit Guthaben oder Rückstand steht eine Karte. Knopf **Entscheidung festhalten**.
4. In der Seite (kein Browser-Dialog) erscheint die Auswahl plus Notizfeld. **Speichern** zeigt
   sofort einen Spinner, danach „Gespeichert – gilt auf allen Geräten.“
5. Die Karte wandert nach „Erledigt“ und zeigt Entscheidung, Person/Gerät und Datum.
   **Ändern** bleibt möglich und erzeugt einen neuen Eintrag (der alte bleibt im Verlauf).
6. Sind alle Karten entschieden, verschwindet der Hinweis („Jahresabschluss 2026 erledigt“).
7. Im **Folgejahr** steht am Vertrag nur eine Infozeile „Aus 2026: Guthaben 120,00 EUR –
   mit Folgejahr verrechnen (Notiz …)“. Sie ändert keinen Monatsstatus.

Die Rolle `erfassen` sieht die Salden und Entscheidungen **lesend** (Vorschlag, siehe F5), hat
aber keinen Knopf und keine Startseiten-Karte dafür.

## 6. Bildschirm-Skizze in Worten

### 6.1 Abschnitt in „Mieteingänge“ (nur bei Vorjahren, nur wenn es Fälle gibt)

```
┌ Jahresabschluss 2026 ───────────────────────────── 2 offen · 1 erledigt ┐
│ Offen                                                                   │
│ ┌──────────────────────────────────────────────────────────────────┐    │
│ │ Wohnung 3 · Familie Muster                    GUTHABEN 120,00 EUR │    │
│ │ Soll 9.600,00 · gezahlt 9.720,00 · erstattet 0,00                 │    │
│ │ [ Entscheidung festhalten ]                                       │    │
│ └──────────────────────────────────────────────────────────────────┘    │
│ ┌──────────────────────────────────────────────────────────────────┐    │
│ │ Laden 1 · Firma Beispiel                      RÜCKSTAND 80,00 EUR │    │
│ │ Soll unsicher – bitte Vertrag prüfen                              │    │
│ │ [ Entscheidung festhalten ]                                       │    │
│ └──────────────────────────────────────────────────────────────────┘    │
│ ▸ Erledigt (1)                                                          │
│   Wohnung 1 · Herr Beispiel · Guthaben 15,00 EUR                        │
│   „Mit Folgejahr verrechnen“ – iPhone Admin, 08.01.2027  [ Ändern ]     │
│ ▸ Ausgeglichen (11 Verträge) – eingeklappt                              │
└─────────────────────────────────────────────────────────────────────────┘
```

- Guthaben und Rückstand haben je eigenes Wort **und** Symbol, nicht nur Farbe.
- Einspaltig ab iPhone-mini-Breite; Beträge umbrechen nicht mitten in der Zahl.
- Für das laufende Jahr erscheint der Abschnitt nicht.

### 6.2 Entscheidung festhalten (Aufgabenansicht in der Seite)

```
Wohnung 3 · Familie Muster · Jahr 2026
Guthaben 120,00 EUR

Was passiert damit?
( ) Mit Folgejahr verrechnen
( ) Auszahlen / bereits ausgezahlt
( ) Mit Nebenkostenabrechnung verrechnen
( ) Stehen lassen / später entscheiden
( ) Sonstiges (bitte Notiz)

Notiz (optional, Pflicht bei „Sonstiges“, max. 500 Zeichen)
[______________________________________________]

[ Speichern ]   [ Abbrechen ]
```

Für einen **Rückstand** lauten die Wege (Vorschlag, F4): „Wird nachgezahlt / Mahnung“,
„Ratenzahlung vereinbart“, „Mit Kaution / Nebenkosten verrechnen“, „Verzicht / ausbuchen“,
„Sonstiges“.

Die Liste ist bewusst eine **feste, kurze Auswahl plus Freitext**. Die Werte werden als
Schlüssel gespeichert (`FOLGEJAHR`, `AUSZAHLEN`, `NEBENKOSTEN`, `STEHEN_LASSEN`, `SONSTIGES`,
für Rückstand `NACHZAHLUNG`, `RATEN`, `VERRECHNEN`, `VERZICHT`), die Beschriftung kommt aus der
Oberfläche. Eine neue Auswahl braucht damit nur eine Frontend-Änderung und eine Ergänzung der
Erlaubnisliste im Backend.

### 6.3 Zustände einer Karte

| Zustand | Bedeutung | Anzeige |
| --- | --- | --- |
| **Offen** | Saldo ≠ 0, keine gültige Entscheidung | oben unter „Offen“, zählt im Hinweis |
| **Erledigt** | Entscheidung vorhanden, Saldo unverändert seitdem | unter „Erledigt“ |
| **Veraltet** | Entscheidung vorhanden, aber Saldo hat sich danach geändert (z. B. späte Zahlung) | wieder unter „Offen“ mit Satz „Seit der Entscheidung hat sich der Betrag von 120,00 auf 40,00 EUR geändert.“ |
| **Ausgeglichen** | Saldo = 0 (auch wenn früher entschieden) | eingeklappt; eine alte Entscheidung bleibt im Verlauf |

„Veraltet“ wird wie bei der Mieterhöhungsprüfung über eine **Signatur** erkannt: gespeichert
werden Soll, Gezahlt, Erstattungen und Saldo zum Zeitpunkt der Entscheidung. Weicht die heutige
Rechnung davon ab, gilt die Entscheidung als veraltet.

## 7. Datenmodell im Backend

### 7.1 Neues Blatt `Jahresabschluesse` (nur anhängen, nie überschreiben)

Jede Entscheidung ist eine **neue Zeile**. Die jeweils letzte Zeile je Jahr und Vertrag ist der
gültige Stand; alle älteren Zeilen sind automatisch der Verlauf. Damit braucht es kein eigenes
Protokollblatt und es geht nie eine Entscheidung verloren.

| Spalte | Inhalt |
| --- | --- |
| `abschluss_id` | eindeutige ID der Zeile, vom Client erzeugt (Wiederholschutz wie `zahlung_id`) |
| `jahr` | z. B. `2026` (Text, keine Datumszelle) |
| `vertrag_id` | Vertrag |
| `vorgaenger_id` | `abschluss_id` der Zeile, die der Client beim Öffnen als gültig gesehen hat; leer bei der ersten Entscheidung |
| `art` | `GUTHABEN` oder `RUECKSTAND` |
| `soll`, `gezahlt`, `erstattet`, `saldo` | Momentaufnahme in EUR (Signatur) |
| `soll_unsicher` | `ja`/leer |
| `entscheidung` | Schlüssel aus 6.2, oder `ZURUECKGENOMMEN` |
| `notiz` | Freitext, max. 500 Zeichen |
| `erfasst_von` | Gerätename aus dem Zugangsschlüssel (`label`), wie bei `MieterhöhungsPrüfungen` |
| `rolle` | `admin` oder `abrechnung` |
| `erfasst_am` | Zeitstempel Europe/Berlin nach der Datumsregel (`apps-script/SheetDates.js`) |

Der Name ohne Umlaut ist ein Vorschlag (F8); `MieterhöhungsPrüfungen` zeigt, dass Umlaute
technisch gehen.

### 7.2 Schreibweg `JAHRESABSCHLUSS_SPEICHERN`

- Neuer Schreibtyp in der Erlaubnisliste von `apps-script/Code.gs`, Verarbeitung in einer neuen
  Datei `Jahresabschluss.gs` im Ordner `apps-script` (Aufbau wie `apps-script/RentIncreaseReviews.gs`).
- Läuft wie alle Schreibwege unter dem bestehenden Skript-Lock und hinter der Wartungssperre.
- Prüfungen in dieser Reihenfolge, jeweils ohne zu schreiben:
  1. Rolle `admin` oder `abrechnung`, sonst `FORBIDDEN` (vor dem Lock, wie heute).
  2. Blatt und Spalten vorhanden, sonst `YEAR_END_SCHEMA_MISSING`.
  3. `jahr` vierstellig und **kleiner** als das aktuelle Jahr, Vertrag existiert, `entscheidung`
     in der Erlaubnisliste, Notiz bei `SONSTIGES` nicht leer.
  4. Gleiche `abschluss_id` schon vorhanden: gleicher Inhalt → Erfolg mit `bereits_vorhanden`;
     anderer Inhalt → `YEAR_END_ID_CONFLICT`.
  5. **Konfliktprüfung:** Die aktuell letzte Zeile für Jahr + Vertrag muss die mitgeschickte
     `vorgaenger_id` sein. Sonst `YEAR_END_CONFLICT` mit der inzwischen gültigen Zeile in der
     Antwort.
- Erst dann `appendRow`, `flush`, Antwort mit der gespeicherten Zeile.

### 7.3 Lesen

- `LESEN` mit `view: "alle"` liefert zusätzlich `jahresabschluesse` (alle Zeilen; bei wenigen
  Verträgen je Jahr ist das klein). Fehlt das Blatt, kommt eine leere Liste und
  `year_end_schema_ready: false`.
- `vertrag_capabilities` meldet `year_end_writes` (true für `admin`/`abrechnung`) und
  `year_end_schema_ready`. Die Oberfläche zeigt Knöpfe nur, wenn beides stimmt.

### 7.4 Einrichtung

Eine Einrichtungsfunktion (z. B. `setupJahresabschluss()` in `Jahresabschluss.gs`) legt das Blatt
mit Kopfzeile an. Der Product Owner führt sie einmal auf TEST und nach Freigabe auf PROD im
Apps-Script-Editor aus. `DATA_MODEL.md` bekommt einen Abschnitt für das Blatt (der Drift-Test in
`tests/doc-drift.test.js` verlangt das).

## 8. Gleichzeitige Bearbeitung

Zwei Ebenen, beide schon im Projekt erprobt:

1. **Skript-Lock** (besteht): Zwei Schreibvorgänge laufen nie gleichzeitig.
2. **Optimistische Prüfung über `vorgaenger_id`** (neu): Hat jemand anderes zwischen Öffnen und
   Speichern entschieden, wird nicht überschrieben. Die Seite sagt in Alltagssprache:
   „Inzwischen hat *iPhone Admin* am 08.01.2027 ‚Mit Folgejahr verrechnen‘ festgehalten.
   Möchtest du das übernehmen oder deine Auswahl trotzdem speichern?“ – mit den Knöpfen
   **Übernehmen** und **Meine Auswahl speichern** (zweiter Versuch mit der neuen
   `vorgaenger_id`). Nichts geht verloren, weil beide Zeilen im Verlauf bleiben.

**Offline:** Eine Abschlussentscheidung geht **nicht** in die Offline-Warteschlange. Ohne
Verbindung ist der Knopf gesperrt mit dem Hinweis „Nur mit Verbindung möglich“. Begründung: Der
Abschluss ist selten, und eine Entscheidung, die Tage später ankommt, wäre fast sicher ein
Konflikt. (Mieteingänge selbst bleiben offline erfassbar wie bisher.)

## 9. Rechte und neue Rolle `abrechnung`

| Bereich | `admin` | `abrechnung` | `erfassen` |
| --- | :-: | :-: | :-: |
| Jahressalden und Entscheidungen sehen | ja | ja | ja (lesend, F5) |
| Entscheidung festhalten / ändern / zurücknehmen | ja | ja | nein |
| Mieteingänge lesen | ja | ja | ja |
| Mieteingänge erfassen, stornieren | ja | offen (F6) | ja |
| Verträge, Miete, Index, Mieterwechsel | ja | nein | nein |

Technisch für `abrechnung`:

- `getConfiguredAccessClients_()` in `apps-script/Code.gs` lässt heute nur `admin` und
  `erfassen` zu und verwirft andere Einträge. `abrechnung` muss dort ergänzt werden.
- `canWriteType_()` bekommt den neuen Typ; die letzte Zeile („alles andere für admin und
  erfassen“) darf `abrechnung` **nicht** automatisch mit freigeben. Deshalb wird dort auf eine
  ausdrückliche Liste je Rolle umgestellt (fail-closed).
- Eintrag in `APP_ACCESS_KEYS_JSON` (Script Properties) mit `"role":"abrechnung"`; der Schlüssel
  wird nicht im Repository abgelegt.
- Rollenmatrix in `docs/ux-konzept.md` (4.1) und `docs/access-control.md` nachziehen.

## 10. Audit

- Jede Entscheidung ist eine eigene, nie überschriebene Zeile mit Gerät, Rolle und Zeitpunkt.
- Ändern und Zurücknehmen erzeugen neue Zeilen; der Verlauf ist an der Karte unter
  **Verlauf ansehen** sichtbar (neueste oben).
- Die Momentaufnahme (Soll/Gezahlt/Saldo) zeigt später, auf welcher Zahlenbasis entschieden
  wurde.
- Das Blatt läuft in der bestehenden Sicherung mit (`docs/backup-restore.md`); bei einer
  Rücksicherung muss es in die Liste der gesicherten Blätter aufgenommen werden.

## 11. Tests

| Ebene | Was geprüft wird | Ort |
| --- | --- | --- |
| Rechnung | Saldo bei Vollzahlung, Überzahlung, Unterzahlung, Mieterwechsel im Jahr, Mietänderung im Jahr, Dezembermiete im Januar, stehen gelassenes Guthaben, Erstattung, 0,01-Toleranz, unsicheres Soll | `tests/payment-rules.test.js` bzw. `tests/payment-ui.test.js` |
| Zustände | Offen / Erledigt / Veraltet / Ausgeglichen; letzte Zeile gewinnt | `tests/payment-ui.test.js` |
| Backend | Rollen (`admin`, `abrechnung` ja; `erfassen` `FORBIDDEN`), unbekannte Rolle bleibt ausgesperrt, Schema fehlt, aktuelles Jahr abgewiesen, Wiederholung mit gleicher ID, ID-Konflikt, `vorgaenger_id`-Konflikt, Notizpflicht bei „Sonstiges“ | neuer Test im Stil von `tests/rent-increase-reviews.test.js`, `tests/access.test.js` |
| Oberfläche | Kein Abschnitt im laufenden Jahr; Knopf fehlt für `erfassen`; Spinner und Erfolgsmeldung; Konfliktmeldung mit beiden Wegen; offline gesperrt; kein `alert/confirm/prompt` | `tests/payment-ui.test.js`, `tests/page-dialog.test.js` |
| Mock | Schreibtyp und Lesefeld im Mock-Backend | `tests/mock-backend.test.js` |
| Doku | Blatt steht in `DATA_MODEL.md` | `tests/doc-drift.test.js` (besteht) |
| Browser | Durchklicken in iPhone-mini- und iPad-Breite (Grundsätze aus `docs/ux-konzept.md`), zwei Geräte gleichzeitig für den Konfliktfall | TEST, Abnahme durch Product Owner |

## 12. Aufwand (grobe Schätzung)

| Paket | Inhalt | Größe |
| --- | --- | --- |
| **JA-1 Rechnung + Anzeige** | `jahresSaldo`, Abschnitt „Jahresabschluss“ nur lesend, Hinweis in Mieteingänge; kein Backend | klein |
| **JA-2 Backend** | Blatt, Einrichtungsfunktion, Schreibweg mit Konfliktprüfung, Lesefeld, Capabilities, Rolle `abrechnung`, Tests, Doku; neue Backend-Version | mittel |
| **JA-3 Entscheidung festhalten** | Aufgabenansicht, Konfliktdialog, Verlauf, Infozeile im Folgejahr | klein–mittel |
| später | Karte auf der Startseite, sobald UX-7 steht | klein |

JA-1 ist allein schon nützlich (der Hinweis), und kann vor dem Jahreswechsel 2026/27 fertig sein.
Reihenfolge der Einspielung wie bisher: Backend vor Frontend; jede PROD-Bereitstellung nur nach
Freigabe.

## 13. Offene Fragen an den Product Owner

- **F1 Schwelle:** Soll schon 0,01 EUR Differenz einen Hinweis auslösen, oder erst ab einem
  Betrag (z. B. 5 EUR)?
- **F2 Zeitraum des Hinweises:** Ab 1. Januar, oder erst ab z. B. 15. Januar, damit späte
  Dezembermieten schon eingegangen sind? Und wie lange bleibt er sichtbar, wenn nichts
  entschieden wird – unbegrenzt?
- **F3 Erstattungen:** Sollen Erstattungen im Vorjahr das Guthaben verringern (Vorschlag: ja)?
  Und zählt eine Erstattung, die im Januar für 2026 ausgezahlt wird, noch zu 2026?
- **F4 Rückstand:** Soll ein Rückstand überhaupt eine Entscheidung verlangen, oder nur angezeigt
  werden (er ist ja als „überfällig“ schon sichtbar)? Passen die vorgeschlagenen Wege?
- **F5 Rolle `erfassen`:** Soll der zweite Nutzer Salden und Entscheidungen sehen (lesend), oder
  gar nicht?
- **F6 Rolle `abrechnung`:** Was darf sie außer dem Jahresabschluss? Nur lesen, oder auch
  Mieteingänge erfassen? Wer bekommt diese Rolle (Person/Gerät)?
- **F7 Auswahlliste:** Passen die fünf Wege für Guthaben? Fehlt einer, oder ist einer zu viel?
- **F8 Blattname:** `Jahresabschluesse` in Ordnung?
- **F9 Infozeile im Folgejahr:** Gewünscht, oder reicht der Abschnitt im Vorjahr?
- **F10 Ganzes Haus abschließen:** Braucht es zusätzlich ein „Jahr 2026 für Haus X abgeschlossen“
  als Ganzes, oder genügt die Entscheidung je Vertrag (Vorschlag: je Vertrag genügt)?
- **F11 Beendete Verträge:** Guthaben ausgezogener Mieter erscheinen ebenfalls (Vorschlag: ja,
  gerade dort ist eine Auszahlung wahrscheinlich) – einverstanden?
