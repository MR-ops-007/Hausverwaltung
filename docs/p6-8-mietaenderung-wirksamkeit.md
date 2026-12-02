# P6.8 – Mietänderung mit Wirksamkeitsdatum (Plan)

Stand: 2026-12-02, Planung mit Entscheidungen des Product Owners. P6.8a ist mit Backend 4.8.24 umgesetzt
(noch nicht gemergt/deployt); P6.8b–d sind offen.

## Ausgangslage

- Eine Änderung über „Vertragsdaten speichern“ gilt sofort. Im Verlauf (`Mietanpassungen`) steht
  sie als `STAMMDATEN` mit leerem `wirksam_ab`.
- Die Soll-Historie der Mieteingänge (P6.3) ordnet die neue Miete deshalb dem Monat der
  Erfassung zu und markiert die Zuordnung als geschätzt.
- Nur die Indexanpassung kennt `wirksam_ab`. Dort muss es ein Monatserster sein und darf nicht in
  der Zukunft liegen.

## Entscheidungen des Product Owners (2026-12-01)

| Frage | Entscheidung |
| --- | --- |
| Künftige Änderungen | Dürfen vorab erfasst werden. Die neue Miete gilt ab dem eingetragenen Datum. |
| Rückwirkende Änderungen | Erlaubt. |
| Stichtag | Vorschlag ist der nächste Monatserste; ein anderer Tag ist möglich. |
| Nachweis | Ein Link zum Erhöhungsschreiben ist erwünscht. Ziel ist mittelfristig ein nachvollziehbares „Cockpit“ der Mietänderungen. |

## Fachliches Modell

- **Neue Art im Verlauf: `MIETAENDERUNG`** mit `wirksam_ab` (Pflicht), Vorher- und
  Nachher-Stand, optional `erklaerung_url` und `zugang_datum`, dazu `status`.
- **Status:**
  - `GEPLANT`: `wirksam_ab` liegt in der Zukunft. `Vertraege` bleibt unverändert.
  - `WIRKSAM`: die Werte stehen in `Vertraege`.
  - `STORNIERT`: eine geplante Änderung wurde zurückgenommen. Die Zeile bleibt im Verlauf.
- **Übernahme am Stichtag:** Ein täglicher Zeit-Trigger `applyDueRentChanges()` übernimmt fällige
  geplante Änderungen in `Vertraege`, aktualisiert die Mieteransicht und erneuert den Datenstand.
  - Der Lauf ist idempotent und läuft unter der Skriptsperre.
  - Als Absicherung, falls der Trigger ausfällt, zeigt die App im Verlauf fällige, nicht
    übernommene Änderungen an. (Ursprünglich geplant: Meldung im Lesezugriff `dashboard`; laut
    Entscheidung vom 2026-12-02 bewusst nicht umgesetzt.)
- **Rückwirkend:** `Vertraege` wird sofort aktualisiert. Die Soll-Historie rechnet ab dem
  Wirksamkeitsmonat neu. Vor dem Speichern zeigt die App, wie viele bereits vergangene Monate sich
  ändern und welcher Differenzbetrag sich ergibt, und verlangt eine Bestätigung.
- **Stichtag im Monat:** Liegt `wirksam_ab` nicht auf einem Monatsersten, gilt die neue Miete in der
  Soll-Historie ab dem Folgemonat. Die App weist beim Erfassen darauf hin.
- **Index und Staffel:** Indexanpassungen und Staffeln nutzen denselben Status `GEPLANT`/`WIRKSAM`
  und denselben Trigger. Eine Staffelmiete wird als Folge geplanter Änderungen erfasst; die
  Mieterhöhungsprüfung (P6.6) zeigt bei Staffelverträgen die nächste geplante Staffel statt
  „Prüfung erforderlich“.
- **Mehrere Änderungen:** Je Vertrag darf es höchstens eine geplante Änderung je Stichtag geben.
  Die Stichtage müssen nach Vertragsbeginn und vor Vertragsende liegen. Eine Vertragsänderung
  ohne Mietbetrag (zum Beispiel ein Link) bleibt eine sofortige `STAMMDATEN`-Änderung.
- **`letzte_anpassung`** wird bei Übernahme auf `wirksam_ab` gesetzt. Damit rechnet die
  Mieterhöhungsprüfung (P6.6) mit dem richtigen Datum.

## Weitere Entscheidungen (2026-12-01)

| Frage | Entscheidung |
| --- | --- |
| Stichtag mitten im Monat | Die neue Miete zählt ab dem Folgemonat. Keine anteilige Berechnung. |
| Indexanpassung vorab | Ja. Eine angekündigte Indexerhöhung kann vorab erfasst werden und wird `GEPLANT`. Die Sperre für künftige Daten in `prepareIndex` entfällt; die übrigen Indexregeln (Monatserster, frühestens zulässiger Termin) bleiben. |
| Staffelmiete | Staffeln werden mit demselben Mechanismus als geplante Änderungen erfasst. Der ROADMAP-Punkt „Terminmodell für Staffeln“ geht in P6.8 auf. |
| Nachweis | Ein Link reicht. Fehlt er, erscheint die Änderung als „Nachweis offen“. Das blockiert nichts. |
| Cockpit | Optional. Vor der Umsetzung wird das Konzept dem Product Owner erklärt und von ihm freigegeben. |

## Weitere Entscheidung (2026-12-02)

| Frage | Entscheidung |
| --- | --- |
| Absicherung fällige, nicht übernommene Änderung | Der Hinweis im Verlauf der App reicht. Ein zusätzliches Signal im Lesezugriff `dashboard` wird bewusst nicht umgesetzt. |
| `letzte_anpassung` | Wird nur bei geänderter Kaltmiete gesetzt. Ändern sich nur die Nebenkosten (z. B. Grundsteuer), heißt die Änderung „Nebenkostenanpassung“ (`art = NEBENKOSTEN`) mit optionalem Grund. |
| Stichtag vor der letzten wirksamen Stufe | Bleibt unzulässig; die Meldung am Feld „gilt ab“ nennt das Datum der Stufe und verweist auf „Korrektur (Tippfehler)“, schon in der Vorschau. |
| Indexmiete | „Miete ändern“ ändert vorerst nur die Nebenkosten; die Indexanpassung folgt mit P6.8c. |
| Tippfehler in der Miete | Jede Mietänderung läuft über „Miete ändern“ mit „gilt ab“. Ein falsch erfasster Betrag wird über „Korrektur (Tippfehler)“ berichtigt: Er gilt für denselben Zeitraum wie der falsche, braucht einen Grund und erzeugt keinen neuen Mietwechsel. Geplante Änderungen werden nicht korrigiert, sondern storniert und neu angelegt. |

## Umsetzung in Schritten

1. **P6.8a Backend und Formular:**
   - In der Vertragsansicht wird „Miete ändern“ ein eigener Bereich: neue Kaltmiete und
     Nebenkosten, „gilt ab“ (vorbelegt: nächster Monatserster), optional ein Link zum Schreiben
     und das Zugangsdatum.
   - Typ `MIETE_AENDERN` im Backend mit Rollback wie bei `VERTRAG_AKTUALISIEREN`.
   - Trigger `applyDueRentChanges()` (`Mietaenderungen.gs`) mit Einrichtung über
     `installDailyRentChangeTrigger()`.
   - Der Verlauf zeigt geplante Änderungen mit „Stornieren“.
   - Die Datumsregel aus 4.8.21 gilt (`wirksam_ab`/`zugang_datum` als Datum).
   - Umgesetzt in 4.8.24 zusätzlich: Korrektur der geltenden Stufe; Vorschau der betroffenen
     Monate mit Differenz und Bestätigung bei rückwirkender Änderung; Soll-Historie mit
     Folgemonat-Regel. „Vertragsdaten speichern“ ändert keine Mietbeträge mehr.
   - Bewusst nicht umgesetzt (PO 2026-12-02): die Absicherung im Lesezugriff `dashboard`. Die App
     zeigt im Verlauf einen Hinweis, wenn eine geplante Änderung fällig, aber noch nicht übernommen ist.
   - Nebenkostenanpassungen (nur Nebenkosten geändert) erscheinen als eigene Art `NEBENKOSTEN`.
     Erfasst nur das neue Gesamt-Nebenkostensoll ab einem Stichtag (MVP), kein Nebenkostenabrechnungsmodell: keine einzelnen Kostenarten, keine Belege, keine Umlageschlüssel, keine rechtliche Prüfung der Weitergabe (Folgepaket „Nebenkosten je Kostenart“ in `ROADMAP.md`).
2. **P6.8b Rückwirkung:** Vorschau der betroffenen Monate und Differenz, Bestätigung,
   Auswirkung in der Soll-Historie und im Saldo.
3. **P6.8c Index und Staffel:** Indexanpassung vorab erfassen (`GEPLANT`), Staffeln als Folge
   geplanter Änderungen erfassen, Anzeige in der Mieterhöhungsprüfung.
4. **P6.8d Cockpit (optional, erst nach Konzeptfreigabe):**
   - Übersicht je Objekt: geplante, kürzlich wirksame und Änderungen mit „Nachweis offen“.
   - Verknüpft mit der Mieterhöhungsprüfung (P6.6): Aus einer abgeschlossenen Prüfung lässt sich
     direkt eine geplante Änderung anlegen.

## Tests und Abnahme

- Unit-Tests: geplante, sofortige und rückwirkende Änderung; Stornierung; zwei Änderungen
  nacheinander; Stichtag außerhalb der Vertragslaufzeit; Trigger idempotent und doppelt
  ausgeführt; Rollback bei Schreibfehler; Soll-Historie je Monat.
- TEST-Abnahme:
  - Je eine künftige, eine heutige und eine rückwirkende Änderung erfassen.
  - Den Trigger manuell ausführen (`applyDueRentChanges()` in `Mietaenderungen.gs`).
  - In der Matrix und im Blatt `Mietanpassungen` prüfen, ab wann die neue Miete gilt.
