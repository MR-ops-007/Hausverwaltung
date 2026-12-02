/**
 * HAUSVERWALTUNG - BACKEND
 * Version: 4.8.25
 * Stand: 2026-12-02
 * Deploy-Status und Historie: CHANGELOG.md im Repository
 *
 * Änderungen seit v4.1:
 * - stand_id nutzt zusammengesetzte Zähleridentität
 * - Testbereich für Produktivtests erweitert
 * - _view_aktive_mieter nutzt hauptperson_id als Fallback
 *
 * Änderungen seit v4.2:
 * - Produktive Testzähler auf Wasser, Allgemein und Öl erweitert
 *
 * Änderungen seit v4.3:
 * - JavaScript-Date-Strings werden für stand_id zeitzonenstabil geparst
 *
 * Änderungen seit v4.3.1:
 * - Preview-/Apply-Migration für Bestands-Zaehlerstaende ergänzt
 *
 * Änderungen seit v4.4:
 * - Report-Sheet für stand_id-Migrationsanalyse ergänzt
 *
 * Änderungen seit v4.4.1:
 * - Bestandsmigration lernt eindeutige zaehler_id/einheit_id-Mappings aus Zaehlerstaende
 *
 * Änderungen seit v4.4.2:
 * - Bekannte fehlerhafte Bestands-Mappings werden per Override aufgelöst
 *
 * Änderungen seit v4.4.3:
 * - Virtueller Warmwasser-Gesamtzähler für historische Migration ergänzt
 *
 * Änderungen seit v4.4.4:
 * - Duplikat-Report für stand_id-Migration ergänzt
 *
 * Änderungen seit v4.4.5:
 * - Historische Doppelwerte werden als Zählerstand plus berechneter Verbrauch aufgelöst
 *
 * Änderungen seit v4.4.6:
 * - LOK-Zählerstruktur und Eingangs-Stammdaten ergänzt
 *
 * Änderungen seit v4.5.0:
 * - LOK Wohnung 10 in 10 A, 10 B und 10 S aufgeteilt
 * - ensureLokStructureData legt fehlende LOK-Einheiten an
 *
 * Änderungen seit v4.5.1:
 * - LOK zaehler_id wird einheitgebunden aus einheit_id, medium und optionalem Messpunkt gebildet
 * - Alte LOK-Kurz-IDs werden deaktiviert und auf die neue zaehler_id verwiesen
 *
 * Änderungen seit v4.5.2:
 * - Materialisierte Verbrauchsviews fuer Monats- und Jahreswerte ergänzt
 *
 * Änderungen seit v4.6.0:
 * - Verbrauchsviews ordnen eindeutige historische Zählerstand-IDs kanonischen Zähler-Stammdaten zu
 * - Audit-View für fehlende, abweichende oder nicht auflösbare Verbrauchsdaten ergänzt
 *
 * Änderungen seit v4.6.1:
 * - Preview-/Report-/Apply-Migration für kanonische Zählerstand-Identitäten ergänzt
 *
 * Änderungen seit v4.6.2:
 * - Bilanzview _view_verbrauch_bilanz_jahr für fachlich berechnete Jahreskennzahlen ergänzt
 *
 * Änderungen seit v4.6.3:
 * - stand_id für neue UI-Eingaben nutzt kurzes Format ST_{zaehler_id}_{YYYY-MM-DD HH:mm}
 *
 * Änderungen seit v4.6.4:
 * - Vertragsfelder, dokumentierte Indexanpassungen und geschuetzter Vertrags-Schreibweg
 *
 * Änderungen seit v4.7.0:
 * - Zugangsschlüssel (Script Property APP_ACCESS_KEY) schützt Lesen und Schreiben
 * - Lesen per POST (typ LESEN); GET liefert mit gesetztem Schlüssel keine Daten mehr
 * - Schreibtypen per Erlaubnisliste; unbekannte Typen schreiben nichts mehr
 * - Ohne gesetzten Schlüssel gilt der Übergangsmodus (Verhalten wie 4.7.0)
 * Änderungen seit v4.8.0:
 * - Geschützte Aktion zum expliziten Aktualisieren der materialisierten Verbrauchsviews ergänzt
 *
 * Änderungen seit v4.8.1:
 * - Verbrauchsberechnungen schreiben berechnet_am mit Datum und Uhrzeit
 *
 * Änderungen seit v4.8.2:
 * - Berechnungszeitpunkte werden explizit in Europe/Berlin formatiert
 *
 * Änderungen seit v4.8.3:
 * - Zählerstände sind idempotent (gleiche stand_id + gleicher Wert = bereits gespeichert)
 * - Gleiche stand_id mit anderem Wert ergibt CONFLICT; Überschreiben nur mit Grund und Protokoll
 * - Protokollblatt Zaehlerstand_Korrekturen (wird beim ersten Überschreiben angelegt)
 * - Lock-Timeout wird als vorübergehender Fehler (LOCK_TIMEOUT) gemeldet
 * - Korrekturfenster: Ein abweichender Wert bis 15 Minuten nach dem letzten Wert desselben
 *   Zählers ergibt ebenfalls CONFLICT (art NAHE_ABLESUNG); neueAblesung:true speichert ihn
 *   ausdrücklich als zusätzliche Ablesung
 * - Überschreiben protokolliert zuerst und ändert danach (keine Änderung ohne Protokoll)
 * - Neue Leseansicht 'zaehlerstaende' für gezieltes Nachladen der Zählerstände
 *
 * Änderungen seit v4.8.4:
 * - Zugriffsschutz ist fail-closed; ohne Schlüsselkonfiguration werden keine Daten gelesen oder geschrieben
 * - Mehrere Geräteschlüssel mit den Rollen 'admin' und 'erfassen' werden über Script Properties unterstützt
 * - Vertrags- und Indexänderungen sind auf die Rolle 'admin' beschränkt
 *
 * Änderungen seit v4.8.5:
 * - ZAHLUNG-Schreibweg ist über zahlung_id idempotent und meldet Wiederholungen oder Konflikte eindeutig
 * - Zahlungen unterscheiden Eingangsdatum und fachlichen Mietmonat; Erstattungen sind negative Buchungen
 *
 * Änderungen seit v4.8.6:
 * - Vertragsfelder für individuelle Zahlungstermine (Werktag oder Kalendertag) ergänzt
 *
 * Änderungen seit v4.8.7:
 * - Überzahlungen können als mehrere append-only Zahlungszeilen mit gemeinsamer
 *   zahlungsgruppe_id auf Mietmonate verteilt oder als Guthaben offen gelassen werden
 *
 * Änderungen seit v4.8.8:
 * - Altzahlungen mit leerem Mietmonat bleiben dem Eingangsmonat zugeordnet; bewusstes
 *   Guthaben wird nur über eine Zahlungsgruppe erkannt
 * - Stornos prüfen Originalzahlung, Vertrag, Betrag und Einmaligkeit serverseitig
 * - Zahlungs-Capability meldet den vorbereiteten Zahlungen-Schema-Stand explizit
 *
 * Änderungen seit v4.8.9:
 * - Storno-Metadaten werden serverseitig aus der Originalzahlung übernommen
 * - Zahlungs-Schema und Mietmonat bleiben auch bei leeren Tabellenzeilen stabil
 *
 * Änderungen seit v4.8.10:
 * - Legacy-Stornos übernehmen den effektiven Mietmonat aus dem Original-Eingangsdatum
 * - Wiederholte Stornos werden nach serverseitiger Anreicherung idempotent verglichen
 *
 * Änderungen seit v4.8.11:
 * - Neue mietmonat-Werte werden beim Schreiben ausdrücklich als Text YYYY-MM gespeichert
 *
 * Änderungen seit v4.8.12:
 * - Mieterwechsel werden als atomarer, idempotenter Admin-Schreibvorgang mit geschlossenem
 *   Vorgängervertrag, neuer Vertragspartei und zentraler Zeitraumprüfung gespeichert
 *
 * Änderungen seit v4.8.15:
 * - Mieterhöhungsprüfungen werden geräteübergreifend mit Signatur, Akteur und
 *   zwölfmonatiger Wiedervorlage im eigenen Blatt gespeichert
 *
 * Änderungen seit v4.8.16:
 * - Objektbezogene Regelbasis, individuelle Wiedervorlage und Prüfnotizen für
 *   Mieterhöhungsprüfungen ergänzt
 *
 * Änderungen seit v4.8.17:
 * - Schlanke Lese-View `stammdaten` für den App-Start ohne Verbrauchs-Views,
 *   Kopien und Migrationsblätter
 *
 * Änderungen seit v4.8.18:
 * - Datenstand-Stempel für Stammdaten und Verbrauch: Antwort „unverändert“ ohne
 *   Lesen der Blätter, Zwischenspeicher der fertigen Antwort im CacheService
 *
 * Änderungen seit v4.8.19:
 * - Rücksicherung aus einer Backup-Kopie (Restore.gs, nur im Editor) mit Zustandsautomat
 *   und Wartungssperre: Schreib- und Lesezugriffe melden während der Sperre MAINTENANCE
 *   (vorübergehend, die Offline-Queue sendet später erneut); Lesen läuft dafür unter dem
 *   Script-Lock und prüft den Zustand erst dort; Datenstempel werden beim
 *   Restore und beim Abbruch hart erneuert
 * - Vertrags-Token wird ohne frühen Abbruch verglichen (constantTimeEquals_)
 *
 * Änderungen seit v4.8.20:
 * - Neuvermietung einer leerstehenden Einheit (NEUVERMIETUNG_ANLEGEN, nur admin, mit
 *   Vertrags-Token); Mieterwechsel und Neuvermietung legen neue Personen optional mit an
 *   (neue_personen: ID, Vor- und Nachname)
 *
 * Änderungen seit v4.8.21:
 * - Einheitliche Datumsregel für alle Blätter (SheetDates.js): Datum als echtes Datum mit
 *   dd.MM.yyyy, Zeitpunkt mit dd.MM.yyyy HH:mm:ss, Monate bleiben Text YYYY-MM;
 *   formatDateColumns() stellt bestehende Zeilen einmalig um
 *
 * Änderungen seit v4.8.22:
 * - Code.gs nach Themen aufgeteilt; Verhalten unverändert. Interne Funktionen enden auf `_`
 *   und erscheinen nicht mehr in der Auswahlliste des Editors.
 *
 * Änderungen seit v4.8.23:
 * - Fehler der Vertragswege nennen das betroffene Formularfeld (`field` in der Antwort) und sind
 *   verständlich formuliert; Einrichtungsfehler werden als solche benannt
 *
 * Änderungen seit v4.8.24:
 * - Miete ändern mit „gilt ab“ (MIETE_AENDERN, nur admin, mit Vertrags-Token): geplante,
 *   sofortige und rückwirkende Änderungen, Korrektur der geltenden Stufe, Stornieren geplanter
 *   Änderungen; Mietbeträge nicht mehr über VERTRAG_AKTUALISIEREN; täglicher Trigger
 *   applyDueRentChanges() (Mietaenderungen.gs) übernimmt fällige geplante Änderungen
 *
 * Änderungen seit v4.8.25:
 * - Technische Pflege: interne Funktionen weiterer Dateien enden auf `_`; ungültige oder negative
 *   Zählerstände werden mit Feldbezug abgelehnt; SheetDates rechnet Berlin-Zeit über Intl
 * - Von Hand im Editor ausgeführte Funktionen schreiben ihr Ergebnis ins Ausführungsprotokoll
 *
 * Dateien des Backends (gemeinsamer globaler Scope):
 * - Code.gs: Web-App (doGet/doPost), Zugang, Wartungssperre, Lese-Views, gemeinsame Helfer
 * - Datenstand.gs: Datenstand-Stempel, Zwischenspeicher, onEdit
 * - Zaehlerstaende.gs, Payments.gs, Contracts.gs, RentIncreaseReviews.gs: Schreibwege
 * - Verbrauch.gs, Mieteransicht.gs: berechnete Blätter (_view_*)
 * - Mietaenderungen.gs: tägliche Übernahme geplanter Mietänderungen
 * - Testdaten.gs, ZaehlerstandMigration.gs, StandIdMigration.gs, Migration.gs.gs: Seeds, Migrationen
 * - Wartung.gs: einmalige Wartungsfunktionen; Restore.gs: Rücksicherung
 * - SheetDates.js, ContractService.js, PaymentRules.js: auch im Browser genutzt
 */
const BACKEND_VERSION = "4.8.25";

function sendJSON_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

const ACCESS_KEY_PROPERTY = 'APP_ACCESS_KEY';
const ACCESS_KEYS_PROPERTY = 'APP_ACCESS_KEYS_JSON';
const ZAEHLER_WRITE_TYPES = ['ZAEHLERSTAND_NEU', 'ZAHLUNG'];
const BACKEND_ACTION_TYPES = ['VERBRAUCH_VIEWS_AKTUALISIEREN'];

/**
 * Liest die erlaubten Geräte aus Script Properties.
 * APP_ACCESS_KEYS_JSON erwartet ein Array mit {id, label, key, role, aktiv}.
 * APP_ACCESS_KEY bleibt vorübergehend als einzelner Admin-Schlüssel kompatibel.
 */
function getConfiguredAccessClients_() {
  const properties = PropertiesService.getScriptProperties();
  const encoded = properties.getProperty(ACCESS_KEYS_PROPERTY);

  if (encoded && String(encoded).trim()) {
    try {
      const parsed = JSON.parse(encoded);
      const entries = Array.isArray(parsed)
        ? parsed
        : Object.keys(parsed || {}).map(id => Object.assign({ id: id }, parsed[id]));

      return entries.map((entry, index) => ({
        id: String(entry.id || entry.key_id || `geraet-${index + 1}`),
        label: String(entry.label || entry.name || entry.id || `Gerät ${index + 1}`),
        key: String(entry.key || ''),
        role: String(entry.role || '').toLowerCase(),
        aktiv: entry.aktiv !== false && String(entry.aktiv).toLowerCase() !== 'false'
      })).filter(entry => entry.key && ['admin', 'erfassen'].indexOf(entry.role) !== -1);
    } catch (err) {
      // Eine unlesbare Konfiguration darf niemals versehentlich den Zugriff öffnen.
      return [];
    }
  }

  const legacyKey = properties.getProperty(ACCESS_KEY_PROPERTY);
  return legacyKey
    ? [{ id: 'legacy-admin', label: 'Legacy Admin', key: String(legacyKey), role: 'admin', aktiv: true }]
    : [];
}

/** Vergleich ohne frühen Abbruch, damit die Antwortzeit nichts über den Schlüssel verrät. */
function constantTimeEquals_(a, b) {
  const x = String(a === undefined || a === null ? '' : a);
  const y = String(b === undefined || b === null ? '' : b);
  let diff = x.length ^ y.length;
  const length = Math.max(x.length, y.length);
  for (let i = 0; i < length; i++) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/** Gibt das berechtigte Gerät zurück oder null. Fehlende Konfiguration bleibt geschlossen. */
function getAccessPrincipal_(providedKey) {
  const clients = getConfiguredAccessClients_();
  for (let i = 0; i < clients.length; i++) {
    const client = clients[i];
    if (client.aktiv && constantTimeEquals_(providedKey, client.key)) {
      return { id: client.id, label: client.label, role: client.role };
    }
  }
  return null;
}

function hasValidAccessKey_(providedKey) {
  return Boolean(getAccessPrincipal_(providedKey));
}

function canWriteType_(principal, type) {
  if (!principal) return false;
  if (type === 'VERTRAG_AKTUALISIEREN' || type === 'INDEX_ANWENDEN' || type === 'MIETERWECHSEL_ANLEGEN' ||
      type === 'NEUVERMIETUNG_ANLEGEN' || type === 'MIETE_AENDERN') {
    return principal.role === 'admin';
  }
  if (type === 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN') return ['admin', 'erfassen'].indexOf(principal.role) !== -1;
  return principal.role === 'admin' || principal.role === 'erfassen';
}

// ---------------------------------------------------------------- Wartungssperre (Restore.gs)

const RESTORE_STATE_PROPERTY = 'HV_RESTORE_STATE';

/** Zustand der letzten Rücksicherung oder null. Nicht lesbar heißt gesperrt (fail-closed). */
function readRestoreState_() {
  const raw = PropertiesService.getScriptProperties().getProperty(RESTORE_STATE_PROPERTY);
  if (!raw) return null;
  try {
    const state = JSON.parse(raw);
    return state && typeof state === 'object' ? state : { state: 'failed', fehler: 'Restore-Zustand nicht lesbar' };
  } catch (error) {
    return { state: 'failed', fehler: 'Restore-Zustand nicht lesbar' };
  }
}

/** Gesperrt, solange eine Rücksicherung läuft oder nach dem ersten Schreiben fehlschlug. */
function isMaintenanceActive_() {
  const state = readRestoreState_();
  return Boolean(state && (state.state === 'running' || state.state === 'failed'));
}

function maintenanceResponse_() {
  return {
    status: 'error',
    code: 'MAINTENANCE',
    transient: true,
    message: 'Wartung: Die Daten werden gerade wiederhergestellt. Bitte später erneut versuchen; ' +
      'zwischengespeicherte Einträge werden automatisch erneut gesendet.'
  };
}

function sendUnauthorized_() {
  return sendJSON_({
    status: 'error',
    code: 'UNAUTHORIZED',
    message: 'Zugangsschlüssel fehlt oder ist falsch.'
  });
}

/** Lesezugriff auf Views; produktiv nur per POST mit validiertem Geräteschlüssel. */
function readView_(ss, view, principal, options) {
  const knownStamp = options && options.knownStamp ? String(options.knownStamp) : '';
  if (view === 'vertrag_capabilities') {
    const paymentSchema = getPaymentSchemaStatus_(ss);
    return {
      backend_version: BACKEND_VERSION,
      contract_writes: Boolean(principal && principal.role === 'admin'),
      tenant_change_writes: Boolean(principal && principal.role === 'admin'),
      new_lease_writes: Boolean(principal && principal.role === 'admin'),
      rent_change_writes: Boolean(principal && principal.role === 'admin'),
      rent_increase_review_writes: Boolean(principal && ['admin', 'erfassen'].indexOf(principal.role) !== -1),
      payment_writes: Boolean(principal && (principal.role === 'admin' || principal.role === 'erfassen')),
      payment_schema_ready: paymentSchema.ready,
      payment_schema_missing: paymentSchema.missing,
      access_protected: true,
      stammdaten_view: true,
      datenstand: true,
      access_role: principal ? principal.role : ''
    };
  }

  if (view === 'dashboard') {
    const sheetView = ss.getSheetByName('_view_aktive_mieter');
    return { '_view_aktive_mieter': sheetView ? getSheetData_(sheetView) : [] };
  }

  if (view === 'zaehlerstaende') {
    // Gezieltes Nachladen nach dem Speichern oder Synchronisieren (statt aller Blätter)
    const sheet = ss.getSheetByName('Zaehlerstaende');
    return { 'Zaehlerstaende': sheet ? getSheetData_(sheet) : [] };
  }

  if (view === 'verbrauch') {
    // Kein Zwischenspeicher im Backend: 4 MB komprimiert abzulegen war in TEST teurer als
    // das Lesen und wurde vom CacheService nicht zuverlässig gehalten. „Unverändert“ und
    // der lokale Speicher der App decken den Verbrauch ab.
    return readStampedView_('VERBRAUCH', knownStamp, { backendCache: false }, () => {
      const names = ['_view_verbrauch_monat', '_view_verbrauch_jahr', '_view_verbrauch_audit', '_view_verbrauch_bilanz_jahr'];
      const result = {};
      names.forEach(name => {
        const sheet = ss.getSheetByName(name);
        result[name] = sheet ? getSheetData_(sheet) : [];
      });
      return result;
    });
  }

  if (view === 'stammdaten') {
    // Schlanker Startabruf: nur die Blätter, die das Frontend nach dem Dashboard
    // übernimmt (dataService.setInitialData). Verbrauchs-Views, Kopien und
    // Migrationsblätter bleiben außen vor; Verbrauch lädt die App bei Bedarf.
    return readStampedView_('DATEN', knownStamp, { backendCache: true }, () => {
      const result = {};
      STAMMDATEN_SHEETS.forEach(name => {
        const sheet = ss.getSheetByName(name);
        if (sheet) result[name] = getSheetData_(sheet);
      });
      return result;
    });
  }

  const data = {};
  ss.getSheets().forEach(sheet => {
    const name = sheet.getName();
    if (!name.startsWith('OLD_')) {
      data[name] = getSheetData_(sheet);
    }
  });
  return data;
}

function doPost(e) {
  if (!e || !e.postData) {
    return sendJSON_({
      status: "error",
      message: "Keine Daten"
    });
  }

  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch (err) {
    return sendJSON_({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  }

  // Zugriffsprüfung vor dem Lock, damit unberechtigte Aufrufe nichts blockieren.
  const principal = payload ? getAccessPrincipal_(payload.key) : null;
  if (!payload || !principal) {
    return sendUnauthorized_();
  }

  if (!canWriteType_(principal, payload.typ)) {
    return sendJSON_({
      status: 'error',
      code: 'FORBIDDEN',
      message: 'Dieser Vorgang ist für das angemeldete Gerät nicht freigegeben.'
    });
  }

  if (payload.typ === 'LESEN') {
    // Lesen unter dem Script-Lock: Die Rücksicherung (Restore.gs) hält ihn während des ganzen Schreibens,
    // und der Wartungszustand wird erst unter dem Lock geprüft. So liest keine Anfrage einen
    // gemischten Stand, auch wenn der Restore zwischen Prüfung und Lesen beginnen würde.
    const readLock = LockService.getScriptLock();
    try {
      readLock.waitLock(10000);
    } catch (err) {
      return sendJSON_(isMaintenanceActive_() ? maintenanceResponse_() : {
        status: "error",
        code: "LOCK_TIMEOUT",
        transient: true,
        message: "Das Backend ist gerade ausgelastet. Bitte später erneut versuchen."
      });
    }
    try {
      // Während running/failed ist der Stand gemischt: nicht ausliefern, nicht zwischenspeichern.
      if (isMaintenanceActive_()) return sendJSON_(maintenanceResponse_());
      const result = readView_(SpreadsheetApp.getActiveSpreadsheet(), payload.view, principal, {
        knownStamp: payload.known_stamp
      });
      if (result instanceof RawJsonResponse_) {
        return ContentService.createTextOutput(result.json).setMimeType(ContentService.MimeType.JSON);
      }
      return sendJSON_(result);
    } catch (err) {
      return sendJSON_({
        status: "error",
        message: err && err.message ? err.message : String(err)
      });
    } finally {
      readLock.releaseLock();
    }
  }

  const lock = LockService.getScriptLock();

  try {
    lock.waitLock(10000);
  } catch (err) {
    // Vorübergehend: Der Client darf den Eintrag später erneut senden.
    if (isMaintenanceActive_()) return sendJSON_(maintenanceResponse_());
    return sendJSON_({
      status: "error",
      code: "LOCK_TIMEOUT",
      transient: true,
      message: "Das Backend ist gerade ausgelastet. Bitte später erneut versuchen."
    });
  }

  // Alle Schreibwege laufen hier durch; Lesen prüft oben ebenso unter dem Lock.
  if (isMaintenanceActive_()) {
    lock.releaseLock();
    return sendJSON_(maintenanceResponse_());
  }

  let datenstandKinds = payload.typ === 'VERBRAUCH_VIEWS_AKTUALISIEREN' ? ['VERBRAUCH'] : ['DATEN'];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (payload.typ === 'VERTRAG_AKTUALISIEREN' || payload.typ === 'INDEX_ANWENDEN') {
      return sendJSON_(handleContractWrite(ss, payload));
    }

    if (payload.typ === 'MIETE_AENDERN') {
      return sendJSON_(handleRentChange(ss, payload));
    }

    if (payload.typ === 'MIETERWECHSEL_ANLEGEN') {
      return sendJSON_(handleTenantChange(ss, payload));
    }

    if (payload.typ === 'NEUVERMIETUNG_ANLEGEN') {
      return sendJSON_(handleNewLease(ss, payload));
    }

    if (payload.typ === 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN') {
      return sendJSON_(handleRentIncreaseReviewWrite_(ss, payload, principal));
    }

    if (BACKEND_ACTION_TYPES.indexOf(payload.typ) !== -1) {
      if (payload.typ === 'VERBRAUCH_VIEWS_AKTUALISIEREN') {
        const result = updateVerbrauchViews();
        // updateVerbrauchViews() erneuert den Verbrauchsstempel nach dem Schreiben selbst
        // (auch bei Aufruf aus dem Editor). Nur wenn es vorher scheitert, greift finally.
        datenstandKinds = [];
        return sendJSON_(result);
      }
    }

    if (ZAEHLER_WRITE_TYPES.indexOf(payload.typ) === -1) {
      datenstandKinds = []; // nichts geschrieben
      return sendJSON_({
        status: "error",
        message: "Unbekannter Typ."
      });
    }

    if (payload.typ === 'ZAEHLERSTAND_NEU') {
      return sendJSON_(writeZaehlerstaende_(
        ss,
        Array.isArray(payload.data) ? payload.data : [payload.data],
        payload.ueberschreiben,
        { neueAblesung: payload.neueAblesung === true }
      ));
    }

    return sendJSON_(writePayments_(ss, payload.data));
  } catch (err) {
    const response = {
      status: "error",
      message: err && err.message ? err.message : String(err)
    };
    if (err && err.code) response.code = err.code;
    if (err && err.field) response.field = err.field;
    if (err && err.details) response.details = err.details;
    return sendJSON_(response);
  } finally {
    // Neuberechnung der Verbrauchs-Views ändert nur den Verbrauchsstand; alle anderen
    // Schreibvorgänge (Zählerstände, Zahlungen, Verträge, Prüfungen) die Stammdaten.
    // Auch ein fehlgeschlagener Schreibversuch erneuert den Stempel: Er kann vor dem
    // Fehler bereits Zeilen geschrieben haben, und ein unnötiges Neuladen der
    // Stammdaten (rund 650 KB) ist billiger als ein falsches „unverändert“.
    if (datenstandKinds.length) bumpDatenstandSafe(datenstandKinds);
    lock.releaseLock();
  }
}

function isBlankValue_(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function pad2_(value) {
  return String(value).padStart(2, "0");
}

function getItemValueForHeader_(item, header) {
  if (item[header] !== undefined) {
    return item[header];
  }

  if (header === "stand.id") {
    return item.stand_id !== undefined ? item.stand_id : "";
  }

  if (header === "stand_id") {
    return item["stand.id"] !== undefined ? item["stand.id"] : "";
  }

  return "";
}

function rowsToValues_(rows, headers) {
  return rows.map(row => headers.map(header => row[header] === undefined ? "" : row[header]));
}

function doGet(e) {
  // GET kennt keinen sicheren Schlüsselkanal und liefert deshalb niemals Daten.
  return sendUnauthorized_();
}

function getSheetData_(sheet) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 2) {
    return [];
  }

  const keys = rows[0].map(k => String(k).trim());

  return rows.slice(1).map(row => {
    const obj = {};

    keys.forEach((k, i) => {
      obj[k] = row[i];
    });

    return obj;
  });
}
