import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createDatedMockFixtures } from './mock-dated-fixtures.mjs';
import { baselineRentalFixture, tenantChangeFixture } from './mock-rental-fixtures.mjs';

const port = Number(process.env.PORT || 8787);
const paymentRulesSource = readFileSync(new URL('../apps-script/PaymentRules.js', import.meta.url), 'utf8');
const sheetDatesSource = readFileSync(new URL('../apps-script/SheetDates.js', import.meta.url), 'utf8');
const paymentRules = new Function(`${paymentRulesSource}; return paymentRules;`)();
const contractServiceSource = readFileSync(new URL('../apps-script/ContractService.js', import.meta.url), 'utf8');
const contractsSource = readFileSync(new URL('../apps-script/Contracts.gs', import.meta.url), 'utf8');
const constantTimeEqualsSource = readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8')
  .match(/function constantTimeEquals_\([\s\S]*?\n}\n/)[0];

const rent = (zahlung_id, vertrag_id, mietmonat, betrag, datum, art = 'Miete', extra = {}) => ({
  zahlung_id, vertrag_id, mietmonat, betrag, datum, art, ...extra
});
// Weitere Häuser und Stände relativ zu einem gemeinsamen Stichtag beim Start des Mocks.
const { mockNow, consumptionFixture, moreHousesFixture } = createDatedMockFixtures();

const state = {
  Objekte: [{
    objekt_id: 'TEST', bezeichnung: 'TEST · Entenhausen',
    kappungsgrenze_prozent: 15,
    kappungsgrenze_gueltig_ab: '2026-01-01',
    kappungsgrenze_gueltig_bis: '2028-12-31',
    kappungsgrenze_quelle: 'Synthetische TEST-Konfiguration',
    vergleichsmiete_monatlich: 720,
    vergleichsmiete_pro_qm: 12.5,
    gewerbe_pruefung_intervall_jahre: 5
  }, ...moreHousesFixture.objekte],
  Einheiten: [
    ...baselineRentalFixture.einheiten,
    ...tenantChangeFixture.einheiten,
    { einheit_id: 'TEST_Allgemein', objekt_id: 'TEST', typ: 'Allgemein', nummer: 'Allgemein' },
    ...moreHousesFixture.einheiten
  ],
  Personen: [
    ...baselineRentalFixture.personen,
    ...tenantChangeFixture.personen,
    ...moreHousesFixture.personen
  ],
  Vertraege: [
    ...baselineRentalFixture.vertraege,
    ...tenantChangeFixture.vertraege,
    ...moreHousesFixture.vertraege
  ],
  Vertragsparteien: [
    ...baselineRentalFixture.vertragsparteien,
    ...tenantChangeFixture.vertragsparteien,
    ...moreHousesFixture.vertragsparteien
  ],
  Zaehler: consumptionFixture.zaehler,
  Zaehlerstaende: consumptionFixture.zaehlerstaende,
  Zahlungen: [
    ...baselineRentalFixture.zahlungen,
    rent('D_2026_01', 'TEST_V1', '2026-01', 650, '2026-01-05'),
    rent('D_2026_02', 'TEST_V1', '2026-02', 150, '2026-11-11'),
    rent('D_2026_03', 'TEST_V1', '2026-03', 650, '2026-03-05'),
    rent('D_2026_04', 'TEST_V1', '2026-04', 650, '2026-04-05'),
    rent('D_2026_05', 'TEST_V1', '2026-05', 650, '2026-05-05'),
    rent('D_2026_06', 'TEST_V1', '2026-06', 650, '2026-06-05'),
    rent('D_2026_07', 'TEST_V1', '2026-07', 650, '2026-07-05'),
    rent('D_2026_08', 'TEST_V1', '2026-08', 650, '2026-08-05'),
    rent('D_2026_09', 'TEST_V1', '2026-09', 650, '2026-09-05'),
    rent('D_2026_10', 'TEST_V1', '2026-10', 650, '2026-10-05'),
    rent('D_KAUTION', 'TEST_V1', '', 1200, '2026-01-03', 'Kaution'),
    ...Array.from({ length: 11 }, (_, index) => rent(`M_2026_${index + 1}`, 'TEST_V2', `2026-${String(index + 1).padStart(2, '0')}`, 900, index === 4 ? '2026-05-20' : `2026-${String(index + 1).padStart(2, '0')}-04`)),
    rent('M_KAUTION', 'TEST_V2', '', 2000, '2026-01-02', 'Kaution'),
    rent('G_01', 'TEST_V4', '2026-01', 1450, '2026-01-04'),
    rent('G_02', 'TEST_V4', '2026-02', 1450, '2026-02-04'),
    rent('G_03', 'TEST_V4', '2026-03', 1450, '2026-03-04'),
    rent('G_04', 'TEST_V4', '2026-04', 700, '2026-05-12'),
    rent('G_05', 'TEST_V4', '2026-05', 1450, '2026-05-20'),
    rent('G_06', 'TEST_V4', '2026-06', 1450, '2026-06-20'),
    rent('G_08', 'TEST_V4', '2026-08', 1450, '2026-08-20'),
    rent('G_09', 'TEST_V4', '2026-09', 1450, '2026-09-20'),
    rent('G_10', 'TEST_V4', '2026-10', 1450, '2026-10-20'),
    rent('G_11', 'TEST_V4', '2026-11', 1450, '2026-11-11'),
    rent('G_KAUTION', 'TEST_V4', '', 2000, '2026-01-02', 'Kaution'),
    rent('GUS_01', 'TEST_V5', '2026-01', 600, '2026-01-05'),
    rent('GUS_02', 'TEST_V5', '2026-02', 500, '2026-02-05'),
    rent('GUS_NACH', 'TEST_V5', '2026-02', 250, '2026-03-01', 'Nachzahlung'),
    rent('GUS_ERST', 'TEST_V5', '2026-03', -100, '2026-03-20', 'Erstattung'),
    rent('GUS_KAUTION', 'TEST_V5', '', 2000, '2026-01-02', 'Kaution'),
    rent('TICK_01', 'TEST_V6', '2026-01', 400, '2026-01-05'),
    rent('TRICK_01', 'TEST_V6', '2026-01', 400, '2026-01-05'),
    rent('TICK_02', 'TEST_V6', '2026-02', 800, '2026-02-20'),
    rent('TICK_KAUTION', 'TEST_V6', '', 1000, '2026-01-02', 'Kaution'),
    ...tenantChangeFixture.zahlungen,
    ...moreHousesFixture.zahlungen
  ],
  Haustechnik: [],
  'MieterhöhungsPrüfungen': [],
  MieterwechselProtokoll: [],
  Mietanpassungen: [],
  _view_aktive_mieter: [1, 2, 3, 4, 5, 6].map(index => ({ objekt_id: 'TEST', einheit_id: `TEST_WE_0${index}`, vertrag_id: `TEST_V${index}`, mieter_name: ['Donald Duck', 'Mickey Mouse', 'Daisy Duck', 'Dagobert Duck', 'Gustav Gans', 'Tick Duck / Trick Duck'][index - 1], soll_gesamt: [650, 900, 750, 1450, 500, 800][index - 1] })).concat({ objekt_id: 'TEST', einheit_id: 'TEST_WE_07', vertrag_id: '', mieter_name: 'Leerstand', soll_gesamt: 0 }, tenantChangeFixture.activeViewRow, ...moreHousesFixture.activeViewRows),
  _view_verbrauch_monat: consumptionFixture._view_verbrauch_monat,
  _view_verbrauch_jahr: consumptionFixture._view_verbrauch_jahr,
  _view_verbrauch_audit: consumptionFixture._view_verbrauch_audit,
  _view_verbrauch_bilanz_jahr: consumptionFixture._view_verbrauch_bilanz_jahr
};

function json(response, status = 200) {
  return JSON.stringify(response);
}

function readView(view) {
  if (view === 'dashboard') return { _view_aktive_mieter: state._view_aktive_mieter };
  if (view === 'verbrauch') return {
    _view_verbrauch_monat: state._view_verbrauch_monat,
    _view_verbrauch_jahr: state._view_verbrauch_jahr,
    _view_verbrauch_audit: state._view_verbrauch_audit,
    _view_verbrauch_bilanz_jahr: state._view_verbrauch_bilanz_jahr
  };
  if (view === 'zaehlerstaende') return { Zaehlerstaende: state.Zaehlerstaende };
  if (view === 'vertrag_capabilities') return {
    backend_version: '4.8.17-mock',
    access_protected: false,
    access_role: 'admin',
    contract_writes: true,
    tenant_change_writes: true,
    new_lease_writes: true,
    rent_change_writes: true,
    rent_increase_review_writes: true,
    payment_writes: true,
    payment_schema_ready: true,
    payment_schema_missing: [],
    stammdaten_view: true
  };
  // Wie Sheets: jede Zeile hat alle Spalten des Blatts, leere als ''.
  const complete = (name, rows) => SHEET_HEADERS[name]
    ? rows.map(row => ({ ...Object.fromEntries(SHEET_HEADERS[name].map(key => [key, ''])), ...row })) : rows;
  return Object.fromEntries(Object.entries(state).filter(([key]) => !key.startsWith('_')).map(([key, rows]) => [key, complete(key, rows)]));
}

function addMonths(dateText, months) {
  const [year, month, day] = String(dateText).split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return [target.getUTCFullYear(), String(target.getUTCMonth() + 1).padStart(2, '0'), String(Math.min(day, lastDay)).padStart(2, '0')].join('-');
}

function normalizeReviewDate(value, fallback, today) {
  const text = String(value || '').trim();
  if (!text) return addMonths(fallback, 12);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new Error('Wiedervorlage muss ein gültiges Datum sein.');
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text || text < today) {
    throw new Error('Wiedervorlage muss ein gültiges zukünftiges Datum sein.');
  }
  return text;
}

function saveRentIncreaseReview(payload) {
  const contractId = String(payload?.vertrag_id || '').trim();
  const action = String(payload?.aktion || 'ABSCHLIESSEN').toUpperCase();
  const signature = String(payload?.signatur || '').trim();
  if (!contractId) return { status: 'error', code: 'RENT_REVIEW_CONTRACT_MISSING', message: 'Vertrag für Prüfabschluss fehlt.' };
  if (action === 'ABSCHLIESSEN' && !signature) return { status: 'error', code: 'RENT_REVIEW_SIGNATURE_MISSING', message: 'Die Prüfsignatur fehlt.' };
  if (!['ABSCHLIESSEN', 'WIEDER_OEFFNEN'].includes(action)) return { status: 'error', code: 'RENT_REVIEW_ACTION_INVALID', message: 'Unbekannte Aktion für den Prüfstatus.' };
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const review = {
    pruefung_id: `VERTRAG:${contractId}`,
    vertrag_id: contractId,
    signatur: action === 'ABSCHLIESSEN' ? signature : '',
    status: action === 'ABSCHLIESSEN' ? 'ERLEDIGT' : 'OFFEN',
    erledigt_am: action === 'ABSCHLIESSEN' ? now.toISOString() : '',
    wiedervorlage_ab: action === 'ABSCHLIESSEN' ? normalizeReviewDate(payload?.wiedervorlage_ab, day, day) : '',
    erfasst_von: 'Mock Admin',
    notiz: String(payload?.notiz || '').trim().slice(0, 500),
    aktualisiert_am: now.toISOString()
  };
  const index = state['MieterhöhungsPrüfungen'].findIndex(row => row.pruefung_id === review.pruefung_id);
  if (index >= 0) {
    const existing = state['MieterhöhungsPrüfungen'][index];
    const sameCompletion = action === 'ABSCHLIESSEN'
      && existing.status === 'ERLEDIGT'
      && existing.signatur === review.signatur
      && existing.notiz === review.notiz
      && existing.wiedervorlage_ab === review.wiedervorlage_ab;
    const sameReopen = action === 'WIEDER_OEFFNEN' && existing.status === 'OFFEN';
    if (sameCompletion || sameReopen) {
      return {
        status: 'success',
        message: action === 'ABSCHLIESSEN' ? 'Mieterhöhungsprüfung war bereits gespeichert.' : 'Mieterhöhungsprüfung ist bereits offen.',
        bereits_vorhanden: true,
        review: existing
      };
    }
  }
  if (index >= 0) state['MieterhöhungsPrüfungen'][index] = review;
  else state['MieterhöhungsPrüfungen'].push(review);
  return { status: 'success', message: action === 'ABSCHLIESSEN' ? 'Mieterhöhungsprüfung gespeichert.' : 'Mieterhöhungsprüfung wieder geöffnet.', bereits_vorhanden: false, review };
}

function writePayments(items) {
  const input = Array.isArray(items) ? items : [items];
  if (!input.length || input.some(item => !item || !String(item.zahlung_id || '').trim())) {
    return { status: 'error', code: 'PAYMENT_ID_MISSING', message: 'Jede Zahlung benötigt eine eindeutige zahlung_id.' };
  }
  const normalized = [];
  for (const raw of input) {
    const art = paymentRules.normalizeArt(raw.art);
    if (!art) return { status: 'error', code: 'PAYMENT_ART_INVALID', message: 'Unbekannte Zahlungsart.' };
    const amount = paymentRules.normalizeAmount(raw.betrag);
    if (!Number.isFinite(amount) || amount === 0 || (amount < 0 && !['Storno', 'Erstattung'].includes(art)) || (art === 'Erstattung' && amount > 0)) {
      return { status: 'error', code: 'PAYMENT_AMOUNT_INVALID', message: 'Erstattungen müssen negativ sein; andere Zahlungsarten dürfen nicht negativ sein.' };
    }
    const item = { ...raw, zahlung_id: String(raw.zahlung_id).trim(), art, betrag: amount };
    if (Object.prototype.hasOwnProperty.call(raw, 'mietmonat')) {
      item.mietmonat = paymentRules.normalizeAssignedMonth(item);
      if (item.mietmonat === null) return { status: 'error', code: 'PAYMENT_MONTH_INVALID', message: 'Der fachliche Mietmonat ist ungültig.' };
    }
    normalized.push(item);
  }
  const existingById = new Map(state.Zahlungen.map(row => [String(row.zahlung_id), row]));
  const recordsById = new Map(existingById);
  const stornoByOriginal = new Map(state.Zahlungen.filter(row => String(row.art || '').toLowerCase() === 'storno' && row.storno_von).map(row => [String(row.storno_von), String(row.zahlung_id)]));
  normalized.forEach(item => recordsById.set(item.zahlung_id, item));
  let alreadyPresent = 0;
  const append = [];
  const comparable = (row, field) => paymentRules.comparable(row, field);
  for (const item of normalized) {
    if (item.art === 'Storno') {
      const originalId = String(item.storno_von || '').trim();
      const original = recordsById.get(originalId);
      if (!original) return { status: 'error', code: 'STORNO_ORIGINAL_NOT_FOUND', message: 'Ein Storno muss auf eine vorhandene Originalzahlung verweisen.' };
      if (String(original.vertrag_id || '') !== String(item.vertrag_id || '')) return { status: 'error', code: 'STORNO_CONTRACT_MISMATCH', message: 'Originalzahlung und Storno müssen zum selben Vertrag gehören.' };
      if (Math.abs(Number(original.betrag || 0) + Number(item.betrag || 0)) > 0.009) return { status: 'error', code: 'STORNO_AMOUNT_MISMATCH', message: 'Das Storno muss den Originalbetrag mit umgekehrtem Vorzeichen ausgleichen.' };
      if (stornoByOriginal.has(originalId) && stornoByOriginal.get(originalId) !== item.zahlung_id) return { status: 'error', code: 'PAYMENT_ALREADY_STORNOED', message: 'Diese Zahlung wurde bereits storniert.' };
      Object.assign(item, paymentRules.stornoMetadata(original));
      stornoByOriginal.set(originalId, item.zahlung_id);
    }
    const existing = existingById.get(item.zahlung_id);
    if (existing) {
      const equivalent = ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id']
        .every(field => comparable(item, field) === comparable(existing, field));
      if (!equivalent) return { status: 'error', code: 'PAYMENT_ID_CONFLICT', message: `Die zahlung_id ${item.zahlung_id} ist bereits mit anderen Daten gespeichert.`, zahlung_id: item.zahlung_id };
      alreadyPresent++;
      continue;
    }
    append.push(item);
    existingById.set(item.zahlung_id, item);
  }
  state.Zahlungen.push(...append);
  return { status: 'success', message: append.length ? 'Zahlung gespeichert.' : 'Zahlung war bereits gespeichert.', angelegt: append.length, bereits_vorhanden: alreadyPresent };
}

// Mieterwechsel und Neuvermietung laufen mit dem echten Code aus Contracts.gs gegen
// Tabellen im Speicher. Jeder nicht leere Vertragsschlüssel wird akzeptiert (nur synthetische Daten).
const SHEET_HEADERS = {
  Vertraege: ['vertrag_id', 'einheit_id', 'hauptperson_id', 'start_datum', 'end_datum', 'aktiv', 'mietmodell', 'erhoehungs_typ',
    'letzte_anpassung', 'soll_kaltmiete', 'soll_nebenkosten', 'soll_gesamt', 'kaution_soll', 'kaution_ist', 'zahlungsziel_typ',
    'zahlungsziel_wert', 'vertragsdokument_url', 'sondervereinbarungen_url', 'vertrag_hinweis', 'nk_betriebskosten',
    'nk_heizung_warmwasser', 'index_basis_monat', 'index_basis_wert', 'index_reihe'],
  Vertragsparteien: ['vertrag_id', 'person_id', 'rolle', 'ordnet', 'vollmacht'],
  Personen: ['person_id', 'name', 'vorname'],
  Einheiten: ['einheit_id', 'objekt_id', 'typ', 'nummer'],
  MieterwechselProtokoll: ['mieterwechsel_id', 'vertrag_alt_id', 'vertrag_neu_id', 'request_fingerprint', 'erfasst_am'],
  Mietanpassungen: new Function(`${contractServiceSource}; return contractService.historyHeaders;`)()
};

function memorySheet(name) {
  const headers = SHEET_HEADERS[name].slice();
  state[name].forEach(row => Object.keys(row).forEach(key => { if (!headers.includes(key)) headers.push(key); }));
  const grid = [headers].concat(state[name].map(row => headers.map(key => row[key] === undefined ? '' : row[key])));
  const cellRange = (r, c, h, w) => ({
    getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => grid[r - 1 + i]?.[c - 1 + j] ?? '')),
    getValue: () => grid[r - 1]?.[c - 1] ?? '',
    getFormula: () => '',
    getNumberFormat: () => 'General',
    setNumberFormat() {},
    setValue(value) { grid[r - 1][c - 1] = value; },
    setValues(rows) {
      rows.forEach((row, i) => {
        grid[r - 1 + i] ||= headers.map(() => '');
        row.forEach((value, j) => { grid[r - 1 + i][c - 1 + j] = typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value; });
      });
    },
    clearContent() { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (grid[r - 1 + i]) grid[r - 1 + i][c - 1 + j] = ''; }
  });
  return {
    grid,
    getDataRange: () => cellRange(1, 1, grid.length, headers.length),
    getLastRow: () => grid.length,
    getLastColumn: () => headers.length,
    getRange: (r, c, h = 1, w = 1) => cellRange(r, c, h, w),
    save() {
      state[name] = grid.slice(1).filter(row => row.some(value => value !== ''))
        .map(row => Object.fromEntries(headers.map((key, index) => [key, row[index]])));
    }
  };
}

function runContractHandler(handlerName, payload) {
  const sheets = Object.fromEntries(Object.keys(SHEET_HEADERS).map(name => [name, memorySheet(name)]));
  const token = String(payload && payload.token || '');
  const handlers = new Function('PropertiesService', 'Utilities', 'SpreadsheetApp', 'getSheetData_', 'updateAktiveMieterView',
    `${sheetDatesSource};${contractServiceSource};${constantTimeEqualsSource};${contractsSource};return { handleTenantChange, handleNewLease, handleContractWrite, handleRentChange, applyDueRentChangesTo_ };`)(
    { getScriptProperties: () => ({ getProperty: () => token || null }) },
    { getUuid: () => `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` },
    { flush() {} },
    sheet => { const rows = sheet.getDataRange().getValues(); return rows.slice(1).map(row => Object.fromEntries(rows[0].map((key, i) => [key, row[i]]))); },
    () => {});
  try {
    const result = handlers[handlerName]({ getSheetByName: name => sheets[name] || null }, payload);
    Object.values(sheets).forEach(sheet => sheet.save());
    return result;
  } catch (error) {
    // Rücknahme hat Contracts.gs erledigt; den Speicher trotzdem nachziehen.
    Object.values(sheets).forEach(sheet => sheet.save());
    return { status: 'error', code: error.code, field: error.field, message: error.message, details: error.details };
  }
}

function handle(payload) {
  if (payload?.typ === 'MIETERWECHSEL_ANLEGEN') return runContractHandler('handleTenantChange', payload);
  if (payload?.typ === 'NEUVERMIETUNG_ANLEGEN') return runContractHandler('handleNewLease', payload);
  if (payload?.typ === 'LESEN') return readView(payload.view);
  if (payload?.typ === 'VERBRAUCH_VIEWS_AKTUALISIEREN') return { status: 'success', message: 'Mock-Verbrauchsviews aktualisiert.' };
  if (payload?.typ === 'ZAHLUNG') return writePayments(Array.isArray(payload.data) ? payload.data : [payload.data]);
  if (payload?.typ === 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN') return saveRentIncreaseReview(payload);
  if (payload?.typ === 'ZAEHLERSTAND_NEU') {
    const items = Array.isArray(payload.data) ? payload.data : [payload.data];
    state.Zaehlerstaende.push(...items);
    return { status: 'success', message: 'Mock-Zählerstand gespeichert.', angelegt: items.length, bereits_vorhanden: 0, ueberschrieben: 0 };
  }
  if (payload?.typ === 'VERTRAG_AKTUALISIEREN' || payload?.typ === 'INDEX_ANWENDEN') {
    return runContractHandler('handleContractWrite', payload);
  }
  if (payload?.typ === 'MIETE_AENDERN') return runContractHandler('handleRentChange', payload);
  // Nur im Mock: tägliche Übernahme manuell auslösen (optional mit `heute`, z. B. '2027-01-01').
  if (payload?.typ === 'MOCK_MIETAENDERUNGEN_UEBERNEHMEN') {
    return runContractHandler('applyDueRentChangesTo_', payload.heute ? new Date(payload.heute + 'T12:00:00') : new Date());
  }
  return { status: 'error', code: 'UNKNOWN_TYPE', message: 'Unbekannter Mock-Vorgang.' };
}

const server = http.createServer((request, response) => {
  const origin = String(request.headers.origin || '');
  if (/^https?:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin)) response.setHeader('Access-Control-Allow-Origin', origin);
  response.setHeader('Access-Control-Allow-Headers', 'content-type');
  response.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return; }
  if (request.method !== 'POST') { response.writeHead(405, { 'content-type': 'application/json' }); response.end(json({ status: 'error', message: 'Nur POST' })); return; }
  let body = '';
  request.on('data', chunk => { body += chunk; });
  request.on('end', () => {
    try {
      const result = handle(JSON.parse(body));
      response.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      response.end(json(result));
    } catch (error) {
      response.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
      response.end(json({ status: 'error', message: error.message }));
    }
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Hausverwaltung Mock-Backend läuft auf http://127.0.0.1:${port}`);
  console.log('Nur synthetische Entenhausen-Daten; es werden keine echten Schlüssel verwendet.');
  console.log(`Mock-Stichtag: ${mockNow.toLocaleString('de-DE')}. Nach einem Tages- oder Monatswechsel den Mock-Server neu starten.`);
});

process.on('SIGINT', () => server.close(() => process.exit(0)));
