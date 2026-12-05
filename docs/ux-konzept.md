# UX-Konzept Hausverwaltung (Entwurf 2026-12-02)

Status: **Entwurf, Antworten des Product Owners und Senior-UX-Review vom 2026-12-02 eingearbeitet
(Abschnitte 8 und 9).**
UX-4 ist umgesetzt (PR #85). Die übrigen Pakete folgen in kleinen PRs mit TEST-Abnahme je Paket.

Grundlage: Code-Stand `main` `b799d37` (Backend 4.8.25), Durchsicht im Browser in iPhone-Breite
(375 px) mit Testdaten, Rückmeldungen des Product Owners aus der Abnahme von P6.8a (PR #81) und
der UX-Check vom 2026-12-01 (`docs/ux-check-20261201.md`, Pakete UX-1 bis UX-3 erledigt).

## 1. Für wen wir bauen

- **Zwei Menschen, drei Geräte.**
  - Der Product Owner verwaltet (Rolle `admin`) am Desktop und auf dem **iPhone mini**
    (375 px breit, die engste Ansicht). Er erfasst vorerst auch die Zählerstände.
  - Ein weiterer Nutzer ist **über 80** und nutzt ein **iPad**. Er soll später die
    **Mieteingänge** erfassen und verwalten, gegebenenfalls auch Zählerstände. Er merkt sich
    keine Zugangsdaten oder Passwörter.
- Geprüft wird deshalb in drei Breiten: iPhone mini (375 px), iPad hoch (768 px) und iPad quer
  (1024 px).
- Daraus folgt: Die App muss **ohne Erklärung** bedienbar sein. Jede Unsicherheit („Hat das
  geklappt?“, „Ist das kaputt?“, „Wo muss ich jetzt hin?“) ist ein Fehler der App, nicht des
  Nutzers.
- Häufige Aufgaben (Zählerstand erfassen, Mieteingang prüfen) müssen in wenigen Schritten gehen.
  Seltene Aufgaben (Mieterwechsel, Indexanpassung, Rücksicherung) dürfen mehr Schritte haben,
  müssen aber geführt sein.

## 2. Befund heute

| # | Befund | Beleg |
| --- | --- | --- |
| B1 | **Native Browser-Dialoge.** 22 Stellen nutzen `alert`, `confirm` oder `prompt`, davon 19 in `ui-service.js` für Zählererfassung und Offline-Warteschlange (u. a. „Alle Werte wurden gespeichert.“, Fehler beim Speichern, Überschreiben mit Grund), 2 bei Zahlungen (Dublette, Stornieren), 1 beim Wechsel auf PROD. In eingebetteten Browsern werden solche Dialoge unterdrückt; dann passiert nach dem Klick **nichts**. Auf dem iPhone erscheinen sie als graue Systemfenster ohne Bezug zur Seite. | `ui-service.js`, `payment-ui.js`, `environment-service.js` |
| B2 | **Die Seite „Mietverträge“ ist eine lange Formularsammlung.** In iPhone-Breite ist sie rund **7.500 px** hoch (etwa 9 Bildschirme): Mieterhöhungsübersicht, Vertragsauswahl, Neuer Vertrag, Vertragsdaten, Indexvereinbarung, Indexanpassung, Miete ändern, Änderungsverlauf – alles gleichzeitig. Wer „Miete ändern“ sucht, muss scrollen und weiß nicht, wo er ist. | Durchsicht 2026-12-02 |
| B3 | **Technik im Alltag sichtbar.** Kopfzeile zeigt Ladezeiten („MIETE_AENDERN: 76 ms · 2 KB“), Backend-Version und Umgebungsbanner. Für den Alltag ist das Rauschen; für die Fehlersuche gehört es hinter „ⓘ“. | Kopfbereich `index.html` |
| B4 | **Rückmeldungen uneinheitlich.** Verträge: Hinweis unten; Zahlungen: im Dialog; Zähler: Systemfenster (B1). Erfolg verschwindet teils nach 6 s, teils gar nicht. | UX-Check U10 |
| B5 | **Kleine Schrift und kleine Klickflächen.** 51 Stellen setzen Schrift unter 0,9 em/rem bzw. 14 px; Hinweise unter Feldern sind oft 12–13 px. Das ✕ der Meldung war zu klein und sprang beim Drücken (behoben in PR #81). | `style.css` |
| B6 | **Zugangsschlüssel je Formular.** Seit PR #81 steht das Feld an jedem Speichern-Knopf und gilt bis zum Neuladen. Besser, aber weiterhin ein technischer Begriff im Alltag. | `contract-ui.js` |
| B7 | **Kein Einstieg „Was ist zu tun?“.** Fällige Mieterhöhungsprüfungen, offene Mieteingänge, geplante Mietänderungen, Leerstand und fällige Zählerablesungen stehen verstreut auf verschiedenen Seiten. | Verträge, Mieteingänge, Zähler |

## 3. Grundsätze (gelten für jede Umsetzung und jede Prüfung)

1. **Jeder Klick antwortet sichtbar.** Innerhalb von 0,1 s: Knopf zeigt „arbeitet“ (Spinner,
   Knopf gesperrt). Danach immer eine Erfolgs- oder Fehlermeldung in der Seite. Nie still
   abbrechen. Prüfung: jeder Knopf wird im Browser angeklickt, nicht nur getestet.
2. **Keine Browser-Dialoge.** Rückfragen stehen in der Seite, am Ort der Aktion („Ja,
   stornieren“ / „Abbrechen“, Muster aus PR #81). Ausnahme nur die eigene Zugangsschlüssel-Maske
   (`access-ui.js`), die bereits ein Seitendialog ist.
3. **Eine Aufgabe pro Ansicht.** Eine Seite zeigt, was man gerade tun will, nicht alles, was
   man tun könnte. Weitere Aufgaben sind Knöpfe, die eine eigene, kurze Ansicht öffnen, mit
   „Zurück“.
4. **Groß und deutlich.** Grundschrift mindestens 18 px, Hinweise mindestens 16 px, Klickflächen
   mindestens 48 × 48 px, Kontrast nach WCAG AA. Nichts verschiebt sich beim Drücken.
5. **Klare Sprache.** Fachbegriffe nur, wo sie im Mietrecht so heißen („Nettokaltmiete“), sonst
   Alltagsdeutsch. Jede Meldung sagt: Was ist passiert? Was tue ich jetzt? Keine Codes, keine
   Millisekunden.
6. **Fehler zeigen auf das Feld** (UX-2) und zusätzlich eine kurze Zusammenfassung oben in der
   Ansicht. Die Meldung verdeckt nie das, was man als Nächstes braucht. **Fehler und Warnungen
   verschwinden nie von selbst**, sondern erst, wenn das Feld korrigiert, der Vorgang erfolgreich
   wiederholt oder die Meldung mit ✕ geschlossen wurde. Nur Erfolgs- und reine Infomeldungen
   blenden nach 8 s aus (so umgesetzt in UX-4).
7. **Sicher ausprobieren, Rückfrage nach Risiko.** Stornieren statt Löschen. Nach dem Speichern
   sagt die App in einem Satz, was sich geändert hat („Ab 01.01.2027 gilt 520 EUR kalt.“).
   Wie stark die App nachfragt, hängt vom Risiko ab:

   | Stufe | Beispiele | Verhalten |
   | --- | --- | --- |
   | Routine | Mieteingang, Zählerstand | Direkt speichern, klare Erfolgsmeldung mit Rückgängig-/Stornoweg. Rückfrage nur bei Auffälligkeit (Dublette, unplausibler Wert). |
   | Korrektur | Storno, Rückzahlung, Überschreiben, historische Korrektur | Rückfrage in der Seite, „Nein“ hat den Fokus. |
   | Vertragsänderung | Miete ändern, Index, Staffel, Mieterwechsel | Vorschau mit bisher/neu und „gilt ab“, dann ausdrückliches „Übernehmen“. |
   | Grundlegend | Rücksicherung, dauerhafte Stammdaten | Stärkere Bestätigung (Zusammenfassung, Begriff eintippen oder Haken). |
8. **Stabile Seite.** Kein Springen beim Laden oder Wechseln, Fokus bleibt, Position bleibt
   (Muster aus PR #81).

## 4. Aufbau der App

### 4.1 Navigation

Heute: Zähler · Verbrauch · Verträge · Mieteingänge.

Vorschlag (vier große Knöpfe, unten fixiert auf dem iPhone, oben am Desktop):

| Knopf | Inhalt |
| --- | --- |
| **Start** | „Was ist zu tun?“ (siehe 4.2) |
| **Zähler** | Ablesen und Verbrauch (Verbrauch wird ein Unterpunkt: „Verbrauch anzeigen“) |
| **Mieter** | Mieter und Verträge eines Hauses (siehe 4.3) |
| **Geld** | Mieteingänge, Saldo, Kaution, Kontoauszug |

Je nach Rolle können Knöpfe fehlen. Für den zweiten Nutzer (Rolle `erfassen`, iPad) sind das
**Start, Geld und Zähler**; „Mieter“ mit Vertragsänderungen bleibt der Rolle `admin`
vorbehalten.

**Rollenmatrix (vorläufig, Stand Backend 4.8.25, `canWriteType_` in `Code.gs`):**

| Bereich | `admin` | `erfassen` | Anmerkung |
| --- | :-: | :-: | --- |
| Zähler lesen und erfassen | ja | ja | |
| Mieteingänge lesen und erfassen | ja | ja | Kernaufgabe des zweiten Nutzers |
| Zahlung stornieren | ja | ja | bleibt so (Entscheidung 2026-12-02) |
| Mieterhöhungsprüfung abschließen | ja | ja | bleibt so (Entscheidung 2026-12-02) |
| Verträge ändern, Miete ändern, Index | ja | nein | Backend prüft |
| Mieterwechsel, Neuvermietung | ja | nein | Backend prüft |
| Rücksicherung, Diagnose | ja | nein | nur im ⓘ-Bereich |

Fehlt ein Recht, ist der Knopf nicht da. Erscheint trotzdem eine Ablehnung vom Backend, sagt die
Meldung in Alltagssprache „Das darf nur die Verwaltung ändern.“ und nie „UNAUTHORIZED“.

### 4.2 Startseite „Was ist zu tun?“

**Entschieden (Antwort 2):** Diese Seite erscheint nach dem Öffnen der App als Erstes, für beide
Rollen. Sie zeigt nur, was die jeweilige Rolle auch erledigen darf.

Karten in **drei Bereichen**, jede Karte mit **einem** Knopf:

| Bereich | Bedeutung | Beispiele |
| --- | --- | --- |
| **Jetzt zu tun** | Fällig oder überfällig, die App erwartet eine Handlung | „2 Mieteingänge für Dezember fehlen“ → **Ansehen**; „3 Zähler im Lokschuppen sind fällig“ → **Jetzt ablesen**; „Datenfehler: Vertrag Wohnung 3 ohne Miete“ → **Beheben**; „Offline: 3 Einträge warten“ → **Jetzt senden** |
| **Demnächst** | Innerhalb der nächsten 30 Tage oder angekündigt | „Ab 01.01.2027: neue Miete Wohnung 2“ → **Ansehen**; „Zähler Haus 2 in 10 Tagen fällig“ |
| **Zur Information** | Keine Pflicht, nur Möglichkeit oder Zustand | „Mieterhöhung prüfbar: Wohnung 1“ → **Prüfen**; „Wohnung 7 steht leer“ → **Neu vermieten** / **Bewusst leer** |

Regeln:

- **„Mieterhöhung möglich“ ist nie eine Pflichtaufgabe**, sondern steht unter „Zur Information“,
  solange keine Frist oder Entscheidung ansteht.
- **Erledigt** ist eine Karte, wenn ihre Ursache weg ist (Zahlung erfasst, Zählerstand
  gespeichert, Prüfung abgeschlossen, Leerstand als „bewusst leer bis …“ markiert). Die Karte
  verschwindet dann ohne eigenes Abhaken.
- **Gegen Überladung:** gleichartige Punkte werden je Haus zusammengefasst („3 Zähler …“, nicht
  drei Karten); je Bereich höchstens 5 Karten, darunter „Alle 12 ansehen“. Infopunkte lassen sich
  mit „Ausblenden bis …“ zurückstellen (geräteübergreifend, sobald Leerstand/Zurückstellen im
  Backend liegt).
- Datenfehler, offene Miete, Leerstand und geplante Änderungen haben je ein eigenes Symbol und
  Wort, damit sie nicht verwechselt werden.
- Ist nichts zu tun: „Alles erledigt.“ mit Datum der letzten Aktualisierung.

Diese Seite ersetzt das in P6.8d geplante „Cockpit“ und die Mieterhöhungs-Kacheln oben auf der
Vertragsseite.

### 4.3 Mieter und Verträge

1. **Haus wählen** (große Karten, wie heute bei Zähler), dann **Liste der Wohnungen** mit
   Mieter, Miete und Status (läuft, gekündigt, leer, „Änderung geplant“). Oben „Vertrag suchen“
   (UX-3).
2. **Vertragsseite** einer Wohnung: oben eine Karte mit dem Wesentlichen (Mieter, Miete heute,
   nächste geplante Änderung, Zahlungsziel, Dokumente). Darunter **Aufgaben als Knöpfe**:
   - Miete oder Nebenkosten ändern
   - Indexanpassung (nur bei Indexmiete)
   - Vertragsdaten bearbeiten
   - Mieterwechsel / Auszug
   - Verlauf ansehen
3. Jeder Knopf öffnet eine **eigene kurze Ansicht** mit Überschrift, den nötigen Feldern,
   Vorschau, einem Speichern-Knopf und „Zurück“. Nach dem Speichern zurück zur Vertragsseite mit
   Erfolgsmeldung.
4. Der Änderungsverlauf ist eine eigene Ansicht; auf der Vertragsseite steht nur die nächste
   geplante und die zuletzt wirksame Änderung.

Folge: Die Vertragsseite ist auf dem iPhone höchstens zwei Bildschirme hoch, jede
Aufgabenansicht höchstens einer bis zwei.

**Kontextregeln für jede Aufgabenansicht (`taskView`):**

- Der Titel nennt immer den Kontext: „Haus · Wohnung 4 · Miete ändern“; darunter Mieter und
  laufende Vertragsperiode.
- Sichtbares „Zurück“ oben links; die **Browser-Zurück-Taste** und die Wischgeste auf dem iPad
  führen zum selben Ziel (Adresse mit `#`-Pfad je Ansicht).
- Nach „Zurück“ stehen Haus, Wohnung und Scrollposition wie vorher; nie Sprung an den Anfang oder
  zu einer anderen Wohnung.
- Ungespeicherte Eingaben: „Zurück“ fragt in der Seite „Änderungen verwerfen?“ (Fokus auf
  „Weiter bearbeiten“).
- Nach dem Speichern zurück zur Vertragsseite; deren Zusammenfassung ist bereits aktualisiert
  und die Erfolgsmeldung nennt die Änderung.

### 4.4 Zähler

- Erfassung bleibt der schnellste Weg: Haus → Zählerliste → Wert eintippen → Speichern.
- Alle Systemfenster (B1) werden durch Meldungen in der Seite ersetzt. Erfolg: „Gespeichert:
  3 Zählerstände“ grün, mit Liste. Offline: gelber Hinweis „Noch nicht übertragen – wird
  automatisch gesendet“, der stehen bleibt, bis gesendet ist.
- Unplausible Werte: Rückfrage in der Zeile des Zählers („Der Wert ist niedriger als zuletzt.
  Zählertausch? Tippfehler?“) mit Knöpfen statt `confirm`/`prompt`.

**Fälligkeit (UX-7b, Entscheidung 2026-12-04):** Ablesen ist je Haus standardmäßig monatlich und
je Zähler anpassbar. Spalte `ablese_intervall_monate` in `Objekte` (leer oder 0 = 1) und in `Zaehler`
(leer oder 0 = wie das Haus, sonst monatlich; Zahl = alle N Monate; `nie` = wird nicht abgelesen;
Regel des Product Owners vom 04.12.2026, Spalte in TEST und PROD angelegt). Nicht erfassbare,
berechnete und inaktive Zähler sind nie fällig. **Fällig nach Kalenderzeitraum** (bestätigt):
monatlich = im laufenden Monat fehlt ein Stand; bei 3 Monaten sind die Zeiträume die Quartale
(Jan–Mär, Apr–Jun …), bei 12 das Kalenderjahr. Ein Zähler ohne Stand im laufenden Zeitraum steht
unter „Demnächst“, in den letzten 7 Tagen des Zeitraums unter „Jetzt zu tun“.

**Tendenz beim Verbrauch (2026-12-04):** Verglichen wird der Tagesverbrauch seit der letzten
Ablesung mit dem des Abschnitts davor. Innerhalb von ±10 % gilt er als unverändert („→ wie zuvor“,
schwarz), darüber „↗ mehr als zuvor“ in Orange, darunter „↘ weniger als zuvor“ in Grün; ein
niedrigerer Zählerstand ist eine Warnung in Rot. Abschnitte unter 12 Stunden werden nicht bewertet,
Füllstände (Öl) nie. Vorbild: Oracle Opower vergleicht mit einer neutralen Spanne von 6 % und färbt
mehr orange, weniger grün; für Handablesungen mit wenigen Nachkommastellen sind 10 % robuster.
Dieselbe Bewertung steht im Verlauf an jeder Ablesung (farbiger Rand links plus Pfeil und Wort).

**Vorbild EHW+ (Screenshots des Product Owners, 2026-12-04):**

- *Zählerliste:* je Haus nach Einbauort gruppiert (Keller, Flur, Heizung …), Karte je Zähler mit
  Farbe und Symbol je Medium, letztem Stand und „Aktualisiert vor 2 Tagen“; nie abgelesen = „--“.
- *Ablesen:* eigene Ansicht je Zähler mit Name als Überschrift. Oben eine Zeile
  „Fr., 04.12.2026, 01:00 ✎“, vorbelegt mit jetzt; Tippen öffnet erst Datum (Kalender), dann
  Uhrzeit. Darunter der Wert sehr groß mit Einheit. Die App gibt die **führenden Stellen** des
  letzten Stands vor, nicht den ganzen Wert; die übrigen Stellen erscheinen grau als Platzhalter,
  damit die Stellenzahl stimmt. Das spart Tipparbeit, ohne den Wert vorwegzunehmen. Eigenes großes
  Ziffernfeld mit Bestätigen, Löschen und Abbrechen.
- *Zählerdetail:* Foto des Zählers, Wischen zum nächsten Zähler, Verlauf als scrollbare
  Zeitleiste (Datum, „vor 2 Tagen“, Stand, Verbrauch im Zeitraum und je Tag).

**Übernehmen (bestätigt vom Product Owner, 2026-12-04):**

1. Datum/Uhrzeit-Zeile, vorbelegt mit jetzt, mit Schnellwahl „Heute“/„Gestern“; ohne gewählte
   Uhrzeit gilt 12:00 (nicht 00:00, damit kein Stand in den Vortag oder Vormonat rutscht).
2. Großer Wert mit Einheit und **Vorgabe der führenden Stellen**: Vorbelegt wird nur der Teil des
   letzten Stands, der sich nach bisherigem Verbrauch im Zeitraum sicher nicht ändert (aus dem
   größten bisherigen Tagesverbrauch hochgerechnet); die restlichen Stellen bleiben leer mit
   grauem Platzhalter. Die Vorgabe ist sichtbar als Vorgabe gekennzeichnet und mit einem Tipp
   löschbar. Gespeichert wird nur, was danach vollständig im Feld steht.
3. **Sofortiges Feedback zum Verbrauch** unter dem Feld, sobald ein Wert dasteht:
   „Seit 02.12.2026 (vor 2 Tagen): +31 l, 0,9 l je Tag“, dazu ein Pfeil, ob der Tagesverbrauch
   steigt oder fällt. Unplausibel (Rücklauf, Ausreißer) wird hier in der Zeile gesagt, nicht erst
   nach dem Speichern.
4. **Verlauf je Zähler** als scrollbare Liste unter der Eingabe (Datum, vor N Tagen, Stand,
   Verbrauch und je Tag), neueste oben.
5. Gruppierung der Zählerliste nach Einbauort und „vor N Tagen“ auf jeder Karte.
6. **Zählerfoto** als Hilfe für Ungeübte („So sieht der Zähler aus, hier steht er“). Braucht
   Ablage der Fotos (Drive) und eine Schreibfunktion im Backend → eigenes Paket nach UX-7b.

*Nicht übernehmen:* eigenes Ziffernfeld (die Systemtastatur mit `inputmode="decimal"` ist für
Bedienungshilfen besser) und Taschenlampe (aus Safari nicht zuverlässig schaltbar).

**QR-Codes an Zählern (eigenes Paket, siehe ROADMAP):** Aufkleber je Zähler; Scannen öffnet
direkt die Ablese-Ansicht dieses Zählers.

### 4.5 Geld

- Monatsübersicht je Haus: wer hat bezahlt, wer nicht, mit Betrag. Ein Tipp auf eine Zeile
  öffnet die Zahlungen dieses Mieters.
- Dublettenwarnung und Stornieren als Rückfrage in der Seite (B1).

### 4.6 Kopfbereich

- Sichtbar: Name der App, Umgebung nur wenn **nicht** PROD (großes gelbes Band „TEST – keine
  echten Daten“), Verbindungsstatus als einfacher Punkt mit Text („Aktuell“, „Offline –
  3 Einträge warten“).
- Ladezeiten, Backend-Version und lokale Daten nur hinter „ⓘ“.

### 4.7 Zugangsschlüssel: einmal einrichten, dann nie mehr tippen

**Heute** gibt es zwei Schlüssel:

1. **Geräteschlüssel** (Rolle `admin` oder `erfassen`): wird einmal abgefragt und bleibt auf dem
   Gerät gespeichert. Jedes Gerät kann einen eigenen Schlüssel bekommen und einzeln gesperrt
   werden (Script Properties).
2. **Vertragsschlüssel** (`CONTRACT_WRITE_TOKEN`): zusätzlich für Vertragsänderungen; Feld an
   jedem Vertragsformular, gilt nur bis zum Neuladen. Das ist der lästige Teil.

**Vorschlag (Antwort 3):**

- **Zweiter Nutzer (iPad):** Der Product Owner richtet das iPad **einmal** ein (Geräteschlüssel
  mit Rolle `erfassen` eingeben, fertig). Danach öffnet der zweite Nutzer die App über das Symbol
  auf dem Home-Bildschirm und muss nie etwas eintippen. Den Vertragsschlüssel braucht er nicht.
- **Product Owner:** „Vertragsänderungen auf diesem Gerät freischalten“ einmal je Gerät. Der
  Vertragsschlüssel wird dann wie der Geräteschlüssel lokal gespeichert; alle Schlüsselfelder an
  den Formularen entfallen. Im ⓘ-Bereich gibt es „Auf diesem Gerät abmelden“.
- **Face ID / Touch ID (Stufe 2, optional):** Vor einer Vertragsänderung fragt die App per
  Passkey (WebAuthn) nach Face ID oder Touch ID, dann wird der gespeicherte Schlüssel verwendet.
  Kein Passwort, nichts zu merken. Einschränkung, ehrlich gesagt: Das ist eine **Sperre auf dem
  Gerät**, die verhindert, dass jemand am entsperrten iPhone/iPad versehentlich oder unbefugt
  Verträge ändert. Das Backend prüft weiterhin den Schlüssel, nicht das Gesicht; eine echte
  Passkey-Prüfung im Apps-Script-Backend wäre deutlich mehr Aufwand und ist nicht geplant.
  Der Passkey hängt an der Adresse der App; ändert sie sich, wird er neu eingerichtet.
- Ohne Freischaltung zeigen Vertrags-Speicherknöpfe „Zum Speichern zuerst freischalten“ und
  öffnen bei Tipp die Freischaltung (nie ein Klick ins Leere).

**Zustandsregeln der Freischaltung (vor UX-6 festzulegen, Vorschlag):**

| Frage | Vorschlag |
| --- | --- |
| Wofür gilt sie? | Nur Vertragsänderungen (alles mit Vertragsschlüssel). Zahlungen und Zähler brauchen nur den Geräteschlüssel. |
| Wie lange? | Dauerhaft auf diesem Gerät, bis „Sperren“ gewählt wird oder das Backend den Schlüssel ablehnt. Mit Face ID (Stufe 2) wird zusätzlich vor jeder Vertragsänderung nach Face ID gefragt, höchstens alle 10 min. |
| Objektwechsel, App im Hintergrund? | Ändert nichts (ein Schlüssel für alle Häuser). Mit Face ID: nach Rückkehr aus dem Hintergrund nach mehr als 10 min neu fragen. |
| Sichtbar? | Im Kopf ein kleines Schloss mit Text „Vertragsänderungen freigeschaltet“ bzw. „Vertragsänderungen gesperrt“ (umgesetzt in UX-6a); Tipp darauf öffnet Freischalten/Sperren. |
| Sperren? | Eigener Knopf „Vertragsänderungen sperren“ im ⓘ-Bereich und hinter dem Schloss. |
| Falscher oder abgelaufener Schlüssel? | Die gespeicherte Freischaltung wird gelöscht, die Eingaben im Formular bleiben, Meldung „Die Freischaltung ist nicht mehr gültig. Bitte neu freischalten.“ mit Knopf. |

Das Wort „Token“ erscheint nirgends in der Oberfläche; es heißt „Vertragsänderungen freischalten“. Der Name sagt bewusst, wofür die Freischaltung gilt: Zahlungen, Kosten und Zähler brauchen sie nicht.

### 4.8 Technische Leitplanken für Handy und iPad

- Untere Navigationsleiste mit `env(safe-area-inset-bottom)`; Inhalte bekommen unten so viel
  Abstand, dass nichts unter der Leiste liegt.
- Bei offener Tastatur wird die untere Leiste ausgeblendet; das aktive Feld und der
  Speichern-Knopf bleiben sichtbar.
- Querformat: Leiste wird schmaler, nicht höher; auf dem iPad quer steht die Navigation oben.
- Schriftgrößen in `rem`, damit „Große Schrift“ und die Textvergrößerung des Systems (bis 200 %)
  greifen. Tabellen und Monatszellen brechen dann in Karten um statt abzuschneiden.
- Sichtbarer Fokusrahmen (mindestens 3 px) und deutlich markierter aktiver Navigationsknopf.
- Prüfbreiten: 320, 375 (iPhone mini), 390, 430, 768 und 1024 px (iPad) sowie Desktop.

## 5. Gemeinsame Bausteine

Damit jede neue Funktion automatisch die Grundsätze erfüllt, kommen sie aus wenigen Bausteinen:

| Baustein | Aufgabe |
| --- | --- |
| `pageDialog.notify` (Meldungsdienst, UX-4) | Info, Erfolg, Warnung, Fehler; feste Position; schließbar. Erfolg und Info blenden nach 8 s aus, Warnung und Fehler bleiben, bis sie behoben oder geschlossen sind (Grundsatz 6). |
| `pageDialog.confirm` / `choose` (UX-4) | Rückfrage in der Seite mit „Ja, …“ / „Abbrechen“ bzw. mehreren Wegen; ersetzt `confirm` |
| `pageDialog.ask` (UX-4) | Pflichtangabe (z. B. Grund beim Überschreiben) mit Prüfung im Feld; ersetzt `prompt` |
| `busyButton` | Knopf zeigt Spinner und ist gesperrt, bis die Antwort da ist |
| `formFeedback` | Feldmarkierung (besteht seit UX-2) |
| `searchSelect` | Suchfeld statt langer Liste (besteht seit UX-3) |
| `taskView` | Eigene Ansicht mit Überschrift, Zurück, Speichern (für 4.3) |

Ein Test (`tests/page-dialog.test.js`) sucht in allen Laufzeitdateien des Frontends ohne
Kommentare und Testdateien nach `alert(`, `confirm(` und `prompt(` und schlägt fehl, wenn eines
auftaucht; eigene Methoden wie `pageDialog.confirm` sind erlaubt. Zusätzlich wird jeder
umgestellte Bereich im Browser durchgeklickt.

## 6. Die nächsten Roadmap-Pakete in diesem Rahmen

| Paket | Wo es hingehört | UX-Hinweise |
| --- | --- | --- |
| **P6.8b Rückwirkung im Saldo** | Geld, Vertragsseite | Vorschau „Für Okt–Dez fehlen 60 EUR“ vor dem Speichern; danach im Saldo als eigene Zeile „Nachforderung aus Mietänderung“. |
| **P6.8c Index und Staffel vorab** | Vertragsseite → „Indexanpassung“ bzw. „Staffel erfassen“ | Staffel als Liste künftiger Stufen mit „gilt ab“; jede Stufe einzeln stornierbar. Index: Vorschau mit Indexwerten und neuer Miete, dann „geplant“. |
| **P6.8d Cockpit** | Startseite (4.2) | Kein eigenes Cockpit, sondern Karten auf „Was ist zu tun?“. |
| **Nebenkosten je Kostenart** | Vertragsseite → „Nebenkosten ändern“ | Tabelle der Kostenarten mit bisher/neu, „gilt ab“, Beleg-Link; Summe wird automatisch Nebenkostensoll. |
| **P6.5 Kaution** | Geld | Karte „Kaution“ je Vertrag: Soll, gezahlt, Rückzahlung, Einbehalt mit Grund. |
| **P7.1 CSV-Monatsparser** | Geld → Kontoauszug | Vorschlag je Buchung mit Begründung („erkannt aus ‚Miete Februar 2026‘“), Annehmen/Ändern je Zeile. |
| **P6.4 Zahlungsfristen** | Vertragsdaten | Feiertage automatisch, Anzeige „Fällig am 05.01.2027 (3. Werktag)“. |
| **Leerstand im Backend** | Startseite, Mieter | „Bewusst leer bis …“ geräteübergreifend; Karte verschwindet für alle. |
| **Rollenmodell** | Navigation | Rolle `erfassen` (iPad) sieht Start, Geld und Zähler; Vertragsänderungen nur `admin`. |
| **P1.2b Geräte-Abnahme** | – | Schlüssel bleibt auf iPhone und iPad erhalten; Abnahme mit beiden Nutzern auf ihren Geräten. |
| **P3 Heizöl / P4 Soll-Ist** | Zähler → „Verbrauch anzeigen“ | Schätzungen sichtbar als Schätzung (gestrichelt, Wort „geschätzt“). |

## 7. Umsetzung in Paketen (Vorschlag)

| Paket | Inhalt | Größe |
| --- | --- | --- |
| **UX-4 Keine Browser-Dialoge** ✅ | Baustein `pageDialog` (`notify`, `confirm`, `ask`, `choose`); alle 21 Aufrufe umgestellt; Test gegen `alert/confirm/prompt` | erledigt (mittel), PR #85; echter Konflikt und defekte Warteschlange noch auf TEST zu prüfen |
| **UX-5 Kopf und Lesbarkeit** | Kopfbereich entschlacken (4.6), Klickflächen (Grundsatz 4), Schalter „Große Schrift“ im ⓘ-Bereich, Ansicht für iPad (768/1024 px), Leitplanken 4.8 | klein–mittel, nur Frontend |
| **UX-6 Vertragsseite neu** | Vertragskarte + Aufgabenansichten (4.3), Verlauf als eigene Ansicht, Vertragsschlüssel einmal je Gerät (4.7); Face ID als eigener kleiner Schritt danach | mittel–groß, nur Frontend. UX-6a (Freischaltung) und UX-6b (Karte, Aufgabenansichten, Verlauf) umgesetzt; Face ID offen |
| **UX-7 Startseite** | „Was ist zu tun?“ (4.2) und neue Navigation (4.1) | mittel, Frontend; evtl. ein Lese-View im Backend. **UX-7a** (nur Frontend): vier Knöpfe, Verbrauch als Unterpunkt von Zähler, Startseite mit offenen Mieten, Datenfehlern, Offline-Einträgen, geplanten Änderungen (30 Tage), möglichen Mieterhöhungen und Leerstand. **UX-7b** (nur Frontend): Karte „Zähler fällig“ nach Kalenderzeitraum, Ablesezeitpunkt wählbar (Jetzt, Gestern, anderer Tag), Vorgabe der führenden Stellen, Verbrauchs-Rückmeldung beim Tippen, Verlauf je Zähler. Offen: eigene Ablese-Ansicht je Zähler mit Wischen, Gruppierung nach Einbauort, „Ausblenden bis …“ geräteübergreifend (braucht Backend) |
| danach | Roadmap-Pakete aus Abschnitt 6 im neuen Rahmen | – |

Reihenfolge bestätigt: UX-5 → UX-6 → UX-7, danach P6.8b/c.
Rollenmatrix (4.1) bestätigt. Vor Beginn von UX-6 sind die Zustandsregeln der Freischaltung (4.7)
zu bestätigen; vor UX-7 das Aufgabenmodell (4.2).

Jedes Paket: lokaler Testlink vor TEST, Durchklicken in iPhone-mini- und iPad-Breite mit Checkliste
(Grundsätze 1–8), TEST-Abnahme durch den Product Owner, wenn möglich auch durch den zweiten
Nutzer.

## 8. Antworten des Product Owners (2026-12-02)

1. **Wer nutzt was?** Zählerstände erfasst vorerst der Product Owner (iPhone mini), später
   gegebenenfalls der zweite Nutzer. Der zweite Nutzer (über 80, **iPad**) soll die
   **Mieteingänge** erfassen und verwalten. → Abschnitte 1, 4.1, Rollenmodell.
2. **Startseite als erste Ansicht?** Ja: „Was ist zu tun?“ für alle. → Abschnitt 4.2.
3. **Zugangsschlüssel:** Ja – einmal freischalten bzw. lokal gespeicherter Schlüssel, gern mit
   Face ID / Touch ID; der zweite Nutzer merkt sich keine Zugangsdaten. → Abschnitt 4.7.
4. **Reihenfolge:** UX-4 → UX-5 → UX-6 → UX-7 vor P6.8b/c.
5. **Schrift:** Kein dringendes Thema; ein Schalter „Große Schrift“ ist eine gute Idee. → UX-5.

## 9. Senior-UX-Review (2026-12-02) und was daraus wurde

| Punkt des Reviews | Umgang |
| --- | --- |
| Widerspruch bei der Dauer von Fehlermeldungen | Vereinheitlicht: Fehler und Warnungen bleiben (Grundsatz 6, Abschnitt 5); in UX-4 bereits so gebaut. |
| Aufgabenmodell der Startseite | Drei Bereiche, Erledigt-Regel, Begrenzung, Mieterhöhung nur als Information (4.2). |
| Kontextregeln für Aufgabenansichten | Titel mit Kontext, Browser-Zurück, Position, ungespeicherte Eingaben (4.3). |
| Rollenmatrix | Matrix nach heutigem Backend (4.1); vom Product Owner bestätigt. |
| Zustandsregeln der Freischaltung | Vorschlag in 4.7; vor UX-6 zu bestätigen. |
| Rückfrage nach Risiko statt bei jeder Eingabe | Vier Stufen (Grundsatz 7). |
| Technische Leitplanken für Handy | Neuer Abschnitt 4.8, zusätzliche Prüfbreiten. |
| UX-4 eher mittel; Test robuster | Größe angepasst; der Test ignoriert Kommentare und Testdateien, Bereiche wurden im Browser durchgeklickt. Eine echte AST-Prüfung bringt bei vanilla JS ohne Build wenig zusätzlich und ist nicht geplant. |
| Reihenfolge: P6.8c vor UX-6 | Abgelehnt: Die bestätigte Reihenfolge bleibt (UX-5 → UX-6 → UX-7, danach P6.8b/c). Index und Staffel werden so gleich als Aufgabenansicht gebaut. |
