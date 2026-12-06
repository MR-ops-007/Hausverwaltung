# Datenmodell - Hausverwaltung (Google Sheets Backend)

## 1. Philosophie
Dieses Modell folgt dem Prinzip eines **Transaction Log**. Jede Eingabe in der App erzeugt eine neue Zeile in der Tabelle `Zaehlerstaende` oder `Zahlungen`. Dies ermöglicht eine lückenlose Historie und einfache Korrekturen.

**Wichtige Änderung:** Das alte Sheet `Mieter` wurde in `Personen` und `Vertraege` aufgeteilt. `Vertragsparteien` ermöglicht mehrere Hauptmieter pro Vertrag.

---

## 2. Erweiterbarkeit
Siehe Originalversion (zusatz_wert, bezeichnung).

### IDs und Sortierung

`vertrag_id`, `einheit_id` und `person_id` sind eindeutige fachliche Schlüssel,
keine Zeilennummern. Zeilen dürfen zur Übersicht eingefügt und vollständig sortiert
werden; IDs und Fremdschlüssel bleiben dabei unverändert. Nur ganze Datensätze
sortieren, nicht einzelne Spalten gegeneinander verschieben.
Schreiboperationen lösen die aktuelle Zeilenposition anhand der eindeutigen ID auf.
Der Vertrags-Schreibweg verweigert Änderungen bei doppelter `vertrag_id`.

### Datumsregel (ab Backend 4.8.21)

Für alle Blätter gilt dieselbe Speicherform. Die App schreibt Datums- und Zeitwerte nie als Text:

| Art | Gespeichert als | Zahlenformat | Beispiel |
| --- | --- | --- | --- |
| Datum | echtes Datum, Mitternacht Europe/Berlin | `dd.MM.yyyy` | `31.12.2025` |
| Zeitpunkt | echtes Datum mit Uhrzeit, Europe/Berlin | `dd.MM.yyyy HH:mm:ss` | `30.11.2026 20:59:00` |
| Monat | Text | – | `2026-05` (`mietmonat`, `index_*_monat`) |

Welche Spalte welche Art hat, steht ausschließlich in `apps-script/SheetDates.js`
(`sheetDates.columns`). Dort sind die Datums- und Zeitspalten aus `Vertraege`, `Zahlungen`,
`Zaehlerstaende`, `Zaehlerstand_Korrekturen`, `MieterhöhungsPrüfungen`, `Mietanpassungen`,
`MieterwechselProtokoll` und den Views `_view_*` eingetragen. Gelesen werden alle bisherigen
Formen (Date, `YYYY-MM-DD`, `dd.MM.yyyy`, mit oder ohne Uhrzeit, ISO-Zeitpunkt mit Zone);
verglichen wird über den Kalendertag bzw. Zeitpunkt in Europe/Berlin. `tests/date-rule.test.js`
schlägt fehl, wenn eine neue Datumsspalte nicht eingetragen ist oder eine neue schreibende
Funktion die Regel nicht anwendet. Bestandsdaten stellt `formatDateColumns()` (Datei `Wartung.gs`)
einmalig um; nicht lesbare Werte bleiben stehen und werden gemeldet. Von Hand gepflegte
Datumsfelder in `Objekte` und `Parameter` schreibt die App nicht.

**Zeitzone Europe/Berlin.** Text ohne Zeitzone gilt immer als Uhrzeit in Europe/Berlin, auch auf
einem Gerät in einer anderen Zeitzone (ab Backend 4.8.25; `SheetDates.js` rechnet über `Intl`, nicht
in Gerätezeit). Die Datumshelfer in `ui-service.js` (Verbrauchszeiträume, Jahresableitung,
Zeitstempel neuer Zählerstände) nutzen dieselbe Regel. Apps Script (Manifest `timeZone`) und
`npm test` laufen auf Europe/Berlin; `tests/sheet-dates-zone.test.js` läuft zusätzlich unter
America/New_York.

---

## 3. Transaktions-Daten (Dynamisch)

### Tabelle: `Zaehlerstaende` (Messwerte)
Speichert jeden Zählerstand (nicht mehr `Transaktionen`).

| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `stand_id` | String | PK: Eindeutige ID im Format `ST_{objekt_id}_{einheit_id}_{zaehler_id}_{YYYY-MM-DD HH:mm}` |
| **B** | `objekt_id` | String | Fremdschlüssel (FK) (verknüpft mit Objekte) FK -> Zaehler.objekt_id |
| **C** | `einheit_id` | String | Fremdschlüssel (FK) (verknüpft mit Einheiten) FK -> Zaehler.einheit_id |
| **D** | `zaehler_id` | String | ID des konkreten Zählers/Messpunkts; für neue Daten nach `Z_{einheit_id}_{medium}` oder `Z_{einheit_id}_{medium}_{messpunkt}` |
| **E** | `zeitstempel` | Zeitpunkt | echtes Datum, Format `dd.MM.yyyy HH:mm:ss` (Datumsregel); die App sendet `DD.MM.YYYY HH:mm` |
| **F** | `wert` | Zahl | Gemessener Wert (m³, kWh, l) |
| **G** | `quelle` | String | `UI`, `Import`, `Korrektur` |

**Identität neuer UI-Eingaben (ab Backend 4.6.4):** `ST_{zaehler_id}_{YYYY-MM-DD HH:mm}` (kurzes Format, ältere Zeilen behalten das lange Format oben). Die UI bildet die `stand_id` beim Erfassen; eine Wiederholung mit gleicher `stand_id` und gleichem Wert wird nicht doppelt geschrieben, bei anderem Wert meldet das Backend einen Konflikt (ab 4.8.4, siehe `docs/offline-sync-und-korrekturen.md`).

### Tabelle: `Zaehlerstand_Korrekturen` (Protokoll, ab Backend 4.8.4)
Wird beim ersten Überschreiben eines Zählerstands automatisch angelegt. Nur Historie, wird nicht ausgewertet.

| Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- |
| `korrigiert_am` | Zeitpunkt | echtes Datum, Format `dd.MM.yyyy HH:mm:ss` (Datumsregel; bis 4.8.20 Text `YYYY-MM-DD HH:mm:ss`) |
| `stand_id` | String | überschriebener Zählerstand (FK -> Zaehlerstaende.stand_id) |
| `zaehler_id` | String | betroffener Zähler |
| `alter_wert` / `neuer_wert` | Zahl | Wert vor und nach der Korrektur |
| `grund` | String | Pflichtangabe des Nutzers (mind. 3 Zeichen) |
| `quelle` | String | Quelle des neuen Eintrags |
| `art` | String | `GLEICHE_MINUTE` (gleiche `stand_id`) oder `NAHE_ABLESUNG` (Wert bis 15 Minuten davor) |

### Tabelle: `Zahlungen`
Speichert jede Zahlung auf einen Vertrag.

| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `zahlung_id` | String | PK: Eindeutige ID |
| **B** | `vertrag_id` | String | FK -> Vertraege.vertrag_id |
| **C** | `datum` | Datum | Buchungsdatum |
| **D** | `betrag` | Zahl | Gezahlter Betrag |
| **E** | `art` | String | `Miete`, `Kaution`, `Nachzahlung`, `Erstattung`, `Strom` (ab 4.9.0: separat vereinbarte Stromkosten, zählen nicht zur Miete), `Storno` |
| **F** | `mietmonat` | Text, optional | Fachlicher Monat `YYYY-MM`; bei Kaution und ausdrücklich nicht zugeordnetem Guthaben leer |
| **G** | `storno_von` | String, optional | `zahlung_id` der stornierten Buchung |
| **H** | `gegen_art` | String, optional | Ursprüngliche Art bei `art = Storno`, insbesondere `Kaution` |
| **I** | `zahlungsgruppe_id` | String, optional | Gemeinsame ID für Teilbuchungen aus einem tatsächlichen Zahlungseingang |

`zahlung_id` ist der Idempotenzschlüssel des Schreibwegs. Ein erneuter Versand mit
derselben ID und denselben Buchungsdaten wird als bereits vorhanden bestätigt und
erzeugt keine zweite Zeile. Die Wiederverwendung einer ID mit abweichendem Vertrag,
Datum, Betrag, Art oder fachlicher Zuordnung wird als Konflikt abgewiesen. `datum`
ist das tatsächliche Eingangsdatum; `mietmonat` ist die fachliche Zuordnung. Dadurch
kann eine Zahlung am 11.11.2026 den Mietmonat `2026-02` ausgleichen. Korrekturen werden
append-only als eigene Gegenbuchung gespeichert: `art = Storno`, eigene `zahlung_id`,
`storno_von` und ein gegenläufiger Betrag. Eine Erstattung vom Vermieter an den Mieter
wird als `art = Erstattung` mit negativem `betrag` erfasst. Kautionen werden nicht in
die Monatsmiete eingerechnet, sondern separat gegen `Vertraege.kaution_soll` ausgewertet.
Die ursprüngliche Zahlung bleibt unverändert nachvollziehbar. Wird ein Eingang auf mehrere
Mietmonate verteilt, erhält jede Teilbuchung eine eigene `zahlung_id` und dieselbe
`zahlungsgruppe_id`. Die Summe aller Teilbuchungen dieser Gruppe entspricht exakt dem
tatsächlichen Eingang. Ein Rest ohne `mietmonat` ist ein ausdrücklich bestätigtes
Mietguthaben, nicht eine Kaution; er wird in der Übersicht separat als Guthaben geführt.

Der erste Kontoauszug-Import unterstützt CSV-Dateien lokal im Browser. Die App liest
keine Bankzugänge und sendet keine Datei an einen externen Dienst. Vertragsvorschläge
werden aus Name, Verwendungszweck, Vertrags-ID und Sollbetrag gebildet und müssen vor
dem Speichern bestätigt werden. CAMT.053 und MT940 sind ein späterer Importausbau.

---

## 4. Stammdaten

### Tabelle: `Objekte` (Häuser)
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `objekt_id` | String | PK: Eindeutiger Key |
| **B** | `bezeichnung` | String | Name (z.B. "Haus am See") |
| **C** | `strasse` | String | Anschrift |
| **D** | `plz` | String | PLZ |
| **E** | `ort` | String | Ort |
| **F** | `adresszusatz` | String | Optional |
| **G** | `besitzer_id` | String | FK -> Nutzer.nutzer_id (Optional: für Datenschutz) |
| **H** | `eingange` | String | Optional: kommagetrennte Gebäudeeingänge, z. B. `A,B,C` |

#### Regelspalten für die Mieterhöhungsprüfung (ab Backend 4.8.16)

`prepareContractSchema()` hängt diese optionalen Spalten an vorhandene Spalten an; es gelten
keine festen Spaltenbuchstaben. Leere Werte sind zulässig.

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `kappungsgrenze_prozent` | Zahl | Örtliche Kappungsgrenze für Wohnraum, z. B. `15` oder `20` (Werte bis `1` werden als Anteil gelesen) |
| `kappungsgrenze_gueltig_ab` | Datum, optional | Beginn der Gültigkeit |
| `kappungsgrenze_gueltig_bis` | Datum, optional | Ende der Gültigkeit |
| `kappungsgrenze_quelle` | String | Fundstelle, z. B. Landesverordnung |
| `kappungsgrenze_geprueft_am` | Datum | Datum der letzten fachlichen Prüfung |
| `vergleichsmiete_monatlich` | Zahl, optional | Ortsübliche Vergleichsmiete je Monat |
| `vergleichsmiete_pro_qm` | Zahl, optional | Ortsübliche Vergleichsmiete je m² |
| `gewerbe_pruefung_intervall_jahre` | Zahl, optional | Prüfintervall für Gewerbeverträge, Standard `5` |

#### Ableseintervall (ab UX-7b, nur Frontend)

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `ablese_intervall_monate` | Zahl, optional | Standard-Ableseintervall der Zähler dieses Hauses in Monaten; nur ganze Zahlen; leer, `0` oder ungültig (z. B. `1,5`) = `1` (monatlich); `nie` = Zähler dieses Hauses werden nicht abgelesen. Fällig ist ein Zähler, wenn im laufenden Kalenderzeitraum (Monat, Quartal, Halbjahr, Jahr) noch kein Stand vorliegt. |

Die Spalte wird bei Bedarf von Hand am Ende des Blatts angelegt; das Backend reicht alle Spalten
unverändert an die App weiter.

Fehlt eine zeitlich passende Kappungsgrenze, verwendet `contractService.rentIncreaseCap()`
20 % und kennzeichnet den Wert als „Standardwert 20 %; örtliche Prüfung ausstehend“.
Die Regeln selbst stehen in `docs/p6-6-mieterhoehungs-erinnerungen.md`.

#### Reservierter Testbereich

Das Objekt `TEST` ist als dauerhaft getrennter Testbereich reserviert. Es dient zur Prüfung produktiver Schreibwege, ohne reale Objekt-, Einheiten- oder Zählerdaten zu verändern.

Zugehörige Stammdaten:

```text
objekt_id: TEST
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

Der Testbereich enthält eine belegte Testwohnung (`TEST_WE_01`), einen Leerstand (`TEST_WE_02`) und einen Allgemeinbereich (`TEST_Allgemein`); diese legt `ensureProdTestData()` an. Für die PROD-Zahlungsabnahme am 2026-11-14 wurde zusätzlich manuell ein Fixture `TEST_WE_03` mit Vertrag 34 und synthetischen Testpersonen ergänzt (siehe `docs/betrieb.md`). Es ist kein Bestandteil der Seed-Funktion; ob es im Sheet noch existiert, ist vor weiteren Tests zu prüfen. Er nutzt noch die historisch gewachsenen Test-IDs. Die UI muss Vorwerte unabhängig davon immer nach `zaehler_id`, `objekt_id` und `einheit_id` filtern.

Auswertungen und spätere Dashboards sollen diesen Testbereich entweder sichtbar als Testdaten markieren oder aus produktiven Kennzahlen ausschließen.

### Tabelle: `Einheiten` (Wohnungen/Gewerbe)
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `einheit_id` | String | PK: Eindeutiger Key |
| **B** | `objekt_id` | String | FK -> Objekte.objekt_id |
| **C** | `typ` | String | `Wohnung`, `Gewerbe`, `Allgemein` |
| **D** | `nummer` | String | Anzeigename (z.B. "1. OG rechts") |
| **E** | `qm` | Zahl | Wohnfläche |
| **F** | `personen_standard` | Zahl | Standardbelegung (Soll) |
| **G** | `eingang` | String | Optional: Gebäudeeingang, z. B. `A`, `B`, `C` oder `Allgemein` |

#### LOK Eingänge

Das Objekt `LOK` nutzt die optionalen Gebäudeeingänge `A`, `B` und `C`.

Aktuelle Zuordnung:

```text
LOK_WE_01 bis LOK_WE_05 -> Eingang A
LOK_WE_06 bis LOK_WE_09 -> Eingang B
LOK_WE_10_A -> Eingang B
LOK_WE_10_B -> Eingang B
LOK_WE_10_S -> Eingang B
LOK_WE_11 bis LOK_WE_15 -> Eingang C
LOK_GE_01 -> Eingang A
LOK_Allgemein -> Allgemein
```

Die Zuordnung wird in Apps Script zentral über `getLokEinheitEntranceMapping_` (Datei `Testdaten.gs`) gepflegt, damit Korrekturen nicht an mehreren Stellen erfolgen müssen. `ensureLokStructureData` ergänzt die Felder `Objekte.eingange` und `Einheiten.eingang` sowie fehlende LOK-Einheiten und Zähler idempotent.

### Tabelle: `Personen` (Natürliche Personen)
**Wichtig:** Trennt Person von Mietvertrag. Mehr Hauptmieter sind hier möglich.
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `person_id` | String | PK: Eindeutiger Key |
| **B** | `name` | String | Nachname |
| **C** | `vorname` | String | Vorname |
| **D** | `email` | String | Optional |
| **E** | `telefon` | String | Optional |
| **F** | `personen_aktuell` | Zahl | Reale Anzahl der dort lebenden Personen (für Umlageschlüssel) |

### Tabelle: `Vertraege` (Mietverhältnisse)
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `vertrag_id` | String | PK: Eindeutiger Key |
| **B** | `einheit_id` | String | FK -> Einheiten.einheit_id |
| **C** | `hauptperson_id` | String | FK -> Personen.person_id (Technischer Anker für 1. Ansprechpartner) |
| **D** | `start_datum` | Datum | Mietbeginn (Historisch: `einzug_datum`) |
| **E** | `end_datum` | Datum | Mietende (Historisch: `auszug_datum`, wenn bekannt) |
| **F** | `aktiv` | Boolean | TRUE = Aktuell |
| **G** | `mietmodell` | String | `Kalt+NK`, `Pauschal`, `Warmmiete` |
| **H** | `erhoehungs_typ` | String | `Index`, `Staffel`, `Normal` |
| **I** | `letzte_anpassung` | Datum | Letzte vertragliche Mietpreisänderung |
| **J** | `soll_kaltmiete` | Zahl | Aktuelle Soll-Kaltmiete |
| **K** | `soll_nebenkosten` | Zahl | Aktuelle Soll-Nebenkosten |
| **L** | `soll_gesamt` | Zahl | Summe aus soll_kaltmiete und soll_nebenkosten |
| **M** | `kaution_soll` | Zahl | Vereinbarte Kautionssumme |
| **N** | `kaution_ist` | Zahl | Tatsächlich bisher gezahlte Kaution |
| **O** | `zahlungsziel_typ` | String | `WERKTAG` oder `KALENDERTAG`; Standard ist der 3. Werktag |
| **P** | `zahlungsziel_wert` | Zahl | Anzahl des Werktags oder Kalendertag des Monats, z. B. `3` oder `15` |

#### Erweiterung ab Backend 4.7.0 (angehängte Spalten)

Neue Felder werden nach vorhandenen Spalten angehängt, nicht anhand fester
Spaltenbuchstaben geschrieben:

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `vertragsdokument_url` | String | HTTPS-Link auf bestehenden Vertrag |
| `sondervereinbarungen_url` | String | HTTPS-Link auf bestehende Zusatzvereinbarung |
| `vertrag_hinweis` | String | Vertragliche Besonderheiten |
| `nk_betriebskosten` | Zahl, optional | Dokumentierter Teilbetrag |
| `nk_heizung_warmwasser` | Zahl, optional | Dokumentierter Teilbetrag |
| `index_basis_monat` | Text YYYY-MM | Monat des maßgeblichen Indexstands |
| `index_basis_wert` | Zahl | Maßgeblicher Indexstand |
| `index_reihe` | String | VPI-Reihe einschließlich Basisjahr |

`mietmodell` und `erhoehungs_typ` bleiben getrennt. `Pauschal` bedeutet hier keine
Nebenkostenabrechnung. `soll_nebenkosten` bleibt Pflicht beim Speichern und die
verbindliche Rechengröße. Optionale Teilbeträge ändern sie nicht.
`soll_gesamt = soll_kaltmiete + soll_nebenkosten`.

Für die Mieteingangsansicht wird die Zahlungsfrist pro Vertrag geführt. Bei
`zahlungsziel_typ = WERKTAG` zählt die Anwendung Montag bis Freitag und überspringt
bundesweite Feiertage; `zahlungsziel_wert = 3` bedeutet also „3. Werktag des Monats“.
Bei `KALENDERTAG` bezeichnet der Wert den vereinbarten Tag, zum Beispiel den 15.;
fällt dieser auf ein Wochenende oder einen Feiertag, wird der nächste Werktag als
Frist verwendet.
Im ersten Vertragsmonat wird ein späterer Mietbeginn als frühester Zahlungstermin
berücksichtigt. Ein individueller Zahlungstermin wird nicht aus dem Gehaltseingang
erraten, sondern ausdrücklich im Vertrag hinterlegt.

Neue Tabelle `Mietanpassungen` (Zeilen werden nicht gelöscht): `anpassung_id`, `vertrag_id` (FK),
`art` (`INDEX`/`STAMMDATEN`/`MIETAENDERUNG`/`NEBENKOSTEN`/`KORREKTUR`), `erfasst_am`, `wirksam_ab`, `zugang_datum`,
`erklaerung_url`, `index_neu_monat`, `index_neu_wert`, `index_reihe`,
`vorher_json`, `nachher_json`, ab Backend 4.8.24 außerdem `status`, `grund`, `korrigiert_id`
und `status_am`. Snapshots dokumentieren Historie; aktueller Stand
bleibt ausschließlich in `Vertraege`.

**Mietänderung mit „gilt ab“ (P6.8a, ab 4.8.24).** Nettokaltmiete und Nebenkosten ändern sich nur
noch über „Miete ändern“ (`MIETE_AENDERN`), nicht mehr über „Vertragsdaten speichern“.

| Spalte | Bedeutung |
| :--- | :--- |
| `status` | `GEPLANT` (gilt ab einem künftigen Tag, `Vertraege` bleibt unverändert), `WIRKSAM` (steht in `Vertraege`), `STORNIERT` (geplante Änderung zurückgenommen, Zeile bleibt). Leer gilt als `WIRKSAM` (Bestandszeilen). |
| `grund` | Pflicht bei `KORREKTUR`: was korrigiert wurde. Optional bei `MIETAENDERUNG`/`NEBENKOSTEN` (z. B. „Grundsteuer 2027“). |
| `korrigiert_id` | Bei `KORREKTUR`: `anpassung_id` der korrigierten Mietstufe; leer = die Miete seit Mietbeginn. |
| `status_am` | Zeitpunkt, an dem die Zeile wirksam (sofort oder durch die tägliche Übernahme) oder storniert wurde. Datumsregel: Zeitpunkt. |

- `MIETAENDERUNG`: neue Miete ab `wirksam_ab` (Pflicht, innerhalb der Vertragslaufzeit, nach dem
  Mietbeginn und nach der letzten wirksamen Stufe). Zukunft → `GEPLANT`; heute oder früher →
  `WIRKSAM`, `Vertraege` wird sofort aktualisiert. Rückwirkend nur nach Bestätigung in der App.
  `letzte_anpassung` wird auf `wirksam_ab` gesetzt, wenn sich die Nettokaltmiete ändert.
  `erklaerung_url` und `zugang_datum` sind optional; ohne Link zeigt die App „Nachweis offen“.
  Höchstens eine geplante Änderung je Vertrag und Stichtag.
- `NEBENKOSTEN`: wie `MIETAENDERUNG`, aber nur die Nebenkosten ändern sich („Nebenkostenanpassung“,
  z. B. weitergegebene Grundsteuer); `letzte_anpassung` bleibt, die Mieterhöhungsprüfung zählt sie
  nicht, die Soll-Historie schon. Die Art erfasst nur das neue **Gesamt**-Nebenkostensoll ab einem
  Stichtag (MVP) und ist **kein** Nebenkostenabrechnungsmodell: keine einzelnen Kostenarten, keine
  Belege, keine Umlageschlüssel, keine rechtliche Prüfung der Weitergabe. Das ist ein eigenes
  Folgepaket („Nebenkosten je Kostenart“ in `ROADMAP.md`).
- `KORREKTUR`: berichtigt die geltende Stufe (Tippfehler) für denselben Zeitraum; `wirksam_ab` ist
  das „gilt ab“ der korrigierten Stufe bzw. der Mietbeginn. `Vertraege` wird sofort aktualisiert,
  `letzte_anpassung` bleibt. Geplante Änderungen werden nicht korrigiert, sondern storniert und neu
  angelegt.
- Die tägliche Funktion `applyDueRentChanges()` (`Mietaenderungen.gs`) übernimmt fällige
  `GEPLANT`-Zeilen (`MIETAENDERUNG` und `NEBENKOSTEN`) in `Vertraege` und setzt sie auf `WIRKSAM`.

Für die Mieteingangsansicht wird der historische monatliche Sollbetrag aus diesen
Snapshots abgeleitet. `wirksam_ab` ist bei dokumentierten Indexanpassungen der primäre
Wirksamkeitsmonat; für ältere `STAMMDATEN`-Zeilen ohne diesen Wert verwendet die UI
`nachher_json.letzte_anpassung` und ersatzweise den Erfassungsmonat als ausdrücklich
markierten Kompatibilitäts-Fallback. Eine Historienzeile ohne Änderung von
`soll_gesamt` verändert den Monats-Sollbetrag nicht. Gespeicherte Zahlungseingänge werden
nicht rückwirkend umgebucht. Die Ableitung ist damit eine reine Leselogik und benötigt
keine zusätzliche Spalte oder Apps-Script-Berechnung. Für Monate ab dem letzten vergangenen
Historieneintrag bleibt `Vertraege.soll_gesamt` die Gegenwartswahrheit. Weicht dieser Wert
vom letzten `nachher_json.soll_gesamt` ab, zeigt die UI einen Prüfhinweis; sie verwendet
nicht still den alten Snapshot. Zukünftige `wirksam_ab`-Einträge bleiben für ihre späteren
Monate auswertbar. Die Auswertung erfolgt monatsweise, nicht anteilig nach Tagen.
Ab 4.8.24: Liegt `wirksam_ab` nicht auf einem Monatsersten, gilt die neue Miete ab dem
Folgemonat. Stornierte Zeilen zählen nicht. Eine `KORREKTUR` ersetzt den Betrag der korrigierten
Stufe (bzw. die Miete vor der ersten Stufe) und ist selbst kein Mietwechsel. Geplante Stufen gelten
ab ihrem Monat, auch solange `Vertraege` noch den bisherigen Betrag enthält.
Ist `Vertraege.letzte_anpassung` befüllt, aber keine passende Zeile in
`Mietanpassungen` vorhanden, meldet die UI diese unvollständige Historie ausdrücklich.

Indexvorschau betrifft ausschließlich Nettokaltmiete; die Übernahme benötigt
explizite Bestätigung und dokumentierte Erklärung. `aktiv` bleibt maßgeblicher
Vertragszustand. Etage/Kündigungsverzicht sind nicht Bestandteil dieses Ausbaus.
Vollständige Analyse, Fristen, Einschränkungen und reversibler Migrationsplan:
[Vertragskonzept](docs/contracts-index-plan.md).

### Mieterwechsel (P6.7b)

Ein Mieterwechsel überschreibt keinen bestehenden Vertrag. Der Admin-only-Schreibtyp
`MIETERWECHSEL_ANLEGEN` beendet den bisherigen Vertrag mit `end_datum` am Tag vor dem
neuen `start_datum` und legt eine neue Zeile mit eigener `vertrag_id` sowie neue Zeilen
in `Vertragsparteien` an. Beide Verträge behalten dieselbe `einheit_id`; Zahlungen,
Kautionen und Mietanpassungen bleiben über die jeweilige Vertrags-ID getrennt.

Der Vorgang läuft im zentralen Apps-Script-Lock, benötigt den erwarteten Snapshot des
alten Vertrags und prüft vor dem Schreiben `contractService.validateContractPeriods()`.
Eine Wiederholung derselben neuen Vertrags-ID ist nur bei identischen Vertragsdaten und
identischen Parteien idempotent; eine abweichende Wiederholung, eine Überschneidung oder eine
unbekannte Fremdschlüsselreferenz wird abgewiesen. `aktiv` wird für den aktuellen Tag aus
`start_datum` und `end_datum` abgeleitet. `kaution_ist` wird beim Anlegen nicht aus dem Client
übernommen, sondern aus den Zahlungsdaten abgeleitet. Doppelte Personenverknüpfungen werden
abgewiesen. Ein Mieterwechsel innerhalb eines Monats wird nicht automatisch anteilig berechnet,
sondern als fachlicher Hinweis zurückgegeben.

Ab Backend 4.8.21 gilt auch hier die Datumsregel (Abschnitt „Datumsregel“); davor entstand
ISO-Text (`2027-01-31`).

### Neuvermietung und neue Personen (P6.7c, ab Backend 4.8.20)

`NEUVERMIETUNG_ANLEGEN` (Admin-only, Vertrags-Token, Script-Lock) legt für eine Einheit ohne
laufenden Vertrag einen neuen Vertrag ohne Vorgänger an. Abgewiesen werden eine Einheit mit
laufendem Vertrag (dafür gilt der Mieterwechsel) und jede Überschneidung mit einem früheren oder
bereits angelegten künftigen Vertrag. Leerstands-Platzhalter (kein Start, keine Person, Beträge 0)
zählen dabei nicht und bleiben unverändert stehen. Es werden keine Werte früherer Verträge
übernommen. Das Protokoll steht ebenfalls in `MieterwechselProtokoll`, mit leerer
`vertrag_alt_id`.

Beide Schreibtypen nehmen optional `neue_personen` entgegen (`person_id`, `vorname`, `name`) und
legen diese Zeilen in `Personen` im selben Vorgang an; jede neue Person muss Vertragspartei
werden. Eine bestehende `person_id` mit gleichem Namen gilt als bereits angelegt, mit anderem
Namen als Konflikt. Die Oberfläche vergibt Vertrags- und Personen-IDs fortlaufend im vorhandenen
Schema (`38` → `39`, `P9` → `P10`) einmal je Entwurf, damit eine Wiederholung nichts doppelt
anlegt.

Das append-only Blatt `MieterwechselProtokoll` speichert `mieterwechsel_id`, die alte und neue
Vertrags-ID, den Fingerabdruck der normalisierten Anlageanfrage und `erfasst_am`. Dieser
Fingerabdruck ist die Idempotenzquelle für Wiederholungen; spätere Mietanpassungen oder
Kautionszahlungen verändern ihn nicht. Das Blatt wird ausschließlich über
`prepareContractSchema()` angelegt.

Die UI kann ungespeicherte Indexwerte aus der öffentlichen Bundesbank-Reihe
`BBDP1.M.DE.N.VPI.C.A00000.I20.L` abrufen (Destatis-Daten, VPI Deutschland,
monatlicher Gesamtindex, unbereinigt, 2020=100). Indexstände werden abgerufen,
nicht aus Mietbeträgen geschätzt. Monat, Reihe und Basis werden geprüft; fehlende
oder zukünftige Werte bleiben leer. Eine bestehende gespeicherte Indexbasis wird
nicht automatisch ersetzt. Der Abruf ändert keine produktiven Vertragsdaten.

### Tabelle: `MieterhöhungsPrüfungen` (ab Backend 4.8.15)

Geräteübergreifender Status der internen Mieterhöhungsprüfung. Genau eine Zeile je Vertrag;
die Zeile wird beim Abschließen oder Wiederöffnen aktualisiert. Das Blatt wird ausschließlich
über `prepareContractSchema()` angelegt; Datums- und Zeitspalten werden dabei nach der Datumsregel
formatiert (bis 4.8.20 als Text).
Vertragsdaten und Mietbeträge ändern sich durch diesen Schreibweg nicht.

| Feld | Typ | Bedeutung |
| --- | --- | --- |
| `pruefung_id` | String | PK im Format `VERTRAG:{vertrag_id}` |
| `vertrag_id` | String | FK -> Vertraege.vertrag_id |
| `signatur` | String | Signatur der Erinnerung inklusive Regelbasis; ändert sie sich, gilt der Abschluss nicht mehr |
| `status` | String | `ERLEDIGT` oder `OFFEN` |
| `erledigt_am` | Zeitpunkt | Abschluss (Datumsregel) |
| `wiedervorlage_ab` | Datum | Wiedervorlage; Standard zwölf Monate nach Abschluss, individuell wählbar, nicht in der Vergangenheit |
| `erfasst_von` | String | Bezeichnung des Geräteschlüssels |
| `notiz` | String, optional | Prüfnotiz |
| `aktualisiert_am` | Zeitpunkt | Letzte Änderung |

Schreibtyp: `MIETERHOEHUNG_PRUEFUNG_SPEICHERN` mit den Aktionen `ABSCHLIESSEN` und
`WIEDER_OEFFNEN` (Feld `aktion`); ein identischer Abschluss ist idempotent. Erlaubt für die Rollen `admin`
und `erfassen`. Ob die Prüfung als Wohnraum oder Gewerbe bewertet wird, leitet
`contractService.rentIncreaseScope()` aus `Einheiten.typ` ab (ersatzweise aus einem
optionalen Vertragsfeld `mietrecht_bereich`, wenn `typ` leer ist); ist das nicht eindeutig, bleibt die Prüfung
als „Prüfung erforderlich“ markiert.

### Tabelle: `Vertragsparteien` (N:M zwischen Vertrag und Person)
**Wichtig:** Ermöglicht mehrere Hauptmieter (z.B. 2 Personen mit Rolle "Hauptmieter").
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `vertrag_id` | String | FK -> Vertraege.vertrag_id (PK) |
| **B** | `person_id` | String | FK -> Personen.person_id (PK) |
| **C** | `rolle` | String | `Hauptmieter`, `Mitmieter`, `Eigentümer` |
| **D** | `ordnet` | Number | Optional: Reihenfolge (1, 2, ...) |
| **E** | `vollmacht` | Boolean | Optional: Wer darf den Vertrag führen? |

### Tabelle: `Zaehler` (Zähler-Definition)

**Wichtig:** Trennt den Zähler (Stammdaten) vom Messwert (`Zaehlerstaende`).

Diese Tabelle beschreibt, **welche Zähler existieren**, zu welchem Objekt bzw. welcher Einheit sie gehören und welche Regeln für die Plausibilitätsprüfung gelten. Die eigentlichen Ablesewerte werden ausschließlich in `Zaehlerstaende` gespeichert.

| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `zaehler_id` | String | ID des konkreten Zählers/Messpunkts. Neue IDs folgen `Z_{einheit_id}_{medium}` oder bei Bedarf `Z_{einheit_id}_{medium}_{messpunkt}` |
| **B** | `objekt_id` | String | FK -> Objekte.objekt_id; Pflichtfeld, da jeder Zähler einem Objekt zugeordnet ist |
| **C** | `einheit_id` | String | FK -> Einheiten.einheit_id; nullable für Allgemein-/Hauszähler |
| **D** | `medium` | String | `Kaltwasser`, `Warmwasser`, `Strom`, `Oel`, `Zusatz` |
| **E** | `bezeichnung` | String | Freitext/Anzeige, z. B. `Strom HT`, `Strom NT`, `Kaltwasser Bad`, `Öltank` |
| **F** | `einheit` | String | `m3`, `kWh`, `l`, `h` |
| **G** | `einbauort` | String | Freitext/Anzeige, z. B. `Keller`, `Flur`, `Wohnung`, `Zählerschrank` |
| **H** | `stellen` | Zahl | Anzahl der sichtbaren Zählerstellen vor dem Überlauf, z. B. `4` bei Zählern von `0000` bis `9999`; nullable, wenn nicht relevant |
| **I** | `ueberlauf_erlaubt` | Boolean | `TRUE`, wenn ein niedrigerer neuer Wert durch Zählerüberlauf plausibel sein kann; sonst `FALSE` |
| **J** | `max_plausibler_verbrauch` | Zahl | Optionaler Schwellenwert für maximal plausiblen Verbrauch je Ableseintervall; dient zur Warnung bei Extremwerten |
| **K** | `aktiv` | Boolean | `TRUE` = Zähler wird aktuell verwendet; `FALSE` = historischer/ersetzter Zähler |
| **L** | `ersetzt_durch_zaehler_id` | String | Optional: FK -> Zaehler.zaehler_id, wenn dieser Zähler durch einen neuen Zähler ersetzt wurde |
| **M** | `hinweis` | String | Freitext für Besonderheiten, z. B. `4-stelliger Zwischenzähler`, `OVAG-Hauptzähler`, `Zählerwechsel 2024` |
| **N** | `erfassbar` | Boolean | `TRUE`/leer = erscheint in der manuellen Eingabemaske; `FALSE` = wird nicht manuell erfasst |
| **O** | `berechnet` | Boolean | `TRUE` = berechneter/virtueller Wert; `FALSE`/leer = normaler physischer Zähler |
| **P** | `dashboard_anzeigen` | Boolean | `TRUE` = Wert darf später in Übersichten/Dashboards angezeigt werden; `FALSE` = nicht anzeigen |
| **Q** | `berechnungslogik` | String | Freitext zur fachlichen Herleitung eines berechneten Werts |
| – | `ablese_intervall_monate` | Zahl, optional (ab UX-7b) | Leer, `0` oder ungültig (Dezimalzahl, negativ, Text) = wie das Haus (`Objekte.ablese_intervall_monate`, sonst monatlich); ganze Zahl = alle N Monate, nie gerundet; `nie` = wird nicht abgelesen, keine Erinnerung. In TEST und PROD am 04.12.2026 angelegt. |

#### Zähleridentität

Für neue Zähler ist `zaehler_id` eine einheitgebundene fachliche ID. Das Standardformat ist:

```text
Z_{einheit_id}_{medium}
```

Wenn es innerhalb derselben Einheit mehrere Zähler mit demselben `medium` gibt, wird ein optionaler Messpunkt ergänzt:

```text
Z_{einheit_id}_{medium}_{messpunkt}
```

Beispiele:

```text
einheit_id: LOK_WE_10_A
medium: strom_ht_kwh
zaehler_id: Z_LOK_WE_10_A_strom_ht_kwh

einheit_id: LOK_WE_10_A
medium: kaltwasser_m3
zaehler_id: Z_LOK_WE_10_A_kaltwasser_m3

einheit_id: LOK_Allgemein
medium: kaltwasser_m3
messpunkt: hauptzaehler
zaehler_id: Z_LOK_Allgemein_kaltwasser_m3_hauptzaehler
```

`medium` beschreibt die Messgröße, z. B. `strom_ht_kwh`, `kaltwasser_m3`, `warmwasser_m3` oder `oel_stand_cm`. Es ersetzt keinen konkreten Zähler, sondern ist Bestandteil der ID.

Historische `zaehler_id`s bleiben gültig. Migrationen auf das neue Format erfolgen nur kontrolliert, wenn die betroffenen `Zaehlerstaende` eindeutig vorbereitet sind. Zur Sicherheit bleibt die UI-Vorwertsuche weiterhin auf `objekt_id + einheit_id + zaehler_id` eingegrenzt.

#### Erfassbare und berechnete Zähler

Die UI-Eingabemaske zeigt nur Zähler an, die aktiv und manuell erfassbar sind.

Ein Zähler wird in der Eingabemaske angezeigt, wenn:

```text
aktiv ist nicht FALSE
erfassbar ist nicht FALSE
berechnet ist nicht TRUE
```

Berechnete oder virtuelle Werte bleiben Teil des Datenmodells und können für Auswertungen, Verbrauchsberechnungen und Dashboards genutzt werden. Sie werden aber nicht als Eingabefeld in der manuellen Zählererfassung angezeigt.

Feldregeln:

- `erfassbar = TRUE`: Zähler erscheint in der manuellen Eingabemaske.
- `erfassbar = FALSE`: Zähler erscheint nicht in der manuellen Eingabemaske.
- `berechnet = TRUE`: Wert wird berechnet und nicht manuell eingegeben.
- `dashboard_anzeigen = TRUE`: Wert darf später in Übersichten/Dashboards angezeigt werden.
- `berechnungslogik`: Freitext zur fachlichen Herleitung eines berechneten Werts.

Beispiel:

| zaehler_id | Bedeutung | erfassbar | berechnet | dashboard_anzeigen | berechnungslogik |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `Z_KALTWASSER_KW_WOHNUNG_4` | Physischer Kaltwasserzähler Wohnung 4 | `TRUE` | `FALSE` | `TRUE` | leer |
| `Z_KALTWASSER_VERBRAUCH_WOHNUNG_4` | Berechneter Verbrauch zur Ermittlung des Warmwasser-Zulaufs | `FALSE` | `TRUE` | `TRUE` | Verbrauch aus physischem Kaltwasserzähler für Warmwasser-Zulauf-Berechnung |

#### Plausibilitätsregeln für Zählerstände

Die Validierung neuer Zählerstände basiert auf den Stammdaten aus `Zaehler` und den letzten gespeicherten Messwerten aus `Zaehlerstaende`.

Grundregeln:

1. **Erstablesung:** Wenn kein vorheriger Wert vorhanden ist, wird der neue Wert akzeptiert.
2. **Normalfall:** Wenn `neuer_wert >= letzter_wert`, ist der Wert grundsätzlich plausibel.
3. **Zählerüberlauf:** Wenn `neuer_wert < letzter_wert`, `ueberlauf_erlaubt = TRUE` und `stellen` gesetzt ist, kann ein Überlauf berechnet werden.
4. **Zählerwechsel:** Wenn ein alter Zähler durch einen neuen ersetzt wurde, darf der neue Zähler mit einem niedrigeren Wert starten. Dies muss über `aktiv`, `ersetzt_durch_zaehler_id` oder einen dokumentierten Hinweis nachvollziehbar sein.
5. **Warnung statt harter Blockade:** Bei unklaren Fällen soll die UI zunächst warnen und eine bewusste Bestätigung ermöglichen, statt Eingaben pauschal zu verhindern.
6. **Extremverbrauch:** Wenn `max_plausibler_verbrauch` gesetzt ist und der berechnete Verbrauch diesen Wert überschreitet, soll eine Warnung angezeigt werden.
7. **Rückläufige Füllstandszähler:** Bei `oel_stand_cm` ist ein niedrigerer Folgewert normaler Verbrauch. Ein höherer Folgewert bedeutet Betankung, Korrektur oder Messfehler und muss mit eigener Logik geprüft werden. Ein Überlauf ist hier fachlich nicht plausibel.
8. **Korrekturen und Mehrfachwerte (noch nicht umgesetzt):** Die geplante Sprung-/Verbrauchsprüfung darf mehrere Werte desselben Zählers am selben Tag nicht allein deshalb beanstanden, weil ein Zahlendreher korrigiert wurde. Korrekturen innerhalb von 15 Minuten überschreiben den Wert (Protokoll in `Zaehlerstand_Korrekturen`). Später bemerkte Fehler und bewusst zusätzliche Ablesungen erzeugen einen zweiten Wert am Tag; die Prüfung muss dann den jeweils letzten Wert je Zähler und Tag bewerten.

Beispiel Überlauf bei 4-stelligem Zähler:

```text
letzter_wert = 9876
neuer_wert = 123
stellen = 4
max_wert = 10000

verbrauch = 10000 - 9876 + 123 = 247
```

#### Migration bestehender Zählerstände

Bestehende importierte `Zaehlerstaende` enthalten alte `stand_id`-Werte in einem einheitlichen historischen Format, das nur auf `zaehler_id` und Datum basiert.

Da die bisherigen Produktivdaten im Wesentlichen aus einem Objekt stammen, ist die Migration überschaubar:

1. Fehlende `objekt_id` mit dem bekannten Bestandsobjekt ergänzen.
2. Fehlende `einheit_id` zuerst aus bereits vorbereiteten Bestandszeilen lernen, danach deterministisch aus der vorhandenen `zaehler_id` ableiten.
3. `stand_id` auf das neue Format `ST_{objekt_id}_{einheit_id}_{zaehler_id}_{YYYY-MM-DD HH:mm}` umstellen.
4. Per `writeStandIdMigrationReport` das Sheet `_migration_stand_id_report` erzeugen und prüfen, dass keine Mapping-Konflikte, keine ungelösten Zuordnungen und keine doppelten neuen `stand_id`s existieren.
5. Für neue Objekte einheitgebundene `zaehler_id`s nach `Z_{einheit_id}_{medium}` oder `Z_{einheit_id}_{medium}_{messpunkt}` verwenden.

Bekannte historische Übertragungsfehler bei `einheit_id` werden in der Migration per Override korrigiert, z. B. `Ra-HS-29_WE_010` -> `Ra-HS-29_WE_10` und Flur-/Heizungszähler auf eigene Allgemein-Einheiten.

Der historische berechnete Warmwasser-Gesamtwert wird als virtueller Zähler `Z_WARMWASSER_WW_GESAMT_BERECHNET` geführt. Er ist `berechnet = TRUE`, `erfassbar = FALSE` und verwendet `einbauort = berechneter Wert, kein Zaehler`.

Duplikate werden vor der Anwendung der Migration separat über `writeStandIdDuplicateReport` in `_migration_duplicate_report` geprüft. Exakte Doppelungen werden als Löschkandidat markiert. Historische Doppelwerte mit genau zwei unterschiedlichen numerischen Werten werden als Zählerstand plus berechneter Verbrauch interpretiert: Der höhere Wert bleibt beim ursprünglichen Zähler, der niedrigere Wert erhält eine virtuelle `zaehler_id` mit Suffix `_VERBRAUCH_BERECHNET`. Alle anderen abweichenden Werte müssen manuell geprüft werden.

### Tabelle: `Parameter` (Konfiguration)
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `objekt_id` | String | FK -> Objekte.objekt_id |
| **B** | `bezeichnung` | String | z.B. `PREIS_WASSER_M3` |
| **C** | `wert` | Zahl | Betrag |
| **D** | `einheit` | String | €, m³, kWh |
| **E** | `gueltig_ab` | Datum | Beginn der Vertragsperiode |
| **F** | `gueltig_bis` | Datum | Ende der Vertragsperiode |

### Tabelle: `Haustechnik` (objektbezogene technische Parameter)

Die Tabelle ist optional. Fehlt für ein Objekt oder einen Tank eine Zeile, verwendet
die UI nur für die Heizöl-Hypothese die dokumentierten Fallbackwerte. Sobald die
realen Tankdaten bekannt sind, werden sie hier gepflegt; die gespeicherten
Zählerstände selbst müssen dafür nicht umgerechnet werden.

| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `objekt_id` | String | FK -> `Objekte.objekt_id` |
| **B** | `tank_id` | String | Eindeutiger Tank innerhalb des Objekts, z. B. `HAUPTTANK` oder `ZUSATZTANK` |
| **C** | `bezeichnung` | String | Anzeigename des Tanks |
| **D** | `volumen_l` | Zahl | Nennvolumen des Tanks in Litern |
| **E** | `max_fuellstand_cm` | Zahl | Füllstand bei voller Tankhöhe in cm |
| **F** | `liter_pro_cm` | Zahl | Liter je cm; falls leer, wird `volumen_l / max_fuellstand_cm` verwendet |
| **G** | `aktiv` | Boolean | Technische Konfiguration aktiv/inaktiv |
| **H** | `in_verbrauch_auswertung` | Boolean | Ob der Tank in der allgemeinen Heizöl-Auswertung berücksichtigt wird |

Für Hauptstraße 29 gilt zunächst die Arbeitshypothese `HAUPTTANK = 10.000 l /
140 cm` und `ZUSATZTANK = 2.000 l / 140 cm`. Der Zusatztank wird separat erfasst
und ist standardmäßig nicht Bestandteil der allgemeinen Hausauswertung.

Bei `oel_stand_cm` ist der Messwert ein rückläufiger Füllstand. Der Literverbrauch
eines Intervalls ist `max(0, Stand_alt - Stand_neu) * liter_pro_cm`. Ein höherer
Folgewert wird als Tankfüllung, Korrektur oder Messfehler markiert und nicht als
Verbrauch gezählt. Eine Tankfüllung ohne neuen Füllstand erzeugt in der Eingabe
einen Prüfhinweis; bei Bestätigung kann der Füllstand auf `max_fuellstand_cm`
gesetzt werden. Eine kWh-Umrechnung ist bewusst nicht enthalten, solange Heizmedium,
Heizwert und beheizte Fläche nicht festgelegt sind.

### Tabelle: `Fixkosten`
| Spalte | Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- | :--- |
| **A** | `kosten_id` | String | PK: Eindeutiger Key |
| **B** | `objekt_id` | String | FK -> Objekte.objekt_id |
| **C** | `jahr` | Zahl | Abrechnungsjahr |
| **D** | `kategorie` | String | `GRUNDSTEUER`, `VERSICHERUNG` |
| **E** | `betrag` | Zahl | Gesamtsumme |
| **F** | `umlage_key` | String | `QM`, `PERSONEN`, `EINHEIT` |

---

## 5. Performance-Optimierung (Flache Lese-Ansichten)

Um die Ladezeiten der Benutzeroberfläche (UI) zu minimieren, verwendet das System das Prinzip einer **Materialized View**. Die relationalen Tabellen (`Einheiten`, `Vertraege`, `Personen`, `Vertragsparteien`) bleiben die "Single Source of Truth" für Schreiboperationen. Für Leseoperationen der UI wird jedoch eine aggregierte, flache Hilfstabelle automatisiert vom Backend gepflegt.

### Hilfstabelle: `_view_aktive_mieter`
Diese Tabelle wird bei jeder vertraglichen Änderung oder beim Laden asynchron aktualisiert. Sie bündelt alle für das Dashboard kritischen Mieterdaten in einer einzigen Zeile pro Einheit.

| Spalte | Feldname | Datentyp | Beschreibung | Herkunft / Logik |
| :--- | :--- | :--- | :--- | :--- |
| **A** | `einheit_id` | String | PK: Eindeutiger Key der Wohneinheit | `Einheiten.einheit_id` |
| **B** | `vertrag_id` | String | FK: ID des aktuell aktiven Mietvertrags | `Vertraege.vertrag_id` (wo `aktiv` = TRUE) |
| **C** | `mieter_name` | String | Vollständiger Name des Hauptmieters | `Personen.name` + ", " + `Personen.vorname` (Format: Nachname, Vorname) |
| **D** | `start_datum` | Datum | Einzugsdatum / Mietbeginn | `Vertraege.start_datum` |
| **E** | `soll_gesamt` | Zahl | Aktuelle monatliche Soll-Gesamtmiete | `Vertraege.soll_gesamt` |
| **F** | `personen_aktuell` | Zahl | Anzahl der aktuell gemeldeten Personen | `Personen.personen_aktuell` |

**Konsistenz-Regel:** Es dürfen niemals manuelle Änderungen in `_view_aktive_mieter` vorgenommen werden. Die Tabelle ist ein reiner Lese-Cache (Read-Only Cache). Schreibzugriffe erfolgen strikt über die Quelltabellen.

### Hilfstabelle: `_view_verbrauch_monat`
Diese Tabelle wird durch `updateVerbrauchViews` im Apps Script neu aufgebaut. Sie ist die prüfbare Detailbasis für Verbrauchsauswertungen.

Zwei aufeinanderfolgende Zählerstände desselben Zählers bilden ein Intervall. Der Verbrauch dieses Intervalls wird tagesgenau auf die betroffenen Kalendermonate verteilt. Lange Ableseabstände werden dadurch geglättet, ohne dass die UI eigene schwere Berechnungen ausführen muss.

Wichtige Felder:

| Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- |
| `jahr` | Zahl | Kalenderjahr des Monatssegments |
| `monat` | String | Monat im Format `YYYY-MM` |
| `objekt_id` | String | Objekt des Zählers |
| `einheit_id` | String | Einheit des Zählers |
| `einheit_name` | String | Anzeigename der Einheit |
| `mieter_name` | String | Aktiver Mieter aus `_view_aktive_mieter`, falls vorhanden |
| `verbrauchsgruppe` | String | Grobe Auswertungsgruppe, z.B. `WOHNUNG`, `ALLGEMEIN`, `HAUPTZAEHLER`, `BERECHNET` |
| `untergruppe` | String | Weitere Gruppierung, z.B. `FLUR`, `HEIZUNG`, `PRIVAT_HT`, `PRIVAT_NT` |
| `zaehler_id` | String | Fachliche Zähler-ID |
| `medium` | String | Medium des Zählers |
| `start_datum`, `end_datum` | Datum | Ableseintervall |
| `start_wert`, `end_wert` | Zahl | Rohwerte aus `Zaehlerstaende` |
| `differenz_gesamt` | Zahl | Verbrauch des gesamten Intervalls |
| `tage_gesamt` | Zahl | Länge des gesamten Intervalls in Tagen |
| `tage_im_monat` | Zahl | Anteilstage dieses Monats am Intervall |
| `anteil_im_monat` | Zahl | Monatsanteil am Intervall |
| `verbrauch_monat` | Zahl | Auf den Monat verteilter Verbrauch |
| `berechnungsmethode` | String | z.B. `DIREKT`, `UEBERLAUF`, `OEL_FUELLSTAND`, `NICHT_BERECHENBAR` |
| `plausibilitaet_status` | String | `OK` oder prüfpflichtiger Warnstatus |
| `plausibilitaet_hinweis` | String | Erklärung für fachliche Prüfung |
| `in_summe_beruecksichtigen` | Boolean | Gibt an, ob der Wert in Summen laufen darf |

### Hilfstabelle: `_view_verbrauch_jahr`
Diese Tabelle wird aus `_view_verbrauch_monat` aggregiert. Sie dient der schnellen Dashboard-Anzeige und späteren Jahresauswertungen.

Gruppiert wird nach `jahr`, `objekt_id`, `einheit_id` und `zaehler_id`. Warnstatus werden nicht verworfen, sondern als Prüfhinweis mitgezählt.

Wichtige Felder:

| Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- |
| `jahr` | Zahl | Abrechnungsjahr |
| `objekt_id` | String | Objekt des Zählers |
| `einheit_id` | String | Einheit des Zählers |
| `mieter_name` | String | Aktiver Mieter, falls vorhanden |
| `verbrauchsgruppe` | String | Grobe Auswertungsgruppe |
| `untergruppe` | String | Weitere Gruppierung |
| `zaehler_id` | String | Fachliche Zähler-ID |
| `medium` | String | Medium des Zählers |
| `verbrauch_jahr` | Zahl | Summe der Monatsverbräuche im Jahr |
| `verbrauch_monat_durchschnitt` | Zahl | Durchschnitt über Monate mit berechnetem Verbrauch |
| `anzahl_monate_mit_verbrauch` | Zahl | Anzahl betroffener Monatssegmente |
| `anzahl_warnungen` | Zahl | Anzahl prüfpflichtiger Monatssegmente |
| `plausibilitaet_status` | String | `OK` oder kombinierte Warnstatus |
| `in_summe_beruecksichtigen` | Boolean | Gibt an, ob der Wert in Summen laufen darf |

### Hilfstabelle: `_view_verbrauch_audit`
Diese Tabelle wird gemeinsam mit den Verbrauchsviews aufgebaut. Sie ist die Kontrollinstanz dafür, ob alle Zählerstände in die Verbrauchsberechnung eingeflossen sind oder bewusst nicht berechnet werden konnten.

Pro Zähler aus `Zaehler` wird eine Audit-Zeile erzeugt. Zusätzlich werden ungelöste Messwertgruppen aufgenommen, wenn Zählerstände keinem eindeutigen Stammdaten-Zähler zugeordnet werden können.

Wichtige Felder:

| Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- |
| `status` | String | `OK`, `KANONISCH_ZUGEORDNET`, `NUR_EIN_WERT`, `KEINE_ABLESUNG`, `MONATSZEILEN_ABWEICHUNG` oder `UNGELOESTE_MESSWERTE` |
| `objekt_id` | String | Objekt des Zählers oder der ungelösten Messwertgruppe |
| `einheit_id` | String | Kanonische Einheit aus `Zaehler` oder ursprüngliche Einheit bei ungelösten Messwerten |
| `zaehler_id` | String | Kanonische Zähler-ID oder ursprüngliche ID bei ungelösten Messwerten |
| `readings_count` | Zahl | Anzahl gefundener Rohwerte |
| `intervalle_count` | Zahl | Anzahl möglicher Verbrauchsintervalle |
| `erwartete_monatszeilen` | Zahl | Erwartete Monatssegmente aus allen Intervallen |
| `monatszeilen` | Zahl | Tatsächlich erzeugte Zeilen in `_view_verbrauch_monat` |
| `jahreszeilen` | Zahl | Tatsächlich erzeugte Zeilen in `_view_verbrauch_jahr` |
| `source_keys` | String | Ursprüngliche Messwert-Keys, falls sie von der kanonischen Zähleridentität abweichen |
| `hinweis` | String | Erklärung für Warn- oder Auditstatus |

Historische Schreibweisen wie `Z_STROM_HT_KWH_PRIVAT_HT` dürfen nur dann auf `Z_STROM_KWH_PRIVAT_HT` gemappt werden, wenn die Zuordnung im Objekt eindeutig ist. Gleiches gilt für alte oder fehlerhafte `einheit_id`s.

### Hilfstabelle: `_view_verbrauch_bilanz_jahr`
Diese Tabelle wird gemeinsam mit den Verbrauchsviews aufgebaut. Sie enthält fachlich berechnete Jahreskennzahlen, die nicht einem einzelnen physischen Zähler entsprechen.

Erste Kennzahl:

| `bilanz_id` | `label` | Formel |
| :--- | :--- | :--- |
| `BILANZ_STROM_BLACK_INN` | `Strom · Black Inn` | `Strom · Black Inn · Privat HT + Strom · Black Inn · Privat NT - Strom · Flur - Strom · Heizung - Strom · Black Inn · Büro - Z_STROM_KWH_WOHNUNG_3 - Z_STROM_KWH_WOHNUNG_4` |

Wohnung 2 wird explizit nicht abgezogen. Wohnung 1, 5, 10 und 11 werden nach aktuellem Stand nicht abgezogen, da sie als OVAG-Zähler geführt sind. Kodi HT/NT bleibt separat, da OVAG und kein Zwischenzähler vom Black-Inn-Hauptzähler.

Wichtige Felder:

| Feldname | Datentyp | Beschreibung |
| :--- | :--- | :--- |
| `jahr` | Zahl | Abrechnungsjahr |
| `objekt_id` | String | Objekt der Bilanzkennzahl |
| `bilanz_id` | String | Eindeutige Kennzahl-ID |
| `label` | String | Anzeige-Label für die UI |
| `medium` | String | Medium der Kennzahl |
| `wert` | Zahl | Berechneter Jahreswert |
| `wert_monat_durchschnitt` | Zahl | Durchschnitt über die berücksichtigten Verbrauchsmonate |
| `source_zaehler_ids` | String | Verwendete Quellzähler |
| `missing_source_zaehler_ids` | String | Fehlende Quellzähler, falls die Bilanz unvollständig ist |
| `formel_text` | String | Lesbare Herleitung |
| `plausibilitaet_status` | String | `OK`, `QUELLWERTE_FEHLEN` oder `WARNUNGEN_IN_QUELLWERTEN` |

### Zahlen-, Locale- und Zeitformat der Verbrauchsviews
Die materialisierten Verbrauchsviews speichern Messwerte, Verbrauchswerte und Bilanzwerte als echte numerische Zellwerte. Formatierte Zahlenstrings wie `"12.741,12"` dürfen nicht als fachliche Datenquelle verwendet werden.

Für das Google Sheet gilt:

- Region/Locale: `de_DE`
- Zeitzone: `Europe/Berlin`
- numerische Wertespalten: Zahlenformat `#,##0.00`
- Anzeige in der Tabelle: deutsches Tausender- und Dezimalformat, z.B. `12.741,12`
- Datums- und Zeitfelder: echte Datum/Zeit-Werte, keine formatierten Textstrings

Das Zahlenformat ist eine Darstellungsregel. Es verändert nicht den gespeicherten numerischen Wert. Exporte und Snapshot-Prüfungen müssen die numerischen JSON-Werte verwenden und dürfen nicht auf der lokalisierten Anzeigezeichenkette rechnen.

**Konsistenz-Regel:** Die Verbrauchsviews und der Audit-View sind reine Read-Only-Caches. Fachliche Korrekturen erfolgen in den Quelltabellen oder über dokumentierte Migrationsfunktionen, nicht direkt in den View-Sheets.

### UI-Regeln für Verbrauchsansicht
Die Verbrauchsansicht verwendet `_view_verbrauch_jahr` als feste Zählerbasis pro Objekt. Für ein gewähltes Jahr dürfen Zähler nicht nur deshalb verschwinden, weil in diesem Jahr kein Jahreswert berechnet wurde.

Anzeige-Regeln:

- Die Detailtabelle wird aus allen bekannten Jahresview-Zählern des gewählten Objekts aufgebaut.
- Gibt es für den gewählten Zähler im gewählten Jahr keinen Jahreswert, zeigt die UI die Zeile trotzdem mit Status `Keine Werte`.
- `Jahresverbrauch` ist die Summe der Monatsverbräuche des gewählten Jahres aus `_view_verbrauch_jahr.verbrauch_jahr`.
- `Berechneter Zeitraum` zeigt, welche Monatssegmente aus `_view_verbrauch_monat` hinter dem Jahreswert liegen und welche Quellintervalle diese Monatssegmente erzeugt haben. Die angezeigte Segmentanzahl kann von `anzahl_monate_mit_verbrauch` abweichen, wenn Monatssegmente vorhanden sind, aber wegen Warnung, Rücklauf oder nicht berechenbarer Differenz kein Verbrauch in die Jahressumme eingeflossen ist.
- `Abrechnung bis heute` summiert die Monatswerte des gewählten Jahres bis zum aktuellen Datum. Liegt ein Mietbeginn aus `_view_aktive_mieter.start_datum` im gewählten Jahr, startet die laufende Summe ab diesem Datum. Ohne unterjährigen Mietbeginn kann der Wert im aktuellen Jahr mit `Jahresverbrauch` identisch sein, da keine Zukunft prognostiziert wird. Unterjährig wird nur markiert, wenn der Zeitraum fachlich nicht am 01.01. beginnt.
- `Vorjahr gesamt` ist der Jahresverbrauch des gleichen Zählers aus `jahr - 1`, sofern eine passende Jahreszeile für `objekt_id`, `einheit_id` und `zaehler_id` vorhanden ist.
- Die Kachelübersicht nutzt physische Jahreswerte nur, wenn sie nicht durch eine fachliche Bilanzkennzahl ersetzt werden.
- Für `Strom · Black Inn` ersetzt die Bilanzkennzahl die Quellkacheln `Strom · Black Inn · Privat HT`, `Strom · Black Inn · Privat NT` und `Strom · Black Inn · Büro`. Die Quellzähler bleiben in der Detailtabelle sichtbar.
- Die Detailtabelle gruppiert Zeilen optisch nach Einheit/Block, z. B. `Haus`, `Black Inn`, `Kochdippe` oder einzelne Wohnungen.
- Die Medium-Farben werden konsistent verwendet: Strom grün, Kaltwasser blau, Warmwasser rot, Öl hellbraun, sonstige Zusatzwerte neutral grau.
- Die Farblogik dient nur der schnellen Orientierung in der UI; fachliche Summen und Filter werden weiterhin ausschließlich aus den View-Daten und Statusfeldern berechnet.

Aktuelle Einschränkung bei Mieterwechseln:

- `_view_verbrauch_jahr` und `_view_verbrauch_monat` verwenden derzeit den aktiven Mieter aus `_view_aktive_mieter`.
- Ein Mieterwechsel erzeugt deshalb aktuell keine eigene Verbrauchszeile je Vertrag oder Mieter.
- Für abrechnungsfähige unterjährige Mieterwechsel muss die Verbrauchsview später um historische Vertragszeiträume erweitert werden, z. B. Gruppierung nach `vertrag_id`, Mieter, `abrechnung_start` und `abrechnung_ende`.

### Migration: kanonische Zählerstand-Identitäten
Historische, eindeutig auflösbare Abweichungen zwischen `Zaehlerstaende` und `Zaehler` werden über `previewCanonicalZaehlerstandMigration`, `writeCanonicalZaehlerstandMigrationReport` und `applyCanonicalZaehlerstandMigration` korrigiert.

`writeCanonicalZaehlerstandMigrationReport` schreibt die Vorschau in das Prüfblatt
`_migration_canonical_zaehlerstaende`. Das Blatt wird bei jedem Lauf neu befüllt: oben eine
Zusammenfassung (`summary_key`, `summary_value`), darunter je Zeile der Status mit alter und
neuer `objekt_id`, `einheit_id`, `zaehler_id` und `stand_id`. Die App liest das Blatt nicht.

Die Migration darf nur eindeutige Zuordnungen anwenden. Sie aktualisiert `objekt_id`, `einheit_id`, `zaehler_id` und die daraus abgeleitete `stand_id`.

Fälle mit leerer Ziel-`einheit_id` im Zählerstamm werden nicht automatisch migriert. Sie erhalten den Status `ZIEL_EINHEIT_FEHLT`, weil sonst neue `stand_id`s mit `UNKNOWN_EINHEIT` entstehen würden. Zuerst muss in `Zaehler` eine fachlich richtige Einheit gesetzt werden.
