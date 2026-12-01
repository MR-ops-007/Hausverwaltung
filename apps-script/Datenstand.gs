/**
 * Datenstand-Stempel, Zwischenspeicher der Lese-Antworten und einfacher Trigger `onEdit`.
 * Im Editor ausführbar: `bumpDatenstandSafe` (nach Änderungen per Skript, damit die App neu lädt).
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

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
function RawJsonResponse_(json) {
  this.json = json;
}

function newDatenstandValue_(now) {
  return Number(now).toString(36) + '-' + Math.floor(Math.random() * 1e8).toString(36);
}

function bumpDatenstand_(kind, now) {
  const time = now === undefined ? Date.now() : now;
  const value = newDatenstandValue_(time);
  PropertiesService.getScriptProperties().setProperty(
    DATENSTAND_PROPERTY_PREFIX + kind,
    JSON.stringify({ v: value, at: time })
  );
  return value;
}

/** Erneuert die Stempel, ohne dass ein Fehler den eigentlichen Vorgang stört. */
function bumpDatenstandSafe(kinds) {
  (kinds || DATENSTAND_KINDS).forEach(kind => {
    try { bumpDatenstand_(kind); } catch (error) { /* Stempel läuft spätestens nach MAX_AGE ab */ }
  });
}

/** Aktueller Stempel; fehlt er oder ist er zu alt, wird ein neuer angelegt. */
function getDatenstand_(kind, now) {
  const time = now === undefined ? Date.now() : now;
  let stored = null;
  try {
    stored = JSON.parse(PropertiesService.getScriptProperties().getProperty(DATENSTAND_PROPERTY_PREFIX + kind) || 'null');
  } catch (error) {
    stored = null;
  }
  if (!stored || !stored.v || !Number.isFinite(Number(stored.at)) || time - Number(stored.at) > DATENSTAND_MAX_AGE_MS) {
    return bumpDatenstand_(kind, time);
  }
  return String(stored.v);
}

/**
 * Welche Stempel eine manuelle Änderung in einem Blatt betrifft. Die App liest den
 * Verbrauch nur aus den materialisierten Blättern `_view_verbrauch_*`; Änderungen an
 * Zählerständen wirken dort erst nach updateVerbrauchViews(). Ohne erkennbares Blatt
 * werden vorsichtshalber beide Stempel erneuert.
 */
function datenstandKindsForSheet_(sheetName) {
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
  bumpDatenstandSafe(datenstandKindsForSheet_(sheetName));
}

function backendCache_() {
  try {
    return typeof CacheService !== 'undefined' && CacheService ? CacheService.getScriptCache() : null;
  } catch (error) {
    return null;
  }
}

function backendCacheKey_(kind, stamp, part) {
  return BACKEND_CACHE_PREFIX + kind + '_' + stamp + '_' + part;
}

/** Legt die JSON-Antwort komprimiert und in Stücken ab. Fehler sind unkritisch. */
function backendCachePut_(kind, stamp, json) {
  const cache = backendCache_();
  if (!cache || typeof Utilities === 'undefined') return false;
  try {
    const packed = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(json, 'application/json')).getBytes());
    const entries = {};
    let count = 0;
    for (let start = 0; start < packed.length; start += BACKEND_CACHE_CHUNK_SIZE) {
      entries[backendCacheKey_(kind, stamp, count)] = packed.slice(start, start + BACKEND_CACHE_CHUNK_SIZE);
      count++;
    }
    entries[backendCacheKey_(kind, stamp, 'meta')] = JSON.stringify({ chunks: count });
    cache.putAll(entries, BACKEND_CACHE_TTL_SECONDS);
    return true;
  } catch (error) {
    return false;
  }
}

/** Liefert die zwischengespeicherte JSON-Antwort oder null. */
function backendCacheGet_(kind, stamp) {
  const cache = backendCache_();
  if (!cache || typeof Utilities === 'undefined') return null;
  try {
    const meta = JSON.parse(cache.get(backendCacheKey_(kind, stamp, 'meta')) || 'null');
    if (!meta || !(meta.chunks > 0)) return null;
    const keys = [];
    for (let index = 0; index < meta.chunks; index++) keys.push(backendCacheKey_(kind, stamp, index));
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
function readStampedView_(kind, knownStamp, options, build) {
  const stamp = getDatenstand_(kind);
  if (knownStamp && knownStamp === stamp) {
    return { unchanged: true, _datenstand: stamp };
  }
  const useCache = Boolean(options && options.backendCache);
  if (useCache) {
    const cached = backendCacheGet_(kind, stamp);
    if (cached) return new RawJsonResponse_(cached);
  }
  const result = build();
  result._datenstand = stamp;
  if (!useCache) return result;
  const json = JSON.stringify(result);
  backendCachePut_(kind, stamp, json);
  return new RawJsonResponse_(json);
}

/** Blätter des schlanken Startabrufs (`view: 'stammdaten'`). */
const STAMMDATEN_SHEETS = [
  'Objekte', 'Einheiten', 'Personen', 'Vertraege', 'Vertragsparteien', 'Mietanpassungen',
  'MieterhöhungsPrüfungen', 'Zaehler', 'Zaehlerstaende', 'Zahlungen', 'Parameter',
  'Fixkosten', 'Haustechnik'
];
