/** Explicit schema preparation only; never invoked by reads or writes. */
function prepareContractSchema() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName('Vertraege');
  if (!sheet) throw new Error('Vertraege fehlt.');
  const headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  const missing = contractService.fields.filter(field => headers.indexOf(field) === -1);
  if (sheet.getMaxColumns() < headers.length + missing.length) {
    sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length + missing.length - sheet.getMaxColumns());
  }
  if (missing.length) sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
  missing.filter(field => field === 'index_basis_monat').forEach(field => {
    sheet.getRange(2, headers.length + missing.indexOf(field) + 1, sheet.getMaxRows() - 1, 1).setNumberFormat('@');
  });
  const objectSheet = ss.getSheetByName('Objekte');
  const objectHeaders = objectSheet
    ? objectSheet.getRange(1, 1, 1, objectSheet.getLastColumn()).getValues()[0]
    : [];
  const missingObjectFields = objectSheet
    ? contractService.objectRuleFields.filter(field => objectHeaders.indexOf(field) === -1)
    : [];
  if (objectSheet && missingObjectFields.length) {
    if (objectSheet.getMaxColumns() < objectHeaders.length + missingObjectFields.length) {
      objectSheet.insertColumnsAfter(objectSheet.getMaxColumns(), objectHeaders.length + missingObjectFields.length - objectSheet.getMaxColumns());
    }
    objectSheet.getRange(1, objectHeaders.length + 1, 1, missingObjectFields.length).setValues([missingObjectFields]);
  }
  if (!ss.getSheetByName('Mietanpassungen')) {
    ss.insertSheet('Mietanpassungen').getRange(1, 1, 1, contractService.historyHeaders.length)
      .setValues([contractService.historyHeaders]);
  }
  if (!ss.getSheetByName('MieterwechselProtokoll')) {
    ss.insertSheet('MieterwechselProtokoll').getRange(1, 1, 1, contractService.tenantChangeProtocolHeaders.length)
      .setValues([contractService.tenantChangeProtocolHeaders]);
  }
  let reviewSheet = ss.getSheetByName('MieterhöhungsPrüfungen');
  if (!reviewSheet) {
    reviewSheet = ss.insertSheet('MieterhöhungsPrüfungen');
    reviewSheet.getRange(1, 1, 1, contractService.rentIncreaseReviewHeaders.length)
      .setValues([contractService.rentIncreaseReviewHeaders]);
  }
  const reviewHeaders = reviewSheet.getRange(1, 1, 1, reviewSheet.getLastColumn())
    .getValues()[0].map(String);
  // Datumsregel (SheetDates.js): Datums- und Zeitspalten als Datum formatieren, nicht als Text.
  applySheetDateFormats(reviewSheet, 'MieterhöhungsPrüfungen', reviewHeaders, 2, Math.max(0, reviewSheet.getMaxRows() - 1));
  return { addedHeaders: missing, addedObjectHeaders: missingObjectFields };
}

function contractWriteFailure(code, message, details, field) {
  const error = new Error(message);
  error.code = code;
  if (details) error.details = details;
  if (field) error.field = field;
  return error;
}

/** Einrichtungsfehler: verständlicher Text, technische Angabe in Klammern. */
function contractSetupFailure_(code, detail) {
  return contractWriteFailure(code, 'Die Tabelle ist noch nicht vollständig eingerichtet (' + detail + '). Bitte den Administrator informieren.');
}

function normalizeTenantChangeParties(parties) {
  return parties.map((party, index) => ({
    person_id: String(party && party.person_id || '').trim(),
    rolle: String(party && party.rolle || '').trim() || (index === 0 ? 'Hauptmieter' : 'Mitmieter'),
    ordnet: Number(party && party.ordnet) || index + 1,
    vollmacht: party && (party.vollmacht === true || String(party.vollmacht).toLowerCase() === 'true')
  })).sort((a, b) => `${a.person_id}|${a.rolle}|${a.ordnet}`.localeCompare(`${b.person_id}|${b.rolle}|${b.ordnet}`));
}

function normalizeTenantChangeRequest(input) {
  const dateFields = ['start_datum', 'end_datum', 'letzte_anpassung'];
  const numberFields = ['soll_kaltmiete', 'soll_nebenkosten', 'kaution_soll', 'zahlungsziel_wert',
    'nk_betriebskosten', 'nk_heizung_warmwasser', 'index_basis_wert', 'index_neu_wert'];
  const ignoredFields = ['aktiv', 'kaution_ist', 'soll_gesamt'];
  const normalized = {};
  Object.keys(input || {}).sort().forEach(field => {
    if (ignoredFields.indexOf(field) >= 0) return;
    let value = input[field];
    if (contractService.blank(value)) {
      value = '';
    } else if (dateFields.indexOf(field) >= 0) {
      try { value = contractService.iso(contractService.date(value)); } catch (error) { value = String(value).trim(); }
    } else if (numberFields.indexOf(field) >= 0) {
      const number = Number(String(value).trim().replace(',', '.'));
      value = Number.isFinite(number) ? number : String(value).trim();
    } else if (typeof value === 'string') {
      value = value.trim();
    }
    if (value !== '') normalized[field] = value;
  });
  return normalized;
}

function normalizeNewPersonsRequest(persons) {
  return (Array.isArray(persons) ? persons : []).map(person => ({
    person_id: String(person && person.person_id || '').trim(),
    vorname: String(person && person.vorname || '').trim(),
    name: String(person && person.name || '').trim()
  })).sort((a, b) => a.person_id.localeCompare(b.person_id));
}

/** Fingerabdruck einer Anfrage; neue Personen zählen nur mit, wenn welche angelegt werden. */
function tenantChangeRequestFingerprint(oldId, input, parties, newPersons) {
  const request = {
    vertrag_alt_id: String(oldId),
    data: normalizeTenantChangeRequest(input),
    parteien: parties
  };
  const persons = normalizeNewPersonsRequest(newPersons);
  if (persons.length) request.neue_personen = persons;
  return contractService.snapshot(request);
}

/**
 * Prüft vor jedem Schreiben die Vertragsparteien eines neuen Vertrags und die mit ihm neu
 * anzulegenden Personen (`neue_personen`: ID, Vor- und Nachname). Eine neue Person, die mit
 * gleichem Namen schon existiert, gilt als bereits angelegt (Wiederholung).
 */
function resolveNewContractParties_(peopleSheet, payload, next, newId, codePrefix) {
  const peopleRows = peopleSheet.getDataRange().getValues();
  if (!peopleRows.length) throw contractSetupFailure_(codePrefix + '_SCHEMA_MISSING', 'Blatt Personen ohne Kopfzeile');
  const peopleHeaders = peopleRows[0].map(String);
  ['person_id', 'name', 'vorname'].forEach(header => {
    if (peopleHeaders.indexOf(header) < 0) throw contractSetupFailure_(codePrefix + '_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Personen');
  });
  const knownPeople = {};
  peopleRows.slice(1).forEach(row => {
    const person = {};
    peopleHeaders.forEach((header, index) => { person[header] = row[index]; });
    const id = String(person.person_id).trim();
    if (id) knownPeople[id] = person;
  });

  const newPersons = [];
  (Array.isArray(payload.neue_personen) ? payload.neue_personen : []).forEach(raw => {
    let person;
    try {
      person = contractService.prepareNewPerson(raw);
    } catch (error) {
      // Feld wie im Formular der Vertragsanlage: Rolle aus den Vertragsparteien + Feld (z. B. hauptmieter-name).
      const rawId = String(raw && raw.person_id || '').trim();
      const party = (Array.isArray(payload.parteien) ? payload.parteien : [])
        .find(item => rawId && String(item && item.person_id || '').trim() === rawId);
      const roleLabel = party && String(party.rolle || '').trim() || 'Neue Person';
      const role = party ? roleLabel.toLowerCase() : '';
      const field = role && error.field && error.field !== 'person_id' ? role + '-' + error.field : (role || error.field);
      throw contractWriteFailure(codePrefix + '_PERSON_INVALID', roleLabel + ': ' + String(error.message || error), null, field);
    }
    const existing = knownPeople[person.person_id];
    if (existing) {
      if (newPersons.some(item => item.person_id === person.person_id)) {
        throw contractWriteFailure(codePrefix + '_PERSON_CONFLICT', 'Eine neue Person ist doppelt angegeben.');
      }
      if (String(existing.vorname).trim() === person.vorname && String(existing.name).trim() === person.name) return;
      throw contractWriteFailure(codePrefix + '_PERSON_CONFLICT', 'Die Personen-ID ' + person.person_id + ' ist inzwischen mit einem anderen Namen vergeben. Bitte die App neu laden und den Vertrag erneut anlegen.');
    }
    newPersons.push(person);
    knownPeople[person.person_id] = person;
  });

  const requestedParties = Array.isArray(payload.parteien) ? payload.parteien : [{
    person_id: next.hauptperson_id, rolle: 'Hauptmieter', ordnet: 1, vollmacht: false
  }];
  if (!requestedParties.length) throw contractWriteFailure(codePrefix + '_PARTIES_MISSING', 'Bitte einen Hauptmieter auswählen oder neu anlegen.');
  const parties = requestedParties.map((party, index) => {
    const personId = String(party && party.person_id || '').trim();
    const role = String(party && party.rolle || '').trim() || (index === 0 ? 'Hauptmieter' : 'Mitmieter');
    if (!personId || !knownPeople[personId]) throw contractWriteFailure(codePrefix + '_PERSON_UNKNOWN', 'Eine ausgewählte Person ist nicht mehr vorhanden. Bitte die App neu laden.');
    return { vertrag_id: newId, person_id: personId, rolle: role, ordnet: party.ordnet || index + 1, vollmacht: party.vollmacht === true || String(party.vollmacht).toLowerCase() === 'true' };
  });
  const partyPersonIds = {};
  parties.forEach(party => {
    if (partyPersonIds[party.person_id]) {
      throw contractWriteFailure(codePrefix + '_PARTIES_DUPLICATE', 'Hauptmieter und Mitmieter müssen verschiedene Personen sein.');
    }
    partyPersonIds[party.person_id] = true;
  });
  if (!parties.some(party => party.person_id === String(next.hauptperson_id) && party.rolle.toLowerCase() === 'hauptmieter')) {
    throw contractWriteFailure(codePrefix + '_PARTIES_INVALID', 'Die ausgewählte Hauptperson muss als Hauptmieter eingetragen sein. Bitte die Auswahl prüfen.');
  }
  // Nur Personen anlegen, die tatsächlich Vertragspartei werden.
  newPersons.forEach(person => {
    if (!partyPersonIds[person.person_id]) {
      throw contractWriteFailure(codePrefix + '_PERSON_INVALID', 'Eine neu angelegte Person ist weder Haupt- noch Mitmieter. Bitte die Auswahl prüfen.');
    }
  });
  return {
    parties,
    newPersons,
    peopleHeaders,
    signature: normalizeTenantChangeParties(requestedParties)
  };
}

/**
 * Creates a new contract and closes its predecessor as one locked write.
 * The surrounding doPost lock prevents two changes for the same unit from
 * interleaving; the local rollback covers failures while appending rows.
 */
/** Vertragsdaten nach der Datumsregel (SheetDates.js). */
function contractSheetValue_(header, value) {
  return sheetDates.toCell(value, sheetDates.kind('Vertraege', header));
}

/**
 * Antwort wie gespeichert: die geschriebenen Datumsfelder als Date, damit `snapshot` mit dem
 * nächsten Lesen übereinstimmt. Nicht geschriebene Felder bleiben, wie sie gelesen wurden.
 */
function contractStoredRecord_(record, writtenFields) {
  return sheetDates.recordToCells('Vertraege', record, writtenFields);
}

function handleTenantChange(ss, payload) {
  const configuredToken = PropertiesService.getScriptProperties().getProperty('CONTRACT_WRITE_TOKEN');
  if (!configuredToken || !constantTimeEquals_(payload.token, configuredToken)) {
    throw contractWriteFailure('CONTRACT_WRITE_FORBIDDEN', 'Der Zugangsschlüssel für Vertragsänderungen ist falsch. Bitte prüfen und erneut speichern.', null, 'token');
  }
  const contractSheet = ss.getSheetByName('Vertraege');
  const partySheet = ss.getSheetByName('Vertragsparteien');
  const peopleSheet = ss.getSheetByName('Personen');
  const unitSheet = ss.getSheetByName('Einheiten');
  const protocolSheet = ss.getSheetByName('MieterwechselProtokoll');
  if (!contractSheet || !partySheet || !peopleSheet || !unitSheet || !protocolSheet) {
    throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Mieterwechsel nicht vorbereitet');
  }

  const contractRows = contractSheet.getDataRange().getValues();
  if (!contractRows.length) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Blatt Vertraege ohne Kopfzeile');
  const contractHeaders = contractRows[0].map(String);
  const contractRecords = contractRows.slice(1).map(row => {
    const item = {};
    contractHeaders.forEach((header, index) => { item[header] = row[index]; });
    return item;
  });
  const oldId = String(payload.vertrag_id || '').trim();
  const input = payload.data || {};
  const newId = String(input.vertrag_id || '').trim();
  if (!oldId || !newId) throw contractWriteFailure('TENANT_CHANGE_ID_MISSING', 'Interner Fehler: Vertrags-IDs fehlen. Bitte die App neu laden.');
  if (oldId === newId) throw contractWriteFailure('TENANT_CHANGE_ID_CONFLICT', 'Interner Fehler: Die neue Vertrags-ID gleicht der alten. Bitte die App neu laden.');

  const oldMatches = contractRecords.map((item, index) => String(item.vertrag_id) === oldId ? index : -1).filter(index => index >= 0);
  if (oldMatches.length !== 1) throw contractWriteFailure('TENANT_CHANGE_SOURCE_NOT_UNIQUE', 'Der bisherige Vertrag ist im Blatt Vertraege nicht eindeutig zu finden. Bitte den Administrator informieren.');
  const oldIndex = oldMatches[0];
  const current = contractRecords[oldIndex];
  ['vertrag_id', 'einheit_id', 'start_datum', 'end_datum', 'aktiv'].forEach(header => {
    if (contractHeaders.indexOf(header) < 0) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Vertraege');
  });
  const protocolRows = protocolSheet.getDataRange().getValues();
  if (!protocolRows.length) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Blatt MieterwechselProtokoll ohne Kopfzeile');
  const protocolHeaders = protocolRows[0].map(String);
  contractService.tenantChangeProtocolHeaders.forEach(header => {
    if (protocolHeaders.indexOf(header) < 0) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt MieterwechselProtokoll');
  });
  const protocolRecords = protocolRows.slice(1).map(row => {
    const item = {};
    protocolHeaders.forEach((header, index) => { item[header] = row[index]; });
    return item;
  });
  const newMatches = contractRecords.map((item, index) => String(item.vertrag_id) === newId ? index : -1).filter(index => index >= 0);

  // A completed request is safe to replay. A different payload with the same
  // new ID is a conflict and must never create a second historical branch.
  if (newMatches.length) {
    if (newMatches.length !== 1) throw contractWriteFailure('TENANT_CHANGE_ID_CONFLICT', 'Die neue Vertrags-ID ist bereits mehrfach vergeben. Bitte die App neu laden und erneut speichern.');
    const existing = contractRecords[newMatches[0]];
    let candidate;
    try {
      // The predecessor is closed after the first write. Reset that derived
      // field so a retry with omitted end_datum has the same input defaults.
      candidate = contractService.prepareTenantChange(Object.assign({}, current, { end_datum: '' }), input);
    } catch (error) {
      throw contractWriteFailure('TENANT_CHANGE_ID_CONFLICT', 'Die neue Vertrags-ID ist bereits mit anderen Daten vergeben. Bitte die App neu laden und erneut speichern.');
    }
    const dateFields = ['start_datum', 'end_datum', 'letzte_anpassung'];
    const compareFields = ['einheit_id', 'hauptperson_id', 'start_datum', 'end_datum', 'mietmodell',
      'erhoehungs_typ', 'letzte_anpassung', 'soll_kaltmiete', 'soll_nebenkosten', 'soll_gesamt',
      'kaution_soll', 'kaution_ist', 'zahlungsziel_typ', 'zahlungsziel_wert', 'vertragsdokument_url',
      'sondervereinbarungen_url', 'vertrag_hinweis', 'nk_betriebskosten', 'nk_heizung_warmwasser',
      'index_basis_monat', 'index_basis_wert', 'index_reihe'];
    const normalize = (field, value) => {
      if (contractService.blank(value)) return '';
      if (dateFields.indexOf(field) >= 0) {
        try { return contractService.iso(contractService.date(value)); } catch (error) { return String(value).trim(); }
      }
      return value;
    };
    const sameContract = compareFields.every(field => contractService.same(normalize(field, existing[field]), normalize(field, candidate[field])));
    const requestedParties = Array.isArray(payload.parteien) ? payload.parteien : [{
      person_id: candidate.hauptperson_id, rolle: 'Hauptmieter', ordnet: 1, vollmacht: false
    }];
    const partySignature = normalizeTenantChangeParties(requestedParties);
    const requestFingerprint = tenantChangeRequestFingerprint(oldId, input, partySignature, payload.neue_personen);
    const protocol = protocolRecords.find(row => String(row.vertrag_neu_id) === newId);
    const sameProtocol = protocol && String(protocol.request_fingerprint) === requestFingerprint;
    const existingPartyRows = getSheetData_(partySheet).filter(row => String(row.vertrag_id) === newId);
    const sameParties = JSON.stringify(normalizeTenantChangeParties(existingPartyRows)) === JSON.stringify(partySignature);
    if (sameProtocol || (!protocol && sameContract && sameParties)) {
      return { status: 'success', message: 'Mieterwechsel war bereits gespeichert.', bereits_vorhanden: true,
        vertrag_alt: current, vertrag_neu: existing };
    }
    throw contractWriteFailure('TENANT_CHANGE_ID_CONFLICT', 'Die neue Vertrags-ID ist bereits mit anderen Daten vergeben. Bitte die App neu laden und erneut speichern.');
  }

  if (payload.erwarteter_stand !== contractService.snapshot(current)) {
    throw contractWriteFailure('TENANT_CHANGE_STALE', 'Der bisherige Vertrag wurde inzwischen geändert. Bitte die App neu laden und erneut speichern.');
  }
  if (!contractService.isCurrentlyActive(current)) {
    throw contractWriteFailure('TENANT_CHANGE_SOURCE_INACTIVE', 'Der bisherige Vertrag ist nicht mehr aktiv. Für eine leerstehende Einheit bitte eine Neuvermietung anlegen.');
  }

  let next;
  try {
    next = contractService.prepareTenantChange(current, input);
  } catch (error) {
    throw contractWriteFailure('TENANT_CHANGE_INVALID', String(error.message || error), null, error.field);
  }

  const newStart = contractService.iso(contractService.date(next.start_datum));
  let oldStart;
  try {
    oldStart = contractService.iso(contractService.date(current.start_datum));
  } catch (error) {
    throw contractWriteFailure('TENANT_CHANGE_SOURCE_INVALID', 'Beim bisherigen Vertrag fehlt ein gültiger Mietbeginn. Bitte die Zeile im Blatt Vertraege prüfen.');
  }
  let oldEnd = '';
  try {
    oldEnd = contractService.blank(current.end_datum) ? '' : contractService.iso(contractService.date(current.end_datum));
  } catch (error) {
    throw contractWriteFailure('TENANT_CHANGE_SOURCE_INVALID', 'Beim bisherigen Vertrag ist das Mietende nicht lesbar. Bitte die Zeile im Blatt Vertraege prüfen.');
  }
  if (oldEnd && newStart <= oldEnd) {
    throw contractWriteFailure('CONTRACT_PERIOD_OVERLAP', 'Der neue Mietbeginn liegt vor dem Ende des bisherigen Vertrags. Bitte den Mietbeginn prüfen.', null, 'start_datum');
  }
  if (String(next.einheit_id) !== String(current.einheit_id)) {
    throw contractWriteFailure('TENANT_CHANGE_UNIT_MISMATCH', 'Beim Mieterwechsel muss der neue Vertrag dieselbe Einheit haben wie der bisherige. Bitte die Einheit prüfen.');
  }
  const knownUnits = getSheetData_(unitSheet);
  if (!knownUnits.some(unit => String(unit.einheit_id).trim() === String(next.einheit_id).trim())) {
    throw contractWriteFailure('TENANT_CHANGE_UNIT_UNKNOWN', 'Die Einheit ist nicht mehr vorhanden. Bitte die App neu laden.');
  }

  const closedEnd = oldEnd || contractService.iso(new Date(contractService.date(newStart).getTime() - 24 * 60 * 60 * 1000));
  const closed = Object.assign({}, current, {
    end_datum: closedEnd,
    aktiv: contractService.isCurrentlyActive({ start_datum: current.start_datum, end_datum: closedEnd, aktiv: current.aktiv })
  });
  const proposed = contractRecords.map((item, index) => index === oldIndex ? closed : item).concat([next]);
  const periodResult = contractService.validateContractPeriods(proposed.filter(item => String(item.einheit_id) === String(current.einheit_id)));
  if (!periodResult.valid) {
    throw contractWriteFailure('CONTRACT_PERIOD_INVALID', 'Der Mieterwechsel würde sich mit einem anderen Vertrag der Einheit überschneiden. Bitte Mietbeginn und Mietende prüfen.', periodResult.errors);
  }

  const resolved = resolveNewContractParties_(peopleSheet, payload, next, newId, 'TENANT_CHANGE');
  const parties = resolved.parties;
  const requestFingerprint = tenantChangeRequestFingerprint(oldId, input, resolved.signature, payload.neue_personen);

  const partyRows = partySheet.getDataRange().getValues();
  if (!partyRows.length) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Blatt Vertragsparteien ohne Kopfzeile');
  const partyHeaders = partyRows[0].map(String);
  ['vertrag_id', 'person_id', 'rolle'].forEach(header => {
    if (partyHeaders.indexOf(header) < 0) throw contractSetupFailure_('TENANT_CHANGE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Vertragsparteien');
  });
  const contractRowNumber = contractSheet.getLastRow() + 1;
  const partyRowNumber = partySheet.getLastRow() + 1;
  const protocolRowNumber = protocolSheet.getLastRow() + 1;
  const personRowNumber = peopleSheet.getLastRow() + 1;
  const personValues = newPersonRowValues_(resolved);
  const oldEndCell = contractSheet.getRange(oldIndex + 2, contractHeaders.indexOf('end_datum') + 1);
  const oldActiveCell = contractSheet.getRange(oldIndex + 2, contractHeaders.indexOf('aktiv') + 1);
  const previous = {
    end: { value: oldEndCell.getValue(), formula: oldEndCell.getFormula ? oldEndCell.getFormula() : '',
      format: oldEndCell.getNumberFormat() },
    active: { value: oldActiveCell.getValue(), formula: oldActiveCell.getFormula ? oldActiveCell.getFormula() : '' }
  };
  const contractValues = contractHeaders.map(header => next[header] === undefined ? '' : contractSheetValue_(header, next[header]));
  const partyValues = parties.map(party => partyHeaders.map(header => party[header] === undefined ? '' : party[header]));
  const protocolRecord = {
    mieterwechsel_id: Utilities.getUuid(), vertrag_alt_id: oldId, vertrag_neu_id: newId,
    request_fingerprint: requestFingerprint, erfasst_am: new Date().toISOString()
  };
  const protocolValues = sheetDates.rowToCells('MieterwechselProtokoll', protocolHeaders,
    protocolHeaders.map(header => protocolRecord[header] === undefined ? '' : protocolRecord[header]));
  try {
    oldEndCell.setValue(contractSheetValue_('end_datum', closed.end_datum));
    oldEndCell.setNumberFormat(sheetDates.FORMATS.date);
    oldActiveCell.setValue(closed.aktiv);
    if (personValues.length) peopleSheet.getRange(personRowNumber, 1, personValues.length, resolved.peopleHeaders.length).setValues(personValues);
    contractSheet.getRange(contractRowNumber, 1, 1, contractHeaders.length).setValues([contractValues]);
    applySheetDateFormats(contractSheet, 'Vertraege', contractHeaders, contractRowNumber, 1);
    partySheet.getRange(partyRowNumber, 1, partyValues.length, partyHeaders.length).setValues(partyValues);
    protocolSheet.getRange(protocolRowNumber, 1, 1, protocolHeaders.length).setValues([protocolValues]);
    applySheetDateFormats(protocolSheet, 'MieterwechselProtokoll', protocolHeaders, protocolRowNumber, 1);
    SpreadsheetApp.flush();
  } catch (error) {
    oldEndCell.setValue(previous.end.formula || previous.end.value);
    oldEndCell.setNumberFormat(previous.end.format);
    oldActiveCell.setValue(previous.active.formula || previous.active.value);
    protocolSheet.getRange(protocolRowNumber, 1, 1, protocolHeaders.length).clearContent();
    partySheet.getRange(partyRowNumber, 1, partyValues.length, partyHeaders.length).clearContent();
    contractSheet.getRange(contractRowNumber, 1, 1, contractHeaders.length).clearContent();
    if (personValues.length) peopleSheet.getRange(personRowNumber, 1, personValues.length, resolved.peopleHeaders.length).clearContent();
    throw error;
  }

  let viewWarning = '';
  try { updateAktiveMieterView(); } catch (error) { viewWarning = error && error.message ? error.message : String(error); }
  const warnings = periodResult.warnings || [];
  return { status: 'success', message: 'Mieterwechsel gespeichert.', vertrag_alt: contractStoredRecord_(closed, ['end_datum']), vertrag_neu: contractStoredRecord_(next),
    parteien: parties, neue_personen: resolved.newPersons, warnings, view_warning: viewWarning };
}

/** Zeilen für neue Personen; Text mit Apostroph, damit Sheets IDs wie `0012` nicht umdeutet. */
function newPersonRowValues_(resolved) {
  return resolved.newPersons.map(person => resolved.peopleHeaders.map(header =>
    person[header] === undefined ? '' : "'" + person[header]));
}

/**
 * Neuvermietung einer leerstehenden Einheit (P6.7c, ab Backend 4.8.20): legt einen Vertrag
 * ohne Vorgänger an. Abgelehnt, wenn die Einheit einen laufenden Vertrag hat (dafür gibt es
 * den Mieterwechsel) oder sich der Zeitraum mit einem anderen Vertrag der Einheit
 * überschneidet. Leerstands-Platzhalter zählen nicht. Läuft im doPost-Lock; eine
 * identische Wiederholung ist ohne zweiten Vertrag erfolgreich.
 */
function handleNewLease(ss, payload) {
  const configuredToken = PropertiesService.getScriptProperties().getProperty('CONTRACT_WRITE_TOKEN');
  if (!configuredToken || !constantTimeEquals_(payload.token, configuredToken)) {
    throw contractWriteFailure('CONTRACT_WRITE_FORBIDDEN', 'Der Zugangsschlüssel für Vertragsänderungen ist falsch. Bitte prüfen und erneut speichern.', null, 'token');
  }
  const contractSheet = ss.getSheetByName('Vertraege');
  const partySheet = ss.getSheetByName('Vertragsparteien');
  const peopleSheet = ss.getSheetByName('Personen');
  const unitSheet = ss.getSheetByName('Einheiten');
  const protocolSheet = ss.getSheetByName('MieterwechselProtokoll');
  if (!contractSheet || !partySheet || !peopleSheet || !unitSheet || !protocolSheet) {
    throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Vertragsanlage nicht vorbereitet');
  }
  const contractRows = contractSheet.getDataRange().getValues();
  if (!contractRows.length) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Blatt Vertraege ohne Kopfzeile');
  const contractHeaders = contractRows[0].map(String);
  ['vertrag_id', 'einheit_id', 'hauptperson_id', 'start_datum', 'end_datum', 'aktiv'].forEach(header => {
    if (contractHeaders.indexOf(header) < 0) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Vertraege');
  });
  const contractRecords = contractRows.slice(1).map(row => {
    const item = {};
    contractHeaders.forEach((header, index) => { item[header] = row[index]; });
    return item;
  });
  const protocolRows = protocolSheet.getDataRange().getValues();
  if (!protocolRows.length) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Blatt MieterwechselProtokoll ohne Kopfzeile');
  const protocolHeaders = protocolRows[0].map(String);
  contractService.tenantChangeProtocolHeaders.forEach(header => {
    if (protocolHeaders.indexOf(header) < 0) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt MieterwechselProtokoll');
  });

  const input = payload.data || {};
  const newId = String(input.vertrag_id || '').trim();
  if (!newId) throw contractWriteFailure('NEW_LEASE_ID_MISSING', 'Interner Fehler: Die neue Vertrags-ID fehlt. Bitte die App neu laden.');
  const partySignature = normalizeTenantChangeParties(Array.isArray(payload.parteien) ? payload.parteien : [{
    person_id: input.hauptperson_id, rolle: 'Hauptmieter', ordnet: 1, vollmacht: false
  }]);
  const requestFingerprint = tenantChangeRequestFingerprint('', input, partySignature, payload.neue_personen);

  const newMatches = contractRecords.filter(item => String(item.vertrag_id).trim() === newId);
  if (newMatches.length) {
    const protocol = protocolRows.slice(1).find(row => String(row[protocolHeaders.indexOf('vertrag_neu_id')]).trim() === newId);
    if (newMatches.length === 1 && protocol && String(protocol[protocolHeaders.indexOf('request_fingerprint')]) === requestFingerprint) {
      return { status: 'success', message: 'Neuvermietung war bereits gespeichert.', bereits_vorhanden: true, vertrag_neu: newMatches[0] };
    }
    throw contractWriteFailure('NEW_LEASE_ID_CONFLICT', 'Die Vertrags-ID ' + newId + ' ist inzwischen vergeben. Bitte die App neu laden und den Vertrag erneut anlegen.');
  }

  let next;
  try {
    next = contractService.prepareNewLease(input);
  } catch (error) {
    throw contractWriteFailure('NEW_LEASE_INVALID', String(error.message || error), null, error.field);
  }
  const unitId = String(next.einheit_id).trim();
  if (!getSheetData_(unitSheet).some(unit => String(unit.einheit_id).trim() === unitId)) {
    throw contractWriteFailure('NEW_LEASE_UNIT_UNKNOWN', 'Die Einheit ist nicht mehr vorhanden. Bitte die App neu laden.', null, 'einheit_id');
  }
  const unitContracts = contractService.unitContracts(contractRecords, unitId);
  const running = unitContracts.find(item => contractService.isCurrentlyActive(item));
  if (running) {
    throw contractWriteFailure('NEW_LEASE_UNIT_OCCUPIED', 'Die Einheit hat einen laufenden Vertrag (' + running.vertrag_id +
      '). Für einen neuen Mieter bitte den Mieterwechsel verwenden.');
  }
  const periodResult = contractService.validateContractPeriods(unitContracts.concat([next]));
  if (!periodResult.valid) {
    throw contractWriteFailure('CONTRACT_PERIOD_INVALID', 'Der neue Vertrag überschneidet sich mit einem anderen Vertrag der Einheit. Bitte Mietbeginn und Mietende prüfen.', periodResult.errors);
  }

  const resolved = resolveNewContractParties_(peopleSheet, payload, next, newId, 'NEW_LEASE');
  const partyRows = partySheet.getDataRange().getValues();
  if (!partyRows.length) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Blatt Vertragsparteien ohne Kopfzeile');
  const partyHeaders = partyRows[0].map(String);
  ['vertrag_id', 'person_id', 'rolle'].forEach(header => {
    if (partyHeaders.indexOf(header) < 0) throw contractSetupFailure_('NEW_LEASE_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Vertragsparteien');
  });

  const contractRowNumber = contractSheet.getLastRow() + 1;
  const partyRowNumber = partySheet.getLastRow() + 1;
  const protocolRowNumber = protocolSheet.getLastRow() + 1;
  const personRowNumber = peopleSheet.getLastRow() + 1;
  const personValues = newPersonRowValues_(resolved);
  const contractValues = contractHeaders.map(header => next[header] === undefined ? '' : contractSheetValue_(header, next[header]));
  const partyValues = resolved.parties.map(party => partyHeaders.map(header => party[header] === undefined ? '' : party[header]));
  const protocolRecord = {
    mieterwechsel_id: Utilities.getUuid(), vertrag_alt_id: '', vertrag_neu_id: newId,
    request_fingerprint: requestFingerprint, erfasst_am: new Date().toISOString()
  };
  const protocolValues = sheetDates.rowToCells('MieterwechselProtokoll', protocolHeaders,
    protocolHeaders.map(header => protocolRecord[header] === undefined ? '' : protocolRecord[header]));
  try {
    if (personValues.length) peopleSheet.getRange(personRowNumber, 1, personValues.length, resolved.peopleHeaders.length).setValues(personValues);
    contractSheet.getRange(contractRowNumber, 1, 1, contractHeaders.length).setValues([contractValues]);
    applySheetDateFormats(contractSheet, 'Vertraege', contractHeaders, contractRowNumber, 1);
    partySheet.getRange(partyRowNumber, 1, partyValues.length, partyHeaders.length).setValues(partyValues);
    protocolSheet.getRange(protocolRowNumber, 1, 1, protocolHeaders.length).setValues([protocolValues]);
    applySheetDateFormats(protocolSheet, 'MieterwechselProtokoll', protocolHeaders, protocolRowNumber, 1);
    SpreadsheetApp.flush();
  } catch (error) {
    protocolSheet.getRange(protocolRowNumber, 1, 1, protocolHeaders.length).clearContent();
    partySheet.getRange(partyRowNumber, 1, partyValues.length, partyHeaders.length).clearContent();
    contractSheet.getRange(contractRowNumber, 1, 1, contractHeaders.length).clearContent();
    if (personValues.length) peopleSheet.getRange(personRowNumber, 1, personValues.length, resolved.peopleHeaders.length).clearContent();
    throw error;
  }

  let viewWarning = '';
  try { updateAktiveMieterView(); } catch (error) { viewWarning = error && error.message ? error.message : String(error); }
  return { status: 'success', message: 'Neuvermietung gespeichert.', vertrag_neu: contractStoredRecord_(next), parteien: resolved.parties,
    neue_personen: resolved.newPersons, warnings: periodResult.warnings || [], view_warning: viewWarning };
}

function handleContractWrite(ss, payload) {
  const configuredToken = PropertiesService.getScriptProperties().getProperty('CONTRACT_WRITE_TOKEN');
  if (!configuredToken || !constantTimeEquals_(payload.token, configuredToken)) throw contractWriteFailure('CONTRACT_WRITE_FORBIDDEN', 'Der Zugangsschlüssel für Vertragsänderungen ist falsch. Bitte prüfen und erneut speichern.', null, 'token');
  const sheet = ss.getSheetByName('Vertraege');
  const history = ss.getSheetByName('Mietanpassungen');
  if (!sheet || !history) throw contractSetupFailure_('CONTRACT_SCHEMA_MISSING', 'Blatt Vertraege oder Mietanpassungen fehlt');
  const rows = sheet.getDataRange().getValues();
  const headers = rows[0].map(String);
  const idColumn = headers.indexOf('vertrag_id');
  const matches = rows.map((row, index) => index > 0 && String(row[idColumn]) === String(payload.vertrag_id) ? index : -1).filter(index => index > 0);
  if (matches.length !== 1) throw new Error('Der Vertrag ist im Blatt Vertraege nicht eindeutig zu finden. Bitte den Administrator informieren.');
  const rowIndex = matches[0];
  const current = {};
  headers.forEach((header, index) => { current[header] = rows[rowIndex][index]; });
  if (payload.erwarteter_stand !== contractService.snapshot(current)) throw contractWriteFailure('CONTRACT_STALE', 'Der Vertrag wurde inzwischen an anderer Stelle geändert. Bitte die App neu laden und die Änderung erneut eintragen.');
  const input = payload.data || {};
  const isIndex = payload.typ === 'INDEX_ANWENDEN';
  const unit = getSheetData_(ss.getSheetByName('Einheiten')).find(item => String(item.einheit_id) === String(current.einheit_id));
  const patch = isIndex
    ? contractService.prepareIndex(current, input, unit)
    : contractService.preparePatch(current, input);
  if (isIndex && !contractService.isCurrentlyActive(current)) throw new Error('Die Indexanpassung ist nur bei einem aktiven Vertrag möglich.');
  const rentChanged = String(patch.soll_kaltmiete) !== String(current.soll_kaltmiete);
  if (!isIndex && rentChanged && current.soll_kaltmiete !== '' && current.soll_kaltmiete != null) {
    patch.letzte_anpassung = contractService.iso(contractService.date(new Date()));
  }
  // Write real changes only; a save without changes must not create a history entry.
  Object.keys(patch).forEach(key => { if (contractService.same(patch[key], current[key])) delete patch[key]; });
  if (!Object.keys(patch).length) throw new Error('Keine Änderungen zu speichern.');
  const keys = Object.keys(patch);
  keys.forEach(key => { if (headers.indexOf(key) < 0) throw contractSetupFailure_('CONTRACT_SCHEMA_MISSING', 'Spalte ' + key + ' fehlt im Blatt Vertraege'); });
  const historyHeaders = history.getRange(1, 1, 1, history.getLastColumn()).getValues()[0];
  contractService.historyHeaders.forEach(header => {
    if (!historyHeaders.includes(header)) throw contractSetupFailure_('CONTRACT_SCHEMA_MISSING', 'Spalte ' + header + ' fehlt im Blatt Mietanpassungen');
  });
  const next = Object.assign({}, current, patch);
  const entry = {
    anpassung_id: Utilities.getUuid(), vertrag_id: current.vertrag_id,
    art: isIndex ? 'INDEX' : 'STAMMDATEN', erfasst_am: new Date().toISOString(),
    wirksam_ab: isIndex ? input.wirksam_ab : '', zugang_datum: isIndex ? input.zugang_datum : '',
    erklaerung_url: isIndex ? input.erklaerung_url : '',
    index_neu_monat: isIndex ? input.index_neu_monat : '', index_neu_wert: isIndex ? input.index_neu_wert : '',
    index_reihe: next.index_reihe || '', vorher_json: contractService.snapshot(current), nachher_json: contractService.snapshot(next)
  };
  // Sheets has no transactions. Restore only touched cells (including formulas) on failure.
  const previousCells = keys.map(key => {
    const cell = sheet.getRange(rowIndex + 1, headers.indexOf(key) + 1);
    return { cell: cell, value: cell.getValue(), formula: cell.getFormula(), format: cell.getNumberFormat(), date: sheetDates.kind('Vertraege', key) === 'date' };
  });
  const historyRow = history.getLastRow() + 1;
  try {
    keys.forEach((key, index) => {
      const value = patch[key];
      previousCells[index].cell.setValue(typeof value === 'string' && value.startsWith('=') ? "'" + value : contractSheetValue_(key, value));
      if (previousCells[index].date) previousCells[index].cell.setNumberFormat(sheetDates.FORMATS.date);
    });
    history.getRange(historyRow, 1, 1, historyHeaders.length).setValues([sheetDates.rowToCells('Mietanpassungen', historyHeaders,
      historyHeaders.map(header => entry[header] === undefined ? '' : entry[header]))]);
    applySheetDateFormats(history, 'Mietanpassungen', historyHeaders, historyRow, 1);
    SpreadsheetApp.flush();
  } catch (error) {
    previousCells.forEach(previous => {
      previous.cell.setValue(previous.formula || previous.value);
      if (previous.date) previous.cell.setNumberFormat(previous.format);
    });
    history.getRange(historyRow, 1, 1, historyHeaders.length).clearContent();
    throw error;
  }
  let viewWarning = '';
  try { updateAktiveMieterView(); } catch (error) { viewWarning = error && error.message ? error.message : String(error); }
  return { status: 'success', vertrag: contractStoredRecord_(next, keys), anpassung: entry, view_warning: viewWarning };
}
