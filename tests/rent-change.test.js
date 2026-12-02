// P6.8a: Miete ändern mit „gilt ab“, Korrektur, Stornieren, tägliche Übernahme und Soll-Historie.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { backendCode } from './helpers/backend-code.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const shared = read('apps-script/ContractService.js');
const contractsSource = read('apps-script/Contracts.gs');
const service = new Function(`${shared}; return contractService;`)();
const constantTimeEquals_ = backendCode().match(/function constantTimeEquals_\([\s\S]*?\n}\n/)[0];

// Heute im Sinne der Tests: 02.12.2026 mittags in Berlin.
const NOW = new Date('2026-12-02T11:00:00Z');
const at = iso => new Date(iso + 'T11:00:00Z');
const day = value => (value instanceof Date || /T/.test(String(value))) ? service.iso(service.date(value)) : String(value || '');

const base = {
  vertrag_id: 'V1', einheit_id: 'TEST_WE_01', hauptperson_id: 'P1', start_datum: '2025-03-01', end_datum: '',
  aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', letzte_anpassung: '',
  soll_kaltmiete: 600, soll_nebenkosten: 200, soll_gesamt: 800, kaution_soll: 1200, kaution_ist: 1200,
  index_basis_monat: '', index_basis_wert: '', index_reihe: '', vertrag_hinweis: ''
};

/** Tabellen im Speicher wie in Sheets; `fail` löst gezielte Schreibfehler aus (Rücknahme-Tests). */
function fixture({ contract = {}, historyHeaders = service.historyHeaders, token = 'geheim', fail = {} } = {}) {
  const record = { ...base, ...contract };
  const headers = Object.keys(record);
  const vertraege = [headers, headers.map(key => record[key])];
  const log = [historyHeaders.slice()];
  let uuid = 0;
  let viewUpdates = 0;
  const makeSheet = (values, name) => ({
    getDataRange: () => ({ getValues: () => values.map(row => row.slice()) }),
    getLastColumn: () => values[0].length, getLastRow: () => values.length, getMaxRows: () => 100, getMaxColumns: () => values[0].length,
    insertColumnsAfter() {},
    getRange(r, c, h = 1, w = 1) {
      return {
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => values[r - 1 + i]?.[c - 1 + j] ?? '')),
        getValue: () => values[r - 1]?.[c - 1] ?? '', getFormula: () => '',
        getNumberFormat: () => (values.formats ||= {})[r + ',' + c] || 'General',
        setNumberFormat(format) { (values.formats ||= {})[r + ',' + c] = format; },
        setValue(value) {
          if (name === 'Vertraege' && fail.contractCell) throw new Error('Vertrag nicht schreibbar');
          // historyCell: der zweite Zellwert im Verlauf scheitert einmal (die Rücknahme danach gelingt).
          if (name === 'Mietanpassungen' && fail.historyCell && ++fail.historyCellCalls === 2) throw new Error('Verlauf nicht schreibbar');
          values[r - 1][c - 1] = value;
        },
        setValues(rows) {
          if (name === 'Mietanpassungen' && fail.historyAppend) throw new Error('Verlauf nicht schreibbar');
          rows.forEach((row, i) => { values[r - 1 + i] ||= []; row.forEach((value, j) => { values[r - 1 + i][c - 1 + j] = value; }); });
        },
        clearContent() { if (r <= values.length) values.splice(r - 1, 1); }
      };
    }
  });
  const sheets = {
    Vertraege: makeSheet(vertraege, 'Vertraege'), Mietanpassungen: makeSheet(log, 'Mietanpassungen'),
    Einheiten: makeSheet([['einheit_id', 'typ'], [record.einheit_id, 'Wohnung']], 'Einheiten')
  };
  const handlers = new Function('PropertiesService', 'Utilities', 'SpreadsheetApp', 'getSheetData_', 'updateAktiveMieterView',
    `${shared};${constantTimeEquals_};${contractsSource};return { handleRentChange, handleContractWrite, applyDueRentChangesTo_, prepareContractSchema };`)(
    { getScriptProperties: () => ({ getProperty: () => token }) },
    { getUuid: () => 'A' + (++uuid) },
    { flush() { if (fail.flush) throw new Error('Speichern fehlgeschlagen'); }, getActiveSpreadsheet: () => ss },
    sheet => { const rows = sheet.getDataRange().getValues(); return rows.slice(1).map(row => Object.fromEntries(rows[0].map((key, i) => [key, row[i]]))); },
    () => { viewUpdates++; });
  const ss = { getSheetByName: name => sheets[name], insertSheet: () => { throw new Error('unerwartet'); } };
  const contractNow = () => Object.fromEntries(vertraege[0].map((key, i) => [key, vertraege[1][i]]));
  const historyNow = () => log.slice(1).map(row => Object.fromEntries(log[0].map((key, i) => [key, row[i]])));
  return {
    vertraege, log, fail, sheets, ss, handlers, contractNow, historyNow, views: () => viewUpdates,
    send: (data, now = NOW, extra = {}) => handlers.handleRentChange(ss,
      { typ: 'MIETE_AENDERN', token: 'geheim', vertrag_id: 'V1', erwarteter_stand: service.snapshot(contractNow()), data, ...extra }, now),
    apply: (now = NOW) => handlers.applyDueRentChangesTo_(ss, now)
  };
}

const fieldOf = fn => { try { fn(); } catch (error) { return { field: error.field, message: error.message }; } return null; };

describe('ContractService: Miete ändern (Regeln)', () => {
  const contract = { ...base };

  it('künftiges Datum wird GEPLANT, heute WIRKSAM, früher nur mit Bestätigung', () => {
    const future = service.prepareRentChange(contract, { soll_kaltmiete: '650', soll_nebenkosten: '200', wirksam_ab: '2027-01-01' }, [], NOW);
    expect(future).toMatchObject({ status: 'GEPLANT', wirksam_ab: '2027-01-01', soll_monat: '2027-01', nachweis_offen: true,
      patch: { soll_kaltmiete: 650, soll_nebenkosten: 200, soll_gesamt: 850, letzte_anpassung: '2027-01-01' } });
    expect(service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-12-02' }, [], NOW).status).toBe('WIRKSAM');
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01' }, [], NOW)))
      .toEqual({ field: 'rueckwirkend_bestaetigt', message: expect.stringMatching(/rückwirkend ab 01\.10\.2026.*bestätigen/) });
    const retro = service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01', rueckwirkend_bestaetigt: true }, [], NOW);
    expect(retro).toMatchObject({ status: 'WIRKSAM', rueckwirkend: true });
  });

  it('Stichtag mitten im Monat gilt in der Soll-Historie ab dem Folgemonat', () => {
    expect(service.rentEffectiveMonth('2027-01-01')).toBe('2027-01');
    expect(service.rentEffectiveMonth('2027-01-15')).toBe('2027-02');
    expect(service.rentEffectiveMonth('2026-12-31')).toBe('2027-01');
    expect(service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '15.01.2027' }, [], NOW).soll_monat).toBe('2027-02');
    expect(service.nextMonthStart(NOW)).toBe('2027-01-01');
    expect(service.nextMonthStart(new Date('2026-12-31T23:30:00Z'))).toBe('2027-02-01'); // 01.01.2027 in Berlin
  });

  it('Stichtag außerhalb der Vertragslaufzeit oder vor der letzten Stufe wird mit Feld abgelehnt', () => {
    const value = { soll_kaltmiete: 650, soll_nebenkosten: 200 };
    expect(fieldOf(() => service.prepareRentChange(contract, { ...value, wirksam_ab: '2025-03-01' }, [], NOW)))
      .toEqual({ field: 'wirksam_ab', message: expect.stringMatching(/nach dem Mietbeginn \(01\.03\.2025\).*Korrektur \(Tippfehler\)/) });
    expect(fieldOf(() => service.prepareRentChange({ ...contract, end_datum: '2027-03-31' }, { ...value, wirksam_ab: '2027-04-01' }, [], NOW)))
      .toEqual({ field: 'wirksam_ab', message: expect.stringMatching(/nach dem Mietende \(31\.03\.2027\)/) });
    expect(service.prepareRentChange({ ...contract, end_datum: '2027-03-31' }, { ...value, wirksam_ab: '2027-03-31' }, [], NOW).status).toBe('GEPLANT');
    expect(fieldOf(() => service.prepareRentChange({ ...contract, letzte_anpassung: '2026-06-01' }, { ...value, wirksam_ab: '2026-06-01', rueckwirkend_bestaetigt: true }, [], NOW)))
      .toEqual({ field: 'wirksam_ab', message: 'Die neue Miete muss nach der zuletzt wirksamen Stufe (ab 01.06.2026) gelten. Um einen falschen Betrag dieser Stufe zu berichtigen, „Korrektur (Tippfehler)“ wählen.' });
    expect(fieldOf(() => service.prepareRentChange(contract, { ...value, wirksam_ab: '' }, [], NOW))).toMatchObject({ field: 'wirksam_ab' });
    expect(fieldOf(() => service.prepareRentChange(contract, { ...value, wirksam_ab: '31.04.2027' }, [], NOW))).toMatchObject({ field: 'wirksam_ab' });
  });

  it('gleiche Beträge, Zahl unlesbar, Zugang in der Zukunft und unsicherer Link werden abgelehnt', () => {
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: '600,00', soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }, [], NOW)))
      .toMatchObject({ field: 'soll_kaltmiete', message: expect.stringMatching(/entsprechen der bisherigen Miete/) });
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: 'abc', soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }, [], NOW)))
      .toMatchObject({ field: 'soll_kaltmiete' });
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01', zugang_datum: '2026-12-03' }, [], NOW)))
      .toMatchObject({ field: 'zugang_datum' });
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01', erklaerung_url: 'http://x.de' }, [], NOW)))
      .toMatchObject({ field: 'erklaerung_url' });
  });

  it('Indexmiete: nur Nebenkosten über „Miete ändern“, letzte_anpassung bleibt', () => {
    const index = { ...contract, erhoehungs_typ: 'Index' };
    expect(fieldOf(() => service.prepareRentChange(index, { soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }, [], NOW)))
      .toMatchObject({ field: 'soll_kaltmiete', message: expect.stringMatching(/Indexanpassung/) });
    const costs = service.prepareRentChange(index, { soll_kaltmiete: 600, soll_nebenkosten: 230, wirksam_ab: '2027-01-01' }, [], NOW);
    expect(costs.patch).toEqual({ soll_kaltmiete: 600, soll_nebenkosten: 230, soll_gesamt: 830 });
    expect(costs.art).toBe('NEBENKOSTEN');
  });

  it('nur Nebenkosten geändert: Art NEBENKOSTEN, letzte_anpassung bleibt, optionaler Grund', () => {
    const costs = service.prepareRentChange(contract, { soll_kaltmiete: 600, soll_nebenkosten: 215, wirksam_ab: '2027-01-01', grund: ' Grundsteuer 2027 ' }, [], NOW);
    expect(costs).toMatchObject({ art: 'NEBENKOSTEN', grund: 'Grundsteuer 2027', patch: { soll_gesamt: 815 } });
    expect(costs.patch).not.toHaveProperty('letzte_anpassung');
    expect(service.prepareRentChange(contract, { soll_kaltmiete: 650, soll_nebenkosten: 215, wirksam_ab: '2027-01-01' }, [], NOW))
      .toMatchObject({ art: 'MIETAENDERUNG', grund: '' });
    expect(fieldOf(() => service.prepareRentChange(contract, { soll_kaltmiete: 600, soll_nebenkosten: 215, wirksam_ab: '2027-01-01', grund: '=SUMME(A1)' }, [], NOW)))
      .toMatchObject({ field: 'grund' });
    expect(service.rentArtLabel('NEBENKOSTEN')).toBe('Nebenkostenanpassung');
  });

  it('Stichtag vor der zuletzt wirksamen Stufe aus dem Verlauf: Meldung am Feld „gilt ab“ mit Datum und Ausweg', () => {
    const history = [{ anpassung_id: 'S1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'WIRKSAM', wirksam_ab: '2026-03-01', erfasst_am: '2026-02-01T10:00:00Z',
      vorher_json: JSON.stringify(contract), nachher_json: JSON.stringify({ ...contract, soll_kaltmiete: 650, soll_gesamt: 850 }) }];
    expect(fieldOf(() => service.prepareRentChange({ ...contract, soll_kaltmiete: 650 }, { soll_kaltmiete: 640, soll_nebenkosten: 200, wirksam_ab: '2026-02-15', rueckwirkend_bestaetigt: true }, history, NOW)))
      .toEqual({ field: 'wirksam_ab', message: 'Die neue Miete muss nach der zuletzt wirksamen Stufe (ab 01.03.2026) gelten. Um einen falschen Betrag dieser Stufe zu berichtigen, „Korrektur (Tippfehler)“ wählen.' });
  });

  it('rückwirkende Auswirkung: betroffene Monate bis heute und Differenz', () => {
    const impact = service.rentChangeImpact(contract, { soll_kaltmiete: 650, soll_nebenkosten: 210 }, '2026-09-15', NOW);
    expect(impact).toEqual({ months: ['2026-10', '2026-11', '2026-12'], monthlyDifference: 60, totalDifference: 180, oldTotal: 800, newTotal: 860 });
    expect(service.rentChangeImpact({ ...contract, end_datum: '2026-10-31' }, { soll_kaltmiete: 650, soll_nebenkosten: 200 }, '2026-09-01', NOW).months)
      .toEqual(['2026-09', '2026-10']);
    expect(service.rentChangeImpact(contract, { soll_kaltmiete: 650, soll_nebenkosten: 200 }, '2027-01-01', NOW).months).toEqual([]);
  });

  it('Korrektur braucht einen Grund und verweist auf die geltende Stufe', () => {
    expect(fieldOf(() => service.prepareRentCorrection(contract, { soll_kaltmiete: 610, soll_nebenkosten: 200, grund: ' ' }, [], NOW)))
      .toMatchObject({ field: 'grund' });
    expect(fieldOf(() => service.prepareRentCorrection(contract, { soll_kaltmiete: 600, soll_nebenkosten: 200, grund: 'x' }, [], NOW)))
      .toMatchObject({ field: 'soll_kaltmiete' });
    expect(service.prepareRentCorrection(contract, { soll_kaltmiete: 610, soll_nebenkosten: 200, grund: 'Tippfehler' }, [], NOW))
      .toMatchObject({ korrigiert_id: '', gilt_ab: '2025-03-01', grund: 'Tippfehler', patch: { soll_gesamt: 810 } });
    const history = [
      { anpassung_id: 'S1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'WIRKSAM', wirksam_ab: '2026-06-01', erfasst_am: '2026-05-01T10:00:00Z',
        vorher_json: JSON.stringify(contract), nachher_json: JSON.stringify({ ...contract, soll_kaltmiete: 650, soll_gesamt: 850 }) },
      { anpassung_id: 'P1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2027-06-01', erfasst_am: '2026-11-01T10:00:00Z',
        vorher_json: JSON.stringify(contract), nachher_json: JSON.stringify({ ...contract, soll_kaltmiete: 700, soll_gesamt: 900 }) },
      { anpassung_id: 'L1', vertrag_id: 'V1', art: 'STAMMDATEN', status: '', erfasst_am: '2026-11-15T10:00:00Z',
        vorher_json: JSON.stringify(contract), nachher_json: JSON.stringify({ ...contract, vertrag_hinweis: 'nur Text' }) }
    ];
    expect(service.prepareRentCorrection({ ...contract, soll_kaltmiete: 650 }, { soll_kaltmiete: 660, soll_nebenkosten: 200, grund: 'Tippfehler' }, history, NOW))
      .toMatchObject({ korrigiert_id: 'S1', gilt_ab: '2026-06-01' });
  });

  it('nur geplante Änderungen lassen sich stornieren', () => {
    const rows = [{ anpassung_id: 'G', vertrag_id: 'V1', status: 'GEPLANT' }, { anpassung_id: 'W', vertrag_id: 'V1', status: '' }];
    expect(service.prepareRentCancel(base, { anpassung_id: 'G' }, rows).anpassung_id).toBe('G');
    expect(() => service.prepareRentCancel(base, { anpassung_id: 'W' }, rows)).toThrow(/Nur geplante Mietänderungen/);
    expect(() => service.prepareRentCancel({ ...base, vertrag_id: 'V2' }, { anpassung_id: 'G' }, rows)).toThrow(/nicht mehr vorhanden/);
  });

  it('„Vertragsdaten speichern“ ändert keine Mietbeträge mehr, andere Felder schon', () => {
    expect(fieldOf(() => service.preparePatch(base, { soll_kaltmiete: '650' })))
      .toMatchObject({ field: 'soll_kaltmiete', message: expect.stringMatching(/^Nettokaltmiete lässt sich hier nicht ändern\. Bitte den Bereich „Miete ändern“/) });
    expect(fieldOf(() => service.preparePatch(base, { soll_nebenkosten: 210 }))).toMatchObject({ field: 'soll_nebenkosten' });
    expect(service.preparePatch(base, { soll_kaltmiete: '600,00', vertrag_hinweis: 'ok' })).toMatchObject({ vertrag_hinweis: 'ok', soll_gesamt: 800 });
    expect(fieldOf(() => service.preparePatch({ ...base, soll_kaltmiete: '' }, { vertrag_hinweis: 'ok' })))
      .toMatchObject({ field: 'soll_kaltmiete', message: expect.stringMatching(/Korrektur \(Tippfehler\)/) });
  });

  it('Mieterhöhungsprüfung zählt geplante, stornierte und Korrektur-Zeilen nicht als letzte Anpassung', () => {
    const row = (id, art, status, date, cold) => ({ anpassung_id: id, vertrag_id: 'V1', art, status, wirksam_ab: date, erfasst_am: date + 'T10:00:00Z',
      vorher_json: JSON.stringify(base), nachher_json: JSON.stringify({ ...base, soll_kaltmiete: cold }) });
    const contract = { ...base, letzte_anpassung: '2026-06-01', soll_kaltmiete: 650 };
    const history = [row('S1', 'MIETAENDERUNG', 'WIRKSAM', '2026-06-01', 650), row('P', 'MIETAENDERUNG', 'GEPLANT', '2027-06-01', 700),
      row('X', 'MIETAENDERUNG', 'STORNIERT', '2026-09-01', 690), row('K', 'KORREKTUR', 'WIRKSAM', '2026-06-01', 655)];
    const reminder = service.rentIncreaseReminder(contract, history, NOW, { scope: 'WOHNRAUM' });
    expect(reminder.lastAdjustment).toBe('2026-06-01');
    expect(reminder.historyIncomplete).toBe(false);
  });
});

describe('Backend MIETE_AENDERN', () => {
  it('geplante Änderung: Verlauf GEPLANT, Vertraege bleibt unverändert', () => {
    const f = fixture();
    const before = f.contractNow();
    const result = f.send({ aktion: 'NEU', soll_kaltmiete: '650', soll_nebenkosten: '200', wirksam_ab: '2027-01-01', erklaerung_url: 'https://drive.google.com/x', zugang_datum: '2026-11-20' });
    expect(result).toMatchObject({ status: 'success', message: 'Mietänderung geplant ab 01.01.2027.' });
    expect(f.contractNow()).toEqual(before);
    expect(f.views()).toBe(0);
    const [row] = f.historyNow();
    expect(row).toMatchObject({ anpassung_id: 'A1', art: 'MIETAENDERUNG', status: 'GEPLANT', status_am: '', erklaerung_url: 'https://drive.google.com/x', grund: '', korrigiert_id: '' });
    expect(row.wirksam_ab).toBeInstanceOf(Date);
    expect(day(row.wirksam_ab)).toBe('2027-01-01');
    expect(day(row.zugang_datum)).toBe('2026-11-20');
    expect(JSON.parse(row.nachher_json)).toMatchObject({ soll_kaltmiete: 650, soll_gesamt: 850, letzte_anpassung: '2027-01-01' });
    expect(f.log.formats['2,' + (service.historyHeaders.indexOf('wirksam_ab') + 1)]).toBe('dd.MM.yyyy');
  });

  it('sofortige Änderung: Vertraege sofort, letzte_anpassung = wirksam_ab, Verlauf WIRKSAM', () => {
    const f = fixture();
    const result = f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 210, wirksam_ab: '2026-12-02' });
    const contract = f.contractNow();
    expect(contract).toMatchObject({ soll_kaltmiete: 650, soll_nebenkosten: 210, soll_gesamt: 860 });
    expect(day(contract.letzte_anpassung)).toBe('2026-12-02');
    expect(result.vertrag).toMatchObject({ soll_gesamt: 860 });
    expect(f.historyNow()[0]).toMatchObject({ status: 'WIRKSAM' });
    expect(f.historyNow()[0].status_am).toBeInstanceOf(Date);
    expect(f.views()).toBe(1);
  });

  it('rückwirkende Änderung braucht die Bestätigung und schreibt vorher nichts', () => {
    const f = fixture();
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01' })).toThrow(/rückwirkend/);
    expect(f.historyNow()).toHaveLength(0);
    try { f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01' }); } catch (error) {
      expect(error).toMatchObject({ code: 'RENT_CHANGE_INVALID', field: 'rueckwirkend_bestaetigt' });
    }
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01', rueckwirkend_bestaetigt: true });
    expect(f.contractNow().soll_gesamt).toBe(850);
    expect(day(f.contractNow().letzte_anpassung)).toBe('2026-10-01');
  });

  it('Korrektur: Vertraege sofort, letzte_anpassung bleibt, Verweis auf die korrigierte Stufe', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-11-01', rueckwirkend_bestaetigt: true });
    expect(() => f.send({ aktion: 'KORREKTUR', soll_kaltmiete: 660, soll_nebenkosten: 200 })).toThrow(/Bitte kurz angeben/);
    const result = f.send({ aktion: 'KORREKTUR', soll_kaltmiete: 660, soll_nebenkosten: 200, grund: 'Tippfehler 650 statt 660' });
    expect(result.message).toBe('Korrektur gespeichert.');
    expect(f.contractNow()).toMatchObject({ soll_kaltmiete: 660, soll_gesamt: 860 });
    expect(day(f.contractNow().letzte_anpassung)).toBe('2026-11-01');
    const correction = f.historyNow()[1];
    expect(correction).toMatchObject({ art: 'KORREKTUR', status: 'WIRKSAM', korrigiert_id: 'A1', grund: 'Tippfehler 650 statt 660', erklaerung_url: '' });
    expect(day(correction.wirksam_ab)).toBe('2026-11-01');
    expect(JSON.parse(correction.vorher_json).soll_kaltmiete).toBe(650);
  });

  it('Stornieren: geplante Zeile wird STORNIERT und bleibt; eine wirksame lässt sich nicht stornieren', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    const result = f.send({ aktion: 'STORNO', anpassung_id: 'A1' });
    expect(result).toMatchObject({ status: 'success', message: 'Geplante Mietänderung storniert.', anpassung: { anpassung_id: 'A1', status: 'STORNIERT' } });
    expect(f.historyNow()).toHaveLength(1);
    expect(f.historyNow()[0].status).toBe('STORNIERT');
    expect(f.historyNow()[0].status_am).toBeInstanceOf(Date);
    expect(f.apply(at('2027-01-02')).applied).toEqual([]);
    expect(f.contractNow().soll_gesamt).toBe(800);
    expect(() => f.send({ aktion: 'STORNO', anpassung_id: 'A1' })).toThrow(/Nur geplante/);
    // Nach dem Stornieren ist derselbe Stichtag wieder frei.
    f.send({ aktion: 'NEU', soll_kaltmiete: 640, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    expect(f.historyNow()[1].status).toBe('GEPLANT');
  });

  it('Nebenkostenanpassung: eigene Art mit Grund, Übernahme durch den Trigger, Soll-Historie zählt sie', () => {
    const f = fixture();
    const result = f.send({ aktion: 'NEU', soll_kaltmiete: 600, soll_nebenkosten: 215, wirksam_ab: '2027-01-01', grund: 'Grundsteuer 2027' });
    expect(result.message).toBe('Nebenkostenanpassung geplant ab 01.01.2027.');
    expect(f.historyNow()[0]).toMatchObject({ art: 'NEBENKOSTEN', grund: 'Grundsteuer 2027', status: 'GEPLANT' });
    expect(f.apply(at('2027-01-01')).applied).toHaveLength(1);
    expect(f.contractNow()).toMatchObject({ soll_nebenkosten: 215, soll_gesamt: 815, letzte_anpassung: '' });
    expect(f.send({ aktion: 'NEU', soll_kaltmiete: 600, soll_nebenkosten: 220, wirksam_ab: '2027-01-02' }, at('2027-01-02')).message)
      .toBe('Neue Nebenkosten gelten ab 02.01.2027.');
  });

  it('höchstens eine geplante Änderung je Stichtag', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 660, soll_nebenkosten: 200, wirksam_ab: '01.01.2027' })).toThrow(/bereits eine Mietänderung geplant/);
  });

  it('Stichtag außerhalb der Laufzeit, falscher Schlüssel, veralteter Stand: nichts geschrieben', () => {
    const f = fixture({ contract: { end_datum: '2027-03-31' } });
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-04-01' })).toThrow(/nach dem Mietende/);
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }, NOW, { token: 'falsch' }))
      .toThrow(/Zugangsschlüssel für Vertragsänderungen ist falsch/);
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }, NOW, { erwarteter_stand: 'alt' }))
      .toThrow(/inzwischen an anderer Stelle geändert/);
    expect(() => f.send({ aktion: 'LOESCHEN' })).toThrow(/Unbekannte Art/);
    expect(f.historyNow()).toHaveLength(0);
  });

  it('zwei geplante Änderungen nacheinander werden in Datumsfolge übernommen', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 700, soll_nebenkosten: 220, wirksam_ab: '2027-04-01' });
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-15' });
    expect(f.apply(at('2027-01-10')).applied).toEqual([]);
    const first = f.apply(at('2027-01-15'));
    expect(first.applied.map(item => item.anpassung_id)).toEqual(['A2']);
    expect(f.contractNow()).toMatchObject({ soll_kaltmiete: 650, soll_gesamt: 850 });
    expect(day(f.contractNow().letzte_anpassung)).toBe('2027-01-15');
    // Danach darf keine neue Änderung vor dem übernommenen Stichtag mehr angelegt werden.
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 640, soll_nebenkosten: 200, wirksam_ab: '2027-01-10', rueckwirkend_bestaetigt: true }, at('2027-01-20')))
      .toThrow(/nach der zuletzt wirksamen Stufe \(ab 15\.01\.2027\)/);
    const second = f.apply(at('2027-05-01'));
    expect(second.applied.map(item => item.anpassung_id)).toEqual(['A1']);
    expect(f.contractNow()).toMatchObject({ soll_kaltmiete: 700, soll_nebenkosten: 220, soll_gesamt: 920 });
    expect(day(f.contractNow().letzte_anpassung)).toBe('2027-04-01');
    expect(f.historyNow().map(row => row.status)).toEqual(['WIRKSAM', 'WIRKSAM']);
  });

  it('Übernahme ist idempotent: doppelt ausgeführt ändert sich nichts', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    // Zwei Läufe am selben Tag, z. B. Trigger und manueller Aufruf.
    expect(f.apply(at('2027-01-01')).applied).toHaveLength(1);
    const contract = f.contractNow();
    const history = JSON.stringify(f.historyNow());
    expect(f.apply(at('2027-01-01'))).toEqual({ status: 'success', applied: [], errors: [] });
    expect(f.apply(at('2027-02-01')).applied).toEqual([]);
    expect(f.contractNow()).toEqual(contract);
    expect(JSON.stringify(f.historyNow())).toBe(history);
  });

  it('Übernahme ohne neue Verlaufsspalten läuft nicht und meldet den Schemaschritt', () => {
    const f = fixture({ historyHeaders: service.historyBaseHeaders });
    expect(f.apply(at('2027-01-01'))).toMatchObject({ status: 'skipped', reason: 'SCHEMA_MISSING', message: expect.stringMatching(/prepareContractSchema/) });
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' }))
      .toThrow(/Spalte status fehlt im Blatt Mietanpassungen/);
  });

  it('„Vertragsdaten speichern“ läuft auch ohne die neuen Spalten und lehnt Mietbeträge ab', () => {
    const f = fixture({ historyHeaders: service.historyBaseHeaders });
    const payload = data => ({ typ: 'VERTRAG_AKTUALISIEREN', token: 'geheim', vertrag_id: 'V1', erwarteter_stand: service.snapshot(f.contractNow()), data });
    expect(() => f.handlers.handleContractWrite(f.ss, payload({ soll_kaltmiete: 650 }))).toThrow(/Miete ändern/);
    const result = f.handlers.handleContractWrite(f.ss, payload({ vertrag_hinweis: 'Neu' }));
    expect(result.anpassung).toMatchObject({ art: 'STAMMDATEN', status: 'WIRKSAM' });
    expect(f.log[1]).toHaveLength(service.historyBaseHeaders.length);
    expect(f.contractNow().soll_gesamt).toBe(800);
  });

  it('Rücknahme: Fehler beim Verlauf setzt Vertraege zurück (sofort und Korrektur)', () => {
    for (const data of [
      { aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-12-01', rueckwirkend_bestaetigt: true },
      { aktion: 'KORREKTUR', soll_kaltmiete: 610, soll_nebenkosten: 200, grund: 'Tippfehler' }
    ]) {
      const f = fixture({ fail: { historyAppend: true } });
      const before = f.contractNow();
      expect(() => f.send(data)).toThrow(/Verlauf nicht schreibbar/);
      expect(f.contractNow()).toEqual(before);
      expect(f.historyNow()).toHaveLength(0);
      expect(f.views()).toBe(0);
    }
  });

  it('Rücknahme nach dem Anhängen: Verlaufszeile wird wieder entfernt, Vertraege zurückgesetzt', () => {
    const f = fixture({ fail: { flush: true } });
    const before = f.contractNow();
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-12-01', rueckwirkend_bestaetigt: true }))
      .toThrow(/Speichern fehlgeschlagen/);
    expect(f.historyNow()).toHaveLength(0);
    expect(f.contractNow()).toEqual(before);
    expect(() => f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' })).toThrow(/Speichern fehlgeschlagen/);
    expect(f.historyNow()).toHaveLength(0);
  });

  it('Rücknahme bei der Übernahme: Vertraege zurück, Zeile bleibt GEPLANT, Fehler gemeldet', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    const before = f.contractNow();
    Object.assign(f.fail, { historyCell: true, historyCellCalls: 0 }); // status gelingt, status_am nicht
    const result = f.apply(at('2027-01-01'));
    expect(result.status).toBe('partial');
    expect(result.errors).toEqual([expect.objectContaining({ anpassung_id: 'A1', message: 'Verlauf nicht schreibbar' })]);
    expect(f.contractNow()).toEqual(before);
    expect(f.historyNow()[0].status).toBe('GEPLANT');
    f.fail.historyCell = false;
    expect(f.apply(at('2027-01-02')).applied).toHaveLength(1);
    expect(f.contractNow().soll_gesamt).toBe(850);
  });

  it('prepareContractSchema ergänzt die neuen Verlaufsspalten idempotent', () => {
    const f = fixture({ historyHeaders: service.historyBaseHeaders });
    const prepare = new Function('SpreadsheetApp', `${shared};${contractsSource};return prepareContractSchema;`)({
      getActiveSpreadsheet: () => ({
        getSheetByName: name => name === 'Vertraege' ? { getLastColumn: () => service.fields.length, getMaxColumns: () => 99,
          getRange: () => ({ getValues: () => [service.fields] }) } : name === 'Mietanpassungen' ? f.sheets.Mietanpassungen
          : { getLastColumn: () => 1, getMaxColumns: () => 1, getMaxRows: () => 2, getRange: () => ({ getValues: () => [service.rentIncreaseReviewHeaders.concat(service.objectRuleFields)], setNumberFormat() {} }) },
        insertSheet: () => { throw new Error('unerwartet'); }
      })
    });
    expect(prepare().addedHistoryHeaders).toEqual(['status', 'grund', 'korrigiert_id', 'status_am']);
    expect(f.log[0]).toEqual(service.historyHeaders);
    expect(prepare().addedHistoryHeaders).toEqual([]);
    expect(f.log.formats['2,' + (service.historyHeaders.indexOf('status_am') + 1)]).toBe('dd.MM.yyyy HH:mm:ss');
  });
});

describe('Soll-Historie mit Mietänderungen (payment-ui.js)', () => {
  const paymentCode = read('payment-ui.js');
  const rulesCode = read('apps-script/PaymentRules.js');
  const load = (contract, rows) => {
    const dataService = { state: { vertraege: [contract], mietanpassungen: rows, zahlungen: [] } };
    return new Function('dataService', 'uiService', 'document', 'cloudService', 'confirm', 'contractService',
      `${rulesCode}; ${paymentCode}; return paymentUiService;`)(dataService, { escapeHtml: String }, {}, {}, () => true, service);
  };
  // Verlauf wie aus dem Backend gelesen: über JSON transportiert (Date → ISO-Zeitpunkt).
  const transported = f => JSON.parse(JSON.stringify(f.historyNow()));
  const contractOf = f => JSON.parse(JSON.stringify(f.contractNow()));
  const amounts = (ui, contract, months, asOf) => Object.fromEntries(months.map(month => [month, ui.rentDueForMonth(contract, month, asOf).amount]));

  it('geplante Änderung mitten im Monat gilt ab dem Folgemonat, vorher die bisherige Miete', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-15' });
    const ui = load(contractOf(f), transported(f));
    expect(amounts(ui, contractOf(f), ['2026-12', '2027-01', '2027-02', '2027-03'], NOW))
      .toEqual({ '2026-12': 800, '2027-01': 800, '2027-02': 850, '2027-03': 850 });
    expect(ui.rentDueForMonth(contractOf(f), '2027-02', NOW)).toMatchObject({ estimated: false, inconsistent: false, missing: false });
    // Nach der Übernahme bleibt die Zuordnung gleich, und Vertraege stimmt mit dem Verlauf überein.
    f.apply(at('2027-01-15'));
    const after = load(contractOf(f), transported(f));
    expect(amounts(after, contractOf(f), ['2027-01', '2027-02'], at('2027-02-10'))).toEqual({ '2027-01': 800, '2027-02': 850 });
    expect(after.rentDueForMonth(contractOf(f), '2027-02', at('2027-02-10'))).toMatchObject({ inconsistent: false, missing: false });
  });

  it('sofortige und rückwirkende Änderung: je Monat der richtige Betrag, ohne Prüfhinweis', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01', rueckwirkend_bestaetigt: true });
    const ui = load(contractOf(f), transported(f));
    expect(amounts(ui, contractOf(f), ['2026-09', '2026-10', '2026-11', '2026-12'], NOW))
      .toEqual({ '2026-09': 800, '2026-10': 850, '2026-11': 850, '2026-12': 850 });
    expect(ui.rentDueForMonth(contractOf(f), '2026-12', NOW)).toMatchObject({ inconsistent: false, missing: false, estimated: false });
  });

  it('Korrektur ersetzt die korrigierte Stufe und ist kein neuer Wechsel', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-10-01', rueckwirkend_bestaetigt: true });
    f.send({ aktion: 'KORREKTUR', soll_kaltmiete: 660, soll_nebenkosten: 200, grund: 'Tippfehler' });
    const ui = load(contractOf(f), transported(f));
    expect(ui.rentHistoryEntries(contractOf(f))).toHaveLength(1);
    expect(amounts(ui, contractOf(f), ['2026-09', '2026-10', '2026-11', '2026-12'], NOW))
      .toEqual({ '2026-09': 800, '2026-10': 860, '2026-11': 860, '2026-12': 860 });
    expect(ui.rentDueForMonth(contractOf(f), '2026-12', NOW).inconsistent).toBe(false);
    // Eine zweite Korrektur derselben Stufe gilt (die zuletzt erfasste).
    f.send({ aktion: 'KORREKTUR', soll_kaltmiete: 655, soll_nebenkosten: 200, grund: 'nochmals' }, at('2026-12-03'));
    const again = load(contractOf(f), transported(f));
    expect(amounts(again, contractOf(f), ['2026-09', '2026-10'], NOW)).toEqual({ '2026-09': 800, '2026-10': 855 });
  });

  it('Korrektur der Miete seit Mietbeginn gilt für alle Monate vor der nächsten Stufe', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-03-01' });
    f.send({ aktion: 'KORREKTUR', soll_kaltmiete: 610, soll_nebenkosten: 200, grund: 'Tippfehler im Vertrag' });
    expect(f.historyNow()[1]).toMatchObject({ korrigiert_id: '' });
    expect(day(f.historyNow()[1].wirksam_ab)).toBe('2025-03-01');
    const ui = load(contractOf(f), transported(f));
    expect(amounts(ui, contractOf(f), ['2025-03', '2026-12', '2027-02', '2027-03'], NOW))
      .toEqual({ '2025-03': 810, '2026-12': 810, '2027-02': 810, '2027-03': 850 });
  });

  it('Nebenkostenanpassung zählt in der Soll-Historie, aber nicht als Mieterhöhung', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 600, soll_nebenkosten: 215, wirksam_ab: '2026-11-01', rueckwirkend_bestaetigt: true, grund: 'Grundsteuer' });
    const ui = load(contractOf(f), transported(f));
    expect(amounts(ui, contractOf(f), ['2026-10', '2026-11'], NOW)).toEqual({ '2026-10': 800, '2026-11': 815 });
    expect(service.rentIncreaseReminder(contractOf(f), transported(f), NOW, { scope: 'WOHNRAUM' }).lastAdjustment).toBe('');
  });

  it('stornierte Änderungen zählen nicht', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2027-01-01' });
    f.send({ aktion: 'STORNO', anpassung_id: 'A1' });
    const ui = load(contractOf(f), transported(f));
    expect(ui.rentHistoryEntries(contractOf(f))).toEqual([]);
    expect(amounts(ui, contractOf(f), ['2027-01', '2027-06'], NOW)).toEqual({ '2027-01': 800, '2027-06': 800 });
  });

  it('wirksame Stufe und spätere geplante Stufe: Vertrag gilt bis zur geplanten, danach die geplante', () => {
    const f = fixture();
    f.send({ aktion: 'NEU', soll_kaltmiete: 650, soll_nebenkosten: 200, wirksam_ab: '2026-11-01', rueckwirkend_bestaetigt: true });
    f.send({ aktion: 'NEU', soll_kaltmiete: 700, soll_nebenkosten: 200, wirksam_ab: '2027-02-01' });
    const ui = load(contractOf(f), transported(f));
    expect(amounts(ui, contractOf(f), ['2026-10', '2026-11', '2027-01', '2027-02'], NOW))
      .toEqual({ '2026-10': 800, '2026-11': 850, '2027-01': 850, '2027-02': 900 });
  });
});

describe('Frontend „Miete ändern“', () => {
  it('Bereich hat ein Formular mit novalidate, Umschalter und Stornieren; Mietfelder in den Vertragsdaten nur lesbar', () => {
    const source = read('contract-ui.js');
    expect(source).toMatch(/<form id="rent-change-form" novalidate/);
    expect(source).toContain('Neue Miete ab');
    expect(source).toContain('Korrektur (Tippfehler)');
    expect(source).toContain('contractUiService.cancelRentChange(');
    expect(source).toMatch(/id="contract-\$\{name\}" type="text" inputmode="decimal" readonly/);
  });

  it('Vorschau meldet einen Stichtag vor der zuletzt wirksamen Stufe und benennt Nebenkostenanpassungen', () => {
    const contract = { ...base, soll_kaltmiete: 650, soll_gesamt: 850, letzte_anpassung: '2026-03-01' };
    const els = { 'rent-soll_kaltmiete': { value: '640' }, 'rent-soll_nebenkosten': { value: '200' }, 'rent-wirksam_ab': { value: '2026-02-15' },
      'rent-erklaerung_url': { value: '' }, 'rent-zugang_datum': { value: '' }, 'rent-grund': { value: '' },
      'rent-rueckwirkend_bestaetigt': { checked: false }, 'rent-change-preview': { textContent: '' }, 'rent-rueckwirkend-row': { hidden: true } };
    const document = { getElementById: id => els[id] || null, querySelector: () => ({ value: 'NEU' }) };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', `${read('form-feedback.js')};${read('contract-ui.js')};return contractUiService;`)(
      { state: { vertraege: [contract], mietanpassungen: [] } }, service, { formatDashboardNumber: value => String(value) }, document);
    ui.selectedId = 'V1';
    expect(ui.updateRentChangePreview()).toMatchObject({ blocked: true });
    expect(els['rent-change-preview'].textContent).toBe('Die neue Miete muss nach der zuletzt wirksamen Stufe (ab 01.03.2026) gelten. Um einen falschen Betrag dieser Stufe zu berichtigen, „Korrektur (Tippfehler)“ wählen.');
    Object.assign(els['rent-soll_kaltmiete'], { value: '650' });
    Object.assign(els['rent-soll_nebenkosten'], { value: '215' });
    els['rent-wirksam_ab'].value = '2099-01-01';
    ui.updateRentChangePreview();
    expect(els['rent-change-preview'].textContent).toMatch(/^Nebenkostenanpassung geplant: neue Nebenkosten 215 EUR \(Gesamtmiete 865 EUR\) ab 01\.01\.2099/);
    expect(read('contract-ui.js')).toContain('Miete oder Nebenkosten ändern');
  });

  it('Schlüsselfeld steht in jedem Speicherbereich; Enter speichert den eigenen Bereich', () => {
    const source = read('contract-ui.js');
    const rentForm = source.slice(source.indexOf('<form id="rent-change-form"'), source.indexOf('</form>', source.indexOf('<form id="rent-change-form"')));
    expect(rentForm).toContain("this.tokenInput('rent-token'");
    const contractForm = source.slice(source.indexOf('<form id="contract-form"'), source.indexOf('</form>', source.indexOf('<form id="contract-form"')));
    expect(contractForm).toContain("this.tokenInput('contract-token'");
    expect(contractForm).not.toContain('rent-token');
    expect(source).toMatch(/tokenInput\('contract-index-token'[^\n]*\n\s*<button[^>]*contractUiService\.save\(true\)/);
    expect(source).toMatch(/indexToken\.addEventListener\('keydown'[\s\S]{0,120}this\.save\(true\)/);
    expect(source).not.toContain('Administratorzugang');
    expect(read('contract-create-ui.js')).toMatch(/id="contract-create-token"[^>]*data-contract-token/);
  });

  function viewHarness() {
    const make = (id, top = 0) => ({ id, value: '', top, listeners: {}, focused: false,
      getBoundingClientRect() { return { top: this.top }; },
      addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); },
      focus() { this.focused = true; } });
    const els = {};
    const output = { contains: el => Object.values(els).includes(el) };
    const document = { activeElement: null, getElementById: id => (id === 'contracts-output' ? output : els[id] || null),
      querySelectorAll: () => Object.values(els).filter(el => el.token) };
    const window = { scrollBy: vi.fn() };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', 'window', `${read('form-feedback.js')};${read('contract-ui.js')};return contractUiService;`)(
      { state: { vertraege: [], mietanpassungen: [] } }, service, { formatDashboardNumber: String }, document, window);
    return { ui, els, make, document, window };
  }

  it('Wechsel von Objekt/Wohnung: Fokus bleibt im Auswahlfeld, die Seite springt nicht', () => {
    const { ui, els, make, document, window } = viewHarness();
    els['contract-object-selector'] = make('contract-object-selector', 300);
    document.activeElement = els['contract-object-selector'];
    const keep = ui.captureView();
    expect(keep).toEqual({ id: 'contract-object-selector', top: 300 });
    // Neuaufbau: neues Element, durch längere Kacheln darüber 900 px tiefer
    els['contract-object-selector'] = make('contract-object-selector', 1200);
    ui.restoreView(keep);
    expect(window.scrollBy).toHaveBeenCalledWith(0, 900);
    expect(els['contract-object-selector'].focused).toBe(true);
    document.activeElement = { id: 'anderswo' };
    expect(ui.captureView()).toBeNull();
  });

  it('Zugangsschlüssel bleibt beim Neuaufbau erhalten und gilt für alle Bereiche', () => {
    const { ui, els, make } = viewHarness();
    els['contract-token'] = Object.assign(make('contract-token'), { token: true });
    els['rent-token'] = Object.assign(make('rent-token'), { token: true });
    ui.attachTokenFields();
    els['rent-token'].value = 'geheim';
    els['rent-token'].listeners.input.forEach(fn => fn());
    expect(ui.writeToken).toBe('geheim');
    els['contract-token'] = Object.assign(make('contract-token'), { token: true });
    els['rent-token'] = Object.assign(make('rent-token'), { token: true });
    ui.attachTokenFields();
    expect(ui.tokenValue('rent')).toBe('geheim');
    expect(ui.tokenValue('contract')).toBe('geheim');
  });

  it('Fehlermeldung mit Feldbezug verschwindet nach 10 s, Escape schließt jede Meldung', () => {
    vi.useFakeTimers();
    try {
      const msg = { textContent: '', className: '', setAttribute() {} };
      const listeners = {};
      const document = { getElementById: id => (id === 'contract-message' ? msg : null),
        addEventListener: (type, fn) => { listeners[type] = fn; } };
      const ui = new Function('dataService', 'contractService', 'uiService', 'document', `${read('form-feedback.js')};${read('contract-ui.js')};return contractUiService;`)(
        { state: {} }, service, {}, document);
      ui.message('Datum bereits belegt.', 'error', { fieldShown: true });
      vi.advanceTimersByTime(9000);
      expect(msg.textContent).toBe('Datum bereits belegt.');
      vi.advanceTimersByTime(1500);
      expect(msg.textContent).toBe('');
      ui.message('Verbindung fehlgeschlagen.', 'error');
      vi.advanceTimersByTime(60000);
      expect(msg.textContent).toBe('Verbindung fehlgeschlagen.');
      listeners.keydown({ key: 'Escape' });
      expect(msg.textContent).toBe('');
    } finally { vi.useRealTimers(); }
  });

  it('Schließen-✕ der Meldung: großer Klickbereich, springt beim Drücken nicht', () => {
    const css = read('style.css');
    const rule = css.match(/\.contract-status-close \{([^}]*)\}/)[1];
    expect(rule).not.toMatch(/transform/);
    expect(rule).toMatch(/top: 0; right: 0; bottom: 0; width: 56px/);
    expect(css).toMatch(/\.contract-status-close:active \{ transform: none; \}/);
  });

  it('Stornieren fragt in der Zeile nach (kein Browser-Dialog) und sendet erst nach „Ja, stornieren“', async () => {
    const source = read('contract-ui.js');
    expect(source).not.toMatch(/confirm\(`Geplante Mietänderung/);
    expect(source).toContain('class="rent-cancel-confirm" role="group" aria-label="Stornieren bestätigen" hidden');
    const ask = { hidden: false, focus: vi.fn() };
    const yes = { focus: vi.fn() };
    const confirmBox = { hidden: true };
    const box = { querySelector: sel => ({ '.rent-cancel-ask': ask, '.rent-cancel-confirm': confirmBox, '.rent-cancel-yes': yes })[sel] };
    const button = { closest: () => box };
    const row = { anpassung_id: 'A1', vertrag_id: 'V1', status: 'GEPLANT', wirksam_ab: '2099-01-01' };
    const saveRentChange = vi.fn().mockResolvedValue({ message: 'Storniert.', mietanpassungen: [] });
    const els = { 'rent-token': { value: 'geheim' }, 'contract-message': { textContent: '', setAttribute() {} } };
    const document = { getElementById: id => els[id] || null };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', 'cloudService', 'confirm',
      `${read('form-feedback.js')};${read('contract-ui.js')};return contractUiService;`)(
      { state: { vertraege: [{ ...base }], mietanpassungen: [row] } }, service, {}, document, { saveRentChange }, () => false);
    ui.selectedId = 'V1';
    ui.render = vi.fn();
    ui.applyRentChangeResult = vi.fn();
    ui.toggleRentCancel(button, true);
    expect([ask.hidden, confirmBox.hidden]).toEqual([true, false]);
    expect(yes.focus).toHaveBeenCalled();
    ui.toggleRentCancel(button, false);
    expect([ask.hidden, confirmBox.hidden]).toEqual([false, true]);
    await ui.cancelRentChange('A1');
    expect(saveRentChange).toHaveBeenCalledWith(expect.objectContaining({ data: { aktion: 'STORNO', anpassung_id: 'A1' }, token: 'geheim' }));
  });

  it('Scrollen ändert fokussierte Zahlenfelder nicht', () => {
    const formFeedback = new Function(`${read('form-feedback.js')}; return formFeedback;`)();
    const field = { type: 'number', blur: vi.fn() };
    expect(formFeedback.blurNumberOnWheel({ target: field }, { activeElement: field })).toBe(true);
    expect(field.blur).toHaveBeenCalled();
    const text = { type: 'text', blur: vi.fn() };
    expect(formFeedback.blurNumberOnWheel({ target: text }, { activeElement: text })).toBe(false);
    expect(formFeedback.blurNumberOnWheel({ target: field }, { activeElement: null })).toBe(false);
  });

  it('cloudService.saveRentChange verlangt die Capability und reicht das Feld weiter', async () => {
    const cloudSource = read('cloud-service.js');
    const store = { hv_access_key: 'k' };
    const localStorage = { getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }, removeItem: key => { delete store[key]; } };
    const reply = body => ({ ok: true, json: async () => body, text: async () => JSON.stringify(body) });
    const load = fetch => new Function('CONFIG', 'fetch', 'localStorage', 'navigator', `${cloudSource};return cloudService;`)(
      { API_URL: 'https://example.test/api' }, fetch, localStorage, { onLine: true });
    const old = vi.fn().mockResolvedValueOnce(reply({ contract_writes: true }));
    await expect(load(old).saveRentChange({ typ: 'MIETE_AENDERN' })).rejects.toThrow(/Version 4\.8\.24 erforderlich/);
    const failing = vi.fn()
      .mockResolvedValueOnce(reply({ rent_change_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'error', message: 'Bitte das Datum prüfen.', field: 'wirksam_ab' }));
    await expect(load(failing).saveRentChange({ typ: 'MIETE_AENDERN' })).rejects.toMatchObject({ field: 'wirksam_ab' });
  });
});
