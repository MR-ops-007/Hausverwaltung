# Jahresabschluss der Mieteingänge – Konzept

Stand: 2026-12-04 · Status: **Konzept, noch kein Code** · Produktentscheidungen F1–F11 und
technisches Review eingearbeitet (Abschnitt 13) · Bezug: `docs/ux-konzept.md`,
`docs/p6-6-mieterhoehungs-erinnerungen.md` (Vorbild für zentral gespeicherte Entscheidungen),
`docs/access-control.md`

## 1. Ziel in einem Satz

Nach dem Jahreswechsel zeigt die App für jeden Vertrag, dessen Mietzahlungen im abgelaufenen Jahr
nicht genau aufgegangen sind (**Guthaben** oder **Rückstand**), einen Hinweis. Die Person, die den
Abschluss macht, hält ihre Entscheidung mit einem Klick und einer kurzen Notiz fest. Die
Entscheidung liegt zentral im Backend und ist auf allen Geräten gleich.

## 2. Was entschieden ist (Product Owner)

| Punkt | Entscheidung |
| --- | --- |
| Hinweis | Nach dem Jahreswechsel für Guthaben **und** Rückstand; beide sind offene Abschlussfälle und brauchen eine Entscheidung. |
| Fachliche Abbildung | **Keine.** Die Software verrechnet, bucht und zahlt nichts. Sie hält nur fest, *was* entschieden wurde (Auswahl + Freitext). |
| Wer entscheidet | Rolle `admin` und neue Rolle `abrechnung`; „Verzicht / ausbuchen“ nur `admin`. |
| Speicherort | Zentral im Backend (Google Sheet), ein globaler Stand, kein `localStorage`. |
| Gleichzeitigkeit | Konflikte werden erkannt, nichts wird still überschrieben. |
| Umfang | Guthaben ist ein Randfall → bewusst schlank. Abschluss **je Vertrag**, keine Haus-Gesamtentscheidung. |
| Jahresbegriff | Buchhalterische Betrachtung je **Kalenderjahr nach Mietmonat** (dem Monat, für den gezahlt wird), nicht nach Zahlungseingang. |

## 3. Was die Software **nicht** tut

- keine automatische Verrechnung mit Januar-Mieten oder Nebenkosten,
- keine Buchung einer Auszahlung oder eines Übertrags in der Tabelle `Zahlungen`,
- kein Verschieben von Zahlungen und keine Änderung des Monatsstatus (bezahlt/offen) im Folgejahr,
- keine rechtliche, steuerliche oder Cashflow-Bewertung (siehe 12, „Nicht Teil dieses Konzepts“).

Will die Person ein Guthaben tatsächlich auszahlen, erfasst sie das wie heute als **Erstattung**
im Zahlungsdialog. Das ist eine eigene, bereits vorhandene Handlung und bleibt davon getrennt.

## 4. Was als „Jahressaldo“ gilt

### 4.1 Eigene Netto-Rechnung, nicht aus der Monatsanzeige abgeleitet

Die Jahresrechnung entsteht als **eigene reine Funktion** (Arbeitstitel `jahresSaldo(vertrag,
jahr, zahlungen, sollJeMonat)`) neben den gemeinsamen Regeln in `apps-script/PaymentRules.js`.
Sie wird **nicht** aus `summarizeMonth().paid` summiert, weil die Monatsanzeige Erstattungen bei
`paid` bewusst ignoriert und Stornos nur teilweise berücksichtigt:

- `isRentSettlement` zählt `Storno` mit, außer gegen `Kaution` und gegen `Erstattung`;
- `isRefund` erkennt nur `Erstattung`, nicht deren Storno.

Ein Storno einer Erstattung fällt heute also aus beiden Summen heraus. Für den Monatsstatus ist
das harmlos (Erstattungen ändern ihn ohnehin nicht), für einen Jahressaldo wäre es falsch.

### 4.2 Rechenschritte

Alle Beträge werden in **ganzen Cent** gerechnet; Ausgleich heißt Saldo = 0 Cent (F1).

1. **Zahlungen des Vertrags netto stellen:** Jede Zeile `art = Storno` mit `storno_von` wird mit
   ihrer Originalzeile zu einem Paar verbunden; **beide** Zeilen fallen heraus, egal welche Art das
   Original hat (Miete, Nachzahlung, Erstattung, stehen gelassenes Guthaben). Ein Storno ohne
   auffindbares Original fällt ebenfalls heraus und setzt das Merkmal `storno_ohne_original`.
   Diese Netto-Funktion kommt einmal zentral in `PaymentRules.js` und wird nicht in der Oberfläche
   nachgebaut.
2. **Kautionen und `NK-Abrechnung` ausschließen** (`isDeposit` bzw. 4.6), sie haben ihre eigene Anzeige.
3. **Soll** = Summe der Monats-Soll im Jahr aus der bestehenden Soll-Historie
   (`rentDueForMonth`); Monate vor Mietbeginn oder nach Mietende zählen 0.
4. **Gezahlt** = verbleibende `Miete` und `Nachzahlung`, deren Mietmonat im Jahr liegt, **plus**
   bewusst stehen gelassene Beträge ohne Mietmonat (`explicitCredit`), deren Eingang im Jahr liegt
   – dieselbe Regel wie die heutige Kachel „Guthaben / Überzahlungen“.
5. **Erstattet** = verbleibende `Erstattung` mit Mietmonat im Jahr (F3, siehe 4.3).
6. **Saldo** = Gezahlt + Erstattet − Soll (Erstattungen sind negativ gespeichert). Positiv =
   Guthaben, negativ = Rückstand.

### 4.3 Erstattungen (F3)

Eine Erstattung gehört zum **Jahr und Mietmonat der ursprünglichen Zahlung**, nicht zum
Auszahlungstag. Die Zahlungstabelle kennt keinen Verweis Erstattung → Originalzahlung; der
nachvollziehbare Bezug ist der **Mietmonat**, der im Zahlungsdialog gewählt wird. Eine Erstattung
im Januar 2027 mit Mietmonat `2026-12` ändert also den Abschluss 2026.

- Erstattung **mit** Mietmonat: zählt in dessen Jahr.
- Erstattung **ohne** Mietmonat (Altbestand; die heutige Rückfallregel nimmt dann den
  Eingangsmonat): wird **keinem Jahr automatisch zugeordnet**. Sie erscheint als Merkmal
  `erstattung_ohne_bezug` im Jahr ihres Eingangs und am Vertrag als Hinweis „Erstattung ohne
  Mietmonat – bitte zuordnen“. Eine eigene Liste zum Nachtragen gibt es nicht (O2, einfachste
  Lösung; Erstattungen sind ein Randfall).
- JA-1 macht den Mietmonat für neue Erstattungen im Dialog zur Pflicht.
- **Rückzahlungen aus der Nebenkostenabrechnung** sind der häufigste Fall einer Erstattung, aber
  keine Rückgabe zu viel gezahlter Miete. Das Soll enthält keine Nebenkosten-Abrechnungsergebnisse;
  würden sie mitgezählt, entstünde im Jahressaldo ein scheinbarer Rückstand. Deshalb gibt es eine
  **eigene Zahlungsart `NK-Abrechnung`** (O3, entschieden), siehe 4.6.

### 4.4 Unsicherheitsmerkmale

Jede Unsicherheit wird **einzeln mit den betroffenen Monaten** geführt, nicht als ein Ja/Nein:

| Merkmal | Quelle |
| --- | --- |
| `soll_geschaetzt` | `dueHistoryEstimated` |
| `soll_unvollstaendig` | `dueHistoryIncomplete` |
| `soll_widerspruechlich` | `dueHistoryInconsistent` |
| `soll_historie_fehlt` | `dueHistoryMissing` |
| `erstattung_ohne_bezug` | 4.3 |
| `storno_ohne_original` | 4.2, Schritt 1 |

Beispiel in Textform: `soll_geschaetzt:2026-03,2026-04|soll_unvollstaendig:2026-11`. Die Karte
zeigt „Soll unsicher – bitte Vertrag prüfen“ mit den Monaten. Eine Entscheidung bleibt möglich;
die Merkmale gehen in die Signatur ein (6.3).

### 4.5 Welche Verträge erscheinen (F11)

Ein Vertrag erscheint für ein Jahr, wenn er dort **Soll, Zahlungen oder einen Saldo ≠ 0** hatte –
auch wenn er inzwischen beendet ist (gerade dort ist eine Auszahlung wahrscheinlich).
Historische Verträge ohne Aktivität im Jahr erscheinen nicht. Bei einem Mieterwechsel im Jahr hat
jeder Vertrag seinen eigenen Saldo.

### 4.6 Zahlungsart `NK-Abrechnung` (O3, Paket JA-0)

Zweck: das Ergebnis einer Nebenkostenabrechnung festhalten, ohne Mietstatus und Miet-Jahressaldo
zu berühren. `Erstattung` bleibt ausschließlich für zu viel gezahlte Miete. Bewusst **keine**
Nebenkostenabrechnung je Kostenart – das bleibt ein eigenes Thema.

#### 4.6.1 Regeln

1. **Vorzeichen:** Nachzahlung des Mieters positiv, Rückzahlung an den Mieter negativ, 0 wird
   abgewiesen. Das Backend akzeptiert beide Vorzeichen (für CSV-Import, Altbestand und
   Wiederholungen); die Oberfläche verhindert Vorzeichenfehler (4.6.3).
2. **Kein Mietmonat, kein Rückfall auf das Eingangsdatum:** `mietmonat` wird bei `NK-Abrechnung`
   immer leer gespeichert. Die heutige Rückfallregel in `effectiveMonth` (leerer Mietmonat →
   Eingangsmonat) darf für diese Art **nicht** greifen; sie wird wie die Kaution ausdrücklich
   ausgenommen. Sonst würde eine NK-Buchung wie eine Mietzahlung des Eingangsmonats behandelt.
3. **Abrechnungsjahr statt Monat:** Neue, optionale Spalte `abrechnungsjahr` (Text `YYYY`) am
   Ende von `Zahlungen`. Sie ist rein informativ (Anzeige „NK-Abrechnung 2025“) und hat keine
   Wirkung auf Status oder Saldo. Das Backend schreibt sie nur, wenn die Spalte vorhanden ist –
   wie heute bei `gegen_art`.
4. **Storno neutralisiert innerhalb der NK-Historie:** Original und Storno werden über
   `storno_von` als Paar erkannt. Das Storno bekommt `gegen_art = NK-Abrechnung`, leeren
   `mietmonat` und dasselbe `abrechnungsjahr` wie das Original (`stornoMetadata` wird dafür
   erweitert; heute setzt es bei leerem Mietmonat den Eingangsmonat ein). Beide Zeilen bleiben
   im NK-Verlauf sichtbar, das Paar ergibt dort netto 0 und wird als „storniert“ gekennzeichnet.
5. **Weder Mietstatus noch Jahressaldo:** Das gilt für Original **und** Storno. Wichtig:
   `isRentSettlement` zählt heute jedes Storno als Mietzahlung, außer gegen `Kaution` und
   `Erstattung`. `NK-Abrechnung` muss dort ausdrücklich ausgenommen werden, sonst flösse ein
   NK-Storno in den Mietstatus ein.
6. **Rechte** wie bei anderen Zahlungen: `admin` und `erfassen`; `abrechnung` nicht (F6).

Technisch betroffen: `apps-script/PaymentRules.js` (`arts`, eigene Erkennung wie `isDeposit`,
`effectiveMonth`, `isRentSettlement`, `stornoMetadata`, Netto-Paarbildung), `apps-script/Payments.gs`
(zulässige Arten, Vorzeichenregel je Art, Fehlermeldung, optionale Spalte), Mock-Backend,
`payment-ui.js`, `DATA_MODEL.md`. Neue Backend-Version; Backend vor Frontend.

#### 4.6.2 Wo NK-Abrechnungen sichtbar sind

Der heutige Zahlungsdialog zeigt nur Zahlungen des angeklickten Monats; eine NK-Buchung ohne
Mietmonat erschiene dort nicht zuverlässig. Deshalb eine eigene Fläche, nach dem Muster der
Kaution:

- In der Vertragszeile der Mieteingänge ein Knopf **„NK-Abrechnung“** (neben „Kaution erfassen“).
- Er öffnet die Ansicht **„Nebenkostenabrechnungen – Wohnung 3 · Familie Muster“** mit
  - der Liste **aller** NK-Buchungen dieses Vertrags, unabhängig vom gewählten Jahr, neueste
    oben: Abrechnungsjahr, Eingangsdatum, Richtung in Worten („Rückzahlung an den Mieter“ /
    „Nachzahlung vom Mieter“), Betrag ohne Minuszeichen, Status („gültig“ / „storniert am …“),
    Knopf **Rückgängig** bei gültigen Buchungen;
  - darunter dem Formular für eine neue Buchung (4.6.3).
- In der Vertragsübersicht („Vertragsstatus“) eine kurze Zeile, z. B.
  „NK-Abrechnung 2025: Rückzahlung 125,00 EUR“ (letzte gültige Buchung).
- In den Monatszellen erscheinen NK-Buchungen **nie**.

#### 4.6.3 Eingabe ohne Minuszeichen

```
Nebenkostenabrechnung erfassen
Richtung          ( ) Rückzahlung an den Mieter   ( ) Nachzahlung vom Mieter
Betrag (EUR)      [ 125,00 ]        ← immer positiv
Abrechnungsjahr   [ 2025 ▾ ]        ← Vorschlag: Vorjahr
Eingangsdatum     [ 04.12.2026 ]
[ Speichern ]  [ Abbrechen ]
Kurzhilfe: Ändert nicht den Mietstatus und zählt nicht im Jahresabschluss der Miete.
```

Die Oberfläche speichert aus Richtung und Betrag das Vorzeichen. Ein eingetipptes Minus wird mit
Feldhinweis abgewiesen („Bitte den Betrag ohne Minus eingeben und die Richtung wählen.“).
Die Richtung ist nicht vorbelegt, damit sie bewusst gewählt wird; ohne Auswahl zeigt das Feld
„Bitte die Richtung wählen.“

#### 4.6.4 Umstellung des Bestands

Nicht jede bestehende `Erstattung` ist eine NK-Rückzahlung; echte Mieterstattungen bleiben
unverändert. Ablauf:

1. **Sicherung** nach `docs/backup-restore.md`.
2. **Liste erzeugen:** Eine Einmalfunktion (Vorschlag `erstattungenAuflisten()` in `Wartung.gs`)
   schreibt alle nicht stornierten `Erstattung`-Zeilen je Vertrag in ein Hilfsblatt
   `_umstellung_nk` (zahlung_id, Vertrag, Datum, Betrag, Mietmonat) mit leeren Spalten
   `ist_nk` und `abrechnungsjahr`.
3. **Manuell kennzeichnen:** Der Product Owner trägt je Zeile `ja`/`nein` und bei `ja` das
   Abrechnungsjahr ein.
4. **Umstellen:** Eine zweite Funktion (Vorschlag `erstattungenUmstellen()`, gleiche Datei)
   erzeugt nur für `ja`-Zeilen über den normalen Zahlungsschreibweg ein Storno (`Storno_<id>`)
   und eine neue Buchung `NK-Abrechnung` mit fester ID (`NK_<id>`), gleichem Datum und Betrag.
   Die IDs stehen danach als Zuordnung `alte zahlung_id → Storno-ID → neue ID` im Hilfsblatt.
   Durch die festen IDs ist ein zweiter Lauf harmlos (bereits vorhanden).
5. **Prüfen:** Mietstatus und Jahressaldo der betroffenen Verträge vorher/nachher vergleichen;
   Abweichungen dürfen nur aus den umgestellten Erstattungen kommen.

Keine bestehende Zeile wird bearbeitet. Das Hilfsblatt wird in `DATA_MODEL.md` beschrieben
(Drift-Test) und kann nach der Umstellung bleiben oder archiviert werden.

## 5. Ablauf

1. **Ab dem 15. Januar** des Folgejahres (F2; späte Dezembermieten sind dann meist da) erscheint
   für `admin` und `abrechnung` der Hinweis „Jahresabschluss 2026: 2 Guthaben, 1 Rückstand offen“
   – auf der Startseite (UX-7, Bereich **Jetzt zu tun**) und bis dahin oben in **Mieteingänge**.
2. Der Hinweis **bleibt**, bis alle Fälle des Jahres entschieden oder ausgeglichen sind. Er
   verschwindet nicht beim nächsten Jahreswechsel; gibt es mehrere Jahre mit offenen Fällen,
   steht je Jahr eine Zeile („Jahresabschluss 2026: 1 offen · Jahresabschluss 2027: 3 offen“).
3. **Ansehen** öffnet die Mieteingänge mit dem betreffenden Jahr und klappt den Abschnitt
   „Jahresabschluss“ auf. Das Standardjahr der Seite bleibt sonst unverändert das aktuelle Jahr
   (Regel aus PR #88).
4. Je Vertrag mit Guthaben oder Rückstand steht eine Karte. Knopf **Entscheidung festhalten**.
5. In der Seite (kein Browser-Dialog) erscheinen Auswahl und Notizfeld. **Speichern** zeigt
   sofort einen Spinner, danach „Gespeichert – gilt auf allen Geräten.“
6. Die Karte wandert nach „Erledigt“ und zeigt Entscheidung, Gerät und Datum. **Ändern** bleibt
   möglich und erzeugt einen neuen Eintrag (der alte bleibt im Verlauf).
7. Im **Folgejahr** steht am Vertrag eine Infozeile (F9):
   „Abschluss 2026: Guthaben 120,00 EUR. Entscheidung: Mit Folgejahr verrechnen.“ und darunter
   „Die App hat nichts automatisch verrechnet.“ Sie ändert keinen Monatsstatus.

Die Rolle `erfassen` sieht Salden, Entscheidungen und Infozeilen **lesend** (F5), hat aber keinen
Knopf und keine Startseiten-Karte dafür.

## 6. Bildschirm-Skizze in Worten

### 6.1 Abschnitt in „Mieteingänge“ (nur bei Vorjahren, nur wenn es Fälle gibt)

```
┌ Jahresabschluss 2026 ─────────────── 2 offen · 1 erledigt · 11 ausgeglichen ┐
│ Offen                                                                       │
│ ┌──────────────────────────────────────────────────────────────────────┐    │
│ │ Wohnung 3 · Familie Muster                    ▲ GUTHABEN 120,00 EUR │    │
│ │ Soll 9.600,00 · gezahlt 9.720,00 · erstattet 0,00                     │    │
│ │ [ Entscheidung festhalten ]                                           │    │
│ └──────────────────────────────────────────────────────────────────────┘    │
│ ┌──────────────────────────────────────────────────────────────────────┐    │
│ │ Laden 1 · Firma Beispiel                     ▼ RÜCKSTAND 80,00 EUR  │    │
│ │ Soll unsicher (geschätzt: März, April 2026) – bitte Vertrag prüfen   │    │
│ │ [ Entscheidung festhalten ]                                           │    │
│ └──────────────────────────────────────────────────────────────────────┘    │
│ ▸ Erledigt (1)                                                              │
│   Wohnung 1 · Herr Beispiel · Guthaben 15,00 EUR                            │
│   „Mit Folgejahr verrechnen“ – iPhone Admin, 18.01.2027  [ Ändern ]         │
│ ▸ Ausgeglichen (11 Verträge) – eingeklappt                                  │
└─────────────────────────────────────────────────────────────────────────────┘
```

- Guthaben und Rückstand haben je eigenes Wort **und** Symbol, nicht nur Farbe.
- Die Kopfzeile „2 offen · 1 erledigt · 11 ausgeglichen“ ist die Hausübersicht (F10).
- Einspaltig ab iPhone-mini-Breite; Beträge umbrechen nicht mitten in der Zahl.
- Für das laufende Jahr und vor dem 15. Januar erscheint der Abschnitt nicht.

### 6.2 Entscheidung festhalten (Aufgabenansicht in der Seite)

```
Wohnung 3 · Familie Muster · Jahr 2026
Guthaben 120,00 EUR

Was passiert damit?
( ) Mit Folgejahr verrechnen
( ) Auszahlen / bereits ausgezahlt
( ) Mit Nebenkostenabrechnung verrechnen
( ) Stehen lassen / später entscheiden
( ) Korrektur erforderlich (Datenfehler)
( ) Sonstiges (bitte Notiz)

Notiz (optional; Pflicht bei „Korrektur erforderlich“ und „Sonstiges“; max. 500 Zeichen)
[______________________________________________]

[ Speichern ]   [ Abbrechen ]
```

| Fall | Wege (gespeicherter Schlüssel) | Wer |
| --- | --- | --- |
| Guthaben | Mit Folgejahr verrechnen (`FOLGEJAHR`), Auszahlen (`AUSZAHLEN`), Mit Nebenkosten verrechnen (`NEBENKOSTEN`), Stehen lassen (`STEHEN_LASSEN`), Korrektur erforderlich (`KORREKTUR`), Sonstiges (`SONSTIGES`) | `admin`, `abrechnung` |
| Rückstand | Nachzahlung / Mahnung (`NACHZAHLUNG`), Ratenzahlung (`RATEN`), Mit Kaution / Nebenkosten verrechnen (`VERRECHNEN`), Korrektur erforderlich (`KORREKTUR`), Sonstiges (`SONSTIGES`) | `admin`, `abrechnung` |
| Rückstand | Verzicht / ausbuchen (`VERZICHT`) | nur `admin` (F4); fehlt für `abrechnung` in der Auswahl, Backend prüft zusätzlich |

Die Beschriftung kommt aus der Oberfläche, gespeichert wird nur der Schlüssel. **„Korrektur
erforderlich“** dokumentiert einen offensichtlichen Datenfehler, ohne eine fachliche Entscheidung
vorzutäuschen: Der Fall gilt danach als **„in Klärung“**, nicht als erledigt, und hält den
Hinweis (Abschnitt 5, Schritt 2) offen, bis die Daten korrigiert sind und neu entschieden wird.

### 6.3 Zustände einer Karte

| Zustand | Bedeutung | Anzeige |
| --- | --- | --- |
| **Offen** | Saldo ≠ 0, keine gültige Entscheidung | oben unter „Offen“, zählt im Hinweis |
| **In Klärung** | letzte Entscheidung `KORREKTUR` | unter „Offen“ mit Notiz, zählt im Hinweis |
| **Erledigt** | Entscheidung vorhanden, Signatur unverändert | unter „Erledigt“ |
| **Veraltet** | Entscheidung vorhanden, aber Signatur geändert | wieder unter „Offen“: „Seit der Entscheidung hat sich der Betrag von 120,00 auf 40,00 EUR geändert.“ bzw. „… hat sich die Datengrundlage geändert (Soll für März jetzt gesichert).“ |
| **Ausgeglichen** | Saldo = 0 (auch wenn früher entschieden) | eingeklappt; eine alte Entscheidung bleibt im Verlauf |

**Signatur:** Wie bei der Mieterhöhungsprüfung wird beim Speichern eine Signatur festgehalten
und bei jeder Anzeige mit der heutigen Rechnung verglichen. Sie besteht aus Jahr, Vertrag, Soll,
Gezahlt, Erstattet und Saldo **in Cent** sowie der **sortierten Liste der Unsicherheitsmerkmale
mit Monaten** (4.4). Damit wird eine Entscheidung auch dann veraltet, wenn nur die Qualität der
Soll-Berechnung sich ändert (z. B. eine geschätzte Wirksamkeit wird nachgetragen) und der Betrag
zufällig gleich bleibt.

## 7. Datenmodell im Backend

### 7.1 Neues Blatt `Jahresabschluesse` (nur anhängen, nie überschreiben)

Der ASCII-Name ist für Apps Script, CSV und spätere Werkzeuge robust (F8). Jede Entscheidung ist
eine **neue Zeile**. Die jeweils letzte Zeile je Jahr und Vertrag ist der gültige Stand; alle
älteren Zeilen sind der Verlauf. Damit braucht es kein eigenes Protokollblatt.

| Spalte | Inhalt |
| --- | --- |
| `abschluss_id` | eindeutige ID **dieses Speicherversuchs**, vom Client erzeugt (Wiederholschutz wie `zahlung_id`) |
| `jahr` | z. B. `2026` (Text, keine Datumszelle) |
| `vertrag_id` | Vertrag |
| `vorgaenger_id` | `abschluss_id` der Zeile, die der Client beim Öffnen als gültig gesehen hat; leer bei der ersten Entscheidung |
| `art` | `GUTHABEN` oder `RUECKSTAND` |
| `soll_cent`, `gezahlt_cent`, `erstattet_cent`, `saldo_cent` | Momentaufnahme als ganze Cent |
| `unsicherheiten` | Merkmale mit Monaten in Textform (4.4), leer wenn keine |
| `signatur` | Signatur aus 6.3 als Text |
| `entscheidung` | Schlüssel aus 6.2 oder `ZURUECKGENOMMEN` |
| `notiz` | Freitext, max. 500 Zeichen |
| `erfasst_von` | Gerätename aus dem Zugangsschlüssel (`label`), wie bei `MieterhöhungsPrüfungen` |
| `rolle` | `admin` oder `abrechnung` |
| `erfasst_am` | Zeitstempel Europe/Berlin nach der Datumsregel (`apps-script/SheetDates.js`) |

### 7.2 Schreibweg `JAHRESABSCHLUSS_SPEICHERN`

- Neuer Schreibtyp in der Erlaubnisliste von `apps-script/Code.gs`, Verarbeitung in einer neuen
  Datei `Jahresabschluss.gs` im Ordner `apps-script` (Aufbau wie `apps-script/RentIncreaseReviews.gs`).
- Läuft wie alle Schreibwege unter dem bestehenden Skript-Lock und hinter der Wartungssperre.
- Prüfungen in dieser Reihenfolge, jeweils ohne zu schreiben:
  1. Rolle `admin` oder `abrechnung`, sonst `FORBIDDEN` (vor dem Lock, wie heute).
  2. Blatt und Spalten vorhanden, sonst `YEAR_END_SCHEMA_MISSING`.
  3. `jahr` vierstellig und **kleiner** als das aktuelle Jahr, Vertrag existiert, `entscheidung`
     passt zur `art` (Erlaubnisliste aus 6.2), Notiz bei `KORREKTUR` und `SONSTIGES` nicht leer.
  4. `VERZICHT` nur mit Rolle `admin`, sonst `FORBIDDEN`.
  5. Gleiche `abschluss_id` schon vorhanden: gleicher Inhalt → Erfolg mit `bereits_vorhanden`
     (Wiederholung nach Netzabbruch); anderer Inhalt → `YEAR_END_ID_CONFLICT`.
  6. **Konfliktprüfung:** Die aktuell letzte Zeile für Jahr + Vertrag muss die mitgeschickte
     `vorgaenger_id` sein. Sonst `YEAR_END_CONFLICT` mit der inzwischen gültigen Zeile in der
     Antwort.
- Erst dann `appendRow`, `flush`, Antwort mit der gespeicherten Zeile.

Die Beträge und die Signatur kommen vom Client (Momentaufnahme dessen, was die Person gesehen
hat). Das Backend prüft Form und Rechte, rechnet den Saldo aber nicht nach: Die Soll-Historie
liegt heute nur im Frontend, und die Geräte sind über ihre Schlüssel vertrauenswürdig.

### 7.3 Lesen

- `LESEN` mit `view: "alle"` liefert zusätzlich `jahresabschluesse` (alle Zeilen; bei wenigen
  Verträgen je Jahr ist das klein). Fehlt das Blatt, kommt eine leere Liste und
  `year_end_schema_ready: false`.
- `vertrag_capabilities` meldet `year_end_writes` (true für `admin`/`abrechnung`),
  `year_end_waive` (true nur für `admin`) und `year_end_schema_ready`. Die Oberfläche zeigt Knöpfe
  und den Weg „Verzicht“ nur, wenn das jeweilige Recht da ist.

### 7.4 Einrichtung

Eine Einrichtungsfunktion (z. B. `setupJahresabschluss()` in `Jahresabschluss.gs`) legt das Blatt
mit Kopfzeile an. Der Product Owner führt sie einmal auf TEST und nach Freigabe auf PROD im
Apps-Script-Editor aus. `DATA_MODEL.md` bekommt einen Abschnitt für das Blatt (verlangt der
Drift-Test `tests/doc-drift.test.js`), und `erfasst_am` wird in `apps-script/SheetDates.js`
eingetragen (verlangt `tests/date-rule.test.js`).

## 8. Gleichzeitige Bearbeitung

Zwei Ebenen:

1. **Skript-Lock** (besteht): Zwei Schreibvorgänge laufen nie gleichzeitig.
2. **Optimistische Prüfung über `vorgaenger_id`** (neu): Hat jemand anderes zwischen Öffnen und
   Speichern entschieden, wird nicht überschrieben. Die Seite sagt in Alltagssprache:
   „Inzwischen hat *iPhone Admin* am 18.01.2027 ‚Mit Folgejahr verrechnen‘ festgehalten.
   Möchtest du das übernehmen oder deine Auswahl trotzdem speichern?“ – mit den Knöpfen
   **Übernehmen** und **Meine Auswahl speichern**.

**Zweiter Speicherversuch nach Konflikt:** „Meine Auswahl speichern“ sendet eine **neue
`abschluss_id`** und als `vorgaenger_id` die `abschluss_id` der inzwischen gültigen Zeile. Würde
nur `vorgaenger_id` getauscht und die alte `abschluss_id` behalten, wiese das Backend den Versuch
zwingend mit `YEAR_END_ID_CONFLICT` ab (gleiche ID, anderer Inhalt). Regel für die Oberfläche:
Die `abschluss_id` gehört zu genau einem Inhalt; eine **Wiederholung mit unverändertem Inhalt**
(Netzabbruch, Zeitlimit) behält die ID, **jede Änderung** an Auswahl, Notiz oder
`vorgaenger_id` erzeugt eine neue. Nichts geht verloren, weil beide Zeilen im Verlauf bleiben.

**Offline:** Eine Abschlussentscheidung geht **nicht** in die Offline-Warteschlange. Ohne
Verbindung ist der Knopf gesperrt mit dem Hinweis „Nur mit Verbindung möglich“. Der Abschluss ist
selten, und eine Entscheidung, die Tage später ankommt, wäre fast sicher ein Konflikt.
Mieteingänge selbst bleiben offline erfassbar wie bisher.

## 9. Rechte und neue Rolle `abrechnung`

| Bereich | `admin` | `abrechnung` | `erfassen` |
| --- | :-: | :-: | :-: |
| Jahressalden, Entscheidungen, Infozeilen sehen | ja | ja | ja (lesend) |
| Entscheidung festhalten / ändern / zurücknehmen | ja | ja | nein |
| Entscheidung „Verzicht / ausbuchen“ | ja | nein | nein |
| Mieteingänge lesen | ja | ja | ja |
| Mieteingänge erfassen, stornieren | ja | **nein** (F6) | ja |
| Zähler erfassen | ja | nein (O1) | ja |
| Verträge, Miete, Index, Mieterwechsel, Mieterhöhungsprüfung | ja | nein | nur Mieterhöhungsprüfung |

Technisch für `abrechnung`:

- `getConfiguredAccessClients_()` in `apps-script/Code.gs` lässt heute nur `admin` und
  `erfassen` zu und verwirft andere Einträge. `abrechnung` wird dort ergänzt.
- `canWriteType_()` gibt heute in der letzten Zeile „alles andere“ für `admin` und `erfassen`
  frei. Das wird auf eine **ausdrückliche Liste je Rolle** umgestellt (fail-closed), damit
  `abrechnung` nur `JAHRESABSCHLUSS_SPEICHERN` darf und insbesondere nicht `ZAHLUNG`.
- `vertrag_capabilities` meldet für `abrechnung` `payment_writes: false`; die Oberfläche blendet
  „Zahlung erfassen“, „Rückgängig“ und den CSV-Import aus und zeigt die Mieteingänge lesend.
- Eigener Geräteschlüssel in `APP_ACCESS_KEYS_JSON` (Script Properties) mit
  `"role":"abrechnung"`; der Schlüssel wird nicht im Repository abgelegt.
- Rollenmatrix in `docs/ux-konzept.md` (4.1) und `docs/access-control.md` nachziehen.

## 10. Audit

- Jede Entscheidung ist eine eigene, nie überschriebene Zeile mit Gerät, Rolle und Zeitpunkt.
- Ändern und Zurücknehmen erzeugen neue Zeilen; der Verlauf ist an der Karte unter
  **Verlauf ansehen** sichtbar (neueste oben).
- Momentaufnahme und Unsicherheitsmerkmale zeigen später, auf welcher Datengrundlage entschieden
  wurde.
- Das Blatt muss in die Liste der gesicherten Blätter der Sicherung/Rücksicherung aufgenommen
  werden (`docs/backup-restore.md`).

## 11. Tests

| Ebene | Was geprüft wird | Ort |
| --- | --- | --- |
| NK-Abrechnung (JA-0) | positiv und negativ akzeptiert, 0 abgewiesen; kein Mietmonat aus dem Eingangsdatum; `abrechnungsjahr` rein informativ; erscheint nie in Monatszellen, aber in der Ansicht „Nebenkostenabrechnungen“; Storno erhält `gegen_art = NK-Abrechnung`, leeren Mietmonat und dasselbe Abrechnungsjahr; Original + Storno als storniertes Paar mit netto 0 erkennbar; Mietstatus und Jahressaldo vor und nach NK-Buchung und NK-Storno unverändert; echte `Erstattung` bleibt Mieterstattung; Richtung „Rückzahlung“ mit positiver Eingabe wird negativ gespeichert, eingetipptes Minus abgewiesen; Wiederholung und ID-Konflikt wie bei den übrigen Arten; Umstellung nur für gekennzeichnete Zeilen, zweiter Lauf erzeugt nichts | `tests/payment-rules.test.js`, `tests/payment-ui.test.js`, `tests/apps-script.test.js`, `tests/mock-backend.test.js` |
| Netto-Funktion | Storno-Paare für Miete, Nachzahlung, Erstattung und stehen gelassenes Guthaben heben sich auf; Storno einer Erstattung ändert den Saldo nicht; Storno ohne Original → Merkmal; Kaution, `NK-Abrechnung` und deren Stornos bleiben außen vor | `tests/payment-rules.test.js` |
| Jahressaldo | Vollzahlung, Überzahlung, Unterzahlung, Mieterwechsel im Jahr, Mietänderung im Jahr, Dezembermiete im Januar, stehen gelassenes Guthaben, Erstattung im Januar mit Mietmonat Dezember (zählt zum Vorjahr), Erstattung ohne Mietmonat (nicht zugeordnet), Cent-Rundung (z. B. 3 × 33,33), beendeter Vertrag mit/ohne Aktivität, NK-Rückzahlung ändert weder Saldo noch Monatsstatus | `tests/payment-rules.test.js` |
| Signatur und Zustände | Offen / In Klärung / Erledigt / Veraltet / Ausgeglichen; letzte Zeile gewinnt; Veraltet auch bei gleichem Betrag, aber geändertem Unsicherheitsmerkmal | `tests/payment-ui.test.js` |
| Hinweiszeitraum | kein Hinweis vor dem 15. Januar; Hinweis für 2026 bleibt im Jahr 2028 sichtbar, solange ein Fall offen ist | `tests/payment-ui.test.js` |
| Backend | Rollen (`admin`, `abrechnung` ja; `erfassen` `FORBIDDEN`); `VERZICHT` durch `abrechnung` `FORBIDDEN`; `abrechnung` darf keine `ZAHLUNG`; unbekannte Rolle bleibt ausgesperrt; Schema fehlt; aktuelles Jahr abgewiesen; Wiederholung mit gleicher ID; ID-Konflikt; `vorgaenger_id`-Konflikt; Retry mit neuer ID nach Konflikt gelingt; Notizpflicht | neuer Test im Stil von `tests/rent-increase-reviews.test.js`, `tests/access.test.js` |
| Oberfläche | Kein Abschnitt im laufenden Jahr; Knöpfe fehlen für `erfassen`; „Verzicht“ fehlt für `abrechnung`; Zahlungsknöpfe fehlen für `abrechnung`; Spinner und Erfolgsmeldung; Konfliktmeldung mit beiden Wegen; offline gesperrt; Infozeile mit „Die App hat nichts automatisch verrechnet.“; kein `alert/confirm/prompt` | `tests/payment-ui.test.js`, `tests/page-dialog.test.js` |
| Mock | Schreibtyp, Lesefeld und Capabilities im Mock-Backend | `tests/mock-backend.test.js` |
| Doku/Datum | Blatt in `DATA_MODEL.md`, Datumsspalte eingetragen | `tests/doc-drift.test.js`, `tests/date-rule.test.js` |
| Browser | Durchklicken in iPhone-mini- und iPad-Breite (Grundsätze aus `docs/ux-konzept.md`), zwei Geräte gleichzeitig für den Konfliktfall, ein Gerät mit Rolle `abrechnung` | TEST, Abnahme durch Product Owner |

## 12. Aufwand und Pakete

| Paket | Inhalt | Größe |
| --- | --- | --- |
| **JA-0 Zahlungsart `NK-Abrechnung`** | Regeln aus 4.6.1 in `PaymentRules.js`, Backend-Prüfung und optionale Spalte, Ansicht „Nebenkostenabrechnungen“ mit Richtungsauswahl (4.6.2/4.6.3), Tests; neue Backend-Version; danach Bestandsumstellung mit Liste und Kennzeichnung (4.6.4) | klein–mittel |
| **JA-1 Rechnung + Anzeige** | Netto-Funktion mit Storno-Paaren, `jahresSaldo` in Cent, Unsicherheitsmerkmale, Abschnitt „Jahresabschluss“ nur lesend, Hinweis ab 15. Januar, Mietmonat-Pflicht für neue Erstattungen; kein Backend | klein–mittel |
| **JA-2 Backend + Rolle** | Blatt, Einrichtungsfunktion, Schreibweg mit Konflikt- und Rechteprüfung, Lesefeld, Capabilities, Rolle `abrechnung` mit Rechteliste je Rolle, Tests, Doku; neue Backend-Version | mittel |
| **JA-3 Entscheidung festhalten** | Aufgabenansicht, Konfliktdialog mit neuer ID, Verlauf, Infozeile im Folgejahr, Zahlungsknöpfe für `abrechnung` ausblenden | klein–mittel |
| später | Karte auf der Startseite, sobald UX-7 steht | klein |

JA-1 ist allein schon nützlich und kann bis zum 15. Januar 2027 fertig sein. Reihenfolge der
Einspielung wie bisher: Backend vor Frontend; jede PROD-Bereitstellung nur nach Freigabe.

**Nicht Teil dieses Konzepts** (eigene Epics/Stories):

- **Cashflow- und Steuersicht:** Der Abschluss betrachtet das Kalenderjahr nach Mietmonat. Was
  das für Zufluss/Abfluss je Kalenderjahr und die steuerliche Behandlung heißt (z. B. Januar-
  Zahlungen für Dezember, Erstattungen im Folgejahr), ist gesondert zu klären.
- **Hauskosten:** Übersicht „Haus Kosten gesamt“ und „davon umlegbar“, gegebenenfalls später
  verbunden mit einer Sicht je Haus und Jahr.

## 13. Entscheidungen des Product Owners und Review (2026-12-03)

### 13.1 Antworten auf die offenen Fragen

| Frage | Antwort | Wo eingearbeitet |
| --- | --- | --- |
| F1 Schwelle | 0,01 EUR; Rechnung in Cent, technische Rundungsreste zählen nicht. | 4.2 |
| F2 Zeitraum | Ab 15. Januar des Folgejahres; bleibt, bis alle Fälle entschieden oder ausgeglichen sind, auch über den nächsten Jahreswechsel. | 5 |
| F3 Erstattungen | Gehören zu Jahr und Mietmonat der ursprünglichen Zahlung; ohne nachvollziehbaren Bezug keine automatische Zuordnung. Jahresbetrachtung buchhalterisch je Kalenderjahr; Cashflow/Steuer gesondert. | 4.3, 12 |
| F4 Rückstand | Offener Abschlussfall mit Entscheidung; „Nachzahlung/Mahnung“ und „Ratenzahlung“ passen; „Verzicht“ nur `admin`. | 6.2, 7.2, 9 |
| F5 `erfassen` | Lesend sichtbar, keine Entscheidung. | 5, 9 |
| F6 `abrechnung` | Salden lesen, Entscheidungen speichern/ändern; keine Mieteingänge erfassen oder stornieren; eigener Geräteschlüssel. | 9 |
| F7 Auswahl | Fünf Guthaben-Wege passen, ergänzt um „Korrektur erforderlich“. | 6.2, 6.3 |
| F8 Blattname | `Jahresabschluesse` (ASCII). | 7.1 |
| F9 Folgejahr-Info | Ja, mit „Abschluss 2026: … Entscheidung: …“ und „Die App hat nichts automatisch verrechnet.“ | 5 |
| F10 Ganzes Haus | Nur je Vertrag; Übersicht „2 offen, 11 erledigt“ genügt. Hauskosten als eigenes Epic. | 6.1, 12 |
| F11 Beendete Verträge | Ja, wenn im Jahr Soll, Zahlungen oder Saldo; ohne Aktivität nicht. | 4.5 |

### 13.2 Technisches Review

| Punkt | Umsetzung im Konzept |
| --- | --- |
| Stornos von Erstattungen werden in `PaymentRules.js` nicht symmetrisch behandelt | Eigene Netto-Funktion, die Storno-Paare über `storno_von` zuerst neutralisiert; keine getrennte Summierung nach Art (4.1, 4.2). |
| Konflikt-Retry mit gleicher `abschluss_id` führt zu `YEAR_END_ID_CONFLICT` | Zweiter Versuch erzeugt ausdrücklich eine neue `abschluss_id`; Regel „eine ID je Inhalt“ (8). |
| `soll_unsicher: ja` ist zu grob für die Signatur | Einzelne Merkmale mit betroffenen Monaten, Teil der Signatur (4.4, 6.3, 7.1). |
| Jahresrechnung nicht aus `summarizeMonth().paid` ableiten | Explizite Netto-Rechnung über Soll je Monat, Miet-/Nachzahlungen, Guthaben, Erstattungen, Storno-Paare, ohne Kaution, in Cent, mit Merkmalen (4.2). |

### 13.3 Nachfragen

| Frage | Antwort (2026-12-03) | Wo eingearbeitet |
| --- | --- | --- |
| O1 Zählerstände für `abrechnung` | Nein – sonst bräuchte es keine Unterscheidung zwischen `erfassen` und `abrechnung`. | 9 |
| O2 Erstattungen ohne Mietmonat im Altbestand | Das Einfachere: nur Hinweis am Vertrag, keine eigene Nachtrageliste. Erstattungen sind ein Randfall, außer Rückzahlungen aus Nebenkostenabrechnungen. | 4.3 |

### 13.4 Entscheidung zu O3 (2026-12-03)

| Frage | Antwort | Wo eingearbeitet |
| --- | --- | --- |
| O3 Rückzahlungen aus der Nebenkostenabrechnung | Eigene Zahlungsart `NK-Abrechnung`, die weder im Jahressaldo noch im Mietstatus zählt; `Erstattung` bleibt für zu viel gezahlte Miete; Bestand per Storno und Neuerfassung umstellen. | 4.3, 4.6, 11, 12 (JA-0) |

Damit sind alle Produktfragen dieses Konzepts beantwortet.

### 13.5 Review zu JA-0 (2026-12-04)

| Punkt | Umsetzung im Konzept |
| --- | --- |
| NK-Storno muss die NK-Historie neutralisieren, nicht nur wirkungslos sein | Paar über `storno_von`, beide sichtbar, netto 0, als storniert gekennzeichnet; weiterhin ohne Wirkung auf Miete (4.6.1 Regel 4/5). Zusätzlich gefunden: `isRentSettlement` würde ein NK-Storno heute als Mietzahlung zählen – ausdrücklich auszunehmen. |
| Kein Mietmonat aus dem Eingangsdatum | `mietmonat` immer leer, kein Rückfall in `effectiveMonth`, `stornoMetadata` übernimmt den leeren Wert; Bezug über neue Spalte `abrechnungsjahr` statt über einen Monat (4.6.1 Regel 2/3). |
| Richtungsauswahl statt Minuszeichen | Auswahl „Rückzahlung an den Mieter“ / „Nachzahlung vom Mieter“, Betrag immer positiv, Minus wird abgewiesen; Backend akzeptiert weiter beide Vorzeichen (4.6.3). |
| Konkrete Anzeigefläche | Eigene Ansicht „Nebenkostenabrechnungen“ je Vertrag über einen Knopf in der Vertragszeile, Zeile in der Vertragsübersicht, nie in Monatszellen (4.6.2). |
| Bestandsumstellung zu grob | Sicherung, Liste im Hilfsblatt, manuelle Kennzeichnung, Umstellung nur für `ja`, Zuordnung alte ID → Storno-ID → neue ID, feste IDs gegen Doppelläufe (4.6.4). |
