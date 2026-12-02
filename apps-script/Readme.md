# Apps Script Backend

Dieses Verzeichnis enthält die versionierte Kopie des Google Apps Script Backends.

## Versionierung

Die Backend-Version steht in der Konstante `BACKEND_VERSION` und im Kopfkommentar von `Code.gs`.
Historie und Deploy-Status (welche Version ist produktiv?) stehen in [../CHANGELOG.md](../CHANGELOG.md).

Regel:

- Jede fachliche oder technische Änderung am Apps-Script-Backend erhöht die Version und bekommt einen Changelog-Eintrag.
- Patch-Version (`x.y.Z`) für kleine Korrekturen ohne neues Verhalten.
- Minor-Version (`x.Y.0`) für neues Verhalten, Datenmodelländerungen oder neue Hilfsfunktionen.
- Die Tests prüfen Versionsformat, Übereinstimmung mit dem Kopfkommentar und den Changelog-Eintrag, damit vergessene Versionsupdates auffallen.

## Zweck

### Zugriffsschutz und Rollen

Das Backend arbeitet fail-closed: Ohne gültige Script-Property wird kein Datenzugriff
zugelassen. Für zwei Geräte kann `APP_ACCESS_KEYS_JSON` als JSON-Array mit `id`, `label`,
`key`, `role` (`admin` oder `erfassen`) und optional `aktiv` gesetzt werden. `erfassen`
darf Zählerstände und Zahlungen schreiben; `admin` darf zusätzlich Verträge,
Indexänderungen und Mieterwechsel schreiben. Technisch darf `erfassen` derzeit auch
Mieterhöhungsprüfungen abschließen; das ist vorerst so entschieden (2026-11-24,
Tabelle „Entscheidungen“ in `ROADMAP.md`). `APP_ACCESS_KEY` bleibt als einzelner Admin-Fallback für den
Übergang kompatibel. Keine Schlüssel in Git oder Sheets speichern.

### Vertragsausbau (ab 4.7.0)

`ContractService.js` enthält gemeinsame Regeln für Browser und GAS; `PaymentRules.js`
enthält die fachlichen Zahlungsregeln für Browser, GAS und den synthetischen Mock;
`Contracts.gs`
den geschützten Schreibweg und die manuelle Schema-Vorbereitung. Beide Dateien
müssen bei einem späteren Deployment enthalten sein. `prepareContractSchema()`
niemals ohne ausdrückliche Freigabe produktiv ausführen. Neue Aktionen brauchen
die lokale Script Property `CONTRACT_WRITE_TOKEN`. Keine Freigabewerte committen.
Vor Push produktiven Stand in separater Arbeitskopie pullen und Diff prüfen.
Details: [Vertragskonzept und Rollback](../docs/contracts-index-plan.md).

Der Mieterwechsel-Schreibtyp `MIETERWECHSEL_ANLEGEN` ist ab Backend 4.8.13
Admin-only. Er schließt den bisherigen Vertrag am Vortag des neuen Mietbeginns,
legt den neuen Vertrag und dessen Vertragsparteien an und prüft dabei den erwarteten
Snapshot sowie `contractService.validateContractPeriods()`. `aktiv` wird aus dem
Vertragszeitraum abgeleitet, die bezahlte Kaution wird nicht aus dem Client übernommen
und doppelte Parteien werden abgewiesen. Ein Retry ist nur bei identischen Vertragsdaten
und Parteien idempotent. Der Vorgang läuft im zentralen Script-Lock.

Ab Backend 4.8.20 kommt `NEUVERMIETUNG_ANLEGEN` für Einheiten ohne laufenden Vertrag hinzu
(ebenfalls Admin-only mit Vertrags-Token, `Contracts.gs` → `handleNewLease`). Beide
Schreibtypen legen optional neue Personen mit an (`neue_personen`). Die Eingabemaske steht
in der Vertragsansicht („Neuen Vertrag anlegen“, `contract-create-ui.js`). Regeln:
`DATA_MODEL.md`, Abschnitt „Neuvermietung und neue Personen“.

`prepareContractSchema()` legt zusätzlich das append-only Blatt
`MieterwechselProtokoll` an. Darin wird der Fingerabdruck der normalisierten Anlageanfrage
gespeichert; leere optionale Felder werden dabei nicht als eigene Werte unterschieden.
Vor dem Deployment muss die Funktion deshalb einmal manuell ausgeführt werden.
Die Funktion `installDailyViewTrigger()` richtet einmalig einen täglichen Trigger für
`refreshAktiveMieterViewDaily()` ein. Der Wrapper verwirft das von Apps Script gelieferte
Ereignisobjekt, wartet bis zu 30 Sekunden auf den Script-Lock und ruft die View ohne
künstlichen Stichtag auf. Ein übersprungener Lauf wird protokolliert.
Vorhandene Trigger auf dem alten Handler werden dabei entfernt; doppelte Trigger auf dem
neuen Handler werden bereinigt.

Ab Backend 4.8.16 erweitert `prepareContractSchema()` das Blatt `Objekte` um die
optionalen Regelspalten für Kappungsgrenze, Vergleichsmiete und das Gewerbe-
Prüfintervall. Fehlt eine zeitlich passende Kappungsgrenze, zeigt die Oberfläche
den 20-%-Standard ausdrücklich als ungeprüfte Orientierung an. Die individuelle
Wiedervorlage und Prüfnotiz werden im bestehenden Blatt `MieterhöhungsPrüfungen`
gespeichert; der Standard bleibt zwölf Monate.

`preparePaymentSchema()` ist die ebenfalls manuell aufzurufende Vorbereitung für das
Blatt `Zahlungen`. Sie ergänzt unter anderem `zahlungsgruppe_id` für aufgeteilte
Mieteingänge und verändert keine bestehenden Buchungen.

Das produktive Backend liegt weiterhin im Google Apps Script Projekt. Die Synchronisierung über `clasp` ist vorbereitet.

Dieses Verzeichnis dient dazu, den Apps-Script-Code im GitHub-Repository nachvollziehbar versionieren, per Git-Diff prüfen und künftig per `clasp` synchronisieren zu können.

## Aktuelle Dateien

| Datei | Zweck |
| :--- | :--- |
| `Code.gs` | Einstieg (`doGet`/`doPost`), Zugriffsprüfung, Wartungssperre, Lese-Views, gemeinsame Helfer; Version im Kopfkommentar |
| `Datenstand.gs` | Datenstand-Stempel, Zwischenspeicher, `onEdit`; im Editor: `bumpDatenstandSafe()` |
| `Zaehlerstaende.gs` | Schreibweg `ZAEHLERSTAND_NEU`, Korrekturprotokoll, `stand_id` |
| `Verbrauch.gs` | Verbrauchsberechnung und `_view_verbrauch_*`; im Editor: `updateVerbrauchViews()` |
| `Mieteransicht.gs` | `_view_aktive_mieter` und täglicher Trigger; im Editor: `updateAktiveMieterView()`, `installDailyViewTrigger()` |
| `Mietaenderungen.gs` | Tägliche Übernahme geplanter Mietänderungen (ab 4.8.24); im Editor: `applyDueRentChanges()`, `installDailyRentChangeTrigger()` |
| `Testdaten.gs` | Seeds; im Editor: `ensureProdTestData()`, `ensureLokStructureData()` |
| `ZaehlerstandMigration.gs` | Migration kanonischer Zählerstand-Identitäten (preview, Bericht, apply) |
| `Wartung.gs` | Einmalige Wartungsfunktionen; im Editor: `formatDateColumns()` |
| `ContractService.js` | Gemeinsame Vertrags-, Zeitraum- und Mieterhöhungsregeln für Browser, Backend und Mock |
| `Contracts.gs` | Vertrags-Schreibweg, „Miete ändern“ (`MIETE_AENDERN`), Mieterwechsel, Neuvermietung, Änderungshistorie und `prepareContractSchema()` |
| `PaymentRules.js` | Gemeinsame Pure Functions für Zahlungsart, Mietmonat, Storno und Status |
| `SheetDates.js` | Datumsregel für alle Blätter (`sheetDates`, `applySheetDateFormats`); auch im Browser geladen |
| `Payments.gs` | Schreibweg `ZAHLUNG`; im Editor: `preparePaymentSchema()` (optionale Zahlungsspalten, einschließlich Zahlungsgruppen) |
| `RentIncreaseReviews.gs` | Backend-Schreibweg für geräteübergreifende Mieterhöhungsprüfungen und Wiedervorlagen; keine Funktion für den Editor |
| `Restore.gs` | Rücksicherung aus einer Backup-Kopie (`docs/backup-restore.md`); im Editor: `restoreFromBackup()`, `restoreStatus()`, `cancelRestore()` |
| `Migration.gs.gs` | Bestehende historische GAS-Migrationsfunktion aus dem produktiven Projekt |
| `StandIdMigration.gs` | Preview-/Apply-Migration für `objekt_id`, `einheit_id` und neue `stand_id` in Bestandsdaten; im Editor: `writeStandIdMigrationReport()`, `writeStandIdDuplicateReport()`, `previewStandIdMigration()`, `previewStandIdDuplicateRows()`, `ensureHistoricalCalculatedMeters()`, `applyStandIdMigration()` |
| `appsscript.json` | Versioniertes Apps-Script-Manifest |
| `Readme.md` | Beschreibung des Versionierungs- und Sync-Prozesses |

Alle Dateien teilen sich einen globalen Scope. Funktionen, deren Name auf `_` endet, sind intern
und erscheinen nicht in der Auswahlliste „Ausführen“ des Editors. Die Auswahlliste zeigt die
Funktionen der gerade geöffneten Datei; `tests/backend-files.test.js` legt fest, welche das sind.
Noch nicht umgestellt sind `Contracts.gs` und `SheetDates.js` (nach P6.8a) sowie die historische
`Migration.gs.gs`.

## `clasp` Setup

`@google/clasp` ist als Dev-Dependency eingerichtet.
Die `clasp:*` npm-Skripte verwenden die Node-Version aus `.nvmrc`.

Einmalig pro lokaler Arbeitskopie:

1. `.clasp.example.json` im Repository-Root nach `.clasp.json` kopieren.
2. In `.clasp.json` die echte `scriptId` aus den Google-Apps-Script-Projekteinstellungen eintragen.
3. Bei Bedarf `nvm install` ausführen.
4. `npm run clasp:login` ausführen.
5. `npm run clasp:pull` ausführen.
6. Den Git-Diff prüfen, besonders `apps-script/appsscript.json`.

Wichtig: Vor dem ersten `npm run clasp:push` muss der Pull-Diff geprüft sein. Das verhindert, dass ein lokal angenommenes Manifest den produktiven GAS-Stand überschreibt.

Die echten `.clasp.json`- und `.clasprc.json`-Dateien werden nicht committed.

Hinweis: `Migration.gs.gs` wirkt doppelt benannt, weil die Datei im bestehenden GAS-Projekt bereits `Migration.gs` heißt und `clasp` für Script-Dateien lokal erneut `.gs` verwendet. Der Name bleibt so erhalten, damit ein späterer Push die produktive Datei nicht umbenennt oder löscht.

## Aktuelle Arbeitsregel

Änderungen am Apps Script laufen wie alle Änderungen über Branch und Pull Request.
Verbindlich ist die Release-Regel in [`docs/betrieb.md`](../docs/betrieb.md).

1. Änderung im Branch umsetzen, Version in `Code.gs` erhöhen und CHANGELOG-Eintrag ergänzen.
2. `npm test` ausführen und den Git-Diff prüfen.
3. Nach Freigabe mit `npm run clasp:test:status` und `clasp:test:pull` den TEST-Stand
   abgleichen und den Diff prüfen, dann `npm run clasp:test:push` und `npm run clasp:test:deploy` aus dem PR-Stand; in TEST
   abnehmen und den TEST-Deploy im selben PR in der Deployment-Historie eintragen.
4. Nach Merge-Freigabe mergen.
5. Nach ausdrücklicher PROD-Freigabe aus `main`: `npm run clasp:prod:status`,
   `clasp:prod:push` und `clasp:prod:deploy` (jeweils mit Bestätigung). Den PROD-Eintrag
   in der Deployment-Historie im nächsten ohnehin anstehenden PR ergänzen.

Die vollständige Checkliste inklusive Schemafunktionen und Trigger steht in
[`docs/betrieb.md`](../docs/betrieb.md).

## Wichtig

- Das Verzeichnis `apps-script/` ist die Review- und Versionsquelle; `Code.gs` enthält Einstieg und Version (`BACKEND_VERSION`).
- Das laufende Deployment liegt weiterhin im Google Apps Script Projekt.
- Änderungen im Google Apps Script Editor gelten erst dann als sauber dokumentiert, wenn sie auch per `clasp:pull` oder manuell in der betroffenen Datei unter `apps-script/` nachvollzogen sind.
- `appsscript.json` wird bewusst versioniert, weil Runtime, Zeitzone, Scopes und Libraries Teil des Backend-Verhaltens sind.

## Bestandsmigration `stand_id`

Die aktuelle Bestandsmigration liegt in `StandIdMigration.gs`.

Ziel:

```text
ST_{objekt_id}_{einheit_id}_{zaehler_id}_{YYYY-MM-DD HH:mm}
```

Die bestehenden 1.910 Produktivzeilen haben bereits alte `stand_id`-Werte im einheitlichen historischen Format. Für die neue Logik wird zuerst `einheit_id` aus bereits vorbereiteten Bestandszeilen gelernt. Falls es dafür kein eindeutiges Mapping gibt, wird deterministisch aus der vorhandenen `zaehler_id` abgeleitet. Dadurch hängt die Migration nicht von später veränderbaren Stammdaten ab.

Ablauf im Apps Script Editor:

1. `writeStandIdMigrationReport` ausführen.
2. Sheet `_migration_stand_id_report` prüfen.
3. Offene `Unresolved Rows`, `Mapping Conflicts` und `Duplicate New stand_id Rows` klären.
4. Bei vorhandenen Duplikaten `writeStandIdDuplicateReport` ausführen.
5. Sheet `_migration_duplicate_report` prüfen und Duplikate bewusst bereinigen oder behalten
   (`previewStandIdDuplicateRows` zeigt dieselbe Auswertung nur im Ausführungsprotokoll).
6. Optional `previewStandIdMigration` erneut ausführen.
7. Bei Bedarf `ensureHistoricalCalculatedMeters` ausführen, um den virtuellen Warmwasser-Gesamtzähler in `Zaehler` anzulegen.
8. Erst danach `applyStandIdMigration` ausführen.

`applyStandIdMigration` bricht automatisch ab, wenn unklare oder doppelte neue IDs gefunden werden.

Der Duplikat-Report arbeitet konservativ: Exakte Doppelungen werden als `CANDIDATE_DELETE_EXACT_DUPLICATE` markiert. Historische Doppelwerte mit genau zwei unterschiedlichen numerischen Werten werden als Zählerstand plus berechneter Verbrauch interpretiert: Der höhere Wert bleibt beim ursprünglichen Zähler, der niedrigere Wert erhält eine virtuelle `zaehler_id` mit Suffix `_VERBRAUCH_BERECHNET` und wird als `CONVERT_LOWER_VALUE_TO_CALCULATED_CONSUMPTION` markiert. Alle anderen abweichenden Werte erhalten `REVIEW_VALUE_DIFFERS`.

Der virtuelle Zähler `Z_WARMWASSER_WW_GESAMT_BERECHNET` ist als `berechnet = TRUE` und `erfassbar = FALSE` definiert. Als `einbauort` wird `berechneter Wert, kein Zaehler` verwendet.

## Verbrauchsviews

Version `4.6.0` ergänzt die Backend-Funktion `updateVerbrauchViews`. Version `4.6.3` erweitert diese Views um die Bilanz-Jahresview. Diese Funktionen bleiben im Vertragsausbau erhalten.

Wenn `updateVerbrauchViews()` im Google-Apps-Script-Editor nicht in der Funktionsauswahl erscheint, ist im Editor nicht die Datei `Verbrauch.gs` geöffnet oder dort läuft nicht der aktuelle Stand aus `apps-script/`. In diesem Fall muss zuerst der Apps-Script-Code aktualisiert bzw. neu bereitgestellt werden.

Die Funktion berechnet aus `Zaehler`, `Zaehlerstaende`, `Einheiten` und `_view_aktive_mieter` materialisierte Lesetabellen:

- `_view_verbrauch_monat`
- `_view_verbrauch_jahr`
- `_view_verbrauch_audit`
- `_view_verbrauch_bilanz_jahr`

Die Monatsview ist die Detailbasis. Zwei aufeinanderfolgende Zählerstände bilden ein Verbrauchsintervall. Der Intervallverbrauch wird tagesgenau auf die überlappten Monate verteilt. Die Jahresview aggregiert anschließend aus der Monatsview.
Die Bilanz-Jahresview enthält fachlich berechnete Kennzahlen wie `Strom · Black Inn` und bleibt bewusst getrennt von den physischen Zähler-Jahreswerten.

Die Verbrauchsviews schreiben Mess-, Verbrauchs- und Bilanzwerte als echte numerische Zellwerte. Das Google Sheet verwendet die Region `de_DE` und für numerische Wertespalten das Anzeigeformat `#,##0.00`, sodass beispielsweise `12741.12` als `12.741,12` erscheint. Die Formatierung ändert nicht den gespeicherten Zahlenwert; JSON-Snapshots und Auswertungen müssen den numerischen Wert verwenden.

Wichtige Fachregeln:

- Verbrauchswerte mit Warnstatus bleiben sichtbar und werden nicht ausgeblendet.
- Rückläufige Ölstände in `oel_stand_cm` werden als Verbrauch behandelt.
- Steigende Ölstände in `oel_stand_cm` werden als prüfpflichtiger Hinweis markiert.
- Rückläufige normale Zähler ohne zulässigen Überlauf werden als nicht berechenbar markiert.
- Überlaufwerte werden als Warnung markiert, bleiben aber für die fachliche Prüfung sichtbar.

Die Web-App kann die Views schlank über `?view=verbrauch` abrufen. Dadurch muss die UI die historische Intervalllogik nicht selbst nachbauen.

Wichtig: Neue Zählerstände werden durch die UI in `Zaehlerstaende` gespeichert. Die materialisierten Verbrauchsviews werden aktuell nicht automatisch beim Speichern aktualisiert. Nach neuen Ablesungen muss `updateVerbrauchViews()` manuell im Apps-Script-Editor ausgeführt werden, damit die Verbrauchsansicht den aktuellen Stand zeigt.

Der Audit-View prüft pro Zähler:

- Anzahl gefundener Zählerstände
- Anzahl berechenbarer Intervalle
- erwartete Monatssegmente
- tatsächlich erzeugte Monats- und Jahreszeilen
- historische Quell-Keys, falls Werte kanonisch zugeordnet wurden
- ungelöste Messwertgruppen, falls keine eindeutige Zuordnung möglich ist

Historische Schreibweisen wie `Z_STROM_HT_KWH_PRIVAT_HT` werden nur dann auf `Z_STROM_KWH_PRIVAT_HT` gemappt, wenn die Zuordnung im Objekt eindeutig ist. Gleiches gilt für alte oder fehlerhafte `einheit_id`s, wenn die `zaehler_id` im Objekt eindeutig zu einem Stammdaten-Zähler gehört.

## Kanonische Zählerstand-Identitäten

Version `4.6.2` ergänzt eine kontrollierte Migration, um die im Audit erkannten eindeutigen historischen Abweichungen dauerhaft in `Zaehlerstaende` zu korrigieren.

Funktionen:

- `previewCanonicalZaehlerstandMigration`
- `writeCanonicalZaehlerstandMigrationReport`
- `applyCanonicalZaehlerstandMigration`

Die Migration aktualisiert bei eindeutigen Fällen:

- `objekt_id`
- `einheit_id`
- `zaehler_id`
- `stand_id`

Wichtig: Die Migration blockiert Fälle, bei denen der Ziel-Zähler in `Zaehler` keine `einheit_id` hat. Diese Fälle erscheinen im Report mit `ZIEL_EINHEIT_FEHLT`, damit die Stammdaten zuerst sauber korrigiert werden.

Lokale Preview gegen den produktiven Datenstand vom 2026-07-02:

```json
{"totalRows":1910,"changedRows":110,"unchangedRows":1738,"unresolvedRows":62,"duplicateRows":0,"missingHeaders":[]}
```

## Plausibilitätswarnungen

Die UI prüft Zählerstände bereits vor dem Speichern.

Aktuelle Entscheidung:

- Plausibilitätswarnungen werden nicht zusätzlich im Google Sheet gespeichert.
- `Zaehlerstaende` erhält aktuell keine zusätzlichen Warn- oder Bestätigungsfelder.
- Es gibt aktuell kein separates Log für bestätigte Warnungen.
- Eine Warnbestätigung wird aktuell nicht revisionssicher gespeichert.
- Ein Zählerwechsel wird fachlich über einen neuen Zähler dokumentiert, der den bisherigen Zähler ersetzt.

## `stand_id` für Zählerstände

Das Backend ergänzt bei Schreibzugriffen auf `Zaehlerstaende` automatisch eine fehlende oder leere `stand_id`.

Format:

```text
ST_{objekt_id}_{einheit_id}_{zaehler_id}_{YYYY-MM-DD HH:mm}
```

Beispiel:

```text
ST_Ra-HS-29_Ra-HS-29_WE_01_Z_STROM_KWH_WOHNUNG_1_2026-06-19 00:00
```

Vorhandene `stand_id`-Werte bleiben unverändert. Das verhindert, dass UI-Eingaben ohne ID in der Tabelle landen.

Wichtig: Für neue Zähler ist `zaehler_id` eine einheitgebundene fachliche ID. Standard ist `Z_{einheit_id}_{medium}`. Bei mehreren Zählern mit gleichem `medium` in derselben Einheit wird ein Messpunkt ergänzt: `Z_{einheit_id}_{medium}_{messpunkt}`.

## Produktiver Testbereich

Für Tests im produktiven System gibt es einen dauerhaft getrennten Testbereich.

Die Stammdaten sind bereits in der Live-DB angelegt:

```text
objekt_id: TEST
bezeichnung: Test für Produktivsystem
einheit_id: TEST_WE_01
einheit_id: TEST_WE_02
einheit_id: TEST_Allgemein
zaehler_id: Z_STROM_KWH_WOHNUNG_1
zaehler_id: Z_KALTWASSER_KW_WOHNUNG_1
zaehler_id: Z_WARMWASSER_WW_WOHNUNG_1
zaehler_id: Z_STROM_KWH_WOHNUNG_2
zaehler_id: Z_KALTWASSER_KW_WOHNUNG_2
zaehler_id: Z_WARMWASSER_WW_WOHNUNG_2
zaehler_id: Z_STROM_KWH_ALLGEMEIN
zaehler_id: Z_KALTWASSER_KW_HAUPTZAEHLER
zaehler_id: Z_WARMWASSER_WW_ZULAUF
zaehler_id: Z_OEL_STAND_IN_CM
zaehler_id: Z_OEL_GETANKT_LITER
```

Der Testbereich dient dazu, UI- und Backend-Schreibvorgänge in der produktiven Umgebung zu prüfen, ohne echte Objekt-, Einheiten- oder Zählerwerte zu verfälschen.

Der Testbereich enthält:

- eine belegte Testwohnung: `TEST_WE_01`
- einen Leerstand: `TEST_WE_02`
- einen Allgemeinbereich: `TEST_Allgemein`

Wichtig: Der Testbereich verwendet teilweise dieselben Zähler-IDs wie echte Wohnungen, aber mit `objekt_id = TEST` und eigenen `einheit_id`s. Die UI muss letzte Vorwerte daher immer nach Zähler, Objekt und Einheit eingrenzen.

Falls die Test-Stammdaten in einer neuen Umgebung fehlen, können sie über Apps Script angelegt werden:

1. Aktuellen Backend-Stand per `npm run clasp:push` ins Apps-Script-Projekt übertragen.
2. Im Apps Script Editor die Funktion `ensureProdTestData` auswählen.
3. Funktion ausführen.
4. Danach in der App das Objekt `Test für Produktivsystem` auswählen und Testwerte dort erfassen.

Die Funktion legt die Stammdaten nur an, wenn sie noch nicht vorhanden sind. Bereits bestehende Test-Stammdaten werden nicht doppelt angelegt. Für Zähler prüft sie die zusammengesetzte Identität aus `objekt_id`, `einheit_id` und `zaehler_id`.

## Zählerwechsel

Ein Zählerwechsel wird über die Tabelle `Zaehler` abgebildet.

Vorgehen:

1. Alter Zähler wird auf `aktiv = FALSE` gesetzt.
2. Neuer Zähler wird als eigener Datensatz angelegt.
3. Beim alten Zähler kann `ersetzt_durch_zaehler_id` auf den neuen Zähler verweisen.
4. Besonderheiten werden im Feld `hinweis` dokumentiert.

Die eigentlichen Messwerte bleiben weiterhin in `Zaehlerstaende`.

## LOK-Zählerstruktur

Für den Lokschuppen (`LOK`) gibt es die Wartungsfunktion `ensureLokStructureData`.

Sie ergänzt:

- `Objekte.eingange = A,B,C`
- `Einheiten.eingang` für `LOK_WE_01` bis `LOK_WE_09`, `LOK_WE_10_A`, `LOK_WE_10_B`, `LOK_WE_10_S`, `LOK_WE_11` bis `LOK_WE_15`, `LOK_GE_01` und `LOK_Allgemein`
- fehlende LOK-Einheiten, z. B. die aufgeteilten Einheiten `LOK_WE_10_A`, `LOK_WE_10_B` und `LOK_WE_10_S`
- fehlende Zähler mit einheitgebundenen IDs wie `Z_LOK_WE_10_A_strom_ht_kwh`, `Z_LOK_WE_10_A_kaltwasser_m3`, `Z_LOK_Allgemein_kaltwasser_m3_hauptzaehler` und `Z_LOK_Allgemein_oel_stand_cm`
- alte LOK-Kurz-IDs wie `STROM`, `KW`, `WW`, `STROM_ALLGEMEIN`, `KW_HAUPTZAEHLER`, `WW_ZULAUF`, `OEL_STAND_CM` und `OEL_GETANKT_L` werden deaktiviert und erhalten einen Verweis in `ersetzt_durch_zaehler_id`

Die Funktion ist idempotent. Bestehende Eingangswerte werden nicht überschrieben, fehlende Einheiten werden anhand von `einheit_id` ergänzt, fehlende Zähler anhand von `objekt_id + einheit_id + zaehler_id`.
