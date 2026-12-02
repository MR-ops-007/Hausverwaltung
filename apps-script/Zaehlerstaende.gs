/**
 * Zählerstände schreiben (`ZAEHLERSTAND_NEU`), Korrekturprotokoll und Bildung der `stand_id`.
 * Keine Funktionen für den Editor.
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

const KORREKTUR_SHEET_NAME = 'Zaehlerstand_Korrekturen';
const KORREKTUR_HEADERS = ['korrigiert_am', 'stand_id', 'zaehler_id', 'alter_wert', 'neuer_wert', 'grund', 'quelle', 'art'];
const MIN_KORREKTUR_GRUND_LENGTH = 3;
// Ein Wert, der höchstens so viele Minuten nach dem letzten Wert desselben Zählers erfasst wird,
// gilt als mögliche Korrektur (Minutenwechsel beim Tippfehler). Muss zu KORREKTUR_FENSTER_MINUTEN
// in ui-service.js passen.
const KORREKTUR_FENSTER_MINUTEN = 15;

function parseWertForCompare_(value) {
  if (typeof value === 'number') return value;
  const text = String(value === undefined || value === null ? '' : value).trim().replace(',', '.');
  return text === '' ? NaN : Number(text);
}

/** Gleicher Messwert? Zahlen werden numerisch verglichen, alles andere als Text. */
function zaehlerWerteGleich_(a, b) {
  const x = parseWertForCompare_(a);
  const y = parseWertForCompare_(b);
  if (isNaN(x) || isNaN(y)) return String(a).trim() === String(b).trim();
  return Math.abs(x - y) < 1e-9;
}

/** Zeitpunkt einer Tabellenzeile oder NaN, wenn er sich nicht lesen lässt. */
function parseTimestampOrNaN_(value) {
  return parseTimestampForStandId_(value, new Date(NaN)).getTime();
}

function formatAlteZeit_(value) {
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
function planZaehlerstandWrite_(headers, dataRows, items, options) {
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
      const time = parseTimestampOrNaN_(row[zeitIndex]);
      if (zaehlerId && !isNaN(time)) {
        (readingsByZaehler[zaehlerId] = readingsByZaehler[zaehlerId] || []).push({
          rowNumber: i + 2, time: time, wert: wert, standId: id, zeit: row[zeitIndex]
        });
      }
    }
  });

  const plan = { append: [], duplicates: [], conflicts: [], invalid: [] };

  items.forEach(item => {
    const normalized = normalizeZaehlerstandItem_(item);
    const id = String(normalized.stand_id).trim();
    const hit = Object.prototype.hasOwnProperty.call(known, id) ? known[id] : null;

    if (hit) {
      if (zaehlerWerteGleich_(hit.wert, normalized.wert)) {
        plan.duplicates.push({ stand_id: id });
      } else if (hit.rowNumber === null) {
        plan.invalid.push({ stand_id: id, zaehler_id: normalized.zaehler_id });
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
      const newTime = parseTimestampOrNaN_(normalized.zeitstempel);
      const candidates = isNaN(newTime) ? [] : (readingsByZaehler[String(normalized.zaehler_id).trim()] || [])
        .filter(r => newTime - r.time >= 0 && newTime - r.time <= KORREKTUR_FENSTER_MINUTEN * 60000);
      const near = candidates.sort((a, b) => b.time - a.time)[0];
      if (near) {
        if (zaehlerWerteGleich_(near.wert, normalized.wert)) {
          plan.duplicates.push({ stand_id: id });
        } else {
          plan.conflicts.push({
            art: 'NAHE_ABLESUNG',
            stand_id: near.standId,
            zaehler_id: normalized.zaehler_id,
            alter_wert: near.wert,
            neuer_wert: normalized.wert,
            alte_zeit: formatAlteZeit_(near.zeit),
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

/**
 * Prüft die Werte einer Anfrage, bevor etwas geschrieben wird (ab 4.8.25). Gleiche Regel wie
 * validateZaehlerstand in validation-service.js: eine Zahl (auch Text mit Komma), nicht negativ.
 * Rückgabe: null oder die Fehlerantwort für den ersten fehlerhaften Wert, mit `field: 'wert'` und
 * `zaehler_id`, damit die App das Eingabefeld dieses Zählers markiert.
 */
function zaehlerstandWertFehler_(items) {
  for (let i = 0; i < items.length; i++) {
    const item = items[i] || {};
    const zaehlerId = String(item.zaehler_id === undefined || item.zaehler_id === null ? '' : item.zaehler_id).trim();
    const wert = parseWertForCompare_(item.wert);
    const name = zaehlerId ? 'Zähler ' + zaehlerId : 'Ein Zähler';
    if (typeof item.wert === 'boolean' || !isFinite(wert)) {
      return {
        status: 'error',
        code: 'WERT_UNGUELTIG',
        field: 'wert',
        zaehler_id: zaehlerId,
        message: name + ': Der Zählerstand ist keine gültige Zahl. Bitte den abgelesenen Stand als Zahl eingeben (z. B. 1234,5) und erneut speichern. Es wurde nichts gespeichert.'
      };
    }
    if (wert < 0) {
      return {
        status: 'error',
        code: 'WERT_NEGATIV',
        field: 'wert',
        zaehler_id: zaehlerId,
        message: name + ': Der Zählerstand darf nicht negativ sein. Bitte den abgelesenen Stand ohne Minuszeichen eingeben und erneut speichern. Es wurde nichts gespeichert.'
      };
    }
  }
  return null;
}

function ensureKorrekturSheet_(ss) {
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
function writeZaehlerstaende_(ss, items, ueberschreiben, options) {
  const wertFehler = zaehlerstandWertFehler_(items);
  if (wertFehler) return wertFehler;

  const sheet = ss.getSheetByName("Zaehlerstaende");
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(h => String(h).trim().toLowerCase());
  const plan = planZaehlerstandWrite_(headers, values.slice(1), items, options);

  if (plan.invalid.length > 0) {
    const zaehlerId = String(plan.invalid[0].zaehler_id || '').trim();
    return {
      status: "error",
      code: "DOPPELTE_STAND_ID",
      field: 'wert',
      zaehler_id: zaehlerId,
      message: (zaehlerId ? 'Zähler ' + zaehlerId : 'Ein Zähler') + ': Für dieselbe Minute stehen zwei verschiedene Werte in der Erfassung. Bitte nur einen Wert eintragen und erneut speichern. Es wurde nichts gespeichert.'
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
    const logSheet = ensureKorrekturSheet_(ss);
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
    sheet.appendRow(sheetDates.rowToCells('Zaehlerstaende', headers, headers.map(h => getItemValueForHeader_(item, h))));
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

function parseJavaScriptDateStringForStandId_(text) {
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

function parseTimestampForStandId_(value, fallbackDate) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return value;
  }

  if (!isBlankValue_(value)) {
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

    const jsDate = parseJavaScriptDateStringForStandId_(text);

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

function formatStandIdTimestamp_(value, fallbackDate) {
  const date = parseTimestampForStandId_(value, fallbackDate);

  return [
    date.getFullYear(),
    pad2_(date.getMonth() + 1),
    pad2_(date.getDate())
  ].join("-") + " " + [
    pad2_(date.getHours()),
    pad2_(date.getMinutes())
  ].join(":");
}

function buildStandId_(item, fallbackDate) {
  const zaehlerId = isBlankValue_(item.zaehler_id)
    ? "UNKNOWN_ZAEHLER"
    : String(item.zaehler_id).trim();

  return "ST_" + zaehlerId + "_" + formatStandIdTimestamp_(item.zeitstempel, fallbackDate);
}

function normalizeZaehlerstandItem_(item, fallbackDate) {
  const normalized = Object.assign({}, item);

  const existingStandId = !isBlankValue_(normalized.stand_id)
    ? normalized.stand_id
    : normalized["stand.id"];

  if (isBlankValue_(existingStandId)) {
    const standId = buildStandId_(normalized, fallbackDate);
    normalized.stand_id = standId;
    normalized["stand.id"] = standId;
  } else {
    normalized.stand_id = existingStandId;
    normalized["stand.id"] = existingStandId;
  }

  return normalized;
}
