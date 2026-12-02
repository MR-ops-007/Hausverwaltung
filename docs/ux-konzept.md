# UX-Konzept Hausverwaltung (Entwurf 2026-12-02)

Status: **Entwurf, Antworten des Product Owners vom 2026-12-02 eingearbeitet (Abschnitt 8).**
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
   Ansicht. Die Meldung verdeckt nie das, was man als Nächstes braucht.
7. **Sicher ausprobieren.** Vorschau vor dem Speichern, Bestätigung bei allem, was Geld oder
   Verträge ändert, Stornieren statt Löschen. Nach dem Speichern sagt die App in einem Satz, was
   sich geändert hat („Ab 01.01.2027 gilt 520 EUR kalt.“).
8. **Stabile Seite.** Kein Springen beim Laden oder Wechseln, Fokus bleibt, Position bleibt
   (Muster aus PR #81).

## 4. Aufbau der App

### 4.1 Navigation

Heute: Zähler · Verbrauch · Verträge · Mieteingänge.

Vorschlag (vier große Knöpfe, unten fixiert auf dem iPhone, oben am Desktop):

| Knopf | Inhalt |
| --- | --- |
| **Start** | „Was ist zu tun?“ (siehe 4.2) |
| **Zähler** | Ablesen und Verbrauch (Verbrauch wird ein Unterpunkt: „Verlauf ansehen“) |
| **Mieter** | Mieter und Verträge eines Hauses (siehe 4.3) |
| **Geld** | Mieteingänge, Saldo, Kaution, Kontoauszug |

Je nach Rolle können Knöpfe fehlen. Für den zweiten Nutzer (Rolle `erfassen`, iPad) sind das
**Start, Geld und Zähler**; „Mieter“ mit Vertragsänderungen bleibt der Rolle `admin`
vorbehalten. Das passt zur heutigen Rechteprüfung im Backend: `erfassen` darf Zahlungen und
Zählerstände speichern, Vertragsänderungen nur `admin`.

### 4.2 Startseite „Was ist zu tun?“

Eine kurze Liste von Karten, die wichtigste oben, jede mit **einem** Knopf:

- „3 Zähler im Lokschuppen sind fällig“ → **Jetzt ablesen**
- „2 Mieteingänge für Dezember fehlen“ → **Ansehen**
- „Mieterhöhung möglich: Wohnung 1 (Donald Duck)“ → **Prüfen**
- „Ab 01.01.2027: neue Miete Wohnung 2“ → **Ansehen** (geplante Änderung, P6.8)
- „Wohnung 7 steht leer“ → **Neu vermieten** / **Bewusst leer** (Leerstand)

Ist nichts zu tun: „Alles erledigt.“ mit Datum der letzten Aktualisierung. Diese Seite ersetzt
das in P6.8d geplante „Cockpit“ und die Mieterhöhungs-Kacheln oben auf der Vertragsseite.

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

### 4.4 Zähler

- Erfassung bleibt der schnellste Weg: Haus → Zählerliste → Wert eintippen → Speichern.
- Alle Systemfenster (B1) werden durch Meldungen in der Seite ersetzt. Erfolg: „Gespeichert:
  3 Zählerstände“ grün, mit Liste. Offline: gelber Hinweis „Noch nicht übertragen – wird
  automatisch gesendet“, der stehen bleibt, bis gesendet ist.
- Unplausible Werte: Rückfrage in der Zeile des Zählers („Der Wert ist niedriger als zuletzt.
  Zählertausch? Tippfehler?“) mit Knöpfen statt `confirm`/`prompt`.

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

## 5. Gemeinsame Bausteine

Damit jede neue Funktion automatisch die Grundsätze erfüllt, kommen sie aus wenigen Bausteinen:

| Baustein | Aufgabe |
| --- | --- |
| `notify` (Meldungsdienst) | Info, Erfolg, Fehler; feste Position; schließbar; Fehler mit Feldbezug verschwinden nach 10 s (Muster PR #81) |
| `confirmInline` | Rückfrage am Ort der Aktion mit „Ja, …“ / „Abbrechen“; ersetzt `confirm` |
| `askInline` | Pflichtangabe (z. B. Grund beim Überschreiben); ersetzt `prompt` |
| `busyButton` | Knopf zeigt Spinner und ist gesperrt, bis die Antwort da ist |
| `formFeedback` | Feldmarkierung (besteht seit UX-2) |
| `searchSelect` | Suchfeld statt langer Liste (besteht seit UX-3) |
| `taskView` | Eigene Ansicht mit Überschrift, Zurück, Speichern (für 4.3) |

Ein Test sucht im Code nach `alert(`, `confirm(` und `prompt(` und schlägt fehl, wenn eines
auftaucht.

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
| **P3 Heizöl / P4 Soll-Ist** | Zähler → „Verlauf ansehen“ | Schätzungen sichtbar als Schätzung (gestrichelt, Wort „geschätzt“). |

## 7. Umsetzung in Paketen (Vorschlag)

| Paket | Inhalt | Größe |
| --- | --- | --- |
| **UX-4 Keine Browser-Dialoge** ✅ | Baustein `pageDialog` (`notify`, `confirm`, `ask`, `choose`); alle 21 Aufrufe umgestellt; Test gegen `alert/confirm/prompt` | erledigt, PR #85 |
| **UX-5 Kopf und Lesbarkeit** | Kopfbereich entschlacken (4.6), Klickflächen (Grundsatz 4), Schalter „Große Schrift“ im ⓘ-Bereich, Ansicht für iPad (768/1024 px) | klein, nur Frontend |
| **UX-6 Vertragsseite neu** | Vertragskarte + Aufgabenansichten (4.3), Verlauf als eigene Ansicht, Vertragsschlüssel einmal je Gerät (4.7); Face ID als eigener kleiner Schritt danach | mittel–groß, nur Frontend |
| **UX-7 Startseite** | „Was ist zu tun?“ (4.2) und neue Navigation (4.1) | mittel, Frontend; evtl. ein Lese-View im Backend |
| danach | Roadmap-Pakete aus Abschnitt 6 im neuen Rahmen | – |

Reihenfolge bestätigt: UX-5 → UX-6 → UX-7, danach P6.8b/c.

Jedes Paket: lokaler Testlink vor TEST, Durchklicken in iPhone-mini- und iPad-Breite mit Checkliste
(Grundsätze 1–8), TEST-Abnahme durch den Product Owner, wenn möglich auch durch den zweiten
Nutzer.

## 8. Antworten des Product Owners (2026-12-02)

1. **Wer nutzt was?** Zählerstände erfasst vorerst der Product Owner (iPhone mini), später
   gegebenenfalls der zweite Nutzer. Der zweite Nutzer (über 80, **iPad**) soll die
   **Mieteingänge** erfassen und verwalten. → Abschnitte 1, 4.1, Rollenmodell.
2. **Startseite als erste Ansicht?** Noch offen, siehe Rückfrage unten.
3. **Zugangsschlüssel:** Ja – einmal freischalten bzw. lokal gespeicherter Schlüssel, gern mit
   Face ID / Touch ID; der zweite Nutzer merkt sich keine Zugangsdaten. → Abschnitt 4.7.
4. **Reihenfolge:** UX-4 → UX-5 → UX-6 → UX-7 vor P6.8b/c.
5. **Schrift:** Kein dringendes Thema; ein Schalter „Große Schrift“ ist eine gute Idee. → UX-5.

**Rückfrage zu 2:** Gemeint ist, was nach dem Öffnen der App als Erstes erscheint. Heute ist
das die Hausauswahl für Zählerstände. Vorschlag: die Seite „Was ist zu tun?“ (4.2), auf der
fällige Zähler genauso mit einem Tipp erreichbar sind („Jetzt ablesen“), dazu fehlende
Mieteingänge und anstehende Mietänderungen. Alternative: je Rolle verschieden (`admin` startet
bei „Was ist zu tun?“, `erfassen` direkt bei „Geld“).
