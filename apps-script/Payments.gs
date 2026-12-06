/**
 * Zahlungen schreiben (`ZAHLUNG`) und Zahlungsschema.
 * Im Editor ausführbar: `preparePaymentSchema`.
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

/** Explicit payment schema preparation; never invoked by reads or writes. */
function preparePaymentSchema_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Zahlungen');
  if (!sheet) throw new Error('Zahlungen fehlt.');
  const required = ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'];
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0].map(value => String(value).trim());
  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const missing = required.filter(field => !normalizedHeaders.includes(field));
  if (sheet.getMaxColumns() < headers.length + missing.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length + missing.length - sheet.getMaxColumns());
  }
  if (missing.length) sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
  const existingMonthColumn = normalizedHeaders.indexOf('mietmonat');
  const addedMonthIndex = missing.indexOf('mietmonat');
  const monthColumn = existingMonthColumn >= 0
    ? existingMonthColumn
    : addedMonthIndex >= 0
      ? headers.length + addedMonthIndex
      : -1;
  const rowCount = Math.max(0, Number(sheet.getMaxRows ? sheet.getMaxRows() : 0) - 1);
  if (monthColumn >= 0 && rowCount > 0) {
    const monthRange = sheet.getRange(2, monthColumn + 1, rowCount, 1);
    if (monthRange && typeof monthRange.setNumberFormat === 'function') monthRange.setNumberFormat('@');
  }
  return { addedHeaders: missing };
}

/** Im Editor ausführen: schreibt das Ergebnis ins Ausführungsprotokoll (sonst bliebe es unsichtbar). */
function preparePaymentSchema() {
  const result = preparePaymentSchema_.apply(null, arguments);
  console.log('preparePaymentSchema – Ergebnis: ' + JSON.stringify(result));
  return result;
}

function getPaymentSchemaStatus_(ss) {
  const required = ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'];
  const sheet = ss && ss.getSheetByName ? ss.getSheetByName('Zahlungen') : null;
  if (!sheet) return { ready: false, missing: required.slice() };
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(header => String(header).trim().toLowerCase());
  const missing = required.filter(field => !headers.includes(field));
  return { ready: missing.length === 0, missing };
}

/**
 * Append-only Zahlungsweg mit idempotenter zahlung_id.
 *
 * Ein wiederholter Versand derselben Buchung ist erfolgreich, erzeugt aber keine
 * zweite Zeile. Wird dieselbe ID mit abweichenden Buchungsdaten wiederverwendet,
 * wird der Vorgang abgewiesen, damit keine Zahlung still überschrieben wird.
 */
function writePayments_(ss, payloadData) {
  const sheet = ss.getSheetByName('Zahlungen');
  if (!sheet) {
    return paymentError_('PAYMENT_SHEET_MISSING', 'Das Blatt Zahlungen fehlt.');
  }

  const items = Array.isArray(payloadData) ? payloadData : [payloadData];
  if (items.length === 0 || items.some(item => !item || isBlankValue_(item.zahlung_id))) {
    return paymentError_('PAYMENT_ID_MISSING', 'Jede Zahlung benötigt eine eindeutige zahlung_id.');
  }

  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]
    .map(h => String(h).trim().toLowerCase());
  const idColumn = headers.indexOf('zahlung_id');
  if (idColumn < 0) {
    return paymentError_('PAYMENT_SCHEMA_MISSING', 'Im Blatt Zahlungen fehlt die Spalte zahlung_id.');
  }

  const optionalPaymentFields = ['mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'];
  const requestedFields = optionalPaymentFields.filter(field => items.some(item => Object.prototype.hasOwnProperty.call(item || {}, field)));
  const missingFields = requestedFields.filter(field => headers.indexOf(field) < 0);
  if (missingFields.length > 0) {
    return paymentError_('PAYMENT_SCHEMA_MISSING', `Im Blatt Zahlungen fehlen die Spalten: ${missingFields.join(', ')}.`);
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
    if (isBlankValue_(id)) return;
    const key = String(id).trim();
    existingById[key] = row;
    const record = recordFromRow(row);
    recordsById[key] = record;
    if (normalizePaymentArt_(record.art) === 'Storno' && !isBlankValue_(record.storno_von)) {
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
    result.art = normalizePaymentArt_(item.art);
    if (!result.art) {
      return paymentError_('PAYMENT_ART_INVALID', `Unbekannte Zahlungsart in Zeile ${index + 1}. Bitte Miete, Kaution, Nachzahlung, Erstattung oder Strom wählen.`, { field: 'art' });
    }
    const amount = paymentRules.normalizeAmount(item.betrag);
    const normalizedArt = result.art.toLowerCase();
    if (amount === null || !Number.isFinite(amount) || amount === 0 || (amount < 0 && ['storno', 'erstattung'].indexOf(normalizedArt) < 0) || (normalizedArt === 'erstattung' && amount > 0)) {
      return paymentError_('PAYMENT_AMOUNT_INVALID', 'Der Betrag darf nicht 0 sein. Erstattungen werden negativ gespeichert, alle anderen Zahlungsarten positiv.', { field: 'betrag' });
    }
    result.betrag = Math.round(amount * 100) / 100;
    if (Object.prototype.hasOwnProperty.call(item, 'mietmonat')) {
      const month = paymentRules.normalizeAssignedMonth(result, berlinDate);
      if (month === null) return paymentError_('PAYMENT_MONTH_INVALID', 'Der Mietmonat ist nicht lesbar. Bitte die Monatsspalte in der Übersicht anklicken (Format JJJJ-MM).', { field: 'mietmonat' });
      result.mietmonat = month;
    }
    ['storno_von', 'gegen_art', 'zahlungsgruppe_id'].forEach(field => {
      if (Object.prototype.hasOwnProperty.call(item, field)) {
        result[field] = isBlankValue_(item[field]) ? '' : String(item[field]).trim();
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
        return paymentError_('STORNO_ORIGINAL_NOT_FOUND', 'Ein Storno muss auf eine vorhandene Originalzahlung verweisen.', { storno_von: originalId });
      }
      if (normalizePaymentArt_(original.art) === 'Storno') {
        return paymentError_('STORNO_ORIGINAL_INVALID', 'Ein Storno kann nicht erneut storniert werden.');
      }
      if (String(original.vertrag_id || '').trim() !== String(item.vertrag_id || '').trim()) {
        return paymentError_('STORNO_CONTRACT_MISMATCH', 'Originalzahlung und Storno müssen zum selben Vertrag gehören.');
      }
      if (Math.abs(Number(original.betrag || 0) + Number(item.betrag || 0)) > 0.009) {
        return paymentError_('STORNO_AMOUNT_MISMATCH', 'Das Storno muss den Originalbetrag mit umgekehrtem Vorzeichen ausgleichen.');
      }
      if (stornoByOriginal[originalId] && stornoByOriginal[originalId] !== item.zahlung_id) {
        return paymentError_('PAYMENT_ALREADY_STORNOED', 'Diese Zahlung wurde bereits storniert.', { storno_von: originalId });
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
        return paymentError_('PAYMENT_ID_CONFLICT', `Die zahlung_id ${item.zahlung_id} ist bereits mit anderen Daten gespeichert.`, { zahlung_id: item.zahlung_id });
      }
      alreadyPresent++;
      continue;
    }

    append.push(item);
    existingById[item.zahlung_id] = headers.map(header => getItemValueForHeader_(item, header));
  }

  append.forEach(item => appendPaymentRow_(sheet, headers, item));
  if (append.length > 0) updateAktiveMieterView();

  return {
    status: 'success',
    message: append.length > 0 ? 'Zahlung gespeichert.' : 'Zahlung war bereits gespeichert.',
    angelegt: append.length,
    bereits_vorhanden: alreadyPresent
  };
}

function appendPaymentRow_(sheet, headers, item) {
  sheet.appendRow(sheetDates.rowToCells('Zahlungen', headers, headers.map(header => getItemValueForHeader_(item, header))));
  if (typeof sheet.getLastRow === 'function') applySheetDateFormats(sheet, 'Zahlungen', headers, sheet.getLastRow(), 1);
  const monthColumn = headers.indexOf('mietmonat');
  if (monthColumn < 0 || typeof sheet.getLastRow !== 'function' || typeof sheet.getRange !== 'function') return;

  const monthCell = sheet.getRange(sheet.getLastRow(), monthColumn + 1);
  if (monthCell && typeof monthCell.setNumberFormat === 'function') monthCell.setNumberFormat('@');
  if (monthCell && typeof monthCell.setValue === 'function') monthCell.setValue(String(item.mietmonat || ''));
}

function paymentError_(code, message, extra) {
  return Object.assign({ status: 'error', code, message }, extra || {});
}

function normalizePaymentArt_(value) {
  return paymentRules.normalizeArt(value);
}

function normalizePaymentMonth_(value) {
  const formatter = typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
    ? date => Utilities.formatDate(date, 'Europe/Berlin', 'yyyy-MM')
    : undefined;
  return paymentRules.normalizeMonth(value, formatter);
}

function normalizePaymentDate_(value) {
  const formatter = typeof Utilities !== 'undefined' && typeof Utilities.formatDate === 'function'
    ? date => Utilities.formatDate(date, 'Europe/Berlin', 'yyyy-MM-dd')
    : undefined;
  return paymentRules.normalizeDate(value, formatter);
}
