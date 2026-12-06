# Changelog – Apps-Script-Backend

Einzige Stelle für **Versionen und Deploy-Status**. Die Version im Code steht in
`BACKEND_VERSION` (`apps-script/Code.gs`). Andere Dokumente verweisen hierher und
wiederholen keine Versionsnummern (Ausnahme: Mindestversionen wie „ab 4.7.0“).

## Regeln

- Jede fachliche oder technische Änderung am Backend erhöht die Version.
  Patch (`x.y.Z`): Korrekturen ohne neues Verhalten. Minor (`x.Y.0`): neues
  Verhalten, Datenmodelländerungen oder neue Hilfsfunktionen.
- Neueste Version steht oben. Überschrift: `## <Version> · <Datum> · <Status>`.
- Status:
  - `lokal` – nur in einem Branch, nicht gemergt/deployt
  - `main` – gemergt, Deploy noch nicht bestätigt
  - `test` – in der TEST-Bereitstellung veröffentlicht, PROD bleibt unverändert
  - `produktiv` – im Apps-Script-Projekt deployt (genau eine Version)
  - `ersetzt` – war produktiv oder gemergt, inzwischen überholt
- **Beim Deploy:** neue Version auf `produktiv` setzen, die bisherige auf `ersetzt`.
  Danach einen Git-Tag auf den Merge-Commit setzen:
  `git tag -a vX.Y.Z <commit> -m "Backend X.Y.Z: ..."` und `git push origin vX.Y.Z`.
  Der Test `apps-script.test.js` prüft das Format, die Reihenfolge und dass genau
  eine Version `produktiv` ist.
- Datumsangaben bis 4.6.4 stammen aus der Git-Historie (Commit, der die Version
  eingeführt hat), nicht aus dem Deployment.
- Verbindlich ist die Release-Regel in `docs/betrieb.md` (Deployment-Checkliste).
- Ein TEST-Deploy zur Abnahme darf aus dem PR-Stand vor dem Merge erfolgen und wird im
  selben PR in der Deployment-Historie protokolliert. PROD wird ausschließlich aus `main` nach dem Merge und
  nach ausdrücklicher Freigabe bereitgestellt; dieser Eintrag folgt im nächsten ohnehin
  anstehenden PR, ein eigener Doku-PR ist nicht nötig. Prüfquelle für den
  tatsächlichen Stand ist `npm run status` (siehe `docs/betrieb.md`).

## Deployment-Historie

Neueste zuerst. Die Tabelle gibt wieder, was in den Versionseinträgen dokumentiert ist;
sie wurde bei der Doku-Bereinigung am 2026-11-23 **nicht** per `clasp` gegen Apps Script
verifiziert. Ausnahme: Zeilen mit dem Vermerk „per `clasp` verifiziert“. Zwischenversionen wurden teils nicht einzeln bereitgestellt (siehe jeweiliger
Eintrag).
Alle Deployments aktualisieren die bestehenden Bereitstellungen; die URLs bleiben gleich.

| Datum | Version | Umgebung | Deployment-Version | Hinweis |
| --- | --- | --- | --- | --- |
| 2026-12-02 | 4.8.25 | PROD | `@53` | **per `clasp` verifiziert:** PROD vorher bytegleich mit `main` vor dem Merge (`c3ca2fc`, 4.8.24 `@52`, alle Dateien einzeln verglichen); Push aus `main` nach Merge von PR #83 (`b799d37`); `npm run status`: Bereitstellung `@53`, Backend 4.8.25, Code = `main`, anonym `UNAUTHORIZED`; Pages `b799d37` ausgeliefert; keine manuelle Funktion nötig; Tags `v4.8.24` (`c3ca2fc`) und `v4.8.25` (`b799d37`) gepusht; Rollback-Stand 4.8.24 `@52` |
| 2026-12-02 | 4.8.25 | TEST | `@22` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (`c3ca2fc`, 4.8.24 `@21`, alle Dateien einzeln verglichen); Push aus dem PR-Stand von #83 (`116e1ec`); `npm run status`: Bereitstellung `@22`, Backend 4.8.25; anonym `UNAUTHORIZED` (erster Versuch scheiterte mit `fetch failed`, Nachprüfung am 2026-12-02 erfolgreich); Abnahme am 2026-12-02 durch den Product Owner: Auswahllisten in `Restore.gs`, `StandIdMigration.gs` und `RentIncreaseReviews.gs` wie vorgesehen, neue Protokollzeile (`restoreStatus()`), Verbrauchsansicht und Datumsanzeigen unverändert; Rollback-Stand 4.8.24 `@21` |
| 2026-12-02 | 4.8.24 | PROD | `@52` | **per `clasp` verifiziert:** PROD vorher bytegleich mit `main` vor dem Merge (`bc850f7`, 4.8.23 `@51`, alle 18 Dateien und Manifest einzeln verglichen); Push aus `main` nach Merge von PR #81 (`c3ca2fc`), neue Datei `Mietaenderungen.gs`; `npm run status`: Bereitstellung `@52`, Backend 4.8.24, Code = `main`, anonym `UNAUTHORIZED`; Pages `c3ca2fc` ausgeliefert; am 2026-12-02 durch den Product Owner (Sicherungskopie davor nicht gesondert bestätigt): `prepareContractSchema()` (`Mietanpassungen` hat `status`, `grund`, `korrigiert_id`, `status_am`), `installDailyRentChangeTrigger()` (genau ein zeitbasierter Trigger `applyDueRentChanges`); Rollback-Stand 4.8.23 `@51` |
| 2026-12-02 | 4.8.24 | TEST | `@21` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (`bc850f7`, 4.8.23 `@20`, alle Dateien einzeln verglichen); Push aus dem PR-Stand von #81 (`bac717a`), neue Datei `Mietaenderungen.gs`; `npm run status`: Bereitstellung `@21`, Backend 4.8.24, anonym `UNAUTHORIZED`; offen: Sicherungskopie, `prepareContractSchema()` (`Contracts.gs`), `installDailyRentChangeTrigger()` (`Mietaenderungen.gs`) und Abnahme laut PR durch den Product Owner; Rollback-Stand 4.8.23 `@20` |
| 2026-12-02 | 4.8.23 | PROD | `@51` | **per `clasp` verifiziert:** PROD vorher bytegleich mit `main` vor dem Merge (`a07e758`, 4.8.22 `@50`, alle 18 Dateien und Manifest einzeln verglichen); Push aus `main` nach Merge von PR #79 (`85a77cc`); `npm run status`: Bereitstellung `@51`, Backend 4.8.23, Code = `main`, Tag `v4.8.23`, anonym `UNAUTHORIZED`; Pages `85a77cc` ausgeliefert; Rollback-Stand 4.8.22 `@50` |
| 2026-12-01 | 4.8.23 | TEST | `@20` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (`a07e758`, 4.8.22 `@19`, alle Dateien und Manifest einzeln verglichen); Push aus dem PR-Stand von #79 (`283dfa6`); `npm run status`: Bereitstellung `@20`, Backend 4.8.23, anonym `UNAUTHORIZED`; offen: Abnahme der Fehlerfälle (falscher Vertragsschlüssel, Text im Betragsfeld, Indexanpassung ohne Häkchen, Zahlung mit Betrag 0, neue Person ohne Nachnamen) lokal gegen TEST; Rollback-Stand 4.8.22 `@19` |
| 2026-12-01 | 4.8.22 | PROD | `@50` | **per `clasp` verifiziert:** PROD vorher bytegleich mit `main` vor dem Merge (`7ecbadf`, 4.8.21 `@49`, alle Dateien und Manifest einzeln verglichen); Push aus `main` nach Merge von PR #77 (`dd295c7`), 18 Dateien; `npm run status`: Bereitstellung `@50`, Backend 4.8.22, Code = `main`, anonym `UNAUTHORIZED`; Pages `dd295c7` ausgeliefert; keine Sicherungskopie und keine manuelle Funktion nötig (Verhalten unverändert); Trigger unverändert; Rollback-Stand 4.8.21 `@49` |
| 2026-12-01 | 4.8.22 | TEST | `@19` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (`7ecbadf`, 4.8.21 `@18`); Push aus dem PR-Stand von #77 (`6bc8842`), 18 Dateien inklusive der sieben neuen; `npm run status`: Bereitstellung `@19`, Backend 4.8.22 (Antwort aus der echten Apps-Script-Laufzeit mit allen Dateien), anonym `UNAUTHORIZED`; Smoke-Test am 2026-12-01 durch den Product Owner: Lesen, Zählerstand im Objekt `TEST` und Auswahlliste im Editor in Ordnung; Trigger unverändert; Rollback-Stand 4.8.21 `@18` |
| 2026-12-01 | 4.8.21 | PROD | `@49` | **per `clasp` verifiziert:** PROD vorher bytegleich mit `main` vor dem Merge (`b43bfa0`, 4.8.20 `@48`); Push aus `main` nach Merge von PR #75 (`7ecbadf`), neue Datei `SheetDates.js`; `npm run status`: Bereitstellung `@49`, Backend 4.8.21, Code = `main`, anonym `UNAUTHORIZED`; Pages `7ecbadf` ausgeliefert; Sicherungskopie und `formatDateColumns()` am 2026-12-01 durch den Product Owner: 15 Werte umgewandelt (`Vertraege` 9, `Mietanpassungen` 4, `MieterhöhungsPrüfungen` 1, `MieterwechselProtokoll` 1; `Zahlungen`, `Zaehlerstaende`, Korrekturen und Views waren bereits Datumswerte), 16.545 Zellen formatiert, keine nicht lesbaren Werte; Rollback-Stand 4.8.20 `@48` |
| 2026-11-30 | 4.8.21 | TEST | `@18` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (`b43bfa0`, 4.8.20 `@17`); Push aus dem PR-Stand von #75 (`072daa1`), neue Datei `SheetDates.js`; `npm run status`: Bereitstellung `@18`, Backend 4.8.21, anonym `UNAUTHORIZED`; `formatDateColumns()` durch den Product Owner nach Sicherungskopie: 462 Werte umgewandelt (`Vertraege` 25, `Zahlungen` 417, `MieterhöhungsPrüfungen` 9, `Mietanpassungen` 8, `MieterwechselProtokoll` 3; `Zaehlerstaende`, Korrekturen und Views waren bereits Datumswerte), 17.091 Zellen formatiert, keine nicht lesbaren Werte; Abnahme der Erfassungswege in TEST am 2026-12-01 durch den Product Owner: positiv (ein Ladeabbruch des Verbrauchs nach 46,7 s am 01.12. um 00:21 war eine vorübergehende Verzögerung, danach antwortete das Backend wieder in rund 1,5 s); Rollback-Stand 4.8.20 `@17` |
| 2026-11-30 | 4.8.20 | PROD | `@48` | **per `clasp` verifiziert:** PROD vorher bytegleich mit 4.8.18 (`d7fe547`, `@47`); Push aus `main` nach Merge von PR #74 (`b43bfa0`), enthält auch 4.8.19 (Restore, P1.3b); `npm run status`: Bereitstellung `@48`, Code = `main`, anonym `UNAUTHORIZED`; Pages `b43bfa0` ausgeliefert; Restore-Fehlerfall mit Wiederholung als Restrisiko akzeptiert (`docs/backup-restore.md`); `prepareContractSchema()` in PROD durch den Product Owner ausgeführt (16:13, ohne Fehler), `CONTRACT_WRITE_TOKEN` war bereits gesetzt; Vertragsanlage in PROD erfolgreich geprüft (Product Owner); Tag `v4.8.20` auf `b43bfa0`; Rollback-Stand 4.8.18 `@47` |
| 2026-11-30 | 4.8.20 | TEST | `@17` | Bereitstellung durch den Product Owner aus dem PR-Stand von #74 (P6.7c); `npm run status`: Backend 4.8.20, Code ≠ `main` (Code, ContractService, Contracts), anonym `UNAUTHORIZED`; `prepareContractSchema()` ausgeführt; Abnahme Neuvermietung `TEST_WE_07`, Mieterwechsel `TEST_WE_08` und Maske in der TEST-Oberfläche (Protokoll in `docs/p6-7-mieterwechsel-testplan.md`); Rollback-Stand 4.8.19 `@16` |
| 2026-11-30 | 4.8.19 | TEST | `@16` | Bereitstellung durch den Product Owner; `npm run status`: Code = `main` `8911382` (Merge von PR #73), anonym `UNAUTHORIZED`; Backup-Projekt 1.1.0 in TEST; Rücksicherung in TEST erfolgreich (Protokoll in `docs/backup-restore.md`); Fehlerfall mit Wiederholung noch nicht real provoziert; Rollback-Stand 4.8.18 `@15` |
| 2026-11-26 | 4.8.18 | PROD | `@47` | **per `clasp` verifiziert:** PROD vorher bytegleich mit 4.8.17 (`c93b08d`, `@46`); Push aus `main` nach Merge von PR #65 (`d7fe547`), nach Push erneut gepullt und bytegleich mit `main`; Bereitstellung zeigt auf `@47`; anonyme Abrufe (GET, `LESEN stammdaten`) liefern `UNAUTHORIZED`; kein Schemaschritt nötig; Prüfung „unverändert“ mit Schlüssel durch den Product Owner; Rollback-Stand 4.8.17 `@46` |
| 2026-11-25 | 4.8.18 | TEST | `@15` | Review 2 (Verbrauchsstempel bei Neuberechnung nur einmal); **per `clasp` verifiziert:** TEST vorher bytegleich mit `@14`, nach Push bytegleich mit dem PR-Stand; real geprüft: „unverändert“ für Stammdaten und Verbrauch, parallel, unbekannter Typ, anonym `UNAUTHORIZED`; `stammdaten` liefert alle Pflichtblätter; App-Start lokal gegen TEST mit „keine Änderungen“ und 3 Prüfungen; keine Daten geschrieben; Rollback-Stand 4.8.17 `@11` |
| 2026-11-25 | 4.8.18 | TEST | `@14` | Review-Fixes (Stempel je Blatt bei `onEdit`, unbekannter Typ ohne neuen Stempel); **per `clasp` verifiziert:** TEST vorher bytegleich mit `@13`, nach Push bytegleich mit dem PR-Stand; real geprüft: Version 4.8.18, „unverändert“ für Stammdaten (1,4 s) und Verbrauch (1,2 s), unbekannter Typ lässt den Stempel stehen, drei parallele Anfragen „unverändert“, anonym `UNAUTHORIZED` ohne Stempel; keine Daten geschrieben; Rollback-Stand 4.8.17 `@11` |
| 2026-11-25 | 4.8.18 | TEST | `@13` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (4.8.17 `@11`); `@12` mit Backend-Cache auch für Verbrauch, nach Messung durch `@13` ersetzt (Cache nur Stammdaten, Verbrauchsstempel nur bei Neuberechnung); Messungen und Inhaltsvergleich in `docs/performance.md`; keine Daten geschrieben; Rollback-Stand 4.8.17 `@11` |
| 2026-11-25 | 4.8.17 | PROD | `@46` | **per `clasp` verifiziert:** PROD vorher bytegleich mit 4.8.16 (`0ccdbed`, `@45`), Push aus `main` (`d0aa765`) bytegleich geprüft, danach Deploy; anonyme Abrufe (`vertrag_capabilities`, `stammdaten`) liefern `UNAUTHORIZED`; kein Schemaschritt nötig; Rollback-Stand 4.8.16 `@45` |
| 2026-11-25 | 4.8.17 | TEST | `@11` | **per `clasp` verifiziert:** TEST vorher bytegleich mit `main` (4.8.16 `@10`); Deploy aus dem PR-Stand; Capabilities `backend_version: 4.8.17`, `stammdaten_view: true`; Messung je 3 Läufe: `alle` 11,2–13,3 s / 5.144 KB, `stammdaten` 5,3–7,9 s / 653 KB; App lädt Verträge, Zahlungen und Zählerstände vollständig, Verbrauchsansicht lädt bei Bedarf; Rollback-Stand 4.8.16 `@10` |
| 2026-11-24 | 4.8.16 | PROD | `@45` | **per `clasp` verifiziert:** PROD vorher bytegleich mit 4.8.14 (`f41bcd4`), Push aus `main` (`0ccdbed`) bytegleich geprüft; Sheet-Kopie angelegt, `prepareContractSchema()` (`Contracts.gs`) vom Product Owner ausgeführt, danach Deploy; anonymer Abruf liefert `UNAUTHORIZED`; Abnahme in der App: Prüfung abschließen und wieder öffnen; Rollback-Stand 4.8.14 `@44` |
| zwischen 2026-11-20 und 2026-11-24 | 4.8.16 | TEST | `@10` | **am 2026-11-24 per `clasp` verifiziert:** Code bytegleich mit `main` (`b338bd8`); Deploy war nicht protokolliert; ob `prepareContractSchema()` lief, ist vor der Abnahme zu prüfen |
| 2026-11-18 | 4.8.14 | PROD | `@44` | **am 2026-11-24 per `clasp` verifiziert:** bis 2026-11-24 PROD-Stand, Code bytegleich mit `main` nach PR #48 (`f41bcd4`); Rollback-Stand 4.8.13 (`@43` laut Eintrag, nicht geprüft) |
| 2026-11-18 | 4.8.14 | TEST | `@9` | letzter dokumentierter TEST-Deploy; TEST-Abnahme mit 25 Checks |
| 2026-11-17 | 4.8.13 | PROD | `@43` | Schema und Tagestrigger eingerichtet |
| 2026-11-17 | 4.8.13 | TEST | `@8` | Schema und Tagestrigger eingerichtet |
| 2026-11-14 | 4.8.12 | PROD | `@42` | nach PR #39; Schreibtest nur im Objekt `TEST` |
| 2026-11-13 | 4.8.12 | TEST | nicht dokumentiert | fachliche TEST-Abnahme |
| 2026-11-12 | 4.8.11 | TEST | nicht dokumentiert | nur TEST |
| 2026-11-10 | 4.8.5 | PROD | `@41` | fail-closed Zugriff, Geräteschlüssel |
| 2026-11-10 | 4.8.5 | TEST | `@5` | getrennte TEST-Bereitstellung |
| 2026-10-29 | 4.8.0 | PROD | nicht dokumentiert | Zugriffsschutz |
| 2026-10-22 | 4.7.0 | PROD | nicht dokumentiert | zusammen mit 4.6.4; Tag `v4.7.0` |

Verifikation am 2026-11-24 (nur lesend per `clasp`): Beide Projekte haben je eine
Web-App-Bereitstellung neben `@HEAD`; PROD steht auf Version 44 (4.8.14), TEST auf Version 10
(4.8.16). Die fehlenden Release-Tags ab 4.8.13 wurden am 2026-11-27 nachgezogen (`docs/betrieb.md`, E6).
Nach dem PROD-Deploy am selben Abend steht PROD auf Version 45 (4.8.16).

## 4.9.0 · 2026-12-06 · lokal

Neue Zahlungsart `Strom` für separat vereinbarte Stromkosten (nicht in Miete oder Nebenkosten
enthalten).

- `PaymentRules.js`: `Strom` ist eine gültige Art; neu `isElectricity`. Strom und ein Storno
  gegen Strom zählen **nicht** zur Miete (`isRentSettlement`), weder als Zahlung noch als Guthaben.
- `Payments.gs`: nimmt `Strom` an (positiver Betrag, Monat wie bei Miete); die Fehlermeldung
  nennt die neue Art. Keine Schemaänderung, keine manuelle Funktion nötig.
- Reihenfolge: Backend vor dem Frontend bereitstellen. Bis dahin lehnt PROD eine Strombuchung mit
  `PAYMENT_ART_INVALID` ab; es wird nichts gespeichert.

## 4.8.25 · 2026-12-02 · produktiv

Technische Pflege. Das Verhalten der App bleibt gleich, außer bei ungültigen Zählerständen.

- Auswahlliste „Ausführen“: In `RentIncreaseReviews.gs`, `Restore.gs` und `StandIdMigration.gs`
  enden interne Funktionen auf `_`. Sichtbar bleiben `restoreFromBackup`, `restoreStatus`,
  `cancelRestore` und die sechs Funktionen der `stand_id`-Migration. `Contracts.gs` und
  `SheetDates.js` folgen nach P6.8a.
- Zählerstände: Ein ungültiger (`WERT_UNGUELTIG`) oder negativer Wert (`WERT_NEGATIV`) wird vor
  dem Schreiben abgelehnt; die Antwort nennt `field: 'wert'` und `zaehler_id`, die App markiert
  das Eingabefeld. `DOPPELTE_STAND_ID` ebenso. Nichts wird gespeichert.
- `SheetDates.js` rechnet Berlin-Zeit über `Intl`, unabhängig von der Laufzeit-Zeitzone (neu:
  `sheetDates.instant`). Unter Europe/Berlin unverändert.
- Ausführungsprotokoll: Funktionen, die man im Editor von Hand ausführt (u. a.
  `prepareContractSchema`, `preparePaymentSchema`, `installDailyRentChangeTrigger`,
  `installDailyViewTrigger`, `restoreFromBackup`, `restoreStatus`, `cancelRestore`,
  `applyStandIdMigration`), schreiben ihr Ergebnis ins Protokoll („… – Ergebnis: {…}“). Bisher
  zeigte der Editor nur „Ausführung abgeschlossen“. Umsetzung: dünne Hülle `x()` um das bisherige
  `x_()`; Verhalten sonst unverändert. Ein Test prüft die Protokollzeile für alle diese Funktionen.
- Kein Schemaschritt und keine manuelle Funktion nach dem Deploy.

## 4.8.24 · 2026-12-02 · ersetzt

Miete ändern mit Wirksamkeitsdatum (P6.8a aus `docs/p6-8-mietaenderung-wirksamkeit.md`).

- Neuer Schreibweg `MIETE_AENDERN` (nur Rolle `admin`, mit `CONTRACT_WRITE_TOKEN`, im Script-Lock,
  Stale-Prüfung über `erwarteter_stand`, Rücknahme bei Schreibfehlern wie bei
  `VERTRAG_AKTUALISIEREN`). `data.aktion`:
  - `NEU` („Neue Miete ab“): Nettokaltmiete, Nebenkosten und `wirksam_ab` (Pflicht), optional Link
    zum Schreiben und Zugangsdatum. Künftiges Datum → Verlaufszeile `GEPLANT`, `Vertraege` bleibt;
    heute oder früher → `WIRKSAM`, `Vertraege` sofort, `letzte_anpassung = wirksam_ab` (bei
    geänderter Kaltmiete). Rückwirkend nur mit `rueckwirkend_bestaetigt`. Stichtag nach Mietbeginn,
    bis Mietende und nach der letzten wirksamen Stufe; höchstens eine geplante Änderung je Stichtag.
    Bei Indexmiete nur Nebenkosten (Kaltmiete weiter über die Indexanpassung). Ändern sich nur die
    Nebenkosten (z. B. Grundsteuer), heißt die Zeile `NEBENKOSTEN` („Nebenkostenanpassung“),
    sonst `MIETAENDERUNG`; ein optionaler `grund` wird gespeichert und im Verlauf gezeigt.
    `NEBENKOSTEN` erfasst nur das neue Gesamt-Nebenkostensoll ab einem Stichtag (MVP), kein
    Nebenkostenabrechnungsmodell: keine Kostenarten, Belege, Umlageschlüssel oder rechtliche Prüfung
    der Weitergabe (Folgepaket „Nebenkosten je Kostenart“ in `ROADMAP.md`).
    Ein Stichtag vor der zuletzt wirksamen Stufe wird am Feld „gilt ab“ mit deren Datum und dem
    Hinweis auf „Korrektur (Tippfehler)“ abgelehnt, in der App schon in der Vorschau.
  - `KORREKTUR` („Korrektur (Tippfehler)“): berichtigt die geltende Stufe für denselben Zeitraum,
    Pflichtfeld `grund`, Verweis `korrigiert_id`; `letzte_anpassung` bleibt.
  - `STORNO`: geplante Änderung auf `STORNIERT`, die Zeile bleibt.
- „Vertragsdaten speichern“ (`VERTRAG_AKTUALISIEREN`) lehnt Änderungen an Nettokaltmiete und
  Nebenkosten mit Verweis auf „Miete ändern“ ab; andere Vertragsdaten bleiben dort editierbar.
  Dieser Weg braucht die neuen Verlaufsspalten nicht und läuft auch vor dem Schemaschritt.
- Neue Datei `Mietaenderungen.gs`: `applyDueRentChanges()` übernimmt fällige geplante Änderungen
  idempotent unter dem Script-Lock (nicht während einer Rücksicherung), aktualisiert
  `_view_aktive_mieter` und den Datenstand; `installDailyRentChangeTrigger()` richtet genau einen
  täglichen Trigger (00:05 ± 15 min) ein.
- Schema: `Mietanpassungen` erhält `status`, `grund`, `korrigiert_id`, `status_am`
  (`prepareContractSchema()` ergänzt fehlende Spalten idempotent; Bestandszeilen ohne Status gelten
  als `WIRKSAM`). `status_am` ist ein Zeitpunkt nach der Datumsregel.
- Capability `rent_change_writes` (nur `admin`).
- Mieterhöhungsprüfung (P6.6): Geplante und stornierte Zeilen, Korrekturen und Mietänderungen ohne
  geänderte Kaltmiete zählen nicht als letzte Anpassung.
- App: eigener Bereich „Miete oder Nebenkosten ändern“ mit Umschalter, Vorschau (geplant, sofort, rückwirkend mit
  betroffenen Monaten und Differenz, Hinweis auf den Folgemonat), Verlauf mit Status,
  „Nachweis offen“ und „Stornieren“. Die Soll-Historie behandelt Korrekturen als Ersatz der Stufe,
  geplante Stufen ab ihrem Monat und einen Stichtag mitten im Monat ab dem Folgemonat.
- **Nach dem Deploy:** `prepareContractSchema()` (`Contracts.gs`) und einmalig
  `installDailyRentChangeTrigger()` (`Mietaenderungen.gs`) im Editor ausführen. Ein älteres
  Frontend kann weiterhin Vertragsdaten speichern, aber keine Mietbeträge mehr ändern.

## 4.8.23 · 2026-12-01 · ersetzt

Verständliche Fehlermeldungen mit Feldbezug (Paket UX-2 aus `docs/ux-check-20261201.md`).

- `ContractService.js` (Browser und Backend): Fehler tragen das betroffene Feld (`error.field`)
  und nennen es so, wie es im Formular heißt, mit nächstem Schritt. Beispiele: „Nebenkosten
  gesamt: Bitte eine Zahl ab 0 eingeben …“, „Dieses Datum gibt es nicht (z. B. 31.04.) …“, „Die
  neue Miete gilt frühestens ab 01.03.2027 …“. Die Indexanpassung meldet fehlenden Zugang,
  Textform, Link, Wirksamkeitsdatum und Bestätigung einzeln statt in einer Sammelmeldung.
- Backend: Die Fehlerantwort enthält `field`, wenn ein Feld betroffen ist. Ein falscher
  Zugangsschlüssel für Vertragsänderungen wird als solcher gemeldet (Feld `token`) statt
  „Vertrags-Schreibzugriff nicht freigeschaltet“. Fehlende Blätter oder Spalten heißen „Die Tabelle
  ist noch nicht vollständig eingerichtet (…). Bitte den Administrator informieren.“
- Alle Meldungen der Vertragswege mit Umlauten; ein Test verhindert neue Schreibweisen wie
  „ungueltig“ oder „fuer“.
- Zahlungen: Betrag, Mietmonat und Art tragen bei Eingabefehlern `field` (`betrag`, `mietmonat`,
  `art`), mit verständlicherem Text. Der gemeinsame Schreibweg der App gibt `field` an Zahlungsdialog
  und Zählererfassung weiter. Zählerstand-Fehler des Backends nennen bisher kein Feld; die App
  markiert dort, sobald die Antwort `field` und `zaehler_id` enthält.
- Neue Personen in der Vertragsanlage: ein fehlender oder unzulässiger Vor- oder Nachname wird am
  Feld der jeweiligen Rolle markiert, auch wenn erst das Backend ablehnt (`field` z. B.
  `hauptmieter-name`, Rolle aus den Vertragsparteien).
- Der gemeinsame Schreibweg reicht bei Zählerständen auch `zaehler_id` weiter.
- Kein Schemaschritt und keine manuelle Funktion nach dem Deploy. Ein älteres Frontend zeigt die
  neuen Texte, markiert aber noch keine Felder.

## 4.8.22 · 2026-12-01 · ersetzt

`Code.gs` aufgeräumt. Am Verhalten ändert sich nichts.

Anlass: `Code.gs` war auf über 3.500 Zeilen und 104 Funktionen angewachsen. Alle standen in der
Auswahlliste „Ausführen“ des Apps-Script-Editors, obwohl nur wenige zum Ausführen gedacht sind.

- `Code.gs` ist nach Themen aufgeteilt: `Code.gs` (Web-App, Zugang, Wartungssperre, Lese-Views,
  gemeinsame Helfer), `Datenstand.gs`, `Zaehlerstaende.gs`, `Payments.gs` (jetzt mit dem
  Schreibweg `ZAHLUNG`), `Verbrauch.gs`, `Mieteransicht.gs`, `Testdaten.gs`,
  `ZaehlerstandMigration.gs` und `Wartung.gs`. Die Auswahlliste zeigt jeweils nur die Funktionen der
  geöffneten Datei.
- Interne Funktionen enden auf `_` und erscheinen nicht mehr in der Auswahlliste. Sichtbar bleiben
  nur Einstiegspunkte (`doGet`, `doPost`, `onEdit`, Trigger `refreshAktiveMieterViewDaily`) und die
  Funktionen für den Editor: `bumpDatenstandSafe` (Datenstand.gs), `preparePaymentSchema`
  (Payments.gs), `updateVerbrauchViews` (Verbrauch.gs), `updateAktiveMieterView` und
  `installDailyViewTrigger` (Mieteransicht.gs), `ensureProdTestData` und `ensureLokStructureData`
  (Testdaten.gs), die drei Funktionen der kanonischen Zählerstand-Migration
  (ZaehlerstandMigration.gs) und `formatDateColumns` (Wartung.gs).
- Namen von Trigger-Funktionen sind unverändert; bestehende Trigger laufen weiter.
- Neuer Test `tests/backend-files.test.js`: Auswahlliste je Datei, keine doppelten Funktionsnamen,
  alle Dateien in beliebiger Reihenfolge ladbar (Apps Script lädt sie nacheinander in einen
  gemeinsamen Scope).
- `Contracts.gs`, `RentIncreaseReviews.gs`, `Restore.gs` und `StandIdMigration.gs` sind noch nicht
  umgestellt.
- Kein Schemaschritt und keine manuelle Funktion nach dem Deploy nötig.

## 4.8.21 · 2026-12-01 · ersetzt

Einheitliche Datumsregel für alle Tabellenblätter.

Anlass: Bei der Stichprobe in der PROD-Restore-Testdatei stand ein Vertragsende als `2027-01-31`,
die übrigen Zeilen als `31.12.2025`. Die Prüfung aller Schreibwege ergab fünf verschiedene Formen
(ISO-Text, deutscher Text, Text mit Uhrzeit, UTC-Zeitpunkt als Text, als Text formatierte Spalten).

- Neue gemeinsame Datei `apps-script/SheetDates.js` (Apps Script, Browser, Mock, Tests): Datum als
  echtes Datum mit `dd.MM.yyyy`, Zeitpunkt als echtes Datum mit `dd.MM.yyyy HH:mm:ss`, beides in
  Europe/Berlin; Monate (`mietmonat`, `index_*_monat`) bleiben Text `YYYY-MM`. Welche Spalte welche
  Art hat, steht nur dort (`sheetDates.columns`).
- Umgestellt: `Vertraege` (Beginn, Ende, letzte Anpassung), `Zahlungen.datum`,
  `Zaehlerstaende.zeitstempel`, `Zaehlerstand_Korrekturen.korrigiert_am`,
  `MieterhöhungsPrüfungen` (Abschluss, Wiedervorlage, Aktualisierung; Spalten nicht mehr als Text
  formatiert), `Mietanpassungen` (Erfassung, wirksam ab, Zugang), `MieterwechselProtokoll.erfasst_am`
  sowie die Views `_view_aktive_mieter` und `_view_verbrauch_*`. Erfassungszeitpunkte stehen damit in
  deutscher Zeit statt als UTC-Text.
- Vergleiche laufen über den Kalendertag bzw. Zeitpunkt in Europe/Berlin: Wiederholungen von
  Zahlungen und Mieterhöhungsprüfungen werden auch gegen bereits als Datum gespeicherte Werte erkannt.
- Bei einem Fehler im Vertragsschreibweg wird neben dem Wert auch das Zahlenformat zurückgesetzt.
  Die Antwort enthält die geschriebenen Vertragsdaten so, wie sie gespeichert sind; eine zweite
  Änderung ohne Neuladen meldet daher keinen Konflikt.
- Oberfläche: Wiedervorlage, Prüfdatum, Änderungsverlauf und „Verbrauch berechnet am“ werden über
  die Regel gelesen und deutsch angezeigt (bisher zeigte der Berechnungszeitpunkt die UTC-Stunde,
  sobald Sheets ihn als Datum gespeichert hatte).
- Neue manuelle Funktion `formatDateColumns()` (Datei `Code.gs`): stellt alle eingetragenen Spalten
  auf allen Blättern einmalig um. Lesbarer Text wird zum Datum, vorhandene Datumswerte und leere
  Zellen bleiben, nicht lesbare Werte bleiben stehen und werden gemeldet (höchstens 50). Wiederholbar,
  im Script-Lock, gesperrt während einer Rücksicherung; erneuert die Datenstempel nur bei Änderungen.
- Regeltest `tests/date-rule.test.js`: schlägt fehl, wenn eine Datums- oder Zeitspalte der App nicht
  eingetragen ist oder eine neue schreibende Funktion die Regel weder anwendet noch begründet
  ausgenommen ist.
- `formatDateColumns()` lässt Formeln in Datumsspalten als Formeln stehen und normalisiert vorhandene
  Datumswerte nicht.
- Betriebsannahme Europe/Berlin (Manifest, Tests, Geräte) dokumentiert und per Test geprüft. Die
  älteren Datumshelfer in `ui-service.js` sind als Folgepunkt in der ROADMAP vermerkt.
- Kein Schemaschritt nötig. Nach dem Deploy `formatDateColumns()` einmal ausführen.

## 4.8.20 · 2026-11-30 · ersetzt

P6.7c Vertragsanlage in der Oberfläche.

- Neuer Schreibtyp `NEUVERMIETUNG_ANLEGEN` (nur `admin`, zusätzlich `CONTRACT_WRITE_TOKEN`,
  im Script-Lock): legt für eine leerstehende Einheit einen Vertrag ohne Vorgänger an. Abgelehnt,
  wenn die Einheit einen laufenden Vertrag hat (dafür gibt es den Mieterwechsel) oder sich der
  Zeitraum mit einem früheren oder künftigen Vertrag überschneidet; Leerstands-Platzhalter
  zählen nicht. Nichts wird von früheren Verträgen der Einheit übernommen. Eine identische
  Wiederholung legt nichts doppelt an (Fingerabdruck in `MieterwechselProtokoll`, dort mit
  leerer `vertrag_alt_id`). Capability `new_lease_writes`.
- `MIETERWECHSEL_ANLEGEN` und `NEUVERMIETUNG_ANLEGEN` legen optional neue Personen mit an
  (`neue_personen`: `person_id`, `vorname`, `name`). Eine bestehende ID mit gleichem Namen gilt
  als bereits angelegt, mit anderem Namen als Konflikt. Text wird mit führendem Apostroph
  geschrieben, damit Sheets nichts umdeutet; Werte mit `=`, `+`, `-` oder `@` am Anfang werden
  abgewiesen. Bei einem Fehler werden auch die neuen Personen zurückgenommen. Ohne neue
  Personen bleibt der Fingerabdruck eines Mieterwechsels wie bisher.
- Kein Schemaschritt nötig.
- Frontend: Maske „Neuen Vertrag anlegen“ in der Vertragsansicht (`contract-create-ui.js`).
  Die gewählte Einheit bestimmt den Vorgang: laufender Vertrag → Mieterwechsel, sonst
  Neuvermietung; ein bereits angelegter Folgevertrag wird angezeigt. Haupt- und optionaler
  Mitmieter aus `Personen` oder neu mit Vor- und Nachname. Alle Vertragsfelder werden
  ausdrücklich gesendet, damit nichts vom Vorgänger übernommen wird. Vertrags- und Personen-IDs
  einmal je Entwurf (`cloudService.saveNewContract`, nie in der Offline-Queue). Allgemeinflächen
  sind nicht wählbar. Gegen ein Backend vor 4.8.20 meldet die Neuvermietung die nötige Version.
- Mock-Backend: Mieterwechsel und Neuvermietung laufen mit dem echten Code aus `Contracts.gs`.

## 4.8.19 · 2026-11-28 · ersetzt

P1.3b Rücksicherung aus einer Backup-Kopie und Vertrags-Token ohne frühen Abbruch.

- Neue Datei `Restore.gs`, nur im Editor ausführbar: `restoreFromBackup()` setzt die Tabelle
  vollständig auf die Kopie aus der Script-Property `RESTORE_BACKUP_ID` zurück. Voraussetzung
  sind `RESTORE_PRE_COPY_ID` und `RESTORE_BACKUP_FINGERPRINT` aus `prepareRestore()`
  (Backup-Projekt 1.1.0); die Kopie muss zum Fingerabdruck passen und die Tabelle per Hash
  noch der Vor-Restore-Kopie entsprechen. Schema-Prüfung vor dem ersten Schreiben,
  Formeln bleiben Formeln, Text wird nicht als Datum/Zahl neu gedeutet, Hash-Prüfung danach, Ansichten und Datenstempel werden erneuert.
  Dazu `restoreStatus()` und `cancelRestore()`.
- Zustandsautomat in `HV_RESTORE_STATE` (`prepared`, `running`, `failed`, `completed`,
  `abgebrochen`). Bei einem Fehler nach dem ersten Schreiben bleiben Wartungssperre und IDs für
  eine Wiederholung; gelöscht werden die IDs nur nach `completed` oder `cancelRestore()`.
- Wartungssperre in `doPost`: Während `running`/`failed` melden alle Schreibwege und auch
  `LESEN` `MAINTENANCE` mit `transient: true` (die Offline-Queue behält die Einträge; kein
  gemischter Stand wird gelesen oder zwischengespeichert). `LESEN` nimmt dafür den Script-Lock
  und prüft den Zustand erst darunter; bei belegtem Lock `MAINTENANCE` bzw. `LOCK_TIMEOUT`
  (vorübergehend). Lesen und Schreiben laufen damit nacheinander. Der tägliche View-Refresh
  setzt aus.
- Datenstempel werden bei Restore und `cancelRestore()` hart erneuert; scheitert das, bleibt
  der Restore `failed` mit Sperre und IDs bzw. der Abbruch ändert nichts.
- Vertrags-Token (`CONTRACT_WRITE_TOKEN`) wird in `Contracts.gs` mit `constantTimeEquals`
  verglichen (eigener Testblock in `tests/contracts.test.js`).
- **Keine neue Berechtigung:** `SpreadsheetApp.openById` fällt unter den Tabellen-Scope, den
  die Web-App bereits hat; kein `DriveApp`. Kein Schemaschritt nötig.
- Ablauf und Abnahme: `docs/backup-restore.md`, Abschnitt „Rücksicherung“.

## 4.8.18 · 2026-11-25 · ersetzt

Performance Schritt 3: Datenstand-Stempel und Zwischenspeicher im Backend.

- Je ein Stempel für Stammdaten (`DATEN`) und Verbrauchs-Views (`VERBRAUCH`) in den Script
  Properties (`HV_DATENSTAND_DATEN`, `HV_DATENSTAND_VERBRAUCH`). `DATEN` wird nach jedem
  Schreibvorgang über die App erneuert (auch bei Fehlern, nicht bei unbekanntem Typ),
  `VERBRAUCH` nach der Neuberechnung der Verbrauchs-Views (`updateVerbrauchViews()`).
  Manuelle Änderungen im Sheet (einfacher Trigger `onEdit`) erneuern den Stempel des
  betroffenen Blatts: `_view_verbrauch_*` → `VERBRAUCH`, alle anderen → `DATEN`. Beide
  laufen automatisch nach 6 Stunden ab.
- `stammdaten` und `verbrauch` liefern den Stempel als `_datenstand`. Schickt die App
  `known_stamp` mit dem aktuellen Stempel, antwortet das Backend `{ unchanged: true }`, ohne
  ein Blatt zu lesen.
- Die fertige `stammdaten`-Antwort wird gzip-komprimiert in Stücken unter 100 KB im
  `CacheService` abgelegt (Schlüssel enthält den Stempel, Ablauf nach 6 Stunden). Fehler im
  Zwischenspeicher sind unkritisch, dann wird wie bisher gelesen. Die Verbrauchs-Views
  (4 MB) werden bewusst nicht im Backend zwischengespeichert: In TEST war das Ablegen teurer
  als das Lesen und der CacheService hielt die Einträge nicht zuverlässig.
- Capabilities melden `datenstand: true`.
- **Keine neue Berechtigung:** kein `DriveApp`, nur `PropertiesService` (bereits genutzt),
  `CacheService` und `Utilities`. Kein Schemaschritt nötig.
- Grenze: Änderungen, die weder über die App noch als manuelle Bearbeitung im Sheet
  passieren (z. B. Skriptfunktionen im Editor, Sortieren, Zeilen einfügen ohne Werte),
  werden spätestens nach 6 Stunden sichtbar. Sofort: eine beliebige Zelle bearbeiten oder
  in `Code.gs` die Funktion `bumpDatenstandSafe` ausführen.
- Nach Review vor dem Merge (2026-11-25): Ein fehlgeschlagener Dashboard-Abruf verwirft die
  parallel geladenen Stammdaten nicht mehr; der lokale Stand wird nur mit allen Pflichtblättern
  gespeichert, angezeigt oder als „unverändert“ bestätigt; Zahlungsdialog, Storno, Import,
  Vertragsänderung und Prüfabschluss zeigen auf gespeichertem Stand einen Hinweis statt erst
  beim Speichern zu scheitern.
- Zweite Review-Runde: Pflichtblätter vollständig (inkl. `MieterhöhungsPrüfungen`,
  `Parameter`, `Fixkosten`; `Haustechnik` bewusst optional), Stammdaten werden ohne Warten
  auf ein langsames Dashboard übernommen, Verbrauchsstempel bei der Neuberechnung nur
  einmal geschrieben.
- Details, Messungen und Abnahme: `docs/performance.md`.

## 4.8.17 · 2026-11-25 · ersetzt

Performance-Paket Schritt 1: neue Lese-View `stammdaten` für den Startabruf. Sie liefert
nur die Blätter, die das Frontend nach dem Dashboard übernimmt (Objekte, Einheiten,
Personen, Verträge, Vertragsparteien, Mietanpassungen, MieterhöhungsPrüfungen, Zähler,
Zählerstände, Zahlungen, Parameter, Fixkosten, Haustechnik). Verbrauchs-Views, Kopien
und Migrationsblätter werden nicht mehr beim Start übertragen; die Verbrauchsansicht
lädt ihre Daten wie bisher bei Bedarf über `verbrauch`. In TEST sinkt die Antwort damit
von 5,1 MB auf rund 0,65 MB und die Antwortzeit um rund 40 bis 50 %. Die Capabilities
melden `stammdaten_view: true`.
Keine Schemaänderung, kein `prepareContractSchema()` nötig. Ältere Backends liefern
für die unbekannte View weiterhin alle Blätter, das Frontend bleibt kompatibel.

## 4.8.16 · 2026-11-20 · ersetzt

P6.6d erweitert die zentrale Mieterhöhungsprüfung um drei getrennte Termine:
interne Wiedervorlage, frühestes Erhöhungsverlangen und früheste angenommene
Wirksamkeit. Für Wohnraum werden Kappungsgrenze und Vergleichsmiete getrennt
angezeigt; Objekte können zeitbezogene Kappungsgrenzen konfigurieren, wobei
20 % nur als ausdrücklich gekennzeichneter Standardwert verwendet werden.
Für normale Mieterhöhungen wird die früheste Wirksamkeit ab dem dritten
Kalendermonat nach dem Verlangen dargestellt; die Indexmiete bleibt beim
übernächsten Monat.
Gewerbeverträge erhalten eine eigene, standardmäßig fünfjährige Prüfregel.
Erhöhungstypen und fehlende Stammdaten werden nicht mehr stillschweigend
vereinheitlicht. Der Prüfabschluss unterstützt eine optionale Notiz und eine
individuelle Wiedervorlage, die in die Signatur der Prüfung einfließt.
Gemergt mit PR #54. Für 4.8.16 müssen `prepareContractSchema()` und danach eine neue
Backend-Version bereitgestellt werden; die zusätzlichen Regelspalten werden im Blatt
`Objekte` angelegt. TEST `@10`, PROD `@45` am 2026-11-24 nach `prepareContractSchema()`
und Sheet-Sicherung; Abnahme in der App (Prüfung abschließen und wieder öffnen).

## 4.8.15 · 2026-11-20 · ersetzt

P6.6c: Prüfabschlüsse für Mieterhöhungen werden im eigenen Backend-Blatt
`MieterhöhungsPrüfungen` statt nur im Browser gespeichert. Der Status enthält die
aktuelle Erinnerungs-Signatur, den erfassenden Geräte-Akteur, Abschlussdatum und eine
Wiedervorlage zwölf Monate später. Gemergt mit PR #53; für 4.8.15 muss
`prepareContractSchema()` erneut ausgeführt und das neue Blatt angelegt werden. Nicht
einzeln bereitgestellt; wird mit 4.8.16 ausgerollt.

## Frontend- und Betriebsmeilensteine ohne Backend-Versionserhöhung

- Performance Schritt 2b (2026-11-25, lokal): Verbrauchsdaten werden ebenfalls lokal
  gespeichert, nach dem Start im Hintergrund vorgeladen (nur ohne oder mit mehr als 6 Stunden
  altem Stand) und beim Öffnen des Reiters sofort angezeigt. Erstes Öffnen ohne Speicher zeigt
  eine Ladeanzeige. Keine Backend-Änderung.
- Performance Schritt 2 (2026-11-25, lokal): Sofortstart aus einem lokalen Zwischenspeicher
  (IndexedDB, je Umgebung, ohne Verbrauchsdaten). Bis frische Daten da sind, sind Zahlungen,
  Vertragsänderungen und Prüfabschlüsse gesperrt; Zählerstände bleiben erfassbar. Ein
  abgelehnter Zugangsschlüssel und „Lokale Daten löschen“ entfernen den gespeicherten Stand.
  Keine Backend-Änderung.
- PR #35 (2026-11-10): GitHub-Pages-Auslieferung, getrennte TEST-/PROD-Profile,
  sichtbarer Umgebungsschalter und PWA-/Home-Screen-Grundlage.
- PR #36 (2026-11-10): Fehlende `environment-service.js` in das Pages-Artefakt aufgenommen.
- PR #37 (2026-11-11): Pages-Asset-Prüfung, JavaScript-Syntaxprüfung und `git diff --check`
  in CI ergänzt.
- P6.1 (2026-11-14, PR #41, in `main`): weiche Dublettenwarnung vor manueller
  und CSV-Zahlungsübernahme. Keine Backend- oder Schemaänderung; der PROD-Test
  beschränkte Schreibvorgänge auf das isolierte Objekt `TEST`.
- P6.3 (2026-11-15, PR #43, in `main`): historische
  monatliche Sollbeträge werden aus den dokumentierten `Mietanpassungen`-Snapshots
  abgeleitet und in Monatsstatus, Zahlungseingangsdialog und Überzahlungsverteilung
  verwendet. Keine Backend- oder Schemaänderung; ein Apps-Script-Deployment ist nicht
  erforderlich.
- PR #48 (2026-11-19): Frontend-Teil von P6.2 (gemeinsame Zahlungsregeln) und
  PROD-Zahlungsbaseline; das zugehörige Backend 4.8.14 war bereits bereitgestellt.
- PR #49 (2026-11-19): QA-Härtung der P6.2-Abnahme und der Baseline-Prüfung.
- PR #50 (2026-11-19): P6.6 interne Mieterhöhungs-Prüfübersicht (siehe Eintrag
  „Frontend P6.6“).
- PR #52 (2026-11-20): nur Doku-Nachtrag; P6.6c (synchronisierter Prüfstatus mit
  Wiedervorlage) als Folgepaket vorgemerkt, keine Funktionsänderung.
- P6.6b (2026-11-20, PR #51): Die Mieterhöhungsübersicht bündelt offene Prüfungen
  objektübergreifend, zeigt Informationsfälle eingeklappt und springt beim Öffnen
  eines Vertrags sichtbar zum Editor. Die zunächst lokale Arbeitsmarkierung wird
  mit P6.6c durch den geräteübergreifenden Backend-Status ersetzt.

Diese Einträge ändern die Apps-Script-Version nicht. Welche Version bereitgestellt ist,
steht in der Deployment-Historie oben.

## Frontend P6.6 · 2026-11-19 · main

Interne Prüfübersicht für mögliche Mieterhöhungen. Die Berechnung liegt zentral in
`contractService.rentIncreaseReminder()` und zeigt je Vertrag die letzte dokumentierte
Anpassung, den frühesten internen Prüfungstermin, die Anpassungsart und einen Status.
Fehlende Indexbasis, fehlende Staffeltermine und unvollständige Historien werden als
`Prüfung erforderlich` sichtbar. Die Funktion schreibt keine Vertragsdaten und versendet
keine Benachrichtigungen. Ein Apps-Script-Deployment ist für dieses Paket nicht nötig;
der Stand benötigt kein Apps-Script-Deployment.

## 4.8.14 · 2026-11-18 · ersetzt

P6.2: Gemeinsame Zahlungsregeln für Browser, Apps Script und den synthetischen Mock.

- `apps-script/PaymentRules.js` normalisiert Zahlungsarten, Beträge, fachliche Monate,
  Legacy-Zahlungen, explizites Guthaben und Storno-Metadaten an einer Stelle.
- Leere oder ungültige Beträge werden im echten Apps-Script-Schreibweg abgewiesen;
  deutsche Tausenderpunkte wie `1.250` werden als 1.250 EUR interpretiert. Beträge mit
  mehr als zwei relevanten Nachkommastellen werden nicht still gerundet. Ein bei einer
  Kaution mitgesendeter Mietmonat wird verworfen.
- Die Monatsstatusberechnung verwendet dieselbe Cent-Toleranz und dieselben Regeln für
  Kaution, Erstattung, Storno und Verspätung.
- `payment-ui.js`, `Code.gs` und `tools/mock-backend-server.mjs` verwenden die gemeinsame
  Quelle; der Apps-Script-Schreibweg bleibt idempotent und lock-/schema-geschützt.
- Lokal geprüft: 550 Tests in 21 Testdateien sowie Asset-Prüfung, Syntaxprüfung und
  `git diff --check` erfolgreich. Der Mock-Server wurde zusätzlich per HTTP mit Retry,
  ID-Konflikt und Storno-Metadaten geprüft.
- Die echte TEST-Abnahme lief am 2026-11-18 mit 25 grünen Checks auf TEST-Vertrag 35;
  Persistenz nach Reload, Retry, Teil-/Überzahlung, Kaution, Erstattung, Storno und
  deutsche Betragsgrenzen sind geprüft. Die Testbuchungen wurden per Storno neutralisiert.
- Die bestehende PROD-Bereitstellung wurde am 2026-11-18 auf 4.8.14 aktualisiert;
  URL und Deployment-ID bleiben unverändert. Dieser Eintrag beschreibt das Backend;
  der Frontend-Teil von P6.2 wird erst mit dem Merge von PR #48 und dem anschließenden
  GitHub-Pages-Deploy produktiv. 4.8.13 ist der dokumentierte Rollback-Stand.
- PR #48 wurde am 2026-11-19 gemergt; der Frontend-Teil ist seitdem über GitHub Pages
  veröffentlicht.

## 4.8.13 · 2026-11-17 · ersetzt

P6.7b: Serverseitige Grundlage für einen sicheren Mieterwechsel.

- Ein Mieterwechsel schließt den bisherigen aktiven Vertrag am Tag vor dem neuen
  Mietbeginn, legt einen neuen Vertrag mit eigener `vertrag_id` an und verknüpft die
  neuen Vertragsparteien.
- Der Vorgang läuft als Admin-only-Schreibtyp `MIETERWECHSEL_ANLEGEN` im bestehenden
  Apps-Script-Lock, prüft den erwarteten Vertragsstand und validiert die Zeiträume vor
  dem ersten Schreiben.
- Wiederholungen mit derselben neuen Vertrags-ID werden idempotent bestätigt; abweichende
  Daten, Überschneidungen, unbekannte Personen oder fehlende Stammdaten werden abgewiesen.
- `aktiv` wird aus Start- und Enddatum abgeleitet, `kaution_ist` wird nicht aus dem Client
  übernommen und doppelte Vertragsparteien werden abgewiesen. Eine Neuvermietung ohne aktiven
  Vorgänger bleibt als eigenes Folgepaket abgegrenzt.
- Die aktive Mieter-View kann über `installDailyViewTrigger()` täglich aktualisiert werden.
  Der installierte Handler `refreshAktiveMieterViewDaily()` verwirft das Trigger-Ereignisobjekt
  und serialisiert den vollständigen Refresh mit dem Script-Lock.
  Ein append-only `MieterwechselProtokoll` hält den Fingerabdruck der normalisierten
  Anlageanfrage für belastbare Retries fest.
- Der Schreibweg enthält einen Rollback für Fehler beim Anhängen der neuen Vertrags- oder
  Parteienzeilen. Eine UI-Maske für das Anlegen des Wechsels ist bewusst ein Folgepaket.
- TEST läuft auf Deployment `@8`, PROD auf Deployment `@43`; die bestehenden URLs bleiben
  unverändert. `prepareContractSchema()` und `installDailyViewTrigger()` wurden in beiden
  Umgebungen ausgeführt und geprüft. Der Status wurde nach der PROD-Bereitstellung auf
  `produktiv` gesetzt.

## 4.8.12 · 2026-11-13 · ersetzt

Korrektur der fachlichen Mietmonate im Zahlungs-Schreibweg.

- Neue `mietmonat`-Werte werden im Apps Script nach dem Anhängen nochmals als Text
  im Format `YYYY-MM` geschrieben.
- Die UI interpretiert aus Google Sheets gelieferte ISO-Datumswerte in der Zeitzone
  `Europe/Berlin`, damit ein Monatswechsel um Mitternacht nicht falsch zugeordnet wird.
- Die bestehende TEST-Bereitstellung wurde aktualisiert; `vertrag_capabilities` liefert
  `payment_schema_ready: true`.
- Nach PR #39 wurde die bestehende PROD-Bereitstellung mit Apps Script 4.8.12 aktualisiert
  (Deployment-Version `@42`, unveränderte URL). Der PROD-Endpunkt wurde anschließend
  lesend geprüft; es wurde kein produktiver Zahlungseingang geschrieben.

## 4.8.11 · 2026-11-12 · ersetzt

P6-Hardening-Follow-up für historische Stornos und vorübergehende Netzfehler.

- Ein Storno einer historischen Zahlung ohne `mietmonat` und ohne Zahlungsgruppe erhält
  den fachlichen Monat aus dem ursprünglichen Eingangsdatum. Kautionen und bewusstes Guthaben
  bleiben ohne Mietmonat.
- Storno-Metadaten werden vor der Idempotenzprüfung normalisiert; derselbe Retry wird auch bei
  abweichenden Client-Metadaten als bereits vorhanden erkannt.
- Ein transienter Fehler beim Capability-Preflight blockiert den bestehenden Queue-fähigen
  Schreibweg nicht mehr.
- Die lokale UI-Anzeige ordnet ein Storno einer historischen Zahlung ohne `mietmonat` sofort
  dem effektiven Originalmonat zu; ein Reload ist dafür nicht mehr erforderlich.
- Für lokale TEST-Abnahmen kann ein ignoriertes `runtime-secrets.js` den TEST-Schlüssel
  bereitstellen; GitHub Pages übernimmt diese Datei nicht und PROD bleibt ohne lokalen Schlüssel.
- Die Version war in der bestehenden TEST-Bereitstellung veröffentlicht und wurde durch
  4.8.12 ersetzt.

## 4.8.10 · 2026-11-12 · ersetzt

P6-Hardening-Follow-up für wiederholbare Zahlungsaktionen.

- Storno-Metadaten werden im Backend aus der Originalzahlung übernommen, damit Mietmonat,
  Zahlungsgruppe und Gegenart nicht durch einen fehlerhaften Client abweichen.
- `mietmonat` wird auch im Frontend bei Google-Sheets-Datumswerten zu `YYYY-MM` normalisiert.
- Die Schema-Vorbereitung formatiert die gesamte vorhandene Spalte als Text, auch wenn das
  Blatt noch keine Datenzeile enthält.
- Zahlungsabsichten behalten ihre IDs bei einem fehlgeschlagenen Retry; Aufteilungen bleiben
  nach einem Fehler im Dialog erhalten.
- Capability-Abfragen werden kurzzeitig gecacht, damit ein vorübergehender Netzfehler nicht
  vorzeitig den Offline-Schreibweg verhindert.
- Die Version ist noch nicht in Apps Script bereitgestellt.

## 4.8.9 · 2026-11-12 · ersetzt

P6-Hardening für den Zahlungsweg.

- Historische Zahlungen mit leerem `mietmonat` bleiben dem Eingangsmonat zugeordnet;
  bewusstes Guthaben wird nur über eine vorhandene `zahlungsgruppe_id` erkannt.
- Stornos benötigen eine vorhandene Originalzahlung, denselben Vertrag und den exakt
  umgekehrten Betrag. Eine Originalzahlung kann nur einmal storniert werden.
- Zahlungsarten und Mietmonate werden serverseitig validiert und Mietmonate als
  `YYYY-MM` normalisiert.
- `vertrag_capabilities` meldet `payment_schema_ready` und fehlende Spalten, bevor die
  UI einen Zahlungs-Schreibvorgang startet.
- Die UI verwendet pro Nutzeraktion neue Zahlungs- und Gruppen-IDs; ein Storno bleibt
  über `Storno_<zahlung_id>` idempotent.
- Der lokale CSV-Import übernimmt den fachlichen Mietmonat aus `YYYY-MM` im
  Verwendungszweck oder schlägt den Eingangsmonat vor; vor der Übernahme bleibt er editierbar.
- Die Fristprüfung vergleicht Kalendertage statt Uhrzeiten; am Fälligkeitstag bleibt ein
  offener Monat bis zum Tageswechsel offen.
- Die Version ist noch nicht in Apps Script bereitgestellt.

## 4.8.8 · 2026-11-11 · ersetzt

Aufteilung von Überzahlungen auf Mietmonate.

- Der Zahlungsweg akzeptiert `zahlungsgruppe_id` als gemeinsame Kennung für mehrere
  append-only Teilbuchungen eines tatsächlichen Eingangs.
- Ein nicht zugeordneter Rest kann als Guthaben ohne `mietmonat` gespeichert werden.
- Die Version ist noch nicht in Apps Script bereitgestellt; die Spalte muss im Blatt
  `Zahlungen` vorhanden sein.

## 4.8.7 · 2026-11-11 · ersetzt

Vertragsspezifische Zahlungsfristen für die Mieteingangsansicht.

- `Vertraege` kann `zahlungsziel_typ` (`WERKTAG` oder `KALENDERTAG`) und
  `zahlungsziel_wert` speichern.
- Die bestehende Mieteingangslogik kann damit den 3. Werktag oder einen individuell
  vereinbarten Kalendertag auswerten; Wochenenden und bundesweite Feiertage werden bei
  Werktagen übersprungen.
- Die Version ist noch nicht in Apps Script bereitgestellt. Die beiden neuen Spalten
  werden ausschließlich über die explizite Schema-Vorbereitung ergänzt.

## 4.8.6 · 2026-11-11 · ersetzt

Manuelle Mieteingänge und der erste CSV-Import werden vorbereitet.

- Der Schreibweg `ZAHLUNG` ist über `zahlung_id` idempotent: dieselbe Buchung wird
  bestätigt, aber nicht doppelt angelegt; eine abweichende Wiederverwendung der ID
  wird als Konflikt abgewiesen.
- Stornos werden als negative append-only Gegenbuchungen mit eigener ID gespeichert.
- Der Frontend-Paketstand enthält die Monatsmatrix, Teilzahlungen, Überfälligkeit,
  Rückgängigmachen, fachliche Mietmonate und lokale CSV-Zuordnungsvorschläge.
- Kautionen werden separat gegen `kaution_soll` ausgewertet; Erstattungen sind negative
  Buchungen. Der keyfreie Mock enthält mehrere Entenhausen-Personas für die Abnahme.
- Diese Version ist noch nicht in Apps Script bereitgestellt. Vor dem Merge und Deploy
  laufen Backend- und UI-Regressionstests gegen Mock-Daten.

## 4.8.5 · 2026-11-10 · ersetzt

Fail-closed-Zugriffsschutz und Geräteschlüssel mit Rollen. Details: `docs/access-control.md`.

- Ohne konfigurierte Schlüssel werden weder GET noch POST-Datenzugriffe zugelassen.
- `APP_ACCESS_KEYS_JSON` unterstützt mehrere benannte Geräte mit den Rollen `admin` und `erfassen`.
- `admin` darf Vertrags- und Indexänderungen ausführen; `erfassen` darf Zählerstände und Zahlungen erfassen.
- `APP_ACCESS_KEY` bleibt als einzelner Admin-Fallback für den kontrollierten Übergang kompatibel.
- PROD wurde als neue Version der bestehenden Bereitstellung aktualisiert (Deployment-Version 41); die URL blieb unverändert.
- TEST wurde als getrennte Bereitstellung aktualisiert (Deployment-Version 5) und verwendet eigene Script Properties und synthetische Daten.
- Anonyme GET-Aufrufe gegen TEST und PROD wurden nach dem Deploy mit `UNAUTHORIZED` geprüft.

## 4.8.4 · 2026-10-30 · ersetzt

Offline-Queue verlustfrei, Konflikte sichtbar, Korrekturen protokolliert. Details: `docs/offline-sync-und-korrekturen.md`.

- Zählerstände sind idempotent: gleiche `stand_id` mit gleichem Wert zählt als bereits gespeichert (Wiederholung aus der Offline-Queue erzeugt keine Dopplung).
- Gleiche `stand_id` mit anderem Wert ergibt `CONFLICT` (alter und neuer Wert in der Antwort), es wird nichts geschrieben.
- Korrekturfenster: Ein abweichender Wert bis 15 Minuten nach dem letzten Wert desselben Zählers ergibt ebenfalls `CONFLICT` (`art: NAHE_ABLESUNG`, mit Abstand in Minuten), damit ein Minutenwechsel beim Tippfehler die Korrektur nicht verhindert. `neueAblesung: true` speichert den Wert ausdrücklich als zusätzliche Ablesung.
- Überschreiben nur mit `ueberschreiben.grund` (mind. 3 Zeichen). Jede Überschreibung steht mit altem Wert, neuem Wert, Grund, Art und Zeitpunkt im Blatt `Zaehlerstand_Korrekturen`; das Blatt wird beim ersten Überschreiben automatisch angelegt (keine Schema-Vorbereitung nötig).
- Lock-Timeout wird als `LOCK_TIMEOUT` mit `transient: true` gemeldet, damit der Client den Eintrag erneut versucht statt ihn als abgelehnt zu markieren.
- Überschreiben protokolliert zuerst und ändert danach (keine Änderung ohne Protokoll).
- Neue Leseansicht `zaehlerstaende` für gezieltes Nachladen der Zählerstände.
- Frontend: Offline-Speicherung gilt nur als erfolgreich, wenn der Eintrag nachweislich im `localStorage` liegt (sonst Fehler `QUEUE_WRITE_FAILED`). Nur `status: success` gilt als gespeichert; leere oder unklare Antworten führen zum sicheren Wiederholen statt zu einer Erfolgsmeldung.
- Frontend: Zeitlimit für Abrufe, begrenzte automatische Wiederholung, zusätzliche Auslöser (Zurückkehren zur App, Button auch bei „offline“). Die Queue wird beim Laden vor dem Lesen gesendet.
- Frontend: Nur bestätigte Werte stehen im Datenbestand; nach dem Speichern und Synchronisieren werden die Zählerstände aus der Datenbank nachgeladen. Abgelehnte Einträge werden nie von selbst erneut gesendet.
- Frontend: Zeitgesteuerte Wiederholungen und die Rückkehr zur App senden unabhängig von `navigator.onLine` (weiterhin begrenzt, kein Dauer-Polling).
- Frontend: Bei Eingaben mit mehreren Zählerständen markiert die Anzeige die Konflikte, und die Dialoge zum Überschreiben, Speichern als neue Ablesung und Verwerfen nennen die betroffenen Zählerstände und deren Anzahl.
- Frontend: Eine beschädigte Offline-Queue wird nicht als leer behandelt und nicht überschrieben. Sie wird dauerhaft angezeigt; „Sichern und zurücksetzen“ legt eine geprüfte Sicherung an (zuerst alle sichern, dann alle Originale entfernen; Teilfehler werden genau gemeldet). Speichern meldet `QUEUE_CORRUPT`.
- Reihenfolge beim Einspielen: zuerst Backend 4.8.4, dann das Frontend. Ein älteres Frontend läuft mit 4.8.4 weiter (Konflikte erscheinen dort als Fehlermeldung).

## 4.8.3 · 2026-10-29 · ersetzt

Zeitzone der Verbrauchszeitpunkte korrigiert.

- `berechnet_am` wird explizit in `Europe/Berlin` formatiert.
- Sommer- und Winterzeit werden automatisch korrekt berücksichtigt.
- Die Anzeige bleibt für Nutzer bei `DD.MM.YYYY HH:MM` ohne Serverzeit- oder UTC-Verschiebung.

## 4.8.2 · 2026-10-29 · ersetzt

Zeitstempel der Verbrauchsdaten korrigiert.

- `berechnet_am` enthält jetzt Datum und Uhrzeit im Format `YYYY-MM-DD HH:mm`.
- Die Web-App kann damit den tatsächlichen Berechnungszeitpunkt eindeutig anzeigen.

## 4.8.1 · 2026-10-29 · ersetzt

Geschützte Nutzeraktion zum Aktualisieren der materialisierten Verbrauchsviews vorbereitet.

- Neue Backend-Aktion `VERBRAUCH_VIEWS_AKTUALISIEREN`; sie läuft nur nach erfolgreicher
  `APP_ACCESS_KEY`-Prüfung und ruft `updateVerbrauchViews()` auf.
- Das Frontend bietet im Tab `Verbrauch` einen expliziten Aktualisieren-Button und lädt die
  Views nach erfolgreicher Neuberechnung neu.
- Die erfolgreiche Backend-Antwort enthält den Berechnungszeitpunkt; dieser wird neben dem
  Button als „Verbrauchsviews zuletzt aktualisiert“ angezeigt.
- Vor dem produktiven Apps-Script-Deploy bleibt 4.8.0 die produktive Version.

## 4.8.0 · 2026-10-29 · ersetzt

Zugriffsschutz produktiv bereitgestellt. Ablauf und Rollback: `docs/access-control.md`.

- Script Property `APP_ACCESS_KEY` schützt Lesen und Schreiben (Zähler, Zahlungen, Verträge).
- Lesen per POST (`typ: LESEN`); GET liefert mit gesetztem Schlüssel keine Daten mehr.
- Schreibtypen per Erlaubnisliste; unbekannte Typen schreiben nichts mehr (vorher landete jede
  unbekannte Anfrage als Zeile in `Zaehlerstaende`).
- Ohne gesetzten Schlüssel gilt der Übergangsmodus (Verhalten wie 4.7.0); das Frontend warnt dann.
- Passend dazu im Frontend (eigener PR, erst nach dem Backend einspielen): Eingabedialog für den
  Schlüssel, Lesen per POST, Offline-Queue verliert keine abgelehnten Einträge mehr.
- Produktiv geprüft: alter GET-Lesezugriff liefert `UNAUTHORIZED`; Lesen und Schreiben über die
  geschützte Web-App funktionieren mit `APP_ACCESS_KEY`.

## 4.7.0 · 2026-10-21 · ersetzt

Deployt am 2026-10-22 (PR #16), zusammen mit 4.6.4. Git-Tag `v4.7.0` (Commit `c670676`). Schema vorbereitet,
`CONTRACT_WRITE_TOKEN` gesetzt, Speichern und Überschreiben von Vertragsdaten
im Produktivsystem geprüft.

- Vertragsfelder (Dokumentlinks, NK-Teilbeträge, Indexbasis) und Tabelle `Mietanpassungen`.
- Geschützter Vertrags-Schreibweg (`Contracts.gs`, `ContractService.js`) mit
  Standvergleich und Historie; `?view=vertrag_capabilities`.
- Vor der Nutzung nötig: `prepareContractSchema()` manuell ausführen und Script
  Property `CONTRACT_WRITE_TOKEN` setzen. Siehe `docs/contracts-index-plan.md`.

## 4.6.4 · 2026-07-15 · ersetzt

- `stand_id` für neue UI-Eingaben im kurzen Format `ST_{zaehler_id}_{YYYY-MM-DD HH:mm}`.
- Wurde nicht einzeln deployt, sondern ging am 2026-10-22 zusammen mit 4.7.0 live.
  Ältere `stand_id`s behalten das lange Format.

## 4.6.3 · 2026-07-04 · ersetzt

- Bilanzview `_view_verbrauch_bilanz_jahr` für fachlich berechnete Jahreskennzahlen.
- Produktiv bis 2026-10-22.

## 4.6.2 · 2026-07-02 · ersetzt

- Preview-/Report-/Apply-Migration für kanonische Zählerstand-Identitäten.

## 4.6.1 · 2026-06-29 · ersetzt

- Verbrauchsviews ordnen eindeutige historische Zählerstand-IDs kanonischen Zähler-Stammdaten zu.
- Audit-View für fehlende, abweichende oder nicht auflösbare Verbrauchsdaten.

## 4.6.0 · 2026-06-29 · ersetzt

- Materialisierte Verbrauchsviews für Monats- und Jahreswerte (`updateVerbrauchViews`).

## 4.5.2 · 2026-06-28 · ersetzt

- LOK-`zaehler_id` einheitgebunden (`Z_{einheit_id}_{medium}`), alte Kurz-IDs deaktiviert.

## 4.5.1 · 2026-06-28 · ersetzt

- LOK Wohnung 10 in `LOK_WE_10_A`, `LOK_WE_10_B`, `LOK_WE_10_S` aufgeteilt;
  `ensureLokStructureData` legt fehlende LOK-Einheiten an.

## 4.5.0 · 2026-06-28 · ersetzt

- LOK-Zählerstruktur und Eingangs-Stammdaten.

## 4.4.6 · 2026-06-28 · ersetzt

- Historische Doppelwerte als Zählerstand plus berechneter Verbrauch aufgelöst.

## 4.4.5 · 2026-06-28 · ersetzt

- Duplikat-Report für die `stand_id`-Migration.

## 4.4.4 · 2026-06-27 · ersetzt

- Virtueller Warmwasser-Gesamtzähler für historische Werte.

## 4.4.3 · 2026-06-27 · ersetzt

- Bekannte fehlerhafte Bestands-Mappings per Override aufgelöst.

## 4.4.2 · 2026-06-27 · ersetzt

- Migration lernt eindeutige `zaehler_id`/`einheit_id`-Mappings aus `Zaehlerstaende`.

## 4.4.1 · 2026-06-27 · ersetzt

- Report-Sheet für die `stand_id`-Migrationsanalyse.

## 4.4.0 · 2026-06-27 · ersetzt

- Preview-/Apply-Migration für Bestands-Zählerstände.

## 4.3.1 · 2026-06-27 · ersetzt

- Zeitzonenstabiles Parsing von JavaScript-Date-Strings für `stand_id`.

## 4.3.0 · 2026-06-27 · ersetzt

Zusammengefasst mit 4.2 (wurden gemeinsam eingecheckt, nicht einzeln versioniert):

- `stand_id` nutzt zusammengesetzte Zähleridentität.
- Testbereich für Produktivtests erweitert; produktive Testzähler auf Wasser,
  Allgemein und Öl erweitert.
- `_view_aktive_mieter` nutzt `hauptperson_id` als Fallback.
