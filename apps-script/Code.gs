/**
 * HAUSVERWALTUNG - BACKEND
 * Version: 4.8.21
 * Stand: 2026-11-30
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
 * - Vertrags-Token wird ohne frühen Abbruch verglichen (constantTimeEquals)
 *
 * Änderungen seit v4.8.20:
 * - Neuvermietung einer leerstehenden Einheit (NEUVERMIETUNG_ANLEGEN, nur admin, mit
 *   Vertrags-Token); Mieterwechsel und Neuvermietung legen neue Personen optional mit an
 *   (neue_personen: ID, Vor- und Nachname)
 *
 * Änderungen seit v4.8.21:
 * - Einheitliche Datumsregel für alle Blätter (SheetDates.js): Datum als echtes Datum mit
 *   dd.MM.yyyy, Zeitpunkt mit dd.MM.yyyy HH:mm:ss, Monate bleiben Text YYYY-MM;
 *   formatDateColumns() (Code.gs) stellt bestehende Zeilen einmalig um
 */
const BACKEND_VERSION = "4.8.21";

function sendJSON(obj) {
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
function getConfiguredAccessClients() {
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
function constantTimeEquals(a, b) {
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
function getAccessPrincipal(providedKey) {
  const clients = getConfiguredAccessClients();
  for (let i = 0; i < clients.length; i++) {
    const client = clients[i];
    if (client.aktiv && constantTimeEquals(providedKey, client.key)) {
      return { id: client.id, label: client.label, role: client.role };
    }
  }
  return null;
}

function hasValidAccessKey(providedKey) {
  return Boolean(getAccessPrincipal(providedKey));
}

function canWriteType(principal, type) {
  if (!principal) return false;
  if (type === 'VERTRAG_AKTUALISIEREN' || type === 'INDEX_ANWENDEN' || type === 'MIETERWECHSEL_ANLEGEN' ||
      type === 'NEUVERMIETUNG_ANLEGEN') {
    return principal.role === 'admin';
  }
  if (type === 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN') return ['admin', 'erfassen'].indexOf(principal.role) !== -1;
  return principal.role === 'admin' || principal.role === 'erfassen';
}

// ---------------------------------------------------------------- Wartungssperre (Restore.gs)

const RESTORE_STATE_PROPERTY = 'HV_RESTORE_STATE';

/** Zustand der letzten Rücksicherung oder null. Nicht lesbar heißt gesperrt (fail-closed). */
function readRestoreState() {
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
function isMaintenanceActive() {
  const state = readRestoreState();
  return Boolean(state && (state.state === 'running' || state.state === 'failed'));
}

function maintenanceResponse() {
  return {
    status: 'error',
    code: 'MAINTENANCE',
    transient: true,
    message: 'Wartung: Die Daten werden gerade wiederhergestellt. Bitte später erneut versuchen; ' +
      'zwischengespeicherte Einträge werden automatisch erneut gesendet.'
  };
}

function sendUnauthorized() {
  return sendJSON({
    status: 'error',
    code: 'UNAUTHORIZED',
    message: 'Zugangsschlüssel fehlt oder ist falsch.'
  });
}

/** Lesezugriff auf Views; produktiv nur per POST mit validiertem Geräteschlüssel. */
function readView(ss, view, principal, options) {
  const knownStamp = options && options.knownStamp ? String(options.knownStamp) : '';
  if (view === 'vertrag_capabilities') {
    const paymentSchema = getPaymentSchemaStatus(ss);
    return {
      backend_version: BACKEND_VERSION,
      contract_writes: Boolean(principal && principal.role === 'admin'),
      tenant_change_writes: Boolean(principal && principal.role === 'admin'),
      new_lease_writes: Boolean(principal && principal.role === 'admin'),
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
    return { '_view_aktive_mieter': sheetView ? getSheetData(sheetView) : [] };
  }

  if (view === 'zaehlerstaende') {
    // Gezieltes Nachladen nach dem Speichern oder Synchronisieren (statt aller Blätter)
    const sheet = ss.getSheetByName('Zaehlerstaende');
    return { 'Zaehlerstaende': sheet ? getSheetData(sheet) : [] };
  }

  if (view === 'verbrauch') {
    // Kein Zwischenspeicher im Backend: 4 MB komprimiert abzulegen war in TEST teurer als
    // das Lesen und wurde vom CacheService nicht zuverlässig gehalten. „Unverändert“ und
    // der lokale Speicher der App decken den Verbrauch ab.
    return readStampedView('VERBRAUCH', knownStamp, { backendCache: false }, () => {
      const names = ['_view_verbrauch_monat', '_view_verbrauch_jahr', '_view_verbrauch_audit', '_view_verbrauch_bilanz_jahr'];
      const result = {};
      names.forEach(name => {
        const sheet = ss.getSheetByName(name);
        result[name] = sheet ? getSheetData(sheet) : [];
      });
      return result;
    });
  }

  if (view === 'stammdaten') {
    // Schlanker Startabruf: nur die Blätter, die das Frontend nach dem Dashboard
    // übernimmt (dataService.setInitialData). Verbrauchs-Views, Kopien und
    // Migrationsblätter bleiben außen vor; Verbrauch lädt die App bei Bedarf.
    return readStampedView('DATEN', knownStamp, { backendCache: true }, () => {
      const result = {};
      STAMMDATEN_SHEETS.forEach(name => {
        const sheet = ss.getSheetByName(name);
        if (sheet) result[name] = getSheetData(sheet);
      });
      return result;
    });
  }

  const data = {};
  ss.getSheets().forEach(sheet => {
    const name = sheet.getName();
    if (!name.startsWith('OLD_')) {
      data[name] = getSheetData(sheet);
    }
  });
  return data;
}

// --- Datenstand und Zwischenspeicher (ab 4.8.18) ----------------------------------
//
// Ein Datenstand-Stempel je Bereich (DATEN = Stammdaten, VERBRAUCH = Verbrauchs-Views)
// liegt in den Script Properties. Er wird erneuert
//   - DATEN: nach jedem Schreibvorgang über die App (doPost, auch bei Fehlern),
//   - VERBRAUCH: wenn die Verbrauchs-Views neu berechnet werden,
//   - bei manuellen Änderungen im Sheet (einfacher Trigger onEdit),
//   - automatisch, wenn er älter als DATENSTAND_MAX_AGE_MS ist. Damit werden auch
//     Änderungen, die keinen Trigger auslösen (z. B. durch Skriptfunktionen im Editor
//     oder Strukturänderungen), spätestens nach dieser Zeit sichtbar.
//
// Kennt die App den aktuellen Stempel, antwortet das Backend „unverändert“ und liest
// kein Blatt. Für die Stammdaten wird die fertige JSON-Antwort zusätzlich komprimiert
// im CacheService unter dem Stempel abgelegt; ein neuer Stempel macht alte Einträge
// automatisch wirkungslos.

const DATENSTAND_KINDS = ['DATEN', 'VERBRAUCH'];
const DATENSTAND_PROPERTY_PREFIX = 'HV_DATENSTAND_';
const DATENSTAND_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const BACKEND_CACHE_TTL_SECONDS = 6 * 60 * 60;
const BACKEND_CACHE_CHUNK_SIZE = 90000;
const BACKEND_CACHE_PREFIX = 'hv_view_';

/** Kennzeichnet eine bereits serialisierte Antwort, die doPost unverändert ausliefert. */
function RawJsonResponse(json) {
  this.json = json;
}

function newDatenstandValue(now) {
  return Number(now).toString(36) + '-' + Math.floor(Math.random() * 1e8).toString(36);
}

function bumpDatenstand(kind, now) {
  const time = now === undefined ? Date.now() : now;
  const value = newDatenstandValue(time);
  PropertiesService.getScriptProperties().setProperty(
    DATENSTAND_PROPERTY_PREFIX + kind,
    JSON.stringify({ v: value, at: time })
  );
  return value;
}

/** Erneuert die Stempel, ohne dass ein Fehler den eigentlichen Vorgang stört. */
function bumpDatenstandSafe(kinds) {
  (kinds || DATENSTAND_KINDS).forEach(kind => {
    try { bumpDatenstand(kind); } catch (error) { /* Stempel läuft spätestens nach MAX_AGE ab */ }
  });
}

/** Aktueller Stempel; fehlt er oder ist er zu alt, wird ein neuer angelegt. */
function getDatenstand(kind, now) {
  const time = now === undefined ? Date.now() : now;
  let stored = null;
  try {
    stored = JSON.parse(PropertiesService.getScriptProperties().getProperty(DATENSTAND_PROPERTY_PREFIX + kind) || 'null');
  } catch (error) {
    stored = null;
  }
  if (!stored || !stored.v || !Number.isFinite(Number(stored.at)) || time - Number(stored.at) > DATENSTAND_MAX_AGE_MS) {
    return bumpDatenstand(kind, time);
  }
  return String(stored.v);
}

/**
 * Welche Stempel eine manuelle Änderung in einem Blatt betrifft. Die App liest den
 * Verbrauch nur aus den materialisierten Blättern `_view_verbrauch_*`; Änderungen an
 * Zählerständen wirken dort erst nach updateVerbrauchViews(). Ohne erkennbares Blatt
 * werden vorsichtshalber beide Stempel erneuert.
 */
function datenstandKindsForSheet(sheetName) {
  const name = String(sheetName || '');
  if (!name) return DATENSTAND_KINDS.slice();
  return name.indexOf('_view_verbrauch') === 0 ? ['VERBRAUCH'] : ['DATEN'];
}

/**
 * Einfacher Trigger: eine manuelle Änderung im Sheet erneuert den betroffenen Stempel.
 * Läuft ohne Installation; Fehler werden bewusst geschluckt, damit das Bearbeiten
 * im Sheet nie blockiert wird.
 */
function onEdit(e) {
  let sheetName = '';
  try { sheetName = e && e.range ? e.range.getSheet().getName() : ''; } catch (error) { sheetName = ''; }
  bumpDatenstandSafe(datenstandKindsForSheet(sheetName));
}

function backendCache() {
  try {
    return typeof CacheService !== 'undefined' && CacheService ? CacheService.getScriptCache() : null;
  } catch (error) {
    return null;
  }
}

function backendCacheKey(kind, stamp, part) {
  return BACKEND_CACHE_PREFIX + kind + '_' + stamp + '_' + part;
}

/** Legt die JSON-Antwort komprimiert und in Stücken ab. Fehler sind unkritisch. */
function backendCachePut(kind, stamp, json) {
  const cache = backendCache();
  if (!cache || typeof Utilities === 'undefined') return false;
  try {
    const packed = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json, 'application/json')).getBytes());
    const entries = {};
    let count = 0;
    for (let start = 0; start < packed.length; start += BACKEND_CACHE_CHUNK_SIZE) {
      entries[backendCacheKey(kind, stamp, count)] = packed.slice(start, start + BACKEND_CACHE_CHUNK_SIZE);
      count++;
    }
    entries[backendCacheKey(kind, stamp, 'meta')] = JSON.stringify({ chunks: count });
    cache.putAll(entries, BACKEND_CACHE_TTL_SECONDS);
    return true;
  } catch (error) {
    return false;
  }
}

/** Liefert die zwischengespeicherte JSON-Antwort oder null. */
function backendCacheGet(kind, stamp) {
  const cache = backendCache();
  if (!cache || typeof Utilities === 'undefined') return null;
  try {
    const meta = JSON.parse(cache.get(backendCacheKey(kind, stamp, 'meta')) || 'null');
    if (!meta || !(meta.chunks > 0)) return null;
    const keys = [];
    for (let index = 0; index < meta.chunks; index++) keys.push(backendCacheKey(kind, stamp, index));
    const parts = cache.getAll(keys);
    if (keys.some(key => typeof parts[key] !== 'string')) return null;
    const packed = keys.map(key => parts[key]).join('');
    const blob = Utilities.newBlob(Utilities.base64Decode(packed), 'application/x-gzip');
    return Utilities.ungzip(blob).getDataAsString('UTF-8');
  } catch (error) {
    return null;
  }
}

/**
 * Gemeinsamer Lesepfad für gestempelte Views. `build` liest die Blätter und wird nur
 * aufgerufen, wenn weder „unverändert“ noch ein Zwischenspeichertreffer möglich ist.
 */
function readStampedView(kind, knownStamp, options, build) {
  const stamp = getDatenstand(kind);
  if (knownStamp && knownStamp === stamp) {
    return { unchanged: true, _datenstand: stamp };
  }
  const useCache = Boolean(options && options.backendCache);
  if (useCache) {
    const cached = backendCacheGet(kind, stamp);
    if (cached) return new RawJsonResponse(cached);
  }
  const result = build();
  result._datenstand = stamp;
  if (!useCache) return result;
  const json = JSON.stringify(result);
  backendCachePut(kind, stamp, json);
  return new RawJsonResponse(json);
}

/** Blätter des schlanken Startabrufs (`view: 'stammdaten'`). */
const STAMMDATEN_SHEETS = [
  'Objekte', 'Einheiten', 'Personen', 'Vertraege', 'Vertragsparteien', 'Mietanpassungen',
  'MieterhöhungsPrüfungen', 'Zaehler', 'Zaehlerstaende', 'Zahlungen', 'Parameter',
  'Fixkosten', 'Haustechnik'
];

function getPaymentSchemaStatus(ss) {
  const required = ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'];
  const sheet = ss && ss.getSheetByName ? ss.getSheetByName('Zahlungen') : null;
  if (!sheet) return { ready: false, missing: required.slice() };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(header => String(header).trim().toLowerCase());
  const missing = required.filter(field => !headers.includes(field));
  return { ready: missing.length === 0, missing };
}

const KORREKTUR_SHEET_NAME = 'Zaehlerstand_Korrekturen';
const KORREKTUR_HEADERS = ['korrigiert_am', 'stand_id', 'zaehler_id', 'alter_wert', 'neuer_wert', 'grund', 'quelle', 'art'];
const MIN_KORREKTUR_GRUND_LENGTH = 3;
// Ein Wert, der höchstens so viele Minuten nach dem letzten Wert desselben Zählers erfasst wird,
// gilt als mögliche Korrektur (Minutenwechsel beim Tippfehler). Muss zu KORREKTUR_FENSTER_MINUTEN
// in ui-service.js passen.
const KORREKTUR_FENSTER_MINUTEN = 15;

function parseWertForCompare(value) {
  if (typeof value === 'number') return value;
  const text = String(value === undefined || value === null ? '' : value).trim().replace(',', '.');
  return text === '' ? NaN : Number(text);
}

/** Gleicher Messwert? Zahlen werden numerisch verglichen, alles andere als Text. */
function zaehlerWerteGleich(a, b) {
  const x = parseWertForCompare(a);
  const y = parseWertForCompare(b);
  if (isNaN(x) || isNaN(y)) return String(a).trim() === String(b).trim();
  return Math.abs(x - y) < 1e-9;
}

/** Zeitpunkt einer Tabellenzeile oder NaN, wenn er sich nicht lesen lässt. */
function parseTimestampOrNaN(value) {
  return parseTimestampForStandId(value, new Date(NaN)).getTime();
}

function formatAlteZeit(value) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, "Europe/Berlin", "dd.MM.yyyy HH:mm");
  }
  return String(value === undefined || value === null ? "" : value);
}

/**
 * Plant das Schreiben neuer Zählerstände gegen den vorhandenen Bestand (ohne zu schreiben).
 * Identität ist die stand_id (Zähler + Minute). Rückgabe:
 * - append: neue Einträge
 * - duplicates: Wert schon vorhanden (z. B. Wiederholung aus der Offline-Queue)
 * - conflicts: anderer Wert zur selben stand_id (art GLEICHE_MINUTE) oder zum letzten Wert
 *   desselben Zählers innerhalb von KORREKTUR_FENSTER_MINUTEN (art NAHE_ABLESUNG);
 *   rowNumber = Zeile im Blatt
 * - invalid: dieselbe stand_id mit verschiedenen Werten innerhalb einer Anfrage
 * options.neueAblesung: Der Nutzer will ausdrücklich eine zusätzliche Ablesung; die
 * Nähe-Prüfung entfällt (die Prüfung auf gleiche stand_id bleibt).
 */
function planZaehlerstandWrite(headers, dataRows, items, options) {
  const opts = options || {};
  let standIdIndex = headers.indexOf('stand_id');
  if (standIdIndex === -1) standIdIndex = headers.indexOf('stand.id');
  const wertIndex = headers.indexOf('wert');
  const zaehlerIndex = headers.indexOf('zaehler_id');
  const zeitIndex = headers.indexOf('zeitstempel');

  const known = {};
  const readingsByZaehler = {};
  dataRows.forEach((row, i) => {
    const id = standIdIndex === -1 ? '' : String(row[standIdIndex] === undefined ? '' : row[standIdIndex]).trim();
    const wert = wertIndex === -1 ? '' : row[wertIndex];
    if (id && !Object.prototype.hasOwnProperty.call(known, id)) {
      known[id] = { rowNumber: i + 2, wert: wert };
    }
    if (zaehlerIndex !== -1 && zeitIndex !== -1) {
      const zaehlerId = String(row[zaehlerIndex] === undefined ? '' : row[zaehlerIndex]).trim();
      const time = parseTimestampOrNaN(row[zeitIndex]);
      if (zaehlerId && !isNaN(time)) {
        (readingsByZaehler[zaehlerId] = readingsByZaehler[zaehlerId] || []).push({
          rowNumber: i + 2, time: time, wert: wert, standId: id, zeit: row[zeitIndex]
        });
      }
    }
  });

  const plan = { append: [], duplicates: [], conflicts: [], invalid: [] };

  items.forEach(item => {
    const normalized = normalizeZaehlerstandItem(item);
    const id = String(normalized.stand_id).trim();
    const hit = Object.prototype.hasOwnProperty.call(known, id) ? known[id] : null;

    if (hit) {
      if (zaehlerWerteGleich(hit.wert, normalized.wert)) {
        plan.duplicates.push({ stand_id: id });
      } else if (hit.rowNumber === null) {
        plan.invalid.push({ stand_id: id });
      } else {
        plan.conflicts.push({
          art: 'GLEICHE_MINUTE',
          stand_id: id,
          zaehler_id: normalized.zaehler_id,
          alter_wert: hit.wert,
          neuer_wert: normalized.wert,
          rowNumber: hit.rowNumber,
          quelle: normalized.quelle
        });
      }
      return;
    }

    if (!opts.neueAblesung) {
      const newTime = parseTimestampOrNaN(normalized.zeitstempel);
      const candidates = isNaN(newTime) ? [] : (readingsByZaehler[String(normalized.zaehler_id).trim()] || [])
        .filter(r => newTime - r.time >= 0 && newTime - r.time <= KORREKTUR_FENSTER_MINUTEN * 60000);
      const near = candidates.sort((a, b) => b.time - a.time)[0];
      if (near) {
        if (zaehlerWerteGleich(near.wert, normalized.wert)) {
          plan.duplicates.push({ stand_id: id });
        } else {
          plan.conflicts.push({
            art: 'NAHE_ABLESUNG',
            stand_id: near.standId,
            zaehler_id: normalized.zaehler_id,
            alter_wert: near.wert,
            neuer_wert: normalized.wert,
            alte_zeit: formatAlteZeit(near.zeit),
            minuten_abstand: Math.round((newTime - near.time) / 60000),
            rowNumber: near.rowNumber,
            quelle: normalized.quelle
          });
        }
        return;
      }
    }

    known[id] = { rowNumber: null, wert: normalized.wert };
    plan.append.push(normalized);
  });

  return plan;
}

function ensureKorrekturSheet(ss) {
  let sheet = ss.getSheetByName(KORREKTUR_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(KORREKTUR_SHEET_NAME);
    sheet.appendRow(KORREKTUR_HEADERS);
  }
  return sheet;
}

/**
 * Schreibt Zählerstände idempotent. Bei abweichendem Wert zur selben stand_id wird nichts
 * geschrieben (CONFLICT), außer der Client übergibt ueberschreiben.grund. Überschreibungen
 * werden mit altem Wert, neuem Wert und Grund im Blatt Zaehlerstand_Korrekturen protokolliert.
 */
function writeZaehlerstaende(ss, items, ueberschreiben, options) {
  const sheet = ss.getSheetByName("Zaehlerstaende");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim().toLowerCase());
  const plan = planZaehlerstandWrite(headers, values.slice(1), items, options);

  if (plan.invalid.length > 0) {
    return {
      status: "error",
      code: "DOPPELTE_STAND_ID",
      message: "Dieselbe stand_id kommt mit verschiedenen Werten mehrfach in der Anfrage vor."
    };
  }

  const publicConflicts = plan.conflicts.map(c => {
    const publicConflict = {
      art: c.art,
      stand_id: c.stand_id,
      zaehler_id: c.zaehler_id,
      alter_wert: c.alter_wert,
      neuer_wert: c.neuer_wert
    };
    if (c.art === 'NAHE_ABLESUNG') {
      publicConflict.alte_zeit = c.alte_zeit;
      publicConflict.minuten_abstand = c.minuten_abstand;
    }
    return publicConflict;
  });

  const grund = ueberschreiben && typeof ueberschreiben.grund === "string"
    ? ueberschreiben.grund.trim()
    : "";

  if (plan.conflicts.length > 0 && !ueberschreiben) {
    return {
      status: "error",
      code: "CONFLICT",
      conflicts: publicConflicts,
      message: "Für diesen Zähler ist bereits ein anderer Zählerstand (gleiche Minute oder kurz zuvor) gespeichert. Es wurde nichts geändert."
    };
  }

  if (plan.conflicts.length > 0 && grund.length < MIN_KORREKTUR_GRUND_LENGTH) {
    return {
      status: "error",
      code: "GRUND_FEHLT",
      conflicts: publicConflicts,
      message: "Zum Überschreiben ist ein Grund erforderlich. Es wurde nichts geändert."
    };
  }

  const wertColumn = headers.indexOf('wert') + 1;
  const now = new Date();

  if (plan.conflicts.length > 0) {
    // Zuerst protokollieren, dann ändern: Schlägt das Protokollieren fehl, bleibt der Zählerstand
    // unverändert (kein Wert ohne Protokoll). Schlägt das Ändern danach fehl, steht im Protokoll
    // eine Korrektur, die nicht angewendet wurde; der Wiederholungsversuch protokolliert erneut.
    const logSheet = ensureKorrekturSheet(ss);
    plan.conflicts.forEach(conflict => {
      logSheet.appendRow([
        now,
        conflict.stand_id,
        conflict.zaehler_id,
        conflict.alter_wert,
        conflict.neuer_wert,
        grund,
        conflict.quelle || "",
        conflict.art
      ]);
      applySheetDateFormats(logSheet, KORREKTUR_SHEET_NAME, KORREKTUR_HEADERS, logSheet.getLastRow(), 1);
    });
    SpreadsheetApp.flush();
    plan.conflicts.forEach(conflict => {
      sheet.getRange(conflict.rowNumber, wertColumn).setValue(conflict.neuer_wert);
    });
  }

  plan.append.forEach(item => {
    sheet.appendRow(sheetDates.rowToCells('Zaehlerstaende', headers, headers.map(h => getItemValueForHeader(item, h))));
    applySheetDateFormats(sheet, 'Zaehlerstaende', headers, sheet.getLastRow(), 1);
  });

  if (plan.append.length > 0 || plan.conflicts.length > 0) {
    // WICHTIG: Cache-Update nach jeder Datenänderung
    updateAktiveMieterView();
  }

  return {
    status: "success",
    message: "Daten verarbeitet und View aktualisiert",
    angelegt: plan.append.length,
    bereits_vorhanden: plan.duplicates.length,
    ueberschrieben: plan.conflicts.length
  };
}

function doPost(e) {
  if (!e || !e.postData) {
    return sendJSON({
      status: "error",
      message: "Keine Daten"
    });
  }

  let payload;
  try {
    payload = JSON.parse(e.postData.contents);
  } catch (err) {
    return sendJSON({
      status: "error",
      message: err && err.message ? err.message : String(err)
    });
  }

  // Zugriffsprüfung vor dem Lock, damit unberechtigte Aufrufe nichts blockieren.
  const principal = payload ? getAccessPrincipal(payload.key) : null;
  if (!payload || !principal) {
    return sendUnauthorized();
  }

  if (!canWriteType(principal, payload.typ)) {
    return sendJSON({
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
      return sendJSON(isMaintenanceActive() ? maintenanceResponse() : {
        status: "error",
        code: "LOCK_TIMEOUT",
        transient: true,
        message: "Das Backend ist gerade ausgelastet. Bitte später erneut versuchen."
      });
    }
    try {
      // Während running/failed ist der Stand gemischt: nicht ausliefern, nicht zwischenspeichern.
      if (isMaintenanceActive()) return sendJSON(maintenanceResponse());
      const result = readView(SpreadsheetApp.getActiveSpreadsheet(), payload.view, principal, {
        knownStamp: payload.known_stamp
      });
      if (result instanceof RawJsonResponse) {
        return ContentService.createTextOutput(result.json).setMimeType(ContentService.MimeType.JSON);
      }
      return sendJSON(result);
    } catch (err) {
      return sendJSON({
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
    if (isMaintenanceActive()) return sendJSON(maintenanceResponse());
    return sendJSON({
      status: "error",
      code: "LOCK_TIMEOUT",
      transient: true,
      message: "Das Backend ist gerade ausgelastet. Bitte später erneut versuchen."
    });
  }

  // Alle Schreibwege laufen hier durch; Lesen prüft oben ebenso unter dem Lock.
  if (isMaintenanceActive()) {
    lock.releaseLock();
    return sendJSON(maintenanceResponse());
  }

  let datenstandKinds = payload.typ === 'VERBRAUCH_VIEWS_AKTUALISIEREN' ? ['VERBRAUCH'] : ['DATEN'];
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (payload.typ === 'VERTRAG_AKTUALISIEREN' || payload.typ === 'INDEX_ANWENDEN') {
      return sendJSON(handleContractWrite(ss, payload));
    }

    if (payload.typ === 'MIETERWECHSEL_ANLEGEN') {
      return sendJSON(handleTenantChange(ss, payload));
    }

    if (payload.typ === 'NEUVERMIETUNG_ANLEGEN') {
      return sendJSON(handleNewLease(ss, payload));
    }

    if (payload.typ === 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN') {
      return sendJSON(handleRentIncreaseReviewWrite(ss, payload, principal));
    }

    if (BACKEND_ACTION_TYPES.indexOf(payload.typ) !== -1) {
      if (payload.typ === 'VERBRAUCH_VIEWS_AKTUALISIEREN') {
        const result = updateVerbrauchViews();
        // updateVerbrauchViews() erneuert den Verbrauchsstempel nach dem Schreiben selbst
        // (auch bei Aufruf aus dem Editor). Nur wenn es vorher scheitert, greift finally.
        datenstandKinds = [];
        return sendJSON(result);
      }
    }

    if (ZAEHLER_WRITE_TYPES.indexOf(payload.typ) === -1) {
      datenstandKinds = []; // nichts geschrieben
      return sendJSON({
        status: "error",
        message: "Unbekannter Typ."
      });
    }

    if (payload.typ === 'ZAEHLERSTAND_NEU') {
      return sendJSON(writeZaehlerstaende(
        ss,
        Array.isArray(payload.data) ? payload.data : [payload.data],
        payload.ueberschreiben,
        { neueAblesung: payload.neueAblesung === true }
      ));
    }

    return sendJSON(writePayments(ss, payload.data));
  } catch (err) {
    const response = {
      status: "error",
      message: err && err.message ? err.message : String(err)
    };
    if (err && err.code) response.code = err.code;
    if (err && err.details) response.details = err.details;
    return sendJSON(response);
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

/**
 * Append-only Zahlungsweg mit idempotenter zahlung_id.
 *
 * Ein wiederholter Versand derselben Buchung ist erfolgreich, erzeugt aber keine
 * zweite Zeile. Wird dieselbe ID mit abweichenden Buchungsdaten wiederverwendet,
 * wird der Vorgang abgewiesen, damit keine Zahlung still überschrieben wird.
 */
function writePayments(ss, payloadData) {
  const sheet = ss.getSheetByName('Zahlungen');
  if (!sheet) {
    return paymentError('PAYMENT_SHEET_MISSING', 'Das Blatt Zahlungen fehlt.');
  }

  const items = Array.isArray(payloadData) ? payloadData : [payloadData];
  if (items.length === 0 || items.some(item => !item || isBlankValue(item.zahlung_id))) {
    return paymentError('PAYMENT_ID_MISSING', 'Jede Zahlung benötigt eine eindeutige zahlung_id.');
  }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(h => String(h).trim().toLowerCase());
  const idColumn = headers.indexOf('zahlung_id');
  if (idColumn < 0) {
    return paymentError('PAYMENT_SCHEMA_MISSING', 'Im Blatt Zahlungen fehlt die Spalte zahlung_id.');
  }

  const optionalPaymentFields = ['mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'];
  const requestedFields = optionalPaymentFields.filter(field => items.some(item => Object.prototype.hasOwnProperty.call(item || {}, field)));
  const missingFields = requestedFields.filter(field => headers.indexOf(field) < 0);
  if (missingFields.length > 0) {
    return paymentError('PAYMENT_SCHEMA_MISSING', `Im Blatt Zahlungen fehlen die Spalten: ${missingFields.join(', ')}.`);
  }

  const values = sheet.getDataRange().getValues();
  const existingById = {};
  const recordsById = {};
  const stornoByOriginal = {};
  const recordFromRow = row => headers.reduce((record, header, index) => {
    record[header] = row[index];
    return record;
  }, {});
  values.slice(1).forEach(row => {
    const id = row[idColumn];
    if (isBlankValue(id)) return;
    const key = String(id).trim();
    existingById[key] = row;
    const record = recordFromRow(row);
    recordsById[key] = record;
    if (normalizePaymentArt(record.art) === 'Storno' && !isBlankValue(record.storno_von)) {
      stornoByOriginal[String(record.storno_von).trim()] = key;
    }
  });

  const normalized = [];
  const berlinDate = value => typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
    ? Utilities.formatDate(value, 'Europe/Berlin', 'yyyy-MM-dd')
    : paymentRules.normalizeDate(value);
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const result = Object.assign({}, item);
    result.zahlung_id = String(item.zahlung_id).trim();
    result.art = normalizePaymentArt(item.art);
    if (!result.art) {
      return paymentError('PAYMENT_ART_INVALID', `Unbekannte Zahlungsart in Zeile ${index + 1}.`);
    }
    const amount = paymentRules.normalizeAmount(item.betrag);
    const normalizedArt = result.art.toLowerCase();
    if (amount === null || !Number.isFinite(amount) || amount === 0 || (amount < 0 && ['storno', 'erstattung'].indexOf(normalizedArt) < 0) || (normalizedArt === 'erstattung' && amount > 0)) {
      return paymentError('PAYMENT_AMOUNT_INVALID', 'Zahlungsbetrag muss ungleich 0 sein; Erstattungen müssen negativ sein, andere Zahlungsarten dürfen nicht negativ sein.');
    }
    result.betrag = Math.round(amount * 100) / 100;
    if (Object.prototype.hasOwnProperty.call(item, 'mietmonat')) {
      const month = paymentRules.normalizeAssignedMonth(result, berlinDate);
      if (month === null) return paymentError('PAYMENT_MONTH_INVALID', 'Der fachliche Mietmonat muss leer oder im Format YYYY-MM angegeben werden.');
      result.mietmonat = month;
    }
    ['storno_von', 'gegen_art', 'zahlungsgruppe_id'].forEach(field => {
      if (Object.prototype.hasOwnProperty.call(item, field)) {
        result[field] = isBlankValue(item[field]) ? '' : String(item[field]).trim();
      }
    });
    normalized.push(result);
  }

  const getComparable = (item, header) => paymentRules.comparable(item, header, berlinDate);
  const rowComparable = (row, header) => paymentRules.comparable(
    headers.reduce((item, name, index) => { item[name] = row[index]; return item; }, {}),
    header,
    berlinDate
  );

  normalized.forEach(item => {
    recordsById[item.zahlung_id] = item;
  });

  const append = [];
  let alreadyPresent = 0;
  for (let index = 0; index < normalized.length; index++) {
    const item = normalized[index];
    if (item.art === 'Storno') {
      const originalId = String(item.storno_von || '').trim();
      const original = recordsById[originalId];
      if (!originalId || !original) {
        return paymentError('STORNO_ORIGINAL_NOT_FOUND', 'Ein Storno muss auf eine vorhandene Originalzahlung verweisen.', { storno_von: originalId });
      }
      if (normalizePaymentArt(original.art) === 'Storno') {
        return paymentError('STORNO_ORIGINAL_INVALID', 'Ein Storno kann nicht erneut storniert werden.');
      }
      if (String(original.vertrag_id || '').trim() !== String(item.vertrag_id || '').trim()) {
        return paymentError('STORNO_CONTRACT_MISMATCH', 'Originalzahlung und Storno müssen zum selben Vertrag gehören.');
      }
      if (Math.abs(Number(original.betrag || 0) + Number(item.betrag || 0)) > 0.009) {
        return paymentError('STORNO_AMOUNT_MISMATCH', 'Das Storno muss den Originalbetrag mit umgekehrtem Vorzeichen ausgleichen.');
      }
      if (stornoByOriginal[originalId] && stornoByOriginal[originalId] !== item.zahlung_id) {
        return paymentError('PAYMENT_ALREADY_STORNOED', 'Diese Zahlung wurde bereits storniert.', { storno_von: originalId });
      }
      // Storno-Metadaten stammen fachlich immer aus dem Original. Dadurch kann
      // ein fehlerhafter Client das Storno nicht einem anderen Mietmonat oder
      // einer anderen Zahlungsgruppe zuordnen.
      const stornoMetadata = paymentRules.stornoMetadata(original, berlinDate);
      if (headers.indexOf('mietmonat') >= 0) item.mietmonat = stornoMetadata.mietmonat;
      if (headers.indexOf('gegen_art') >= 0) item.gegen_art = stornoMetadata.gegen_art;
      if (headers.indexOf('zahlungsgruppe_id') >= 0) item.zahlungsgruppe_id = stornoMetadata.zahlungsgruppe_id;
      stornoByOriginal[originalId] = item.zahlung_id;
    }

    const existing = existingById[item.zahlung_id];
    if (existing) {
      const equivalent = ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id']
        .every(header => getComparable(item, header) === rowComparable(existing, header));
      if (!equivalent) {
        return paymentError('PAYMENT_ID_CONFLICT', `Die zahlung_id ${item.zahlung_id} ist bereits mit anderen Daten gespeichert.`, { zahlung_id: item.zahlung_id });
      }
      alreadyPresent++;
      continue;
    }

    append.push(item);
    existingById[item.zahlung_id] = headers.map(header => getItemValueForHeader(item, header));
  }

  append.forEach(item => appendPaymentRow(sheet, headers, item));
  if (append.length > 0) updateAktiveMieterView();

  return {
    status: 'success',
    message: append.length > 0 ? 'Zahlung gespeichert.' : 'Zahlung war bereits gespeichert.',
    angelegt: append.length,
    bereits_vorhanden: alreadyPresent
  };
}

function appendPaymentRow(sheet, headers, item) {
  sheet.appendRow(sheetDates.rowToCells('Zahlungen', headers, headers.map(header => getItemValueForHeader(item, header))));
  if (typeof sheet.getLastRow === 'function') applySheetDateFormats(sheet, 'Zahlungen', headers, sheet.getLastRow(), 1);
  const monthColumn = headers.indexOf('mietmonat');
  if (monthColumn < 0 || typeof sheet.getLastRow !== 'function' || typeof sheet.getRange !== 'function') return;

  const monthCell = sheet.getRange(sheet.getLastRow(), monthColumn + 1);
  if (monthCell && typeof monthCell.setNumberFormat === 'function') monthCell.setNumberFormat('@');
  if (monthCell && typeof monthCell.setValue === 'function') monthCell.setValue(String(item.mietmonat || ''));
}

function paymentError(code, message, extra) {
  return Object.assign({ status: 'error', code, message }, extra || {});
}

function normalizePaymentArt(value) {
  return paymentRules.normalizeArt(value);
}

function normalizePaymentMonth(value) {
  const formatter = typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
    ? date => Utilities.formatDate(date, 'Europe/Berlin', 'yyyy-MM')
    : undefined;
  return paymentRules.normalizeMonth(value, formatter);
}

function normalizePaymentDate(value) {
  const formatter = typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
    ? date => Utilities.formatDate(date, 'Europe/Berlin', 'yyyy-MM-dd')
    : undefined;
  return paymentRules.normalizeDate(value, formatter);
}

function isBlankValue(value) {
  return value === null || value === undefined || String(value).trim() === "";
}

function pad2(value) {
  return String(value).padStart(2, "0");
}

function parseJavaScriptDateStringForStandId(text) {
  const jsDateMatch = text.match(/^[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s+GMT[+-]\d{4}/);

  if (!jsDateMatch) {
    return null;
  }

  const monthNumbers = {
    Jan: 0,
    Feb: 1,
    Mar: 2,
    Apr: 3,
    May: 4,
    Jun: 5,
    Jul: 6,
    Aug: 7,
    Sep: 8,
    Oct: 9,
    Nov: 10,
    Dec: 11
  };

  const month = monthNumbers[jsDateMatch[1]];

  if (month === undefined) {
    return null;
  }

  return new Date(
    Number(jsDateMatch[3]),
    month,
    Number(jsDateMatch[2]),
    Number(jsDateMatch[4]),
    Number(jsDateMatch[5]),
    Number(jsDateMatch[6] || 0)
  );
}

function parseTimestampForStandId(value, fallbackDate) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value;
  }

  if (!isBlankValue(value)) {
    const text = String(value).trim();
    const germanMatch = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/);

    if (germanMatch) {
      const day = Number(germanMatch[1]);
      const month = Number(germanMatch[2]);
      const year = Number(germanMatch[3]);
      const hour = Number(germanMatch[4] || 0);
      const minute = Number(germanMatch[5] || 0);

      return new Date(year, month - 1, day, hour, minute);
    }

    const jsDate = parseJavaScriptDateStringForStandId(text);

    if (jsDate) {
      return jsDate;
    }

    const parsed = new Date(text);

    if (!isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return fallbackDate || new Date();
}

function formatStandIdTimestamp(value, fallbackDate) {
  const date = parseTimestampForStandId(value, fallbackDate);

  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate())
  ].join("-") + " " + [
    pad2(date.getHours()),
    pad2(date.getMinutes())
  ].join(":");
}

function buildStandId(item, fallbackDate) {
  const zaehlerId = isBlankValue(item.zaehler_id)
    ? "UNKNOWN_ZAEHLER"
    : String(item.zaehler_id).trim();

  return "ST_" + zaehlerId + "_" + formatStandIdTimestamp(item.zeitstempel, fallbackDate);
}

function getItemValueForHeader(item, header) {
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

function normalizeZaehlerstandItem(item, fallbackDate) {
  const normalized = Object.assign({}, item);

  const existingStandId = !isBlankValue(normalized.stand_id)
    ? normalized.stand_id
    : normalized["stand.id"];

  if (isBlankValue(existingStandId)) {
    const standId = buildStandId(normalized, fallbackDate);
    normalized.stand_id = standId;
    normalized["stand.id"] = standId;
  } else {
    normalized.stand_id = existingStandId;
    normalized["stand.id"] = existingStandId;
  }

  return normalized;
}

function getProdTestSeedData() {
  return {
    objekte: [
      {
        objekt_id: "TEST",
        bezeichnung: "Test fuer Produktivsystem",
        strasse: "Am Geldspeicher 1",
        plz: "00000",
        ort: "Entenhausen",
        adresszusatz: "Onkel Dagobert Platz",
        besitzer_id: ""
      }
    ],
    einheiten: [
      {
        einheit_id: "TEST_WE_01",
        objekt_id: "TEST",
        typ: "Wohnung",
        nummer: "WE 01 TEST",
        qm: 55,
        personen_standard: 2
      },
      {
        einheit_id: "TEST_WE_02",
        objekt_id: "TEST",
        typ: "Wohnung",
        nummer: "WE 02 TEST Leerstand",
        qm: 45,
        personen_standard: 1
      },
      {
        einheit_id: "TEST_Allgemein",
        objekt_id: "TEST",
        typ: "Allgemein",
        nummer: "Allgemein TEST",
        qm: 0,
        personen_standard: 0
      }
    ],
    zaehler: [
      {
        zaehler_id: "Z_STROM_KWH_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Wohnung 1 (OVAG)",
        einheit: "KWh",
        einbauort: "Elektroraum",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Wohnung 1 TEST",
        einheit: "m3",
        einbauort: "Heizung",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 4,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser Wohnung 1 TEST",
        einheit: "m3",
        einbauort: "Heizung",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 2,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_STROM_KWH_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Wohnung 2 TEST Leerstand",
        einheit: "KWh",
        einbauort: "Testbereich",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Wohnung 2 TEST Leerstand",
        einheit: "m3",
        einbauort: "Testbereich",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 4,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser Wohnung 2 TEST Leerstand",
        einheit: "m3",
        einbauort: "Testbereich",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 2,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_STROM_KWH_ALLGEMEIN",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Allgemein TEST",
        einheit: "KWh",
        einbauort: "Testbereich Allgemein",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_HAUPTZAEHLER",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Hauptzähler TEST",
        einheit: "m3",
        einbauort: "Testbereich Allgemein",
        stellen: 6,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_ZULAUF",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser (WW Zulauf) TEST",
        einheit: "m3",
        einbauort: "Testbereich Allgemein",
        stellen: 6,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_OEL_STAND_IN_CM",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "oel_stand_cm",
        bezeichnung: "Heizung Ölstand (cm) TEST",
        einheit: "cm",
        einbauort: "Testbereich Allgemein",
        stellen: "",
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: "",
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Oelstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_OEL_GETANKT_LITER",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "oel_stand_l",
        bezeichnung: "Heizung Oel getankt (Liter) TEST",
        einheit: "l",
        einbauort: "Testbereich Allgemein",
        stellen: "",
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: "",
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Oellieferung",
        erfassbar: true,
        berechnet: false
      }
    ]
  };
}

function getLokEinheitEntranceMapping() {
  return {
    LOK_WE_01: "A",
    LOK_WE_02: "A",
    LOK_WE_03: "A",
    LOK_WE_04: "A",
    LOK_WE_05: "A",
    LOK_WE_06: "B",
    LOK_WE_07: "B",
    LOK_WE_08: "B",
    LOK_WE_09: "B",
    LOK_WE_10_A: "B",
    LOK_WE_10_B: "B",
    LOK_WE_10_S: "B",
    LOK_WE_11: "C",
    LOK_WE_12: "C",
    LOK_WE_13: "C",
    LOK_WE_14: "C",
    LOK_WE_15: "C",
    LOK_GE_01: "A",
    LOK_Allgemein: "Allgemein"
  };
}

function getLokEinheitDisplayName(einheitId) {
  const explicitNames = {
    LOK_WE_10_A: "Wohnung 10 A",
    LOK_WE_10_B: "Wohnung 10 B",
    LOK_WE_10_S: "Wohnung 10 S",
    LOK_GE_01: "Gewerbe 1",
    LOK_Allgemein: "Allgemein"
  };

  if (explicitNames[einheitId]) {
    return explicitNames[einheitId];
  }

  const wohnungMatch = String(einheitId).match(/^LOK_WE_(\d{2})$/);

  if (wohnungMatch) {
    return "Wohnung " + Number(wohnungMatch[1]);
  }

  return String(einheitId).replace("LOK_", "").replace(/_/g, " ");
}

function getLokEinheitTyp(einheitId) {
  if (einheitId === "LOK_Allgemein") {
    return "Allgemein";
  }

  if (String(einheitId).indexOf("LOK_GE_") === 0) {
    return "Gewerbe";
  }

  return "Wohnung";
}

function getLokEinheitSeedData() {
  const entranceMapping = getLokEinheitEntranceMapping();

  return Object.keys(entranceMapping).map(einheitId => ({
    einheit_id: einheitId,
    objekt_id: "LOK",
    typ: getLokEinheitTyp(einheitId),
    nummer: getLokEinheitDisplayName(einheitId),
    qm: "",
    personen_standard: "",
    eingang: entranceMapping[einheitId]
  }));
}

function buildLokZaehlerId(einheitId, medium, messpunkt) {
  return [
    "Z",
    einheitId,
    medium,
    messpunkt || ""
  ].filter(part => !isBlankValue(part)).join("_");
}

function createLokWohnungMeters(einheitId, entrance) {
  const label = getLokEinheitDisplayName(einheitId);
  const location = entrance === "Allgemein"
    ? "Allgemein"
    : "Eingang " + entrance;

  return [
    {
      zaehler_id: buildLokZaehlerId(einheitId, "strom_ht_kwh"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "strom_ht_kwh",
      bezeichnung: "Strom " + label,
      einheit: "kWh",
      einbauort: location,
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    },
    {
      zaehler_id: buildLokZaehlerId(einheitId, "kaltwasser_m3"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "kaltwasser_m3",
      bezeichnung: "Kaltwasser " + label,
      einheit: "m3",
      einbauort: location,
      stellen: 4,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 4,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    },
    {
      zaehler_id: buildLokZaehlerId(einheitId, "warmwasser_m3"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "warmwasser_m3",
      bezeichnung: "Warmwasser " + label,
      einheit: "m3",
      einbauort: location,
      stellen: 4,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 2,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    }
  ];
}

function getLokSeedData() {
  const entranceMapping = getLokEinheitEntranceMapping();
  const einheiten = getLokEinheitSeedData();
  const wohnungAndGewerbeUnitIds = einheiten
    .filter(einheit => einheit.einheit_id !== "LOK_Allgemein")
    .map(einheit => einheit.einheit_id);
  const zaehler = [];

  wohnungAndGewerbeUnitIds.forEach(einheitId => {
    createLokWohnungMeters(einheitId, entranceMapping[einheitId]).forEach(row => zaehler.push(row));
  });

  [
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "strom_ht_kwh"),
      medium: "strom_ht_kwh",
      bezeichnung: "Strom Allgemein",
      einheit: "kWh",
      einbauort: "Allgemein",
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      hinweis: "Allgemeinstrom Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "strom_nt_kwh"),
      medium: "strom_nt_kwh",
      bezeichnung: "Strom NT Allgemein",
      einheit: "kWh",
      einbauort: "Allgemein",
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      hinweis: "Niedertarif Allgemein Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "kaltwasser_m3", "hauptzaehler"),
      medium: "kaltwasser_m3",
      bezeichnung: "Kaltwasser Hauptzähler",
      einheit: "m3",
      einbauort: "Allgemein",
      stellen: 6,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 100,
      hinweis: "Hauptzähler Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "warmwasser_m3", "zulauf"),
      medium: "warmwasser_m3",
      bezeichnung: "Warmwasser Zulauf",
      einheit: "m3",
      einbauort: "Allgemein",
      stellen: 6,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 100,
      hinweis: "Warmwasser-Zulauf Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "oel_stand_cm"),
      medium: "oel_stand_cm",
      bezeichnung: "Heizung Ölstand (cm)",
      einheit: "cm",
      einbauort: "Heizung",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      hinweis: "Rückläufiger Füllstand"
    },
    {
      zaehler_id: buildLokZaehlerId("LOK_Allgemein", "oel_stand_l"),
      medium: "oel_stand_l",
      bezeichnung: "Heizung Öl getankt (Liter)",
      einheit: "l",
      einbauort: "Heizung",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      hinweis: "Erfassung von Öllieferungen"
    }
  ].forEach(row => {
    zaehler.push(Object.assign({
      objekt_id: "LOK",
      einheit_id: "LOK_Allgemein",
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      erfassbar: true,
      berechnet: false
    }, row));
  });

  return {
    objekte: [
      {
        objekt_id: "LOK",
        eingange: "A,B,C"
      }
    ],
    einheiten: einheiten,
    zaehler: zaehler
  };
}

function ensureSheetHeaders(sheet, headerNames) {
  const lastColumn = sheet.getLastColumn();
  const existingHeaders = lastColumn > 0
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(header => String(header).trim())
    : [];
  const normalizedExistingHeaders = existingHeaders.map(header => header.toLowerCase());
  const missingHeaders = headerNames.filter(headerName =>
    normalizedExistingHeaders.indexOf(String(headerName).toLowerCase()) === -1
  );

  if (missingHeaders.length === 0) {
    return [];
  }

  sheet.getRange(1, existingHeaders.length + 1, 1, missingHeaders.length).setValues([missingHeaders]);

  return missingHeaders;
}

function updateExistingRowBlankFieldsByKey(sheet, keyName, item, fieldNames) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 1) {
    throw new Error("Sheet ohne Header: " + sheet.getName());
  }

  const headers = rows[0].map(header => String(header).trim());
  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const keyIndex = normalizedHeaders.indexOf(String(keyName).toLowerCase());

  if (keyIndex === -1) {
    throw new Error("Key-Spalte nicht gefunden: " + keyName + " in " + sheet.getName());
  }

  const rowIndex = rows.findIndex((row, index) =>
    index > 0 && String(row[keyIndex]).trim() === String(item[keyName]).trim()
  );

  if (rowIndex === -1) {
    return false;
  }

  let changed = false;

  fieldNames.forEach(fieldName => {
    const columnIndex = normalizedHeaders.indexOf(String(fieldName).toLowerCase());

    if (columnIndex === -1) {
      return;
    }

    const currentValue = rows[rowIndex][columnIndex];

    if (isBlankValue(currentValue) && !isBlankValue(item[fieldName])) {
      sheet.getRange(rowIndex + 1, columnIndex + 1).setValue(item[fieldName]);
      changed = true;
    }
  });

  return changed;
}

function appendIfMissingByKeys(sheet, keyNames, item) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 1) {
    throw new Error("Sheet ohne Header: " + sheet.getName());
  }

  const headers = rows[0].map(h => String(h).trim());
  const normalizedHeaders = headers.map(h => h.toLowerCase());
  const normalizedKeyNames = keyNames.map(keyName => String(keyName).toLowerCase());
  const keyIndexes = normalizedKeyNames.map(keyName => normalizedHeaders.indexOf(keyName));

  const missingKeyName = normalizedKeyNames.find((keyName, index) => keyIndexes[index] === -1);

  if (missingKeyName) {
    throw new Error("Key-Spalte nicht gefunden: " + missingKeyName + " in " + sheet.getName());
  }

  const exists = rows.slice(1).some(row =>
    keyIndexes.every((keyIndex, index) => {
      const keyName = keyNames[index];
      return String(row[keyIndex]).trim() === String(item[keyName]).trim();
    })
  );

  if (exists) {
    return false;
  }

  sheet.appendRow(
    normalizedHeaders.map(h => getItemValueForHeader(item, h))
  );

  return true;
}

function appendIfMissingByKey(sheet, keyName, item) {
  return appendIfMissingByKeys(sheet, [keyName], item);
}

function getLokReplacementZaehlerId(einheitId, oldZaehlerId) {
  const oldId = String(oldZaehlerId || "").trim();

  if (oldId === "STROM") {
    return buildLokZaehlerId(einheitId, "strom_ht_kwh");
  }

  if (oldId === "KW") {
    return buildLokZaehlerId(einheitId, "kaltwasser_m3");
  }

  if (oldId === "WW") {
    return buildLokZaehlerId(einheitId, "warmwasser_m3");
  }

  const allgemeinReplacement = {
    STROM_ALLGEMEIN: buildLokZaehlerId("LOK_Allgemein", "strom_ht_kwh"),
    STROM_NT: buildLokZaehlerId("LOK_Allgemein", "strom_nt_kwh"),
    KW_HAUPTZAEHLER: buildLokZaehlerId("LOK_Allgemein", "kaltwasser_m3", "hauptzaehler"),
    WW_ZULAUF: buildLokZaehlerId("LOK_Allgemein", "warmwasser_m3", "zulauf"),
    OEL_STAND_CM: buildLokZaehlerId("LOK_Allgemein", "oel_stand_cm"),
    OEL_GETANKT_L: buildLokZaehlerId("LOK_Allgemein", "oel_stand_l")
  };

  return allgemeinReplacement[oldId] || "";
}

function setRowFieldValue(sheet, rowNumber, rowValues, normalizedHeaders, fieldName, value) {
  const columnIndex = normalizedHeaders.indexOf(String(fieldName).toLowerCase());

  if (columnIndex === -1) {
    return false;
  }

  if (String(rowValues[columnIndex]) === String(value)) {
    return false;
  }

  sheet.getRange(rowNumber, columnIndex + 1).setValue(value);
  return true;
}

function deactivateObsoleteLokShortCodeMeters(sheet) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 2) {
    return 0;
  }

  const headers = rows[0].map(header => String(header).trim());
  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const objektIndex = normalizedHeaders.indexOf("objekt_id");
  const einheitIndex = normalizedHeaders.indexOf("einheit_id");
  const zaehlerIndex = normalizedHeaders.indexOf("zaehler_id");

  if (objektIndex === -1 || einheitIndex === -1 || zaehlerIndex === -1) {
    throw new Error("Pflichtspalten fehlen in Zaehler: objekt_id, einheit_id oder zaehler_id");
  }

  let changedRows = 0;

  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const objektId = String(row[objektIndex]).trim();
    const einheitId = String(row[einheitIndex]).trim();
    const zaehlerId = String(row[zaehlerIndex]).trim();
    const replacementId = objektId === "LOK"
      ? getLokReplacementZaehlerId(einheitId, zaehlerId)
      : "";

    if (!replacementId || replacementId === zaehlerId) {
      return;
    }

    const changed = [
      setRowFieldValue(sheet, rowNumber, row, normalizedHeaders, "aktiv", false),
      setRowFieldValue(sheet, rowNumber, row, normalizedHeaders, "erfassbar", false),
      setRowFieldValue(sheet, rowNumber, row, normalizedHeaders, "ersetzt_durch_zaehler_id", replacementId),
      setRowFieldValue(sheet, rowNumber, row, normalizedHeaders, "hinweis", "Veraltete LOK-Kurz-ID; ersetzt durch einheitgebundene zaehler_id.")
    ].some(Boolean);

    if (changed) {
      changedRows++;
    }
  });

  return changedRows;
}

function ensureProdTestData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const seed = getProdTestSeedData();

  const sObjekte = ss.getSheetByName("Objekte");
  const sEinheiten = ss.getSheetByName("Einheiten");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sObjekte || !sEinheiten || !sZaehler) {
    throw new Error("Mindestens ein Stammdaten-Sheet fehlt: Objekte, Einheiten oder Zaehler");
  }

  let created = 0;

  seed.objekte.forEach(row => {
    if (appendIfMissingByKey(sObjekte, "objekt_id", row)) created++;
  });

  seed.einheiten.forEach(row => {
    if (appendIfMissingByKey(sEinheiten, "einheit_id", row)) created++;
  });

  seed.zaehler.forEach(row => {
    if (appendIfMissingByKeys(sZaehler, ["objekt_id", "einheit_id", "zaehler_id"], row)) created++;
  });

  updateAktiveMieterView();

  return {
    status: "success",
    created: created,
    message: "Prod-Testdaten geprueft/angelegt"
  };
}

function ensureLokStructureData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const seed = getLokSeedData();

  const sObjekte = ss.getSheetByName("Objekte");
  const sEinheiten = ss.getSheetByName("Einheiten");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sObjekte || !sEinheiten || !sZaehler) {
    throw new Error("Mindestens ein Stammdaten-Sheet fehlt: Objekte, Einheiten oder Zaehler");
  }

  const addedObjectHeaders = ensureSheetHeaders(sObjekte, ["eingange"]);
  const addedUnitHeaders = ensureSheetHeaders(sEinheiten, ["eingang"]);
  let updatedObjects = 0;
  let createdUnits = 0;
  let updatedUnits = 0;
  let createdMeters = 0;

  seed.objekte.forEach(row => {
    if (updateExistingRowBlankFieldsByKey(sObjekte, "objekt_id", row, ["eingange"])) {
      updatedObjects++;
    }
  });

  seed.einheiten.forEach(row => {
    if (appendIfMissingByKey(sEinheiten, "einheit_id", row)) {
      createdUnits++;
    } else if (updateExistingRowBlankFieldsByKey(sEinheiten, "einheit_id", row, ["eingang"])) {
      updatedUnits++;
    }
  });

  seed.zaehler.forEach(row => {
    if (appendIfMissingByKeys(sZaehler, ["objekt_id", "einheit_id", "zaehler_id"], row)) {
      createdMeters++;
    }
  });

  const deactivatedObsoleteMeters = deactivateObsoleteLokShortCodeMeters(sZaehler);

  updateAktiveMieterView();

  Logger.log("LOK-Struktur aktualisiert: " + JSON.stringify({
    addedObjectHeaders: addedObjectHeaders,
    addedUnitHeaders: addedUnitHeaders,
    updatedObjects: updatedObjects,
    createdUnits: createdUnits,
    updatedUnits: updatedUnits,
    createdMeters: createdMeters,
    deactivatedObsoleteMeters: deactivatedObsoleteMeters
  }));

  return {
    status: "success",
    addedObjectHeaders: addedObjectHeaders,
    addedUnitHeaders: addedUnitHeaders,
    updatedObjects: updatedObjects,
    createdUnits: createdUnits,
    updatedUnits: updatedUnits,
    createdMeters: createdMeters,
    deactivatedObsoleteMeters: deactivatedObsoleteMeters,
    expectedMeters: seed.zaehler.length,
    message: "LOK-Struktur geprueft/angelegt"
  };
}

function getMieterNameForVertrag(vertrag, parteienMap, personenMap) {
  const parteienMieter = parteienMap[String(vertrag.vertrag_id)];

  if (parteienMieter && parteienMieter.length > 0) {
    return parteienMieter.join(" / ");
  }

  if (!isBlankValue(vertrag.hauptperson_id)) {
    return personenMap[String(vertrag.hauptperson_id).trim()] || "Unbekannt";
  }

  return "Leerstand";
}

const VERBRAUCH_MONAT_HEADERS = [
  "jahr",
  "monat",
  "objekt_id",
  "einheit_id",
  "einheit_name",
  "mieter_name",
  "einheit_typ",
  "verbrauchsgruppe",
  "untergruppe",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "einbauort",
  "start_datum",
  "start_wert",
  "end_datum",
  "end_wert",
  "differenz_gesamt",
  "tage_gesamt",
  "tage_im_monat",
  "anteil_im_monat",
  "verbrauch_monat",
  "einheit",
  "berechnungsmethode",
  "plausibilitaet_status",
  "plausibilitaet_hinweis",
  "pruefung_erforderlich",
  "in_summe_beruecksichtigen",
  "berechnet_am"
];

const VERBRAUCH_JAHR_HEADERS = [
  "jahr",
  "objekt_id",
  "einheit_id",
  "einheit_name",
  "mieter_name",
  "einheit_typ",
  "verbrauchsgruppe",
  "untergruppe",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "verbrauch_jahr",
  "verbrauch_monat_durchschnitt",
  "anzahl_monate_mit_verbrauch",
  "anzahl_warnungen",
  "plausibilitaet_status",
  "in_summe_beruecksichtigen",
  "berechnet_am"
];

const VERBRAUCH_AUDIT_HEADERS = [
  "status",
  "objekt_id",
  "einheit_id",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "aktiv",
  "readings_count",
  "intervalle_count",
  "erwartete_monatszeilen",
  "monatszeilen",
  "jahreszeilen",
  "source_keys",
  "hinweis",
  "berechnet_am"
];

const VERBRAUCH_BILANZ_JAHR_HEADERS = [
  "jahr",
  "objekt_id",
  "bilanz_id",
  "label",
  "medium",
  "einheit",
  "wert",
  "wert_monat_durchschnitt",
  "anzahl_monate_mit_verbrauch",
  "source_zaehler_ids",
  "missing_source_zaehler_ids",
  "formel_text",
  "plausibilitaet_status",
  "berechnet_am"
];

function toVerbrauchNumber(value) {
  if (isBlankValue(value)) {
    return null;
  }

  const normalized = typeof value === "string"
    ? value.replace(",", ".").trim()
    : value;
  const number = Number(normalized);

  return isFinite(number) ? number : null;
}

function formatVerbrauchDate(value) {
  const date = value instanceof Date ? value : parseTimestampForStandId(value);

  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1),
    pad2(date.getDate())
  ].join("-");
}

function formatVerbrauchTimestamp(value) {
  const date = value instanceof Date ? value : parseTimestampForStandId(value);
  return Utilities.formatDate(date, "Europe/Berlin", "yyyy-MM-dd HH:mm");
}

function formatVerbrauchMonth(date) {
  return [
    date.getFullYear(),
    pad2(date.getMonth() + 1)
  ].join("-");
}

function daysBetween(startDate, endDate) {
  return (endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000);
}

function overlapDays(startA, endA, startB, endB) {
  const start = Math.max(startA.getTime(), startB.getTime());
  const end = Math.min(endA.getTime(), endB.getTime());

  return Math.max(0, (end - start) / (24 * 60 * 60 * 1000));
}

function buildLookupByKey(rows, keyName) {
  const result = {};

  (rows || []).forEach(row => {
    if (!isBlankValue(row[keyName])) {
      result[String(row[keyName]).trim()] = row;
    }
  });

  return result;
}

function buildVerbrauchMeterKey(objektId, einheitId, zaehlerId) {
  return [objektId, einheitId, zaehlerId].map(value => String(value || "").trim()).join("||");
}

function normalizeLegacyZaehlerIdForLookup(zaehlerId) {
  const id = String(zaehlerId || "").trim().toUpperCase();

  return id
    .replace(/^Z_STROM_HT_KWH_/, "Z_STROM_KWH_")
    .replace(/^Z_STROM_NT_KWH_/, "Z_STROM_KWH_");
}

function setUniqueLookupValue(lookup, key, value) {
  if (isBlankValue(key)) {
    return;
  }

  if (!lookup[key]) {
    lookup[key] = value;
    return;
  }

  if (lookup[key] !== value) {
    lookup[key] = "__AMBIGUOUS__";
  }
}

function buildVerbrauchMeterIndexes(zaehlerRows) {
  const byExactKey = {};
  const byObjectAndZaehlerId = {};
  const byObjectAndNormalizedZaehlerId = {};

  (zaehlerRows || []).forEach(zaehler => {
    const exactKey = buildVerbrauchMeterKey(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const objectId = String(zaehler.objekt_id || "").trim();
    const zaehlerId = String(zaehler.zaehler_id || "").trim();
    const normalizedZaehlerId = normalizeLegacyZaehlerIdForLookup(zaehlerId);

    byExactKey[exactKey] = zaehler;
    setUniqueLookupValue(byObjectAndZaehlerId, [objectId, zaehlerId].join("||"), exactKey);
    setUniqueLookupValue(byObjectAndNormalizedZaehlerId, [objectId, normalizedZaehlerId].join("||"), exactKey);
  });

  return {
    byExactKey: byExactKey,
    byObjectAndZaehlerId: byObjectAndZaehlerId,
    byObjectAndNormalizedZaehlerId: byObjectAndNormalizedZaehlerId
  };
}

function resolveVerbrauchReadingMeter(row, indexes) {
  const exactKey = buildVerbrauchMeterKey(row.objekt_id, row.einheit_id, row.zaehler_id);

  if (indexes.byExactKey[exactKey]) {
    return {
      key: exactKey,
      zaehler: indexes.byExactKey[exactKey],
      sourceKey: exactKey,
      status: "EXAKT"
    };
  }

  const objectId = String(row.objekt_id || "").trim();
  const zaehlerId = String(row.zaehler_id || "").trim();
  const objectZaehlerKey = [objectId, zaehlerId].join("||");
  const uniqueByZaehlerId = indexes.byObjectAndZaehlerId[objectZaehlerKey];

  if (uniqueByZaehlerId && uniqueByZaehlerId !== "__AMBIGUOUS__") {
    return {
      key: uniqueByZaehlerId,
      zaehler: indexes.byExactKey[uniqueByZaehlerId],
      sourceKey: exactKey,
      status: "KANONISCHE_EINHEIT"
    };
  }

  const normalizedZaehlerId = normalizeLegacyZaehlerIdForLookup(zaehlerId);
  const normalizedKey = [objectId, normalizedZaehlerId].join("||");
  const uniqueByAlias = indexes.byObjectAndNormalizedZaehlerId[normalizedKey];

  if (uniqueByAlias && uniqueByAlias !== "__AMBIGUOUS__") {
    return {
      key: uniqueByAlias,
      zaehler: indexes.byExactKey[uniqueByAlias],
      sourceKey: exactKey,
      status: "KANONISCHE_ZAEHLER_ID"
    };
  }

  return {
    key: exactKey,
    zaehler: null,
    sourceKey: exactKey,
    status: "UNGELOEST"
  };
}

function getVerbrauchsgruppe(einheit, zaehler) {
  const typ = String((einheit && einheit.typ) || "").toLowerCase();
  const einheitId = String(zaehler.einheit_id || "").toLowerCase();
  const bezeichnung = String(zaehler.bezeichnung || "").toLowerCase();

  if (String(zaehler.berechnet).toLowerCase() === "true" || zaehler.berechnet === true) {
    return "BERECHNET";
  }

  if (bezeichnung.indexOf("hauptzähler") !== -1 || bezeichnung.indexOf("gesamt") !== -1 || bezeichnung.indexOf("zulauf") !== -1) {
    return "HAUPTZAEHLER";
  }

  if (typ === "gewerbe" || einheitId.indexOf("_ge_") !== -1) {
    return "GEWERBE";
  }

  if (typ === "allgemein" || einheitId.indexOf("allgemein") !== -1) {
    return "ALLGEMEIN";
  }

  return "WOHNUNG";
}

function getVerbrauchUntergruppe(einheit, zaehler) {
  const text = [
    zaehler.einheit_id || "",
    zaehler.bezeichnung || "",
    zaehler.einbauort || ""
  ].join(" ").toLowerCase();

  if (text.indexOf("flur") !== -1) return "FLUR";
  if (text.indexOf("heizung") !== -1) return "HEIZUNG";
  if (text.indexOf("privat nt") !== -1 || text.indexOf(" nt") !== -1) return "PRIVAT_NT";
  if (text.indexOf("privat ht") !== -1 || text.indexOf(" ht") !== -1) return "PRIVAT_HT";
  if (text.indexOf("zulauf") !== -1) return "WW_ZULAUF";
  if (text.indexOf("hauptzähler") !== -1) return "HAUPTZAEHLER";

  return "";
}

function isReverseFillLevelMedium(zaehler) {
  const medium = String(zaehler.medium || "").toLowerCase();
  const zaehlerId = String(zaehler.zaehler_id || "").toLowerCase();

  return medium === "oel_stand_cm" || zaehlerId.indexOf("oel_stand_in_cm") !== -1;
}

function calculateVerbrauchDifference(startWert, endWert, zaehler) {
  const start = toVerbrauchNumber(startWert);
  const end = toVerbrauchNumber(endWert);

  if (start === null || end === null) {
    return {
      verbrauch: "",
      methode: "NICHT_BERECHENBAR",
      status: "NICHT_BERECHENBAR",
      hinweis: "Start- oder Endwert ist keine Zahl.",
      pruefung: true,
      inSumme: false
    };
  }

  if (isReverseFillLevelMedium(zaehler)) {
    if (end <= start) {
      return {
        verbrauch: start - end,
        methode: "OEL_FUELLSTAND",
        status: "OK",
        hinweis: "",
        pruefung: false,
        inSumme: true
      };
    }

    return {
      verbrauch: 0,
      methode: "OEL_FUELLSTAND",
      status: "WARNUNG_FUELLSTAND_GESTIEGEN",
      hinweis: "Füllstand ist gestiegen. Bitte Betankung, Korrektur oder Messfehler prüfen.",
      pruefung: true,
      inSumme: true
    };
  }

  if (end >= start) {
    return {
      verbrauch: end - start,
      methode: "DIREKT",
      status: "OK",
      hinweis: "",
      pruefung: false,
      inSumme: true
    };
  }

  const stellen = toVerbrauchNumber(zaehler.stellen);
  const ueberlaufErlaubt = zaehler.ueberlauf_erlaubt === true ||
    String(zaehler.ueberlauf_erlaubt).toLowerCase() === "true";

  if (ueberlaufErlaubt && stellen !== null && stellen > 0) {
    const basis = Math.pow(10, stellen);

    return {
      verbrauch: basis - start + end,
      methode: "UEBERLAUF",
      status: "WARNUNG_UEBERLAUF",
      hinweis: "Endwert ist niedriger als Startwert. Verbrauch wurde als Überlauf berechnet und muss fachlich geprüft werden.",
      pruefung: true,
      inSumme: true
    };
  }

  return {
    verbrauch: "",
    methode: "NICHT_BERECHENBAR",
    status: "WARNUNG_RUECKLAEUFIG",
    hinweis: "Endwert ist niedriger als Startwert. Bitte Zählerwechsel, Korrektur oder Eingabefehler prüfen.",
    pruefung: true,
    inSumme: false
  };
}

function buildMonatsSegmente(startDate, endDate) {
  const segmente = [];
  let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  const totalDays = daysBetween(startDate, endDate);

  while (cursor.getTime() < endDate.getTime()) {
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const tageImMonat = overlapDays(startDate, endDate, monthStart, monthEnd);

    if (tageImMonat > 0) {
      segmente.push({
        jahr: monthStart.getFullYear(),
        monat: formatVerbrauchMonth(monthStart),
        tageImMonat: tageImMonat,
        anteil: totalDays > 0 ? tageImMonat / totalDays : 0
      });
    }

    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }

  return segmente;
}

function buildVerbrauchViewData(data, options) {
  const zaehlerRows = data.zaehler || data.Zaehler || [];
  const zaehlerstaendeRows = data.zaehlerstaende || data.Zaehlerstaende || [];
  const einheitenRows = data.einheiten || data.Einheiten || [];
  const aktiveMieterRows = data.view_aktive_mieter || data._view_aktive_mieter || [];
  const berechnetAm = (options && options.berechnetAm) || formatVerbrauchDate(new Date());

  const einheitenById = buildLookupByKey(einheitenRows, "einheit_id");
  const mieterByEinheitId = buildLookupByKey(aktiveMieterRows, "einheit_id");
  const meterIndexes = buildVerbrauchMeterIndexes(zaehlerRows);
  const readingsByMeter = {};
  const auditByMeter = {};
  const unresolvedReadingGroups = {};

  zaehlerRows.forEach(zaehler => {
    const key = buildVerbrauchMeterKey(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);

    auditByMeter[key] = {
      zaehler: zaehler,
      readings_count: 0,
      intervalle_count: 0,
      erwartete_monatszeilen: 0,
      monatszeilen: 0,
      jahreszeilen: 0,
      sourceKeys: {}
    };
  });

  zaehlerstaendeRows.forEach(row => {
    const resolved = resolveVerbrauchReadingMeter(row, meterIndexes);

    if (!resolved.zaehler) {
      const unresolvedKey = resolved.sourceKey;

      if (!unresolvedReadingGroups[unresolvedKey]) {
        unresolvedReadingGroups[unresolvedKey] = {
          row: row,
          readings_count: 0
        };
      }

      unresolvedReadingGroups[unresolvedKey].readings_count++;
      return;
    }

    const key = resolved.key;

    if (!readingsByMeter[key]) {
      readingsByMeter[key] = [];
    }

    readingsByMeter[key].push(row);

    if (!auditByMeter[key]) {
      auditByMeter[key] = {
        zaehler: resolved.zaehler,
        readings_count: 0,
        intervalle_count: 0,
        erwartete_monatszeilen: 0,
        monatszeilen: 0,
        jahreszeilen: 0,
        sourceKeys: {}
      };
    }

    auditByMeter[key].readings_count++;
    auditByMeter[key].sourceKeys[resolved.sourceKey] = true;
  });

  Object.keys(readingsByMeter).forEach(key => {
    readingsByMeter[key].sort((a, b) => parseTimestampForStandId(a.zeitstempel).getTime() - parseTimestampForStandId(b.zeitstempel).getTime());
    auditByMeter[key].intervalle_count = Math.max(0, readingsByMeter[key].length - 1);
  });

  const monatRows = [];

  zaehlerRows.forEach(zaehler => {
    const key = buildVerbrauchMeterKey(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const readings = readingsByMeter[key] || [];
    const einheit = einheitenById[String(zaehler.einheit_id || "").trim()] || {};
    const mieter = mieterByEinheitId[String(zaehler.einheit_id || "").trim()] || {};
    const audit = auditByMeter[key];

    for (let index = 1; index < readings.length; index++) {
      const startReading = readings[index - 1];
      const endReading = readings[index];
      const startDate = parseTimestampForStandId(startReading.zeitstempel);
      const endDate = parseTimestampForStandId(endReading.zeitstempel);

      if (!(endDate.getTime() > startDate.getTime())) {
        continue;
      }

      const totalDays = daysBetween(startDate, endDate);
      const diff = calculateVerbrauchDifference(startReading.wert, endReading.wert, zaehler);
      const segmente = buildMonatsSegmente(startDate, endDate);
      const verbrauchsgruppe = getVerbrauchsgruppe(einheit, zaehler);
      const untergruppe = getVerbrauchUntergruppe(einheit, zaehler);

      if (audit) {
        audit.erwartete_monatszeilen += segmente.length;
      }

      segmente.forEach(segment => {
        const verbrauchMonat = diff.verbrauch === "" ? "" : diff.verbrauch * segment.anteil;

        if (audit) {
          audit.monatszeilen++;
        }

        monatRows.push({
          jahr: segment.jahr,
          monat: segment.monat,
          objekt_id: zaehler.objekt_id || "",
          einheit_id: zaehler.einheit_id || "",
          einheit_name: einheit.nummer || einheit.bezeichnung || zaehler.einheit_id || "",
          mieter_name: mieter.mieter_name || "",
          einheit_typ: einheit.typ || "",
          verbrauchsgruppe: verbrauchsgruppe,
          untergruppe: untergruppe,
          zaehler_id: zaehler.zaehler_id || "",
          medium: zaehler.medium || "",
          bezeichnung: zaehler.bezeichnung || zaehler.zaehler_id || "",
          einbauort: zaehler.einbauort || "",
          start_datum: formatVerbrauchDate(startDate),
          start_wert: startReading.wert,
          end_datum: formatVerbrauchDate(endDate),
          end_wert: endReading.wert,
          differenz_gesamt: diff.verbrauch,
          tage_gesamt: totalDays,
          tage_im_monat: segment.tageImMonat,
          anteil_im_monat: segment.anteil,
          verbrauch_monat: verbrauchMonat,
          einheit: zaehler.einheit || "",
          berechnungsmethode: diff.methode,
          plausibilitaet_status: diff.status,
          plausibilitaet_hinweis: diff.hinweis,
          pruefung_erforderlich: diff.pruefung,
          in_summe_beruecksichtigen: diff.inSumme,
          berechnet_am: berechnetAm
        });
      });
    }
  });

  const jahrMap = {};

  monatRows.forEach(row => {
    const key = [
      row.jahr,
      row.objekt_id,
      row.einheit_id,
      row.zaehler_id
    ].join("||");

    if (!jahrMap[key]) {
      jahrMap[key] = {
        jahr: row.jahr,
        objekt_id: row.objekt_id,
        einheit_id: row.einheit_id,
        einheit_name: row.einheit_name,
        mieter_name: row.mieter_name,
        einheit_typ: row.einheit_typ,
        verbrauchsgruppe: row.verbrauchsgruppe,
        untergruppe: row.untergruppe,
        zaehler_id: row.zaehler_id,
        medium: row.medium,
        bezeichnung: row.bezeichnung,
        verbrauch_jahr: 0,
        monate: {},
        anzahl_warnungen: 0,
        statusSet: {},
        in_summe_beruecksichtigen: true,
        berechnet_am: row.berechnet_am
      };
    }

    const item = jahrMap[key];

    if (row.verbrauch_monat !== "") {
      item.verbrauch_jahr += Number(row.verbrauch_monat);
      item.monate[row.monat] = true;
    }

    if (String(row.plausibilitaet_status) !== "OK") {
      item.anzahl_warnungen++;
      item.statusSet[row.plausibilitaet_status] = true;
    }

    if (row.in_summe_beruecksichtigen === false) {
      item.in_summe_beruecksichtigen = false;
    }
  });

  const jahrRows = Object.keys(jahrMap).map(key => {
    const item = jahrMap[key];
    const monateMitVerbrauch = Object.keys(item.monate).length;
    const statuses = Object.keys(item.statusSet);

    return {
      jahr: item.jahr,
      objekt_id: item.objekt_id,
      einheit_id: item.einheit_id,
      einheit_name: item.einheit_name,
      mieter_name: item.mieter_name,
      einheit_typ: item.einheit_typ,
      verbrauchsgruppe: item.verbrauchsgruppe,
      untergruppe: item.untergruppe,
      zaehler_id: item.zaehler_id,
      medium: item.medium,
      bezeichnung: item.bezeichnung,
      verbrauch_jahr: item.verbrauch_jahr,
      verbrauch_monat_durchschnitt: monateMitVerbrauch > 0 ? item.verbrauch_jahr / monateMitVerbrauch : "",
      anzahl_monate_mit_verbrauch: monateMitVerbrauch,
      anzahl_warnungen: item.anzahl_warnungen,
      plausibilitaet_status: statuses.length > 0 ? statuses.join("|") : "OK",
      in_summe_beruecksichtigen: item.in_summe_beruecksichtigen,
      berechnet_am: item.berechnet_am
    };
  });

  jahrRows.forEach(row => {
    const key = buildVerbrauchMeterKey(row.objekt_id, row.einheit_id, row.zaehler_id);

    if (auditByMeter[key]) {
      auditByMeter[key].jahreszeilen++;
    }
  });

  const auditRows = Object.keys(auditByMeter).map(key => {
    const audit = auditByMeter[key];
    const zaehler = audit.zaehler;
    const sourceKeys = Object.keys(audit.sourceKeys);
    const expectedCanonicalKey = buildVerbrauchMeterKey(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const hasOnlyCanonicalSource = sourceKeys.length === 0 ||
      (sourceKeys.length === 1 && sourceKeys[0] === expectedCanonicalKey);
    let status = "OK";
    let hinweis = "";

    if (audit.readings_count === 0) {
      status = "KEINE_ABLESUNG";
      hinweis = "Für diesen Zähler wurden keine passenden Zählerstände gefunden.";
    } else if (audit.readings_count === 1) {
      status = "NUR_EIN_WERT";
      hinweis = "Für diesen Zähler gibt es nur einen Zählerstand; daraus kann kein Verbrauchsintervall gebildet werden.";
    } else if (audit.erwartete_monatszeilen !== audit.monatszeilen) {
      status = "MONATSZEILEN_ABWEICHUNG";
      hinweis = "Die Anzahl erzeugter Monatszeilen entspricht nicht der Anzahl erwarteter Monatssegmente.";
    } else if (!hasOnlyCanonicalSource) {
      status = "KANONISCH_ZUGEORDNET";
      hinweis = "Mindestens ein historischer Zählerstand wurde eindeutig den aktuellen Zähler-Stammdaten zugeordnet.";
    }

    return {
      status: status,
      objekt_id: zaehler.objekt_id || "",
      einheit_id: zaehler.einheit_id || "",
      zaehler_id: zaehler.zaehler_id || "",
      medium: zaehler.medium || "",
      bezeichnung: zaehler.bezeichnung || "",
      aktiv: zaehler.aktiv === undefined ? "" : zaehler.aktiv,
      readings_count: audit.readings_count,
      intervalle_count: audit.intervalle_count,
      erwartete_monatszeilen: audit.erwartete_monatszeilen,
      monatszeilen: audit.monatszeilen,
      jahreszeilen: audit.jahreszeilen,
      source_keys: sourceKeys.join(" | "),
      hinweis: hinweis,
      berechnet_am: berechnetAm
    };
  });

  Object.keys(unresolvedReadingGroups).forEach(key => {
    const group = unresolvedReadingGroups[key];
    const row = group.row;

    auditRows.push({
      status: "UNGELOESTE_MESSWERTE",
      objekt_id: row.objekt_id || "",
      einheit_id: row.einheit_id || "",
      zaehler_id: row.zaehler_id || "",
      medium: "",
      bezeichnung: "",
      aktiv: "",
      readings_count: group.readings_count,
      intervalle_count: Math.max(0, group.readings_count - 1),
      erwartete_monatszeilen: 0,
      monatszeilen: 0,
      jahreszeilen: 0,
      source_keys: key,
      hinweis: "Diese Zählerstände konnten keinem eindeutigen Zähler aus der Tabelle Zaehler zugeordnet werden.",
      berechnet_am: berechnetAm
    });
  });

  const bilanzJahrRows = buildVerbrauchBilanzJahrRows(jahrRows, {
    berechnetAm: berechnetAm
  });

  return {
    monatRows: monatRows,
    jahrRows: jahrRows,
    auditRows: auditRows,
    bilanzJahrRows: bilanzJahrRows
  };
}

function buildVerbrauchJahrLookup(jahrRows) {
  const lookup = {};

  (jahrRows || []).forEach(row => {
    const key = [
      row.jahr,
      row.objekt_id,
      row.einheit_id,
      row.zaehler_id
    ].map(value => String(value || "").trim()).join("||");

    lookup[key] = row;
  });

  return lookup;
}

function getVerbrauchJahrRow(lookup, jahr, objektId, einheitId, zaehlerId) {
  const key = [jahr, objektId, einheitId, zaehlerId]
    .map(value => String(value || "").trim())
    .join("||");

  return lookup[key] || null;
}

function buildBlackInnStromBilanzRow(jahr, jahrLookup, options) {
  const plusSources = [
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_PRIVAT_HT",
      label: "Strom · Black Inn · Privat HT"
    },
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_PRIVAT_NT",
      label: "Strom · Black Inn · Privat NT"
    }
  ];
  const minusSources = [
    {
      einheit_id: "Ra-HS-29_Allgemein_Flur",
      zaehler_id: "Z_STROM_KWH_FLUR",
      label: "Strom · Flur"
    },
    {
      einheit_id: "Ra-HS-29_Allgemein_Heizung",
      zaehler_id: "Z_STROM_KWH_HEIZUNG",
      label: "Strom · Heizung"
    },
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_BUERO",
      label: "Strom · Black Inn · Büro"
    },
    {
      einheit_id: "Ra-HS-29_WE_03",
      zaehler_id: "Z_STROM_KWH_WOHNUNG_3",
      label: "Strom Wohnung 3 Zwischenzähler"
    },
    {
      einheit_id: "Ra-HS-29_WE_04",
      zaehler_id: "Z_STROM_KWH_WOHNUNG_4",
      label: "Strom Wohnung 4 Zwischenzähler"
    }
  ];
  const missing = [];
  const used = [];
  let wert = 0;
  let monate = 0;
  let warnungen = 0;

  plusSources.forEach(source => {
    const row = getVerbrauchJahrRow(jahrLookup, jahr, "Ra-HS-29", source.einheit_id, source.zaehler_id);

    if (!row || row.in_summe_beruecksichtigen === false || String(row.in_summe_beruecksichtigen).toLowerCase() === "false") {
      missing.push(source.zaehler_id);
      return;
    }

    wert += Number(row.verbrauch_jahr || 0);
    monate = Math.max(monate, Number(row.anzahl_monate_mit_verbrauch || 0));
    warnungen += Number(row.anzahl_warnungen || 0);
    used.push(source.zaehler_id);
  });

  minusSources.forEach(source => {
    const row = getVerbrauchJahrRow(jahrLookup, jahr, "Ra-HS-29", source.einheit_id, source.zaehler_id);

    if (!row || row.in_summe_beruecksichtigen === false || String(row.in_summe_beruecksichtigen).toLowerCase() === "false") {
      missing.push(source.zaehler_id);
      return;
    }

    wert -= Number(row.verbrauch_jahr || 0);
    monate = Math.max(monate, Number(row.anzahl_monate_mit_verbrauch || 0));
    warnungen += Number(row.anzahl_warnungen || 0);
    used.push(source.zaehler_id);
  });

  if (used.length === 0) {
    return null;
  }

  return {
    jahr: jahr,
    objekt_id: "Ra-HS-29",
    bilanz_id: "BILANZ_STROM_BLACK_INN",
    label: "Strom · Black Inn",
    medium: "strom_ht_nt_kwh",
    einheit: "kWh",
    wert: wert,
    wert_monat_durchschnitt: monate > 0 ? wert / monate : "",
    anzahl_monate_mit_verbrauch: monate,
    source_zaehler_ids: used.join(", "),
    missing_source_zaehler_ids: missing.join(", "),
    formel_text: plusSources.map(source => source.label).join(" + ") +
      " - " + minusSources.map(source => source.label).join(" - "),
    plausibilitaet_status: missing.length > 0
      ? "QUELLWERTE_FEHLEN"
      : (warnungen > 0 ? "WARNUNGEN_IN_QUELLWERTEN" : "OK"),
    berechnet_am: options && options.berechnetAm ? options.berechnetAm : ""
  };
}

function buildVerbrauchBilanzJahrRows(jahrRows, options) {
  const jahrLookup = buildVerbrauchJahrLookup(jahrRows);
  const years = {};

  (jahrRows || []).forEach(row => {
    if (String(row.objekt_id) === "Ra-HS-29" && row.jahr !== "" && row.jahr !== null && row.jahr !== undefined) {
      years[String(row.jahr)] = Number(row.jahr);
    }
  });

  return Object.keys(years)
    .sort()
    .map(key => buildBlackInnStromBilanzRow(years[key], jahrLookup, options))
    .filter(Boolean);
}

const CANONICAL_ZAEHLERSTAND_MIGRATION_REPORT_HEADERS = [
  "row_number",
  "status",
  "old_objekt_id",
  "new_objekt_id",
  "old_einheit_id",
  "new_einheit_id",
  "old_zaehler_id",
  "new_zaehler_id",
  "old_stand_id",
  "new_stand_id",
  "zeitstempel",
  "wert",
  "source_key",
  "target_key"
];

function findHeaderName(headers, candidates) {
  const normalized = {};

  (headers || []).forEach(header => {
    normalized[String(header || "").trim().toLowerCase()] = header;
  });

  for (let index = 0; index < candidates.length; index++) {
    const key = String(candidates[index]).trim().toLowerCase();

    if (normalized[key]) {
      return normalized[key];
    }
  }

  return "";
}

function rowValuesToObject(headers, values) {
  const row = {};

  headers.forEach((header, index) => {
    row[header] = values[index];
  });

  return row;
}

function getHeaderIndex(headers, headerName) {
  return headers.indexOf(headerName);
}

function incrementCounter(counter, key) {
  if (isBlankValue(key)) {
    return;
  }

  counter[key] = (counter[key] || 0) + 1;
}

function buildCanonicalZaehlerstandMigrationItem(rowNumber, row, resolved, headerNames) {
  const target = resolved.zaehler;
  const newStandId = buildStandId({
    objekt_id: target.objekt_id || "",
    einheit_id: target.einheit_id || "",
    zaehler_id: target.zaehler_id || "",
    zeitstempel: row[headerNames.zeitstempel]
  });
  const oldStandId = row[headerNames.standId] || "";
  const sourceKey = buildVerbrauchMeterKey(row[headerNames.objektId], row[headerNames.einheitId], row[headerNames.zaehlerId]);
  const targetKey = buildVerbrauchMeterKey(target.objekt_id, target.einheit_id, target.zaehler_id);
  const changed = String(row[headerNames.objektId] || "").trim() !== String(target.objekt_id || "").trim() ||
    String(row[headerNames.einheitId] || "").trim() !== String(target.einheit_id || "").trim() ||
    String(row[headerNames.zaehlerId] || "").trim() !== String(target.zaehler_id || "").trim() ||
    String(oldStandId || "").trim() !== String(newStandId || "").trim();

  return {
    row_number: rowNumber,
    status: changed ? resolved.status : "UNCHANGED",
    old_objekt_id: row[headerNames.objektId] || "",
    new_objekt_id: target.objekt_id || "",
    old_einheit_id: row[headerNames.einheitId] || "",
    new_einheit_id: target.einheit_id || "",
    old_zaehler_id: row[headerNames.zaehlerId] || "",
    new_zaehler_id: target.zaehler_id || "",
    old_stand_id: oldStandId,
    new_stand_id: newStandId,
    zeitstempel: row[headerNames.zeitstempel] || "",
    wert: row[headerNames.wert] || "",
    source_key: sourceKey,
    target_key: targetKey,
    changed: changed
  };
}

function analyzeCanonicalZaehlerstandMigrationRows(headers, rows, zaehlerRows) {
  const headerNames = {
    objektId: findHeaderName(headers, ["objekt_id"]),
    einheitId: findHeaderName(headers, ["einheit_id"]),
    zaehlerId: findHeaderName(headers, ["zaehler_id"]),
    zeitstempel: findHeaderName(headers, ["zeitstempel"]),
    wert: findHeaderName(headers, ["wert"]),
    standId: findHeaderName(headers, ["stand_id", "stand.id"])
  };
  const missingHeaders = [];

  Object.keys(headerNames).forEach(key => {
    if (!headerNames[key]) {
      missingHeaders.push(key);
    }
  });

  if (missingHeaders.length > 0) {
    return {
      totalRows: rows.length,
      changedRows: 0,
      unchangedRows: 0,
      unresolvedRows: 0,
      duplicateRows: 0,
      missingHeaders: missingHeaders,
      candidates: [],
      unresolved: [],
      duplicates: []
    };
  }

  const indexes = buildVerbrauchMeterIndexes(zaehlerRows);
  const finalStandIdCounts = {};
  const candidates = [];
  const unresolved = [];
  const unchanged = [];

  rows.forEach((values, index) => {
    const row = Array.isArray(values) ? rowValuesToObject(headers, values) : values;
    const rowNumber = index + 2;
    const resolved = resolveVerbrauchReadingMeter({
      objekt_id: row[headerNames.objektId],
      einheit_id: row[headerNames.einheitId],
      zaehler_id: row[headerNames.zaehlerId]
    }, indexes);

    if (!resolved.zaehler) {
      unresolved.push({
        row_number: rowNumber,
        status: "UNGELOEST",
        old_objekt_id: row[headerNames.objektId] || "",
        old_einheit_id: row[headerNames.einheitId] || "",
        old_zaehler_id: row[headerNames.zaehlerId] || "",
        old_stand_id: row[headerNames.standId] || "",
        zeitstempel: row[headerNames.zeitstempel] || "",
        wert: row[headerNames.wert] || "",
        source_key: resolved.sourceKey
      });
      incrementCounter(finalStandIdCounts, row[headerNames.standId]);
      return;
    }

    if (isBlankValue(resolved.zaehler.einheit_id) && !isBlankValue(row[headerNames.einheitId])) {
      unresolved.push({
        row_number: rowNumber,
        status: "ZIEL_EINHEIT_FEHLT",
        old_objekt_id: row[headerNames.objektId] || "",
        old_einheit_id: row[headerNames.einheitId] || "",
        old_zaehler_id: row[headerNames.zaehlerId] || "",
        old_stand_id: row[headerNames.standId] || "",
        zeitstempel: row[headerNames.zeitstempel] || "",
        wert: row[headerNames.wert] || "",
        source_key: resolved.sourceKey
      });
      incrementCounter(finalStandIdCounts, row[headerNames.standId]);
      return;
    }

    const item = buildCanonicalZaehlerstandMigrationItem(rowNumber, row, resolved, headerNames);
    incrementCounter(finalStandIdCounts, item.new_stand_id);

    if (item.changed) {
      candidates.push(item);
    } else {
      unchanged.push(item);
    }
  });

  const duplicateStandIds = {};
  Object.keys(finalStandIdCounts).forEach(standId => {
    if (finalStandIdCounts[standId] > 1) {
      duplicateStandIds[standId] = finalStandIdCounts[standId];
    }
  });

  const duplicates = candidates
    .filter(item => duplicateStandIds[item.new_stand_id])
    .map(item => ({
      row_number: item.row_number,
      new_stand_id: item.new_stand_id,
      duplicate_count: duplicateStandIds[item.new_stand_id],
      old_stand_id: item.old_stand_id,
      source_key: item.source_key,
      target_key: item.target_key
    }));

  return {
    totalRows: rows.length,
    changedRows: candidates.length,
    unchangedRows: unchanged.length,
    unresolvedRows: unresolved.length,
    duplicateRows: duplicates.length,
    missingHeaders: [],
    candidates: candidates,
    unresolved: unresolved,
    duplicates: duplicates
  };
}

function previewCanonicalZaehlerstandMigration() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sZaehlerstaende = ss.getSheetByName("Zaehlerstaende");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sZaehlerstaende || !sZaehler) {
    throw new Error("Mindestens ein Sheet fehlt: Zaehlerstaende oder Zaehler");
  }

  const values = sZaehlerstaende.getDataRange().getValues();

  if (values.length < 2) {
    return analyzeCanonicalZaehlerstandMigrationRows([], [], getSheetData(sZaehler));
  }

  return analyzeCanonicalZaehlerstandMigrationRows(values[0].map(header => String(header).trim()), values.slice(1), getSheetData(sZaehler));
}

function writeCanonicalZaehlerstandMigrationReport() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const preview = previewCanonicalZaehlerstandMigration();
  let sheet = ss.getSheetByName("_migration_canonical_zaehlerstaende");

  if (!sheet) {
    sheet = ss.insertSheet("_migration_canonical_zaehlerstaende");
  }

  sheet.clearContents();
  sheet.getRange(1, 1, 1, 2).setValues([["summary_key", "summary_value"]]);
  const summaryRows = [
    ["totalRows", preview.totalRows],
    ["changedRows", preview.changedRows],
    ["unchangedRows", preview.unchangedRows],
    ["unresolvedRows", preview.unresolvedRows],
    ["duplicateRows", preview.duplicateRows],
    ["missingHeaders", preview.missingHeaders.join(", ")]
  ];
  sheet.getRange(2, 1, summaryRows.length, 2).setValues(summaryRows);

  const reportRows = preview.candidates.concat(preview.unresolved.map(item => ({
    row_number: item.row_number,
    status: item.status || "UNGELOEST",
    old_objekt_id: item.old_objekt_id,
    new_objekt_id: "",
    old_einheit_id: item.old_einheit_id,
    new_einheit_id: "",
    old_zaehler_id: item.old_zaehler_id,
    new_zaehler_id: "",
    old_stand_id: item.old_stand_id,
    new_stand_id: "",
    zeitstempel: item.zeitstempel,
    wert: item.wert,
    source_key: item.source_key,
    target_key: ""
  })));

  if (reportRows.length > 0) {
    const startRow = summaryRows.length + 4;
    sheet.getRange(startRow, 1, 1, CANONICAL_ZAEHLERSTAND_MIGRATION_REPORT_HEADERS.length)
      .setValues([CANONICAL_ZAEHLERSTAND_MIGRATION_REPORT_HEADERS]);
    sheet.getRange(startRow + 1, 1, reportRows.length, CANONICAL_ZAEHLERSTAND_MIGRATION_REPORT_HEADERS.length)
      .setValues(rowsToValues(reportRows, CANONICAL_ZAEHLERSTAND_MIGRATION_REPORT_HEADERS));
  }

  Logger.log("Kanonische Zählerstand-Migration Report: " + JSON.stringify({
    totalRows: preview.totalRows,
    changedRows: preview.changedRows,
    unresolvedRows: preview.unresolvedRows,
    duplicateRows: preview.duplicateRows
  }));

  return preview;
}

function applyCanonicalZaehlerstandMigration() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sZaehlerstaende = ss.getSheetByName("Zaehlerstaende");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sZaehlerstaende || !sZaehler) {
    throw new Error("Mindestens ein Sheet fehlt: Zaehlerstaende oder Zaehler");
  }

  const values = sZaehlerstaende.getDataRange().getValues();

  if (values.length < 2) {
    return {
      totalRows: 0,
      changedRows: 0,
      message: "Keine Zählerstände vorhanden"
    };
  }

  const headers = values[0].map(header => String(header).trim());
  const preview = analyzeCanonicalZaehlerstandMigrationRows(headers, values.slice(1), getSheetData(sZaehler));

  if (preview.missingHeaders.length > 0) {
    throw new Error("Pflichtspalten fehlen: " + preview.missingHeaders.join(", "));
  }

  if (preview.unresolvedRows > 0) {
    throw new Error("Migration abgebrochen: ungelöste Zählerstände vorhanden. Bitte Report prüfen.");
  }

  if (preview.duplicateRows > 0) {
    throw new Error("Migration abgebrochen: doppelte neue stand_id-Werte vorhanden. Bitte Report prüfen.");
  }

  const objektIndex = getHeaderIndex(headers, findHeaderName(headers, ["objekt_id"]));
  const einheitIndex = getHeaderIndex(headers, findHeaderName(headers, ["einheit_id"]));
  const zaehlerIndex = getHeaderIndex(headers, findHeaderName(headers, ["zaehler_id"]));
  const standIdIndex = getHeaderIndex(headers, findHeaderName(headers, ["stand_id", "stand.id"]));

  preview.candidates.forEach(item => {
    const row = values[item.row_number - 1];

    row[objektIndex] = item.new_objekt_id;
    row[einheitIndex] = item.new_einheit_id;
    row[zaehlerIndex] = item.new_zaehler_id;
    row[standIdIndex] = item.new_stand_id;
  });

  if (preview.candidates.length > 0) {
    sZaehlerstaende.getRange(2, 1, values.length - 1, headers.length).setValues(values.slice(1));
  }

  updateVerbrauchViews();

  Logger.log("Kanonische Zählerstand-Migration angewendet: " + JSON.stringify({
    totalRows: preview.totalRows,
    changedRows: preview.changedRows
  }));

  return {
    totalRows: preview.totalRows,
    changedRows: preview.changedRows,
    message: "Kanonische Zählerstand-Migration angewendet"
  };
}

/**
 * Einmalig im Editor (Datei `Code.gs`): stellt alle Datumsspalten aus `sheetDates.columns`
 * (SheetDates.js) auf echte Daten mit einheitlichem Format um. Text in einem lesbaren Datums-
 * oder Zeitformat wird umgewandelt. Vorhandene Datumswerte bleiben unverändert (auch nicht auf
 * Mitternacht normalisiert), leere Zellen bleiben leer, Formeln bleiben Formeln. Nicht lesbarer
 * Text bleibt stehen und wird gemeldet. Wiederholbar.
 */
function formatDateColumns() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('LOCK_TIMEOUT: Bitte später erneut ausführen.');
  try {
    if (isMaintenanceActive()) throw new Error('MAINTENANCE: Rücksicherung aktiv.');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const result = { status: 'success', umgewandelt: 0, formatiert: 0, blaetter: {}, nicht_lesbar: [] };
    Object.keys(sheetDates.columns).forEach(sheetName => {
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return;
      const rows = sheet.getDataRange().getValues();
      if (rows.length < 2) return;
      const headers = rows[0].map(header => String(header).trim());
      let converted = 0;
      sheetDates.formatColumns(sheetName, headers).forEach(item => {
        const range = sheet.getRange(2, item.column, rows.length - 1, 1);
        // Formeln bleiben Formeln: setValues schreibt den Formeltext zurück, nicht den berechneten Wert.
        const formulas = range.getFormulas();
        const next = rows.slice(1).map((row, index) => {
          const value = row[item.column - 1];
          if (formulas[index] && formulas[index][0]) return [formulas[index][0]];
          if (value instanceof Date || value === '' || value === null) return [value];
          const cell = sheetDates.toCell(value, item.kind);
          if (cell instanceof Date) {
            converted++;
            return [cell];
          }
          if (result.nicht_lesbar.length < 50) {
            result.nicht_lesbar.push({ blatt: sheetName, zeile: index + 2, spalte: headers[item.column - 1], wert: String(value) });
          }
          return [value];
        });
        range.setValues(next);
        range.setNumberFormat(item.format);
        result.formatiert += next.length;
      });
      result.umgewandelt += converted;
      result.blaetter[sheetName] = converted;
    });
    SpreadsheetApp.flush();
    if (result.umgewandelt) bumpDatenstandSafe();
    console.log(JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}

function rowsToValues(rows, headers) {
  return rows.map(row => headers.map(header => row[header] === undefined ? "" : row[header]));
}

function writeViewSheet(ss, sheetName, headers, rows) {
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

  if (rows.length > 0) {
    const values = rowsToValues(rows, headers).map(row => sheetDates.rowToCells(sheetName, headers, row));
    sheet.getRange(2, 1, rows.length, headers.length).setValues(values);
    applySheetDateFormats(sheet, sheetName, headers, 2, rows.length);
  }
}

function updateVerbrauchViews() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const berechnetAm = formatVerbrauchTimestamp(new Date());
  const data = {
    Zaehler: getSheetData(ss.getSheetByName("Zaehler")),
    Zaehlerstaende: getSheetData(ss.getSheetByName("Zaehlerstaende")),
    Einheiten: getSheetData(ss.getSheetByName("Einheiten")),
    _view_aktive_mieter: ss.getSheetByName("_view_aktive_mieter")
      ? getSheetData(ss.getSheetByName("_view_aktive_mieter"))
      : []
  };
  const views = buildVerbrauchViewData(data, {
    berechnetAm: berechnetAm
  });

  writeViewSheet(ss, "_view_verbrauch_monat", VERBRAUCH_MONAT_HEADERS, views.monatRows);
  writeViewSheet(ss, "_view_verbrauch_jahr", VERBRAUCH_JAHR_HEADERS, views.jahrRows);
  writeViewSheet(ss, "_view_verbrauch_audit", VERBRAUCH_AUDIT_HEADERS, views.auditRows);
  writeViewSheet(ss, "_view_verbrauch_bilanz_jahr", VERBRAUCH_BILANZ_JAHR_HEADERS, views.bilanzJahrRows);

  bumpDatenstandSafe(['VERBRAUCH']);

  Logger.log("Verbrauchsviews aktualisiert: " + JSON.stringify({
    monatRows: views.monatRows.length,
    jahrRows: views.jahrRows.length,
    auditRows: views.auditRows.length,
    bilanzJahrRows: views.bilanzJahrRows.length
  }));

  return {
    status: "success",
    monatRows: views.monatRows.length,
    jahrRows: views.jahrRows.length,
    auditRows: views.auditRows.length,
    bilanzJahrRows: views.bilanzJahrRows.length,
    berechnetAm: berechnetAm,
    message: "Verbrauchsviews aktualisiert"
  };
}

function doGet(e) {
  // GET kennt keinen sicheren Schlüsselkanal und liefert deshalb niemals Daten.
  return sendUnauthorized();
}

function getSheetData(sheet) {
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

/**
 * Kernfunktion für die Performance-View (Caching-Logik)
 */
function updateAktiveMieterView(now) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const asOf = now instanceof Date ? now : undefined;

  const getSheet = (name) => ss.getSheetByName(name);

  const sEinheiten = getSheet("Einheiten");
  const sVertraege = getSheet("Vertraege");
  const sPersonen = getSheet("Personen");
  const sParteien = getSheet("Vertragsparteien");
  const sView = getSheet("_view_aktive_mieter");

  if (!sEinheiten || !sVertraege || !sPersonen || !sParteien || !sView) {
    return;
  }

  const einheiten = getSheetData(sEinheiten);
  const vertraege = getSheetData(sVertraege);
  const personen = getSheetData(sPersonen);
  const parteien = getSheetData(sParteien);

  const personenMap = {};

  personen.forEach(p => {
    personenMap[String(p.person_id).trim()] = `${p.name || ""}, ${p.vorname || ""}`;
  });

  const parteienMap = {};

  parteien.forEach(part => {
    if (String(part.rolle).toLowerCase() === "hauptmieter") {
      const vId = String(part.vertrag_id);

      if (!parteienMap[vId]) {
        parteienMap[vId] = [];
      }

      parteienMap[vId].push(
        personenMap[String(part.person_id).trim()] || "Unbekannt"
      );
    }
  });

  const output = [
    [
      "einheit_id",
      "vertrag_id",
      "mieter_name",
      "start_datum",
      "soll_gesamt"
    ]
  ];

  einheiten.forEach(e => {
    const v = vertraege.find(v =>
      String(v.einheit_id) === String(e.einheit_id) &&
      contractService.isCurrentlyActive(v, asOf)
    );

    if (v) {
      const mieter = getMieterNameForVertrag(v, parteienMap, personenMap);

      output.push([
        e.einheit_id,
        v.vertrag_id,
        mieter,
        v.start_datum,
        v.soll_gesamt
      ]);
    } else {
      output.push([
        e.einheit_id,
        "",
        "Leerstand",
        "",
        0
      ]);
    }
  });

  sView.clearContents();

  if (output.length > 0) {
    const viewHeaders = output[0];
    const values = [viewHeaders].concat(output.slice(1).map(row => sheetDates.rowToCells('_view_aktive_mieter', viewHeaders, row)));
    sView
      .getRange(1, 1, values.length, viewHeaders.length)
      .setValues(values);
    applySheetDateFormats(sView, '_view_aktive_mieter', viewHeaders, 2, values.length - 1);
  }
}

/** Refresh entry point for the time trigger; Apps Script passes an event object. */
function refreshAktiveMieterViewDaily() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    if (typeof Logger !== 'undefined') Logger.log('refreshAktiveMieterViewDaily übersprungen: Script-Lock ist belegt.');
    return { status: 'skipped', reason: 'LOCK_BUSY' };
  }
  try {
    if (isMaintenanceActive()) {
      if (typeof Logger !== 'undefined') Logger.log('refreshAktiveMieterViewDaily übersprungen: Wartungssperre (Restore).');
      return { status: 'skipped', reason: 'MAINTENANCE' };
    }
    updateAktiveMieterView();
    return { status: 'success' };
  } finally {
    lock.releaseLock();
  }
}

/** Installs the single daily refresh trigger for the date-derived active view. */
function installDailyViewTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  const handler = 'refreshAktiveMieterViewDaily';
  const legacyHandler = 'updateAktiveMieterView';
  let exists = false;
  let removedLegacy = 0;
  let removedDuplicate = 0;
  triggers.forEach(trigger => {
    if (trigger.getEventType() !== ScriptApp.EventType.CLOCK) return;
    const triggerHandler = trigger.getHandlerFunction();
    if (triggerHandler === legacyHandler) {
      ScriptApp.deleteTrigger(trigger);
      removedLegacy++;
    } else if (triggerHandler === handler) {
      if (exists) {
        ScriptApp.deleteTrigger(trigger);
        removedDuplicate++;
      } else {
        exists = true;
      }
    }
  });
  if (!exists) {
    ScriptApp.newTrigger(handler)
      .timeBased()
      .atHour(0)
      .nearMinute(15)
      .everyDays(1)
      .create();
  }
  return { status: 'success', already_present: exists, handler, removed_legacy: removedLegacy, removed_duplicates: removedDuplicate };
}
