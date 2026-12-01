/**
 * Einheitliche Datumsregel für alle Tabellenblätter (ab Backend 4.8.21).
 *
 * - Datum: echtes Datum (Mitternacht Europe/Berlin), Zahlenformat `dd.MM.yyyy`.
 * - Zeitpunkt: echtes Datum mit Uhrzeit, Zahlenformat `dd.MM.yyyy HH:mm:ss`.
 * - Monate (`mietmonat`, `index_*_monat`) sind keine Daten und bleiben Text `YYYY-MM`.
 *
 * Gemeinsam für Apps Script, Browser und Tests; ohne Zugriff auf Sheets. Welche Spalte
 * welche Art hat, steht ausschließlich in `columns`.
 *
 * Betriebsannahme: Die Laufzeit steht auf Europe/Berlin (Apps-Script-Manifest `timeZone`, Tests
 * mit TZ=Europe/Berlin, Geräte in Deutschland). Text ohne Zone wird in der Laufzeit-Zeitzone
 * gelesen; außerhalb von Europe/Berlin können sich Tag oder Uhrzeit verschieben. Geprüft in
 * tests/date-rule.test.js.
 */
var sheetDates = (() => {
  const TIME_ZONE = 'Europe/Berlin';
  const FORMATS = { date: 'dd.MM.yyyy', timestamp: 'dd.MM.yyyy HH:mm:ss' };
  const VERBRAUCH_VIEW = { start_datum: 'date', end_datum: 'date', berechnet_am: 'timestamp' };

  const columns = {
    Vertraege: { start_datum: 'date', end_datum: 'date', letzte_anpassung: 'date' },
    Zahlungen: { datum: 'date' },
    Zaehlerstaende: { zeitstempel: 'timestamp' },
    Zaehlerstand_Korrekturen: { korrigiert_am: 'timestamp' },
    'MieterhöhungsPrüfungen': { erledigt_am: 'timestamp', wiedervorlage_ab: 'date', aktualisiert_am: 'timestamp' },
    Mietanpassungen: { erfasst_am: 'timestamp', wirksam_ab: 'date', zugang_datum: 'date', status_am: 'timestamp' },
    MieterwechselProtokoll: { erfasst_am: 'timestamp' },
    _view_aktive_mieter: { start_datum: 'date' },
    _view_verbrauch_monat: VERBRAUCH_VIEW,
    _view_verbrauch_jahr: VERBRAUCH_VIEW,
    _view_verbrauch_audit: VERBRAUCH_VIEW,
    _view_verbrauch_bilanz_jahr: VERBRAUCH_VIEW
  };

  const pad2 = value => String(value).padStart(2, '0');

  function local(year, month, day, hour, minute, second) {
    const date = new Date(year, month - 1, day, hour || 0, minute || 0, second || 0);
    const valid = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
      && date.getHours() === (hour || 0) && date.getMinutes() === (minute || 0);
    return valid ? date : null;
  }

  /** Date oder null. Versteht Date, ISO-Zeitpunkte mit Zone, `YYYY-MM-DD[ HH:mm[:ss]]` und `dd.MM.yyyy[ HH:mm[:ss]]`. */
  function parse(value) {
    if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
    if (value === null || value === undefined) return null;
    const text = String(value).trim();
    if (!text) return null;
    if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) {
      const instant = new Date(text);
      return isNaN(instant.getTime()) ? null : instant;
    }
    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (match) return local(+match[1], +match[2], +match[3], +(match[4] || 0), +(match[5] || 0), +(match[6] || 0));
    match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
    if (match) return local(+match[3], +match[2], +match[1], +(match[4] || 0), +(match[5] || 0), +(match[6] || 0));
    return null;
  }

  /** Bestandteile in Europe/Berlin, unabhängig von der Zeitzone der Laufzeit. */
  function parts(date) {
    const formatted = new Intl.DateTimeFormat('en-GB', {
      timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(date);
    const part = type => formatted.find(item => item.type === type).value;
    return { year: part('year'), month: part('month'), day: part('day'), hour: part('hour'), minute: part('minute'), second: part('second') };
  }

  /** `YYYY-MM-DD` in Europe/Berlin oder '' (für Vergleiche und Schlüssel). */
  function dateKey(value) {
    const date = parse(value);
    if (!date) return '';
    const p = parts(date);
    return p.year + '-' + p.month + '-' + p.day;
  }

  /** `YYYY-MM-DD HH:mm:ss` in Europe/Berlin oder ''. */
  function timestampKey(value) {
    const date = parse(value);
    if (!date) return '';
    const p = parts(date);
    return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
  }

  /** Anzeige `dd.MM.yyyy` bzw. `dd.MM.yyyy HH:mm`; nicht lesbare Werte unverändert als Text. */
  function display(value, kind) {
    const date = parse(value);
    if (!date) return value === null || value === undefined ? '' : String(value);
    const p = parts(date);
    const day = p.day + '.' + p.month + '.' + p.year;
    return kind === 'timestamp' ? day + ' ' + p.hour + ':' + p.minute : day;
  }

  /**
   * Zellwert nach der Regel: Datum als lokale Mitternacht (Europe/Berlin), Zeitpunkt als Date.
   * Leere und nicht lesbare Werte bleiben unverändert, damit nichts still verloren geht.
   */
  function toCell(value, kind) {
    if (kind !== 'date' && kind !== 'timestamp') return value;
    const date = parse(typeof value === 'string' ? value.trim() : value);
    if (!date) return value;
    if (kind === 'timestamp') return date;
    const key = dateKey(date).split('-').map(Number);
    return local(key[0], key[1], key[2], 0, 0, 0);
  }

  function kind(sheetName, header) {
    const sheet = columns[sheetName];
    return sheet && Object.prototype.hasOwnProperty.call(sheet, header) ? sheet[header] : '';
  }

  /** Eine Zeile (Werte in Kopfzeilen-Reihenfolge) nach der Regel umwandeln. */
  function rowToCells(sheetName, headers, values) {
    return values.map((value, index) => toCell(value, kind(sheetName, String(headers[index]).trim())));
  }

  /** Datensatz nach der Regel umwandeln (z. B. für Antworten „wie gespeichert“). */
  function recordToCells(sheetName, record, fields) {
    const result = Object.assign({}, record);
    (fields || Object.keys(columns[sheetName] || {})).forEach(field => {
      if (Object.prototype.hasOwnProperty.call(result, field)) result[field] = toCell(result[field], kind(sheetName, field));
    });
    return result;
  }

  /** [{ column (1-basiert), format }] für die Datumsspalten eines Blatts. */
  function formatColumns(sheetName, headers) {
    const result = [];
    headers.forEach((header, index) => {
      const type = kind(sheetName, String(header).trim());
      if (type) result.push({ column: index + 1, format: FORMATS[type], kind: type });
    });
    return result;
  }

  return { TIME_ZONE, FORMATS, columns, parse, dateKey, timestampKey, display, toCell, kind, rowToCells, recordToCells, formatColumns, pad2 };
})();

/**
 * Setzt das Datumsformat der Datumsspalten für `rowCount` Zeilen ab `rowNumber`
 * (Apps Script; der Range wird nur über getRange/setNumberFormat angesprochen).
 */
function applySheetDateFormats(sheet, sheetName, headers, rowNumber, rowCount) {
  if (!sheet || typeof sheet.getRange !== 'function' || !(rowCount > 0)) return;
  sheetDates.formatColumns(sheetName, headers).forEach(item => {
    const range = sheet.getRange(rowNumber, item.column, rowCount, 1);
    if (range && typeof range.setNumberFormat === 'function') range.setNumberFormat(item.format);
  });
}
