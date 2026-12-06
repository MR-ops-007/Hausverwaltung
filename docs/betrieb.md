# Betrieb, Testumgebungen und Wiederherstellung

Welche Backend-Version in TEST und PROD bereitgestellt ist und welcher Stand als Rollback
dient, steht ausschließlich in der Deployment-Historie im [`CHANGELOG.md`](../CHANGELOG.md).
Dieses Dokument beschreibt Abläufe und Regeln.

## Mieteingänge (ab Backend 4.8.12)

PR #39 enthält den gehärteten Mieteingangs- und CSV-Import-Ausbau. Er wurde in TEST mit
einem Erfassungs-Schlüssel fachlich abgenommen.
Der PROD-Endpunkt wurde zusätzlich am 2026-11-14 ausschließlich im dauerhaft getrennten
Objekt `TEST` (`Test für Produktivsystem`) schreibend geprüft. Dafür wurde ein
kontrolliertes Fixture `TEST_WE_03` mit Vertrag 34, Mickey Mouse und Minnie Mouse,
`900,00 EUR` Gesamtmiete und `2.000,00 EUR` Kautions-Soll ergänzt. Geprüft wurden
Teil- und Vollkaution, fachlicher Mietmonat, Überzahlung mit Aufteilung, Erstattung,
Nachzahlung, Storno, erneute Zahlung, Statusfarben und Persistenz nach Reload. Die
Sheet-Zeilen wurden nach den GUI-Schreibvorgängen kontrolliert; reale Objekte wurden
nicht verändert. Der native Dubletten-Confirm wird in der Browser-Automation automatisch
bestätigt, deshalb ist nur der Warn-/Speicherpfad, nicht das manuelle Abbrechen, als
PROD-GUI-Fall abgenommen.

Der CSV-Import ist absichtlich lokal und bestätigungspflichtig: Datei auswählen,
Vertrag und fachlichen Mietmonat prüfen, einzelne Buchung übernehmen. Unklare Zeilen
bleiben offen. Die Version enthält keine direkte Bankanbindung und keine OCR-Verarbeitung.

Seit P7.1 (2026-12-05) gilt für die Datei:

- **Sparkasse:** Im Online-Banking unter Umsätze den Export „CSV-CAMT V2“ wählen; „CSV-MT940“
  wird ebenfalls gelesen. Die App meldet „Sparkasse-Export erkannt“. Andere Banken mit den
  Spalten Datum/Buchungstag und Betrag funktionieren meist auch, sind aber nicht abgenommen.
- **Spalten:** Betrag aus `Betrag` (nicht `Lastschrift Ursprungsbetrag`), Text aus
  `Verwendungszweck` (nicht `Buchungstext`), Absender aus `Beguenstigter/Zahlungspflichtiger`.
  Ein Vorspann vor der Kopfzeile (Konto, Zeitraum) wird übersprungen.
- **Zeichensatz:** UTF-8 und Windows-1252 (ANSI, Sparkasse) werden erkannt, Umlaute bleiben erhalten.
- **Nur Eingänge:** Abbuchungen werden ausgelassen und gezählt. „Umsatz vorgemerkt“ wird als
  „noch nicht gebucht“ markiert.
- **Mietmonat:** erkannt aus `2026-02`, `02/2026`, `02.2026`, `Februar 2026`, `Feb. 26` oder nur
  `Februar` (Jahr dann nächstliegend zum Buchungsdatum). Ein vollständiges Datum wie
  `03.12.2026` gilt nicht als Mietmonat. Sonst gilt der Monat des Buchungsdatums. Unter dem Feld
  steht, woher der Monat kommt („erkannt aus ‚Dezember 2026‘“, „aus dem Buchungsdatum“).
- **Vertrag:** Vorschlag mit Haus und Grund („Name und Betrag passen“). Passen zwei Verträge
  gleich gut, bleibt die Zeile offen.
- **Datum:** wird als `YYYY-MM-DD` gespeichert; zweistellige Jahre (`03.12.26`) gelten als 20xx.
- Nach „Übernehmen“ erscheint „Gespeichert: … für Dezember 2026“. Beim erneuten Einlesen
  derselben Datei warnt die Dublettenprüfung je Zeile.
- **Export aus einer Finanz-App (2026-12-06):** Die Sparkassen-App selbst exportiert kein CSV.
  Tab-getrennte Exporte mit `Buchungsdatum`, `Empfaenger`, `Verwendungszweck`, `Betrag` werden
  gelesen; Zeilen mit `Umbuchung` = true/ja (eigene Konten) werden ausgelassen und gezählt.
- **Art je Zeile:** Miete (Standard), Kaution, Nachzahlung, Strom. Steht „Kaution“ bzw. „Strom“
  im Verwendungszweck, ist diese Art vorgewählt; Kaution wird ohne Mietmonat gespeichert.
- **Strom (ab Backend 4.9.0):** separat vereinbarte Stromkosten, ausdrücklich nicht in Miete oder
  Nebenkosten enthalten. Wird mit Monat gespeichert, zählt aber weder zur Miete noch als
  Guthaben; beim Vertrag steht „Strom <Jahr>: … EUR“. Auch im Zahlungsdialog wählbar.
- **Nicht relevant:** blendet eine Buchung aus (mit „Rückgängig“). Das gilt auch beim nächsten
  Einlesen derselben Buchung, wird aber nur in diesem Browser gespeichert (nicht geräteübergreifend).
  „wieder anzeigen“ holt alle ausgeblendeten Buchungen der Datei zurück.
- Geprüft mit synthetischen Dateien im Sparkassen-Aufbau, noch nicht mit einem echten Export.

### Zahlungsfristen

Die Frist steht am Vertrag in `zahlungsziel_typ` und `zahlungsziel_wert`. Ohne
individuelle Angabe gilt der 3. Werktag. Bei `WERKTAG` werden Samstag, Sonntag und
bundesweite Feiertage übersprungen. Für eine Vereinbarung wie „zum 15.“ wird
`KALENDERTAG` mit dem Wert `15` verwendet. Der erste Vertragsmonat beginnt nicht vor
dem tatsächlichen Mietbeginn. Die Anwendung errät keinen Gehaltseingang; abweichende
Vereinbarungen müssen am Vertrag eingetragen werden.
Die Prüfung erfolgt auf Kalendertagesebene: Am Fälligkeitstag bleibt ein offener
Monat bis zum Tageswechsel offen und wird nicht wegen der aktuellen Uhrzeit vorzeitig
als überfällig markiert.

Die Mieteingangsansicht zeigt die konkrete Frist im Zell-Tooltip und im Erfassungsdialog.
Beim Wechsel aus der Objektauswahl übernimmt die Ansicht automatisch dieses Objekt; die
fachliche Verknüpfung der Zeilen erfolgt weiterhin ausschließlich über `vertrag_id`.
`Miete` ist der reguläre Monatsbetrag, `Nachzahlung` ein zusätzlicher Ausgleich für den
ausgewählten Mietmonat. `Erstattung` ist eine negative Rückzahlung an den Mieter und
wird separat geführt; sie macht einen zuvor vollständig bezahlten Monat nicht wieder
zu einer Teilzahlung. Eine Kaution hat keinen Mietmonat und wird separat ausgewertet.
`Strom` (ab 4.9.0) sind separat vereinbarte Stromkosten; sie haben einen Monat, zählen aber nicht
zur Miete und erscheinen als Jahressumme beim Vertrag.
Im Dialog „Bereits erfasst“ wird eine Zahlung zusätzlich im tatsächlichen Eingangsmonat
angezeigt, auch wenn sie fachlich einem anderen Mietmonat zugeordnet ist. Die Zeile zeigt
dann ausdrücklich `Monat YYYY-MM`.
Eine Zahlung, die den offenen Betrag des angeklickten Mietmonats übersteigt, wird nicht
still einem anderen Monat gutgeschrieben. Die App öffnet stattdessen „Zahlung verteilen“:
Der angeklickte Monat wird zuerst vorgeschlagen, danach die ältesten offenen Monate.
Die Beträge können vor dem Speichern angepasst werden; der Rest kann ausdrücklich als
Guthaben ohne `mietmonat` stehen bleiben. Jede Teilbuchung besitzt eine eigene
`zahlung_id`, alle Teilbuchungen teilen eine `zahlungsgruppe_id`. Zugeordnete Teilbeträge
senken den offenen Gesamtbetrag der jeweiligen Monate; ein nicht zugeordneter Rest
erscheint oben als Guthaben.
Die Summe wird während der Eingabe laufend gegen den tatsächlichen Eingang geprüft.
Bei einer Abweichung erscheint direkt im Dialog „Bitte Summe prüfen“ und die Speicherung
bleibt deaktiviert, bis beide Beträge übereinstimmen.

### Dublettenwarnung P6.1

Vor einer manuellen Zahlung und vor der Übernahme einer CSV-Zeile prüft die Oberfläche,
ob bereits eine Zahlung mit derselben `vertrag_id`, demselben Eingangsdatum, Betrag,
fachlichem `mietmonat` und derselben Zahlungsart vorhanden ist. Datumswerte werden dabei
auf den Kalendertag und Beträge auf Cent gerundet. Historische Zahlungen ohne `mietmonat`
werden für diesen Vergleich ihrem Eingangsmonat zugeordnet.

Die Meldung ist bewusst eine weiche Warnung: „Trotzdem speichern“ bleibt möglich, weil
zwei echte Zahlungen am selben Tag mit demselben Betrag fachlich zulässig sein können.
„Abbrechen“ lässt die Eingabe beziehungsweise CSV-Zeile unverändert. Die Regel wird nur
im Frontend verwendet; serverseitige Idempotenz über `zahlung_id` und die Storno-Prüfungen
bleiben die technische Schutzschicht. Aufgeteilte Zahlungsgruppen werden nicht nachträglich
zu einer eigenen Gruppen-Dublette rekonstruiert.

### Zahlungsweg vor dem ersten Schreiben prüfen

Vor einem Zahlungs-Schreibvorgang liest die App `vertrag_capabilities`. Das Backend muss
`payment_writes: true` und `payment_schema_ready: true` liefern. Bei einem alten GAS oder
fehlenden Spalten wird der Schreibvorgang abgebrochen und die fehlenden Spalten werden
angezeigt; es wird keine Zahlung vorgemerkt oder geschrieben.

Historische Zahlungen mit leerem `mietmonat` werden weiterhin über das Eingangsdatum dem
Eingangsmonat zugeordnet. Ein bewusst nicht zugeordnetes Guthaben wird nur an einer
`zahlungsgruppe_id` erkannt. Dadurch wird eine nachträglich ergänzte, leere Spalte nicht
mit Guthaben verwechselt.

Stornos sind append-only und benötigen eine vorhandene Originalzahlung. Vertrag und
Betrag müssen übereinstimmen, das Vorzeichen muss umgekehrt sein, und eine Zahlung kann
nicht zweimal storniert werden. Die UI verwendet dafür `Storno_<zahlung_id>` als stabile
idempotente Kennung. Neue Zahlungen und Zahlungsgruppen erhalten pro Benutzeraktion
neue IDs, damit zwei gleiche Eingänge nicht versehentlich als Duplikat gelten.

Bei historischen Zahlungen ohne `mietmonat` wird der Monat des ursprünglichen Eingangsdatums
auch für die sofortige Anzeige nach einem Storno verwendet. Dadurch steht das Storno bereits
ohne Neuladen im fachlich richtigen Monat; Kautionen und bewusst nicht zugeordnete Guthaben
bleiben ohne Mietmonat.

Bei einem TEST-Bestand, der noch mit Backend 4.8.10 erzeugte Stornos enthält, sind vor einem
erneuten Abnahmetest Stornozeilen mit leerem `mietmonat` zu prüfen. Solche Zeilen müssen entweder
fachlich korrigiert oder aus dem synthetischen TEST-Bestand entfernt werden. Beim erneuten Senden
derselben `zahlung_id` meldet das Backend ab 4.8.12 sonst absichtlich `PAYMENT_ID_CONFLICT`, weil der
korrekt abgeleitete Originalmonat nicht zur alten Zeile passt.

Die fachliche Schreibabnahme ist in TEST vollständig und im PROD-Testobjekt `TEST` für die produktiven
Schreib- und Statusfälle vollständig erfolgt. Das explizite Abbrechen einer nativen
Dublettenwarnung bleibt als manueller QA-Schritt offen.
Für die Speicherung der beiden neuen Vertragsfelder muss einmalig die ausdrücklich
manuell aufzurufende Funktion `prepareContractSchema()` ausgeführt werden. Für die
Zahlungsaufteilung muss zusätzlich einmalig `preparePaymentSchema()` ausgeführt werden.
Beide Funktionen ergänzen nur fehlende Spalten; sie werden nicht automatisch durch
einen Lese- oder Schreibvorgang gestartet.

## Keyfreie lokale Systemprüfung

Für reproduzierbare UI- und Schreibtests ohne PROD-/TEST-Schlüssel steht ein lokaler
Mock bereit. Er verwendet ausschließlich synthetische Entenhausen-Daten und schreibt
nichts in Google Sheets:

```bash
npm run dev:mock-backend
npx vite --host 127.0.0.1 --port 5193
```

Die App kann dafür auf `http://127.0.0.1:5193/?mock=1` geöffnet werden. Der Query-Schalter
greift ausschließlich auf `localhost`/`127.0.0.1` und setzt die API-URL auf
`http://127.0.0.1:8787`; eine `runtime-config.js` muss für diesen Lauf nicht geändert
werden. Die App lädt danach die Mock-Daten, die Mieteingangs-Matrix kann ohne Schlüssel
bedient werden, und Schreibvorgänge bleiben im Prozessspeicher des Mock-Servers. Der
produktive TEST-/PROD-Ablauf wird dadurch nicht verändert. Unit- und Backend-Regressionstests
verwenden denselben Grundsatz: künstliche Daten und Mock-Services, niemals echte Schlüssel
im Testlauf.

### Zahlungstestfälle im Mock

Die Testmatrix enthält bewusst unterschiedliche Fälle:

| Persona | Fachlicher Fall |
| --- | --- |
| Donald Duck | Februar-Teilzahlung, die erst am 11.11. eingeht; Kaution teilweise hinterlegt |
| Mickey Mouse | überwiegend pünktliche Zahlungen; Kaution vollständig hinterlegt |
| Daisy Duck | keine Zahlungen; offene und überfällige Monate |
| Dagobert Duck | mehrere verspätete Monate und eine Teilzahlung; wiederholte Verspätung sichtbar |
| Gustav Gans | Überzahlung, Nachzahlung und negative Erstattung |
| Tick und Trick Duck | zwei Hauptmieter in einer Wohnung; getrennte Teilzahlungen |
| Wohnung 7 | Leerstand ohne Zahlung; wird sichtbar geführt, aber nicht als offene Miete gezählt |

Im Dialog ist `datum` das tatsächliche Eingangsdatum. `mietmonat` ist die fachliche
Zuordnung. Eine Zahlung vom 11.11.2026 kann dadurch den Februar ausgleichen. Im manuellen
Dialog ist der fachliche Mietmonat die angeklickte Monatsspalte und wird dort nur lesbar
angezeigt; für einen anderen Monat wird die entsprechende Spalte geöffnet. Eine vollständig
ausgeglichene verspätete Zahlung ist grün und trägt zusätzlich den Hinweis „verspätet“.
Eine Kaution wird ohne Mietmonat gespeichert und separat gegen `Vertraege.kaution_soll`
ausgewertet.

Der aktuelle TEST-Datensatz enthält zusätzlich einen dauerhaft reproduzierbaren Abnahmesatz:
Donald Duck (Vertrag 29) hat eine gruppierte Zahlung über Oktober und November mit einem
bewusst nicht zugeordneten Rest als Guthaben. Vertrag 32 für TEST_WE_02 ist Mickey und Minnie
gemeinsam zugeordnet und enthält verspätete Vollzahlungen, eine Teilzahlung, eine teilweise
gezahlte Kaution und eine negative Erstattung. Daisy (Vertrag 33) bleibt ohne Zahlung, Dagobert
(Vertrag 34) hat wiederholte Verspätungen und eine Teilzahlung, Gustav (Vertrag 35) eine
Überzahlung mit Erstattung und Tick und Trick (Vertrag 36) getrennte Teilzahlungen.

Für den Mieterwechsel ist `TEST_WE_08` als echter TEST-Datensatz angelegt: Vertrag 37 gehört
Pluto und läuft vom 01.06.2025 bis 31.05.2026; Vertrag 38 gehört Goofy und beginnt am
01.06.2026. Beide Verträge haben eigene Mietzahlungen, Vertragsparteien und Kautionen.
Vertrag 37 ist **kein Leerstand**. Der dauerhaft leere Bestandstest ist `TEST_WE_07`.
Zusätzlich enthält Vertrag 26 für Track Duck einen historischen, vollständig bezahlten
Verlauf ab 01.02.2013 mit 850,00 EUR Monatsmiete und 1.700,00 EUR Kaution. Damit lassen
sich aktive Altverträge, historische Vertragszeilen, echte Leerstände, Statusfarben,
Kautionsanzeige, Guthaben, Erstattungen und mehrere Vertragsparteien direkt im echten
TEST-Backend prüfen. Die Buchungen sind Testdaten und dürfen bei Bedarf zurückgesetzt oder
durch neue Fixture-IDs ergänzt werden.

Der zuletzt geprüfte TEST-Snapshot umfasst 17 Verträge, 41 Einheiten und 446 Zahlungen.
Die Datenprüfung ergab keine fehlenden Vertrags-Startdaten, keine unbekannten Einheiten,
keine aktiven Verträge ohne Sollmiete und keine Verträge ohne Vertragspartei.

Das detaillierte Testprotokoll mit getrennten automatisierten und visuellen Ergebnissen steht
in [`docs/p6-testprotokoll-20261113.md`](p6-testprotokoll-20261113.md). Es dokumentiert auch
die Prüfung des Objektkontexts und der Verknüpfung über `vertrag_id`.

Für die Vertragsmaske wurden im TEST-Blatt `Vertraege` die Felder `zahlungsziel_typ` und
`zahlungsziel_wert` ergänzt. Das entspricht dem Ergebnis von `prepareContractSchema()`; nach
einem vollständigen Neuladen sollte der Button „Vertragsdaten speichern“ dort nicht mehr wegen
eines unvollständigen Schemas deaktiviert sein. Die Rolle `admin` und ein gültiger
`CONTRACT_WRITE_TOKEN` bleiben für tatsächliche Vertragsänderungen erforderlich.

Der Mock enthält außerdem Strom-, Kaltwasser-, Warmwasser- und Heizöl-Verbrauchsdaten
für 2025 und 2026 sowie Audit- und Bilanzzeilen. Die Fixture-Quelle liegt in
`tools/mock-consumption-fixtures.mjs` und wird beim Neustart reproduzierbar neu geladen.
Für den produktiven Schreibweg müssen die optionalen Spalten `mietmonat`, `storno_von`,
`gegen_art` und `zahlungsgruppe_id` im Blatt `Zahlungen` vorhanden sein; fehlen sie, lehnt das Backend ab 4.8.12 den
erweiterten Datensatz verständlich mit `PAYMENT_SCHEMA_MISSING` ab, statt die Zuordnung
still zu verlieren.

Dieses Dokument beschreibt den sicheren Betrieb der Hausverwaltung mit getrennten
Test- und Produktivdaten. Die verbindliche Aufgabenpriorisierung steht in
`ROADMAP.md`; Zugangsschlüssel werden niemals in Git oder in dieser Dokumentation
gespeichert.

## Umgebungen

| Umgebung | Datenbasis | Apps-Script-Projekt | Schlüssel | Zweck |
| --- | --- | --- | --- | --- |
| Produktion | Produktives Google Sheet | Produktive Bereitstellung | eigene `APP_ACCESS_KEYS_JSON` und `CONTRACT_WRITE_TOKEN` | echte Daten |
| Test (aktuell) | Kopierte TEST-Tabelle mit synthetischen Daten | Separates Testprojekt und geschütztes TEST-Deployment | eigene Testschlüssel | Entwicklung und Abnahme |
| Lokal | per `runtime-config.js` ausgewählte API | Test oder Produktion, bewusst festgelegt | Eingabe im Browser, nicht im Repository | lokale Prüfung |

Test und Produktion müssen immer unterschiedliche Sheet-IDs, GAS-Projekte,
Deployment-URLs und Script Properties verwenden. Eine gleiche URL ist kein
zulässiger Testaufbau. Auch die synthetische TEST-Umgebung wird mit eigenen
Schlüsseln geschützt und ist kein ungeschützter Ersatz für eine Testumgebung.

## Backend-Stand

Den aktuellen Stand je Umgebung zeigt die Deployment-Historie im
[`CHANGELOG.md`](../CHANGELOG.md). Deployments aktualisieren die bestehenden
Bereitstellungen, die URLs bleiben dabei gleich. Nach jedem Deploy muss ein anonymer
GET-Aufruf gegen den Endpunkt `UNAUTHORIZED` liefern. Die lokale `clasp`-Zielauswahl wird für jeden Befehl aus dem gewählten
Profil gesetzt; ein PROD-Push oder -Deploy verlangt eine ausdrückliche Bestätigung.

## Testdatenbasis aufbauen

Eine vollständige Kopie der Produktivdatei ist nur als eingeschränkt zugängliches
Backup sinnvoll. Für tägliche Tests ist eine bereinigte Testdatei vorzuziehen, weil
eine Vollkopie sonst Mieternamen, Verträge, Zahlungen und Zählerhistorie dupliziert.

Empfohlener Ablauf:

1. Produktivdatei in Google Drive nur für Backup-Zwecke kopieren und Zugriff auf den
   Administrator beschränken.
2. Für die Testumgebung eine bereinigte Datei oder Vorlage mit den Tabellenköpfen,
   dem Objekt `TEST` und synthetischen Testpersonen verwenden.
3. Alle Dateien aus `apps-script/` (per `clasp`) in ein
   separates Apps-Script-Testprojekt übernehmen. Nicht davon ausgehen, dass eine
   Google-Sheets-Kopie das gebundene Script korrekt mitkopiert.
4. Im geschützten Testprojekt eigene Script Properties setzen:
   `APP_ACCESS_KEYS_JSON` und gegebenenfalls `CONTRACT_WRITE_TOKEN`. Niemals
   Produktionsschlüssel wiederverwenden.
5. Als Web-App-Testbereitstellung veröffentlichen und die URL ausschließlich in der
   lokalen Konfiguration verwenden.
6. Mit dem vorhandenen Testbereich (`TEST_WE_01`, `TEST_WE_02`, `TEST_Allgemein`)
   Lesen, Schreiben, Duplikat, Korrektur und Verbrauchsview-Aktualisierung prüfen.

Die Testdatei wird in diesem Paket nicht automatisch kopiert. Das ist eine bewusste
Sicherheitsgrenze: Eine externe Kopie mit realen personenbezogenen Daten darf nicht
ohne ausdrückliche Auswahl von Quelle, Ziel und Zugriffskreis angelegt werden. Der
verbindliche Ablauf für Backup und Restore steht in `docs/backup-restore.md`.

## Lokale API-Auswahl

`config.js` enthält keine Backend-URL mehr. Ohne lokale Konfiguration wird kein
Backend angesprochen. Für eine Testumgebung:

```bash
cp config.local.example.js runtime-config.js
```

Danach in `runtime-config.js` die beiden Profile für TEST und PRODUKTION eintragen.
Die Datei ist ignoriert und darf nicht committed werden. Die aktuelle Umgebung steht
anschließend in `CONFIG.ENVIRONMENT` als `test` beziehungsweise `production` zur
Verfügung und wird in der roten TEST- beziehungsweise grünen PROD-Leiste angezeigt.
Der Umschalter fragt vor dem Wechsel auf Produktion nach und lädt die App danach neu.

Für **„Zum Home-Bildschirm hinzufügen“** muss die App über HTTPS geöffnet werden.
Das Manifest `manifest.webmanifest`, die iOS-Metadaten und die Icons werden bereits
ausgeliefert. Die sichtbare TEST-/PROD-Kennzeichnung bleibt auch beim eigenständigen
Start erhalten. Ein Service Worker ist derzeit bewusst nicht aktiviert; Offline-Betrieb
nach dem vollständigen Schließen der App ist daher kein Abnahmekriterium.

### GitHub-Pages-Bereitstellung

Die öffentliche Frontend-Adresse wird durch `.github/workflows/pages.yml` aus `main`
gebaut. Der Workflow erzeugt `runtime-config.js` erst im Build aus den sechs
nicht-sensitiven Repository-Variablen `HV_TEST_API_URL`, `HV_TEST_SCRIPT_ID`,
`HV_TEST_DEPLOYMENT_ID`, `HV_PROD_API_URL`, `HV_PROD_SCRIPT_ID` und
`HV_PROD_DEPLOYMENT_ID`. Fehlt eine Variable, bricht der Build ab, statt eine
scheinbar funktionierende App ohne Backend zu veröffentlichen.

Die GAS-URLs und Projekt-IDs sind keine Zugangsschlüssel. Die eigentlichen
`APP_ACCESS_KEY`-Werte werden niemals in GitHub Pages oder den Workflow geschrieben,
sondern bleiben im jeweiligen Browser-Speicher getrennt nach Umgebung.

Vor jedem Testlauf prüfen:

- Browser-URL und Deployment-URL gehören zur selben Umgebung.
- Im Browser ist kein alter Schlüssel der anderen Umgebung gespeichert.
- `TEST` wird verwendet; produktive Objekte werden nicht für Schreibtests verwendet.
- Nach dem Test wird der Testschlüssel aus dem Browser entfernt oder der Testbrowser
  geschlossen.

Die Regel gilt auch für CLI-Skripte: `tools/fetch-verbrauch-snapshot.mjs` nimmt die
URL über `HV_API_URL` oder `--url` entgegen und liest sie nicht aus einer
versionierten Datei.

## Backup und Restore

Produktiv-Backups werden mit Datum und Quelle abgelegt. Ein Restore wird zuerst in
eine neue, nicht produktive Google-Sheets-Datei durchgeführt. Erst nach Prüfung der
Tabellenköpfe, Zeilenzahlen, Formeln, Views und Script-Anbindung darf über eine
produktive Wiederherstellung entschieden werden.

Ein Restore-Protokoll enthält mindestens:

- Zeitpunkt und ausführende Person,
- Quelle und Ziel (Dateiname und Sheet-ID),
- verwendeten Datenstand,
- geprüfte Tabellen und Zeilenzahlen,
- Ergebnis von `npm test` und dem manuellen Test,
- Entscheidung: verworfen, als Test akzeptiert oder produktiv freigegeben.

Der vollständige Ablauf, die zweistufige Rücksicherung (ab Backend 4.8.19) und eine
ausfüllbare Protokollvorlage stehen in `docs/backup-restore.md`.

Ein Backup ist keine Transaktion und ersetzt keine fachliche Prüfung. Das Apps Script
arbeitet mit Google-Sheets-Operationen; ein Rollback ist deshalb ein kontrollierter
Restore und kein automatisches Zurückrollen einzelner Requests.

## Deployment-Checkliste

### Release-Regel (verbindlich, festgelegt am 2026-11-24)

`clasp` darf für TEST und PROD verwendet werden. Entscheidend ist die Freigabe:

1. **Vor jedem Push** wird das Ziel mit `npm run clasp:<umgebung>:status` geprüft. Der
   vorhandene Code wird gepullt und der Diff kontrolliert, damit kein fremder oder neuerer
   Stand überschrieben wird.
2. **Testen:** Ein TEST-Deploy darf für die Abnahme aus dem PR-Stand erfolgen. Danach werden
   Schema-Voraussetzungen, Verhalten und Abnahmekriterien in TEST geprüft.
3. **PROD** wird erst nach erfolgreicher Prüfung und nach ausdrücklicher Freigabe des
   Product Owners für genau diesen PROD-Deploy beschrieben oder bereitgestellt. Die Freigabe
   muss vor `clasp:prod:push` und `clasp:prod:deploy` vorliegen. PROD wird aus dem gemergten
   Stand auf `main` deployt. Eine Freigabe des grundsätzlichen Vorgehens ist keine Freigabe
   für einen konkreten Deploy; ein erfolgreicher TEST-Deploy ist keine PROD-Freigabe.
4. **Dokumentieren:** Nach dem Deploy werden Deployment-Version, ausgeführte Prüfungen und
   Ergebnis in der Deployment-Historie im `CHANGELOG.md` festgehalten.
5. **Lesender Zugriff** auf TEST und PROD (Status, Deployments, Versionen, Pull in einen
   getrennten Hilfsordner zum Vergleich) ist ohne gesonderte Freigabe erlaubt.

### Release-Status prüfen (`npm run status`)

Ein Befehl zeigt nur lesend, was tatsächlich bereitgestellt ist:

```bash
npm run status
```

```bash
npm run status -- --env=production
```

```bash
npm run status -- --json
```

| Zeile | Bedeutung |
| --- | --- |
| Bereitstellung | Version (`@N`), auf die die bestehende Web-App-Bereitstellung zeigt |
| Backend-Version | `BACKEND_VERSION` im gepullten Code dieser Bereitstellung |
| Code | Script-Dateien gleich oder ungleich `origin/main` (bei Abweichung mit Dateinamen) |
| entspricht | Merge-Commit auf `main`, mit dem genau dieser Code-Stand kam, samt Tag |
| anonym | Abruf ohne Schlüssel; erwartet wird `UNAUTHORIZED` |
| GitHub Pages | Commit der letzten **erfolgreichen** Bereitstellung und ob die ausgelieferte `index.html` diesem Commit entspricht |

Der Code wird in einen temporären Ordner gepullt (Release-Regel 5); die `.clasp.json` des
Repositorys bleibt unverändert. Voraussetzung sind `config.local.js` mit beiden Profilen,
`.clasprc.json` und ein angemeldetes `gh`. Der Befehl ist die Prüfquelle für
„Vor jedem Push“ (Regel 1) und für den Eintrag in der Deployment-Historie.

Alle `clasp:*`-Skripte reichen Argumente durch, zum Beispiel
`npm run clasp:prod:deploy -- --description "Backend 4.8.19"`.

### Release-Ablauf

**Beschlossen am 2026-11-27** durch den Product Owner, jeweils wie empfohlen (eingetragen in
`ROADMAP.md`, Abschnitt „Entscheidungen“). E1–E5 ergänzen die Release-Regel oben; sie
ersetzen sie nicht.

**E1 Tag-Konvention (Backend).** Präzisiert die bestehende Regel im `CHANGELOG.md`
(Abschnitt „Regeln“), die seit 4.8.13 nicht mehr angewendet wurde. Annotierter Tag `vX.Y.Z` auf den Merge-Commit in `main`,
mit dem der Code-Stand kam (Zeile „entspricht“ in `npm run status`). Gesetzt wird er
direkt nach dem PROD-Deploy; TEST-Deploys erhalten keinen Tag. Versionen, die nie in PROD
waren (z. B. 4.8.15), bleiben ohne Tag.
*Beschluss:* so. Ein Tag ist unveränderlich; ein falscher Tag wird nicht
verschoben, sondern im CHANGELOG richtiggestellt.

**E2 Reine Frontend-Releases.** Optionen:
(a) kein Tag; die Historie ergibt sich aus den Pages-Bereitstellungen (`npm run status`)
und den gemergten PRs;
(b) eigener Tag `web-JJJJ-MM-TT[.n]` auf den Merge-Commit;
(c) gemeinsame Versionsnummer für Frontend und Backend.
*Beschluss:* (a), solange Pages bei jedem Merge veröffentlicht (E4). (c) koppelt zwei
unabhängige Auslieferungen und erzeugt Backend-Versionen ohne Backend-Änderung.

**E3 Rollback.**
- *Backend:* die bestehende Bereitstellung auf die vorherige Version zurückstellen,
  ohne Code-Push:
  `npm run clasp:prod:deploy -- --versionNumber <N> --description "Rollback auf X.Y.Z"`.
  Der Rollback-Stand steht in jeder PROD-Zeile der Deployment-Historie. Danach
  `npm run status` (Bereitstellung `@N`, „Code ≠ main“ ist dann erwartet) und ein
  Eintrag in der Deployment-Historie. Schemaänderungen werden dadurch nicht
  zurückgenommen; deshalb sind Schemaschritte nur additiv (neue Spalten oder Blätter).
- *Frontend:* Revert-PR auf `main`; Pages veröffentlicht den vorherigen Stand.
- Ein Rollback braucht dieselbe ausdrückliche Freigabe wie ein Deploy.
*Beschluss:* so.

**E4 Wann veröffentlicht GitHub Pages?** Optionen:
(a) wie bisher bei jedem Merge auf `main`;
(b) nur bei einem Release-Tag oder manuell (`workflow_dispatch`).
*Beschluss:* vorerst (a). Bei einem Nutzer ist der Merge bereits die Freigabe, und der
lokale Testserver vor dem Merge ersetzt die Vorschau. (b) lohnt sich, sobald mehrere
Personen mit der App arbeiten oder mehrere PRs gebündelt ausgeliefert werden sollen.

**E5 Fehlgeschlagene Deployments.**
- *Push erfolgreich, Deploy fehlgeschlagen:* Die Bereitstellung zeigt weiter auf die alte
  Version, nur `@HEAD` ist neu. Deploy wiederholen; `npm run status` zeigt, ob die
  Bereitstellung umgestellt ist.
- *Deploy erfolgreich, Prüfung danach fehlgeschlagen:* Rollback nach E3, dann Ursache in
  TEST nachstellen.
- *Pages-Build fehlgeschlagen:* Der vorherige Stand bleibt online. `npm run status` zeigt
  dann einen Commit ≠ `main`. Lauf neu starten oder Fehler per PR beheben.
- Jeder dieser Fälle bekommt eine Zeile in der Deployment-Historie, auch wenn nichts
  live gegangen ist.

**E6 Fehlende Tags nachziehen (erledigt 2026-11-27).** Belegt am 2026-11-26 per `clasp pull --versionNumber`
der PROD-Versionen: Jede Version entspricht exakt dem genannten Merge-Commit.

| Tag | Commit | PROD-Version | Merge |
| --- | --- | --- | --- |
| `v4.8.13` | `51a6be7` | `@43` | PR #47 |
| `v4.8.14` | `f41bcd4` | `@44` | PR #48 |
| `v4.8.16` | `b338bd8` | `@45` | PR #54 (Deploy erfolgte vom späteren Stand `0ccdbed`; die Script-Dateien sind identisch) |
| `v4.8.17` | `d0aa765` | `@46` | PR #61 |
| `v4.8.18` | `d7fe547` | `@47` | PR #65 |

`@42` (4.8.12) entspricht in allen Script-Dateien dem bestehenden Tag `v4.8.12`;
`ContractService` war damals noch nicht im PROD-Projekt. `@41` (4.8.5) hat keinen Tag; es
entspricht `b84f7d0` bis auf das fehlende `ContractService`. Ein nachträglicher Tag ist
nicht nötig. Die Tags wurden am 2026-11-27 nach Freigabe gesetzt und gepusht.

### Frontend

1. `main` aktualisieren und Feature-Branch anlegen.
2. `npm ci`, `npm test` und `git diff --check` ausführen.
3. Mit `runtime-config.js` ausschließlich gegen die vorgesehene Umgebung testen.
4. Desktop und Mobil visuell prüfen.
5. PR und CI abwarten, nach Freigabe mergen.

### Apps Script

1. `npm run status` ausführen: Bereitstellung, Code-Stand gegenüber `main` und Schutz prüfen.
   Für einen Datei-Diff zusätzlich in einen getrennten Hilfsordner pullen.
2. Backend-Version und Changelog-Status abgleichen.
3. `npm run clasp:test:push` nur für TEST ausführen; PROD nutzt `npm run clasp:prod:push`
   und verlangt die zusätzliche Bestätigung.
4. Neue Version der bestehenden Bereitstellung veröffentlichen; bei einer neuen
   Bereitstellung die API-URL aktualisieren.
5. `prepareContractSchema()` einmal manuell ausführen. Die Funktion legt bei 4.8.13
   zusätzlich `MieterwechselProtokoll`, bei 4.8.15 das Blatt
   `MieterhöhungsPrüfungen`, bei 4.8.16 die optionalen Regelspalten im Blatt
   `Objekte` und bei 4.8.24 die Verlaufsspalten `status`, `grund`, `korrigiert_id` und
   `status_am` in `Mietanpassungen` an; sie wird nicht automatisch durch einen API-Aufruf gestartet.
   Vorher im Backup-Projekt der Umgebung `createManualBackup()` (Datei `Backup.js`)
   als Rückfallstand ausführen (`docs/backup-restore.md`).
6. `installDailyViewTrigger()` einmal manuell ausführen und die Rückmeldung
   `already_present` prüfen. Die Funktion legt nur einen täglichen Trigger für
   `refreshAktiveMieterViewDaily()` an und entfernt einen alten Trigger auf
   `updateAktiveMieterView()`. Der Wrapper wartet bis zu 30 Sekunden auf den Script-Lock
   und schützt damit den vollständigen View-Refresh; ein wegen eines belegten Locks
   übersprungener Lauf wird protokolliert. Die Apps-Script-Zeitzone muss auf `Europe/Berlin`
   stehen.
   Ab 4.8.24 zusätzlich `installDailyRentChangeTrigger()` (`Mietaenderungen.gs`) einmal
   ausführen: genau ein täglicher Trigger für `applyDueRentChanges()`, der fällige geplante
   Mietänderungen übernimmt (wartet bis zu 2 Minuten auf den Script-Lock, läuft nicht während
   einer Rücksicherung).
7. Den täglichen Handler einmal manuell auslösen und `_view_aktive_mieter` prüfen. Die
   aktuellen Mieter müssen weiterhin enthalten sein. Das Ereignisobjekt eines Zeit-Triggers
   darf nicht als Stichtag an die Datumslogik weitergereicht werden.
8. Mit dem passenden Umgebungsschlüssel einen geschützten Lese- und Schreibtest
   durchführen.
9. Ergebnis, Deployment-Version und Rollback-Stand in der Deployment-Historie im
   `CHANGELOG.md` ergänzen: einen TEST-Deploy aus dem PR-Stand im selben PR, einen
   PROD-Deploy (nur aus `main` nach Merge) im nächsten ohnehin anstehenden PR.

Ab 4.8.18 (Datenstand-Stempel, Details in `docs/performance.md`):

- **Initialisierung:** keine. Die Properties `HV_DATENSTAND_DATEN` und
  `HV_DATENSTAND_VERBRAUCH` entstehen beim ersten Lesen. Kein Schemaschritt, keine neue
  Autorisierung (`PropertiesService`, `CacheService`, `Utilities`).
- **Skriptfunktionen im Editor**, die Daten ändern (z. B. Migrationen,
  `prepareContractSchema()` in `Contracts.gs`), lösen keinen Stempel aus. Danach in
  `Datenstand.gs` die Funktion `bumpDatenstandSafe` ausführen, sonst zeigt die App die Änderung
  erst nach spätestens 6 Stunden.
- **Prüfung nach dem Deploy:** App zweimal öffnen → beim zweiten Mal „keine Änderungen“.
  Dann eine Zelle in `Zahlungen` ändern und die App neu öffnen → vollständiges Laden ohne
  „keine Änderungen“ (bestätigt den einfachen Trigger `onEdit`).
- **Zwischenspeicher:** Fällt der `CacheService` aus oder fehlt ein Stück, liest das Backend
  wie bisher aus den Blättern. Es ist nichts zu tun.
- **Rollback:** auf die vorherige Bereitstellung (4.8.17); die zusätzlichen Properties
  stören ältere Versionen nicht. Die Stempel-Properties können bleiben.

Für P6.6c muss die Capability `rent_increase_review_writes: true` mit einem
autorisierten `admin`- oder `erfassen`-Profil zurückkommen. Danach mindestens einen
fälligen Prüfabschluss, eine Wiederöffnung und die Wiedervorlage nach zwölf Monaten
prüfen. Ein erneuter Abschluss mit derselben Signatur muss als bereits gespeichert
gelten und darf den ursprünglichen Abschlusszeitpunkt nicht verändern. Das neue
Blatt ist pro Vertrag idempotent; Vertragsdaten und Mietbeträge werden durch diese
Aktion nicht geändert.

## Sicherheitsgrenzen

- Keine Schlüssel in `config.js`, `config.local.example.js`, GitHub Actions oder Logs.
- Keine Backend-URL in `config.js`; lokale URLs gehören ausschließlich in die
  ignorierte `runtime-config.js`.
- Test- und Produktionsschlüssel niemals teilen oder wiederverwenden.
- Die produktive und die synthetische TEST-Web-App-URL sind ohne gültigen Schlüssel
  nicht ausreichend, um Daten zu lesen; die Schutzwirkung wird mit einem echten
  `UNAUTHORIZED`-Test bestätigt.
- Eine Testumgebung mit einer kopierten Produktivdatei ist nicht automatisch anonymisiert.
- Für lokale Tests mit der echten TEST-API kann einmalig `runtime-secrets.example.js` nach
  `runtime-secrets.js` kopiert und dort ausschließlich der TEST-`APP_ACCESS_KEY` eingetragen
  werden. `runtime-secrets.js` ist in `.gitignore`, wird nicht in das GitHub-Pages-Artefakt
  kopiert und enthält keinen PROD-Schlüssel. Beim ersten Abruf übernimmt `cloud-service.js`
  den lokalen TEST-Schlüssel automatisch in den umgebungsbezogenen Browser-Speicher. Danach
  ist keine erneute Eingabe bei neuen Cache-Busting-URLs oder lokalen Ports erforderlich.
