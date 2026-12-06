# Roadmap Hausverwaltung

Verbindliche Übersicht über Prioritäten, offene Pakete und getroffene Entscheidungen.
Was bereits gilt, steht in [`PROJECT_STATE.md`](PROJECT_STATE.md); Backend-Änderungen und
Deployments stehen im [`CHANGELOG.md`](CHANGELOG.md). Die frühere, ausführliche Fassung mit
allen erledigten Paketen steht unverändert in
[`docs/archiv/roadmap-bis-2026-11-20.md`](docs/archiv/roadmap-bis-2026-11-20.md).

## Arbeitsregeln

- Jedes Paket erhält einen eigenen Branch und Pull Request. Große Pakete werden in kleine,
  einzeln prüfbare und rückgängig machbare PRs geschnitten.
- Jedes Paket nennt Ziel, Scope, Nicht-Ziele und Abnahmekriterien.
- Doku-Änderungen gehören in denselben PR wie die Änderung, die sie betreffen.
- Erledigte Punkte werden aus dieser Liste entfernt, sobald ohnehin der nächste PR ansteht;
  dafür wird kein eigener Doku-PR angelegt. Die Historie steht im CHANGELOG und in `docs/`.
- Schätzwerte (Fortschreibungen, Jahresrest, Tankbilanz, Restreichweite) werden in der UI als
  Schätzung gekennzeichnet und nicht mit Messwerten vermischt.

## Priorisierte nächste Pakete

### 1. P1.3 Backup und Restore

**Ziel:** Wenige, brauchbare Sicherungen mit einem tatsächlich getesteten Restore.

- Umgesetzt im eigenen Backup-Projekt `apps-script-backup/` (Ablauf in
  `docs/backup-restore.md`): Wochen-Trigger nur bei geändertem Datenbestand, höchstens drei
  automatische Kopien mit gestaffeltem Alter, manuelle Kopien außerhalb der Rotation,
  privater Drive-Ordner mit Freigabeprüfung, Restore-Test in eine separate Testdatei.
- TEST eingerichtet und Restore-Test bestanden (2026-11-27, Protokoll in
  `docs/backup-restore.md`). PROD eingerichtet am 2026-11-30: erste Kopie, `UNCHANGED` beim
  zweiten Lauf, Restore-Test ohne Abweichungen. Die Rotation zeigt sich real erst nach einigen
  Sonntagsläufen.
- P1.3b Rücksicherung (Backup-Projekt 1.1.0, Backend 4.8.19): Auswahl der Kopie über die
  Datei-ID, Vorbereitung im Backup-Projekt (`prepareRestore`), Schreiben nur in der Web-App
  (`Restore.gs`) mit Zustandsautomat und Wartungssperre. Reihenfolge vor PROD: manuelle
  TEST-Sicherung, Restore-Test mit Stichprobe abschließen, TEST-Deploy 4.8.19, vollständige
  Restore-Abnahme in TEST, PROD nach separater Freigabe. Stand 2026-11-30: Rücksicherung in TEST
  erfolgreich; der Fehlerfall mit Wiederholung wurde bewusst nicht real provoziert (Restrisiko,
  `docs/backup-restore.md`). Backend-Teil mit 4.8.20 in PROD; Backup-Projekt 1.1.0 in PROD
  eingerichtet.
- Vertrags-Token mit `constantTimeEquals` vergleichen: in 4.8.19 enthalten.
- Entschieden am 2026-11-30 (Product Owner): Das Repository bleibt öffentlich, die PROD-Bereitstellung
  wird nicht rotiert. Die PROD-URL ist ohne Zugangsschlüssel wertlos (`UNAUTHORIZED`) und steht
  ohnehin in der ausgelieferten `runtime-config.js`; alle älteren URLs aus der Git-Historie sind
  nicht mehr erreichbar. Datei-, Ordner- und Script-IDs kommen nie ins Repository, nur in
  `config.local.js` und die Script-Eigenschaften.

**Nicht-Ziel:** tägliche Kopierflut, automatische Wiederherstellung der Produktion oder
Rücksicherung einzelner Blätter.

### 2. P6.7c Vertragsanlage in der Oberfläche

**Ziel:** Neue Verträge ohne direkten API-Aufruf anlegen.

- Eingabemaske für den vorhandenen Schreibweg `MIETERWECHSEL_ANLEGEN`.
- Eigener, idempotenter Schreibweg für die Neuvermietung einer leerstehenden Einheit
  (kein aktiver Vorgänger) mit Zeitraumprüfung.
- Abnahme mit den Entenhausen-Fixtures in TEST und im PROD-Testobjekt `TEST`.
- Stand 2026-11-30: Backend 4.8.20 in TEST als `@17` bereitgestellt und die Maske „Neuen Vertrag
  anlegen“ (Mieterwechsel und Neuvermietung in einer Maske, neue Personen mit Vor- und Nachname)
  vollständig im TEST-Objekt abgenommen. Die Ergebnisse stehen im P6.7-Testplan. PR #74 gemergt,
  Backend 4.8.20 in PROD als `@48` (enthält 4.8.19), Schema vorbereitet, Vertragsanlage in PROD
  erfolgreich geprüft.

### 3. UX-1 bis UX-3 Fehlermeldungen und Eingaben

**Ziel:** Fehler sind lesbar, zeigen auf das betroffene Feld und sagen, was zu tun ist.
Befunde und Pakete: `docs/ux-check-20261201.md`. Freigegeben am 2026-12-01. UX-1 (Ladehinweis und
Meldung gleichzeitig lesbar, Zugangsschlüssel-Hinweis, Erhöhungstyp am Feld, Zahlungsziel
vorbelegt) umgesetzt; UX-2 (Feldbezug, verständliche Texte) in PROD (Backend 4.8.23); UX-3 (Suchfelder statt Auswahllisten) in Arbeit.

### 4. P6.8 Mietänderung mit Wirksamkeitsdatum

**Ziel:** Mietänderungen, Indexanpassungen und Staffeln mit „gilt ab“ erfassen, auch im Voraus
und rückwirkend. Plan und Entscheidungen des Product Owners: `docs/p6-8-mietaenderung-wirksamkeit.md`.
Das Cockpit (P6.8d) ist optional und wird erst nach Erklärung des Konzepts umgesetzt.
Stand 2026-12-02: P6.8a (Backend 4.8.24, „Miete ändern“, Korrektur, Stornieren, tägliche Übernahme)
liegt als PR vor; P6.8b (Saldo) bis P6.8d folgen.

### 5. UX-Konzept für die ganze App (Entwurf)

**Ziel:** Jeder Klick antwortet sichtbar, keine Browser-Dialoge, eine Aufgabe pro Ansicht, groß
und deutlich (ein Nutzer ist über 80). Entwurf mit Befunden, Grundsätzen, neuem Aufbau und Paketen
UX-4 bis UX-7: `docs/ux-konzept.md`. Umsetzung erst nach Freigabe durch den Product Owner.

## Weitere offene Pakete

Noch nicht priorisiert; Reihenfolge wird vor Beginn mit dem Product Owner festgelegt.

- **UX-7b Zähler fällig und Ablese-Ansicht:** Karte „Zähler fällig“ auf der Startseite nach
  Kalenderzeitraum und `ablese_intervall_monate` (je Haus, Standard monatlich; je Zähler
  anpassbar; leer oder `0` = wie das Haus bzw. monatlich, `nie` = nicht ablesen). Ablese-Ansicht je Zähler: Zeitpunkt wählbar statt immer
  „jetzt“, Vorgabe der führenden Stellen, Verbrauchs-Feedback seit der letzten Messung,
  scrollbarer Verlauf. Einzelheiten und Vorbild EHW+: `docs/ux-konzept.md` 4.4.
- **Zählerfotos:** Foto je Zähler als Orientierungshilfe in der Ablese-Ansicht; Ablage in Drive
  und Schreibfunktion im Backend (PROD-Freigabe nötig).
- **QR-Codes an Zählern:** je Zähler ein Aufkleber mit QR-Code, der die App direkt in der
  Ablese-Ansicht dieses Zählers öffnet (Link mit `zaehler_id`, kein Schlüssel im Code).
  Druckbogen je Haus aus der App. Vorher klären: Die Kamera öffnet Links auf dem iPhone in
  Safari, nicht in der zum Home-Bildschirm hinzugefügten App, und dort fehlt ggf. der
  Zugangsschlüssel (siehe P1.2b); alternativ Scanner in der App (iOS-Safari kennt
  `BarcodeDetector` nicht, braucht also eine kleine Bibliothek). Setzt die Ablese-Ansicht je
  Zähler aus UX-7b voraus.
- **P1.2b Restabnahme Geräte:** Persistenz des Zugangsschlüssels über URL-Änderungen auf dem
  iPhone; Erfassungsgerät mit Rolle `erfassen` im Alltag abnehmen.
- **Rollenmodell überarbeiten:** Rechte von `admin` und `erfassen` fachlich neu festlegen,
  spätestens bevor eine zweite Person mit eigenem Gerät erfasst (Entscheidung 2026-11-24).
- **P7.1 CSV-Import Sparkasse:** Sparkassen-Export (CSV-CAMT V2, CSV-MT940), Windows-1252,
  Vorspann, nur Eingänge, Mietmonat aus Verwendungszweck mit Quelle, Vorschlag mit Grund
  (Regeln in `docs/betrieb.md`). Umgesetzt am 2026-12-05 im Frontend; am 2026-12-06 ergänzt um
  tab-getrennte Finanz-App-Exporte, „Nicht relevant“ und Zahlungsart je Zeile (Miete, Kaution,
  Nachzahlung). Offen: Zahlungsarten Strom/Nebenkosten (Backend, fachliche Entscheidung),
  „Nicht relevant“ geräteübergreifend, Abnahme in TEST.
- **P6.4 Zahlungsfristen:** gesetzliche Feiertage je Bundesland und Objekt; individuelle
  Vereinbarungen bleiben vorrangig.
- **Nebenkosten je Kostenart (Folgepaket zu P6.8):** Nebenkostenänderungen je Vertrag und
  Kostenart (z. B. Grundsteuer, Versicherung, Betriebskosten) mit bisherigem und neuem Betrag,
  „wirksam ab“, Begründung und Beleg, Status geplant/wirksam/storniert und optionalem Hinweis zur
  Weitergabe; getrennt vom Blatt `Mietanpassungen`, ohne automatische rechtliche Bewertung.
  P6.8a erfasst mit `NEBENKOSTEN` bisher nur das Gesamt-Nebenkostensoll ab einem Stichtag.
- **P6.5 Kautionslebenszyklus:** Rückzahlung nach Auszug und teilweise Einbehalte.
- **Offene Zahlungs-Fachregeln:** Nachforderungen, Guthabenumbuchungen, Erstattungen im Saldo.
- **Verbrauch je Vertrag:** Verbrauchsaufteilung bei Mieterwechseln.
- **P3 Heizöl-Kostenkontrolle:** Preis je Betankung, Jahreskosten, Haus-Gesamtsumme in Litern,
  Restreichweite als gekennzeichnete Schätzung; kWh erst nach Klärung von Heizmedium,
  Heizwert und Fläche.
- **P4 Soll-Ist je Einheit:** Verbrauchsentwicklung gegen Vorjahr und Pauschale; vorher
  festlegen, welche geschätzten Werte einfließen dürfen. Kein Nebenkostenabrechnungsmodul.
- **Datenbereinigung Ra-HS-29:** ungeklärte Rückläufe und unplausibel hohe Rückgänge aus der
  Überlaufklassifikation prüfen.
- **Datenqualität:** Leerstand und Defekt als getrennte Zustände; Korrekturprotokoll um
  Benutzer/Rolle erweitern, sobald mehrere Personen erfassen.
- **Editor-Auswahlliste für `Contracts.gs` und `SheetDates.js`:** nach P6.8a (PR #81) als eigener
  kleiner Schritt; die übrigen Dateien sind seit 4.8.25 umgestellt. Abnahme des Zählerstand-Feldbezugs
  (4.8.25) mit einem echten Fehlerfall in TEST.
- **Leerstand geräteübergreifend bestätigen:** „Bewusster Leerstand“ statt im Gerät (`localStorage`)
  im Backend speichern, je Einheit und Leerstandsbeginn mit `bestaetigt_am` und `wiedervorlage_ab`
  (Kalenderdatum, Standard 12 Monate). Seit PR #82 gilt das Ausblenden je Gerät (Review PR #82).
- **Technische Pflege (P5):** Sheets-Spalte `monat` dauerhaft als Text `YYYY-MM`;
  Matrix-Skript `--explain`; Cache-Busting über zentrale Asset-Version; `innerHTML` in
  `contract-ui.js`, `payment-ui.js` nach P6.8a prüfen; Dependabot; Node-/Toolchain-Upgrade getrennt prüfen.
- **Manueller QA-Rest:** expliziter Abbruchpfad der Dublettenwarnung (native `confirm()`-Dialoge
  sind in der Browser-Automation nicht prüfbar).

## Zurückgestellt

- LOK-/TEST-Smoke-Test mit Live-Daten, bis für diese Objekte echte Verbrauchsdaten vorliegen.
- Weitere Objekte außerhalb von Ra-HS-29, LOK und TEST als Testbasis.
- Weitere Indexreihen für Indexmieten (erst bei neuem VPI-Basisjahr und passendem Vertrag).
- Service Worker für vollständigen Offline-Start.
- `Migration.gs.gs` und Einmal-Migrationen erst anfassen, wenn der Deployment-Rollback geklärt ist.

## Entscheidungen

| Datum | Entscheidung |
| --- | --- |
| 2026-11-05 | Teilmonate aus Rohintervallen werden nicht als eigene UI-Kategorie gezeigt. |
| 2026-11-05 | Zahlenformat bleibt deutsch: Tausenderpunkt und Dezimalkomma. |
| 2026-11-05 | LOK-Smoke-Test wird bis zu echten Live-Daten zurückgestellt. |
| 2026-11-06 | Heizölfüllungen werden bei vorhandenen Literdaten über Tankbilanz rekonstruiert. |
| 2026-11-06 | Security, Backup und Release-Nachvollziehbarkeit gehen vor neuen Auswertungsfeatures. |
| 2026-11-10 | Lineare Umrechnung `l/cm` bleibt eine bewusste interne Näherung für Kostenkontrolle, nicht geeicht. |
| 2026-11-10 | Zwei Geräteschlüssel: Admin für Verträge, Erfassen für Zählerstände und Zahlungen. |
| 2026-11-10 | Mieteingänge zuerst manuell, strukturierter Kontoauszug-Import erst danach; OCR/PSD2 sind kein Startpunkt. |
| 2026-11-11 | P6/P7 bleiben pragmatisch: CSV lokal importieren, Vorschläge bestätigen, keine direkte Bankanbindung. |
| 2026-11-14 | Dublettenwarnung bleibt eine weiche Frontend-Warnung; Backend-Idempotenz über `zahlung_id` bleibt die technische Schutzschicht. |
| 2026-11-23 | Jeder Fakt hat genau eine Quelle (Tabelle in `PROJECT_STATE.md`); Übersichten enthalten keine Testzahlen, PR-Stände oder Deployment-Details. |
| 2026-11-23 | Paket 1 wird in getrennte PRs geschnitten (Doku, Drift-Prüfungen); der Release-Umbau ist ein eigenes Paket. |
| 2026-11-24 | Kappungsgrenze wird je Objekt im Blatt `Objekte` gepflegt (`kappungsgrenze_prozent` mit Gültigkeit und Quelle), weil sie sich ändern kann. Für die bestehenden Objekte gelten 20 %; für Gießen (nach der Pilotphase) voraussichtlich 15 %, bei der Aufnahme mit Quelle zu prüfen. |
| 2026-11-24 | Die Rolle `erfassen` darf Mieterhöhungsprüfungen vorerst abschließen (abweichend von der Rollenentscheidung vom 2026-11-10). Aktuell gibt es nur einen Nutzer; eine zweite Person wird voraussichtlich nur Mieteingänge und Zähler kontrollieren. Das Rollenmodell wird gesondert überarbeitet. |
| 2026-11-24 | Lesender Zugriff mit Schlüssel für Messungen durch den Assistenten nur auf TEST, nicht auf PROD; Ladezeiten werden in der App selbst gemessen. |
| 2026-11-27 | Release-Tags (E1): nach jedem PROD-Deploy ein annotierter Tag `vX.Y.Z` auf den Merge-Commit in `main`, mit dem der Code-Stand kam; TEST-Deploys und nie produktive Versionen erhalten keinen Tag; ein falscher Tag wird nicht verschoben, sondern im CHANGELOG richtiggestellt. |
| 2026-11-27 | Reine Frontend-Releases (E2) erhalten keinen Tag; was live ist, zeigt `npm run status`. |
| 2026-11-27 | Rollback (E3): Backend durch Zurückstellen der PROD-Bereitstellung auf die vorherige Version ohne Code-Push, Frontend per Revert-PR; beides mit derselben ausdrücklichen Freigabe wie ein Deploy. Schemaschritte bleiben additiv. |
| 2026-11-27 | GitHub Pages veröffentlicht vorerst weiter bei jedem Merge auf `main` (E4); Umstellung auf Tag oder manuellen Auslöser, sobald mehrere Personen mit der App arbeiten. |
| 2026-11-27 | Backups laufen in einem eigenen Apps-Script-Projekt ohne Web-App; nur dieses hat Drive-Zugriff, die öffentlich erreichbare Web-App bleibt ohne. |
| 2026-11-28 | Rücksicherung zweistufig: Das Backup-Projekt bereitet vor (Probe-Restore, Schema, Vor-Restore-Kopie), nur die Web-App schreibt, unter ihrem Lock und mit Wartungssperre. Freigabe über Backup-ID und Vor-Restore-Kopie statt Einmal-Token; nur vollständige Rücksicherung; bei Fehler nach dem ersten Schreiben bleiben Sperre und IDs. |
| 2026-11-27 | Backup-Rotation: höchstens drei automatische Kopien, gestaffelt neu / mittlere bis 7 Wochen / ältere bis etwa 14 Wochen (gewählt: „neu, ~1 Monat, ~3 Monate“; mit drei Plätzen lückenlos nur als Nachrücken umsetzbar). |
| 2026-11-27 | Fehlgeschlagene Deployments (E5) werden nach dem Ablauf in `docs/betrieb.md` behandelt und bekommen immer eine Zeile in der Deployment-Historie. |

## Definition of Done

- Eigener Branch und PR; Review abgeschlossen; Merge nach Freigabe durch den Product Owner.
- `npm test`, Asset-Prüfung, Syntaxprüfung und `git diff --check` grün (CI).
- Betroffene Doku im selben PR aktualisiert: `DATA_MODEL.md` bei Schemaänderungen,
  `CHANGELOG.md` bei Backend-Änderungen, `PROJECT_STATE.md` nur, wenn sich ändert, was gilt.
- Bei UI-Änderungen: visuelle Prüfung auf Desktop und Mobil gegen Mock oder TEST.
- Bei Backend-Änderungen: Version erhöht, Deployment und Rollback-Stand in der
  Deployment-Historie des CHANGELOG, manueller Test gegen das echte Apps Script.
- Bei Schätzwerten: Kennzeichnung in der UI und Herleitung im Datenmodell.
