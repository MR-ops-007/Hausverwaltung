import { backendCode } from './helpers/backend-code.js';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { tenantChangeFixture } from '../tools/mock-rental-fixtures.mjs';

const shared = readFileSync(new URL('../apps-script/ContractService.js', import.meta.url), 'utf8');
// contract-ui.js nutzt formFeedback (form-feedback.js) im selben globalen Scope wie im Browser.
// UX-6a/6b: Der Schlüssel kommt aus der Freischaltung je Gerät (contract-unlock.js); hier ein freigeschaltetes Gerät.
const unlockedDevice = "var contractUnlock = { key: 'test-only', get() { return this.key; }, async unlock() { return ''; }, forget() { this.key = ''; } };\n";
const contractUiSource = () => unlockedDevice + readFileSync(new URL('../form-feedback.js', import.meta.url), 'utf8') + ';\n'
  + readFileSync(new URL('../contract-ui.js', import.meta.url), 'utf8');
const service = new Function(`${shared}; return contractService;`)();
const now = new Date('2026-10-21T12:00:00Z');
// Kalendertag eines gespeicherten Datums (Date aus Sheets oder ISO-Text).
const day = value => value instanceof Date ? service.iso(service.date(value)) : value;
const current = {
  vertrag_id: 'V_TEST', einheit_id: 'TEST_WE_01', hauptperson_id: 'P_OLD', start_datum: '2024-03-01',
  end_datum: '', aktiv: true, mietmodell: 'Pauschal', erhoehungs_typ: 'Index',
  letzte_anpassung: '',
  soll_kaltmiete: 600, soll_nebenkosten: 200, soll_gesamt: 800,
  kaution_soll: 1200, kaution_ist: 1200,
  index_basis_monat: '2024-03', index_basis_wert: 100, index_reihe: 'VPI Deutschland 2020=100'
};
const input = {
  index_neu_monat: '2026-07', index_neu_wert: 110, index_reihe: current.index_reihe,
  zugang_datum: '2026-07-15', wirksam_ab: '2026-09-01',
  erklaerung_url: 'https://drive.google.com/file/d/fictional/view', bestaetigt: true, textform_bestaetigt: true
};
const unit = { einheit_id: current.einheit_id, typ: 'Wohnung' };

describe('contract domain rules', () => {
  it.each(['Pauschal', 'Warmmiete', 'Kalt+NK'])('preserves %s and authoritative total costs', mietmodell => {
    const patch = service.preparePatch({ ...current, mietmodell, erhoehungs_typ: 'Normal' }, {
      nk_betriebskosten: 20, nk_heizung_warmwasser: 30, vertragsdokument_url: input.erklaerung_url
    });
    expect(patch.soll_nebenkosten).toBe(200);
    expect(patch.soll_gesamt).toBe(800);
    expect(patch.vertragsdokument_url).toBe(input.erklaerung_url);
  });
  it('supports legacy rows without new fields and preserves deposit fields', () => {
    const legacy = { ...current, erhoehungs_typ: 'Staffel', kaution_ist: 300 };
    delete legacy.index_basis_wert;
    const patch = service.preparePatch(legacy, { vertrag_hinweis: 'Test', soll_nebenkosten: '200,00' });
    expect(patch.soll_gesamt).toBe(800);
    expect({ ...legacy, ...patch }.kaution_ist).toBe(300);
    expect(patch).not.toHaveProperty('aktiv');
  });
  it('calculates only net rent without mutation or automatic application', () => {
    const saved = service.snapshot(current);
    const result = service.previewIndex(current, input, unit, now);
    expect(result.prozent).toBeCloseTo(10);
    expect(result.kalt_neu).toBe(660);
    expect(result.nebenkosten).toBe(200);
    expect(result.gesamt_neu).toBe(860);
    expect(service.snapshot(current)).toBe(saved);
    expect(result.fruehestens_ab).toBe('2026-09-01');
  });
  it('applies confirmed effective changes and advances the index baseline', () => {
    const patch = service.prepareIndex(current, input, unit, now);
    expect(patch).toMatchObject({ soll_kaltmiete: 660, soll_nebenkosten: 200, soll_gesamt: 860,
      letzte_anpassung: '2026-09-01', index_basis_wert: 110, index_basis_monat: '2026-07' });
  });
  it('supports a falling index', () => {
    expect(service.prepareIndex(current, { ...input, index_neu_wert: 90 }, unit, now).soll_kaltmiete).toBe(540);
  });
  it('enforces annual rent stability and calendar month effectiveness', () => {
    const recent = { ...current, letzte_anpassung: '2026-01-15' };
    expect(service.previewIndex(recent, input, unit, now).fruehestens_ab).toBe('2027-02-01');
    expect(() => service.prepareIndex(recent, input, unit, now)).toThrow();
  });
  it.each([
    { bestaetigt: false }, { textform_bestaetigt: false }, { erklaerung_url: '' },
    { zugang_datum: '' }, { wirksam_ab: '2026-08-01' }, { wirksam_ab: '2026-09-02' },
    { zugang_datum: '2026-11-01' }, { wirksam_ab: '2027-01-01' },
    { zugang_datum: '2025-07-15', wirksam_ab: '2025-09-01' },
    { index_reihe: 'Andere Reihe' }, { index_neu_wert: 0 }, { index_neu_monat: '2024-02' }
  ])('rejects invalid or unconfirmed index application %j', change => {
    expect(() => service.prepareIndex(current, { ...input, ...change }, unit, now)).toThrow();
  });
  it('does not apply residential rules to commercial contracts or other increase models', () => {
    expect(() => service.previewIndex(current, input, { typ: 'Gewerbe' }, now)).toThrow();
    expect(() => service.previewIndex({ ...current, erhoehungs_typ: 'Staffel' }, input, unit, now)).toThrow();
  });
  it('uses an assumed access today for preview without claiming an old effective date', () => {
    expect(service.previewIndex(current, { ...input, zugang_datum: '' }, unit, now).fruehestens_ab).toBe('2026-12-01');
  });
  it('marks a long-running contract without an adjustment history as due', () => {
    const reminder = service.rentIncreaseReminder({
      ...current, erhoehungs_typ: 'Normal', start_datum: '2024-03-01', letzte_anpassung: ''
    }, [], now);
    expect(reminder).toMatchObject({
      status: 'DUE',
      statusLabel: 'Prüfung fällig',
      lastAdjustment: '',
      reviewDueDate: '2025-02-01',
      earliestDemandDate: '2025-03-01',
      earliestEffectiveDate: '2025-06-01'
    });
  });
  it('keeps the no-adjustment status when the first review date is in the future', () => {
    const reminder = service.rentIncreaseReminder({
      ...current, erhoehungs_typ: 'Normal', start_datum: '2026-06-01', letzte_anpassung: ''
    }, [], now);
    expect(reminder).toMatchObject({
      status: 'NO_ADJUSTMENT',
      statusLabel: 'Keine Anpassung dokumentiert',
      reviewDueDate: '2027-05-01',
      earliestDemandDate: '2027-06-01',
      earliestEffectiveDate: '2027-09-01'
    });
  });
  it('handles a leap-day contract anniversary without throwing', () => {
    const reminder = service.rentIncreaseReminder({
      ...current, erhoehungs_typ: 'Normal', start_datum: '2024-02-29', letzte_anpassung: ''
    }, [], new Date('2025-03-01T12:00:00Z'));
    expect(reminder).toMatchObject({ status: 'DUE', reviewDueDate: '2025-01-29', earliestDemandDate: '2025-02-28' });
  });
  it('marks a documented adjustment as pending before the next review date', () => {
    const reminder = service.rentIncreaseReminder({ ...current, letzte_anpassung: '2026-06-01' }, [{
      vertrag_id: current.vertrag_id,
      wirksam_ab: '2026-06-01',
      nachher_json: JSON.stringify({ letzte_anpassung: '2026-06-01' })
    }], now);
    expect(reminder).toMatchObject({
      status: 'PENDING',
      statusLabel: 'Noch nicht möglich',
      reviewDueDate: '2027-05-01'
    });
  });
  it('uses the annual index rule and marks a due documented adjustment', () => {
    const reminder = service.rentIncreaseReminder({ ...current, letzte_anpassung: '2025-01-15' }, [{
      vertrag_id: current.vertrag_id,
      wirksam_ab: '2025-01-15',
      erfasst_am: '2025-01-10',
      nachher_json: JSON.stringify({ letzte_anpassung: '2025-01-15' })
    }], now);
    expect(reminder).toMatchObject({
      status: 'DUE',
      statusLabel: 'Prüfung fällig',
      lastAdjustment: '2025-01-15',
      reviewDueDate: '2025-12-01',
      earliestDemandDate: '2026-01-01',
      earliestEffectiveDate: '2026-03-01'
    });
  });
  it('requires explicit schedule data for staffel contracts', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Staffel' }, [], now);
    expect(reminder).toMatchObject({
      status: 'REQUIRED',
      statusLabel: 'Prüfung erforderlich',
      earliestReview: ''
    });
    expect(reminder.reason).toContain('Staffeltermine');
  });
  it('marks missing contract dates, index data and incomplete history for review', () => {
    expect(service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Normal', start_datum: '' }, [], now))
      .toMatchObject({ status: 'REQUIRED', statusLabel: 'Prüfung erforderlich' });
    expect(service.rentIncreaseReminder({ ...current, index_basis_wert: '' }, [], now))
      .toMatchObject({ status: 'REQUIRED', statusLabel: 'Prüfung erforderlich' });
    expect(service.rentIncreaseReminder({ ...current, letzte_anpassung: '2025-01-15' }, [], now))
      .toMatchObject({ status: 'REQUIRED', statusLabel: 'Prüfung erforderlich', historyIncomplete: true });
  });
  it('requires an explicit increase type instead of silently assuming normal rent law', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: '' }, [], now);
    expect(reminder).toMatchObject({ status: 'REQUIRED', typeMissing: true, typeLabel: 'Erhöhungstyp fehlt' });
    expect(reminder.reason).toContain('Erhöhungstyp fehlt');
  });
  it('keeps operating-cost and modernization changes out of the normal increase clock', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Normal', letzte_anpassung: '' }, [{
      vertrag_id: current.vertrag_id,
      art: 'Modernisierung',
      wirksam_ab: '2026-08-01',
      nachher_json: JSON.stringify({ letzte_anpassung: '2026-08-01' })
    }], now);
    expect(reminder).toMatchObject({ lastAdjustment: '', reviewDueDate: '2025-02-01', status: 'DUE' });
  });
  it('uses a five-year review interval for commercial units', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Normal', start_datum: '2020-01-15' }, [], now, {
      scope: 'GEWERBE', object: { gewerbe_pruefung_intervall_jahre: 5 }
    });
    expect(reminder).toMatchObject({ scope: 'GEWERBE', reviewIntervalYears: 5, reviewDueDate: '2025-01-15', status: 'DUE' });
    expect(reminder.earliestDemandDate).toBe('');
    expect(reminder.reason).toContain('5 Jahre');
  });
  it('recognizes numbered WE labels as residential units', () => {
    expect(service.rentIncreaseScope(current, { typ: 'WE 04' })).toBe('WOHNRAUM');
  });
  it('separates the configured cap from the comparison rent and keeps a legal basis in the result', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Normal', start_datum: '2024-01-01' }, [], now, {
      scope: 'WOHNRAUM', object: {
        kappungsgrenze_prozent: 15,
        kappungsgrenze_gueltig_ab: '2026-01-01',
        kappungsgrenze_quelle: 'Hessen-Testgebiet',
        vergleichsmiete_monatlich: 720,
        vergleichsmiete_pro_qm: 12.5
      }
    });
    expect(reminder.kappungsgrenze).toMatchObject({ percent: 15, configured: true, source: 'Hessen-Testgebiet' });
    expect(reminder).toMatchObject({ vergleichsmieteMonatlich: 720, vergleichsmieteProQm: 12.5 });
    expect(reminder.reviewBasis).toMatchObject({ capPercent: 15, capSource: 'Hessen-Testgebiet', vergleichsmieteMonatlich: 720 });
  });
  it('uses the documented 20 percent default without pretending it is locally verified', () => {
    const reminder = service.rentIncreaseReminder({ ...current, erhoehungs_typ: 'Normal' }, [], now, {
      scope: 'WOHNRAUM', object: {}
    });
    expect(reminder.kappungsgrenze).toMatchObject({ percent: 20, configured: false });
    expect(reminder.kappungsgrenze.source).toContain('Prüfung ausstehend');
  });
  it('uses the latest documented history entry and marks fallback dates', () => {
    const reminder = service.rentIncreaseReminder({ ...current, letzte_anpassung: '' }, [{
      vertrag_id: current.vertrag_id,
      wirksam_ab: '',
      erfasst_am: '2026-02-03',
      nachher_json: JSON.stringify({ letzte_anpassung: '' })
    }], now);
    expect(reminder).toMatchObject({
      lastAdjustment: '2026-02-03',
      lastAdjustmentEstimated: true,
      reviewDueDate: '2027-01-01',
      earliestDemandDate: '2027-02-01',
      earliestEffectiveDate: '2027-04-01',
      status: 'PENDING'
    });
    expect(reminder.reason).toContain('geschätzt');
  });
  it('rejects identity changes, unsafe links and direct index rent edits', () => {
    expect(() => service.preparePatch(current, { vertrag_id: 'OTHER' })).toThrow();
    expect(() => service.preparePatch(current, { vertragsdokument_url: 'javascript:alert(1)' })).toThrow();
    expect(() => service.preparePatch(current, { soll_kaltmiete: 660 })).toThrow();
    expect(() => service.preparePatch(current, { index_basis_wert: 110 })).toThrow();
    expect(() => service.preparePatch({ ...current, soll_nebenkosten: '' }, {})).toThrow();
  });
  it('compares sheet values and form strings by value', () => {
    expect(service.same(600, '600')).toBe(true);
    expect(service.same(600, '600,00')).toBe(true);
    expect(service.same('', undefined)).toBe(true);
    expect(service.same(600, '')).toBe(false);
    expect(service.same('2024-03', '2024-03')).toBe(true);
  });
  it('diffs only changed editable fields', () => {
    const form = Object.fromEntries(service.editable.map(key => [key, current[key] === undefined ? '' : String(current[key])]));
    expect(service.diff(current, form)).toEqual({});
    expect(service.diff(current, { ...form, vertrag_hinweis: 'Neu', soll_nebenkosten: '210' }))
      .toEqual({ vertrag_hinweis: 'Neu', soll_nebenkosten: '210' });
  });

  it('validiert das Zahlungsziel als Werktag oder Kalendertag', () => {
    expect(service.preparePatch(current, { zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: '15' }))
      .toMatchObject({ zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: 15 });
    expect(service.preparePatch(current, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '3' }))
      .toMatchObject({ zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 });
    expect(() => service.preparePatch(current, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 0 })).toThrow(/Werktag zwischen 1 und 23/);
  });
  it('lets an empty index series be completed but never changes a stored index basis', () => {
    const legacy = { ...current, index_reihe: '' };
    expect(service.preparePatch(legacy, { index_basis_wert: '100', index_basis_monat: '2024-03', index_reihe: 'VPI Deutschland 2020=100' }))
      .toMatchObject({ index_reihe: 'VPI Deutschland 2020=100' });
    expect(() => service.preparePatch(current, { index_reihe: 'Andere Reihe' })).toThrow(/Indexbasis/);
    expect(() => service.preparePatch(current, { index_basis_wert: '101' })).toThrow(/Indexbasis/);
    expect(() => service.preparePatch(current, { index_basis_monat: '2024-04' })).toThrow(/Indexbasis/);
  });
  it('parses Berlin Sheets dates and validates calendar dates', () => {
    expect(service.iso(service.date('2024-02-29T23:00:00.000Z'))).toBe('2024-03-01');
    expect(service.iso(service.date('01.03.2024'))).toBe('2024-03-01');
    expect(() => service.date('2025-02-29')).toThrow();
  });
  it('validates tenant change periods per unit', () => {
    const valid = service.validateContractPeriods(tenantChangeFixture.vertraege);
    expect(valid.valid).toBe(true);
    expect(valid.errors).toEqual([]);
    expect(valid.warnings).toEqual([]);

    const gap = service.validateContractPeriods(tenantChangeFixture.negativeCases.gap);
    expect(gap.valid).toBe(true);
    expect(gap.errors).toEqual([]);
    expect(gap.warnings).toEqual([expect.objectContaining({ code: 'PERIOD_GAP', from: '2026-06-01', to: '2026-06-30' })]);

    const midMonth = service.validateContractPeriods(tenantChangeFixture.negativeCases.midMonth);
    expect(midMonth.valid).toBe(true);
    expect(midMonth.errors).toEqual([]);
    expect(midMonth.warnings).toEqual([expect.objectContaining({ code: 'MID_MONTH_CHANGE', month: '2026-06' })]);

    const overlap = service.validateContractPeriods(tenantChangeFixture.negativeCases.overlap);
    expect(overlap.valid).toBe(false);
    expect(overlap.errors).toEqual([expect.objectContaining({ code: 'PERIOD_OVERLAP', unitId: 'TEST_WE_10' })]);
    expect(overlap.warnings).toEqual([]);
  });

  it('prepares the new contract side of a tenant change without mutating the predecessor', () => {
    const next = service.prepareTenantChange(current, {
      vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW',
      start_datum: '2026-06-01', end_datum: '', mietmodell: 'Pauschal', erhoehungs_typ: 'Normal',
      soll_kaltmiete: '650', soll_nebenkosten: '210', kaution_soll: '1300', kaution_ist: '0'
    });
    expect(next).toMatchObject({ vertrag_id: 'V_NEW', hauptperson_id: 'P_NEW', start_datum: '2026-06-01',
      aktiv: true, soll_kaltmiete: 650, soll_nebenkosten: 210, soll_gesamt: 860, kaution_soll: 1300, kaution_ist: 0 });
    expect(current).toMatchObject({ vertrag_id: 'V_TEST', hauptperson_id: 'P_OLD', aktiv: true });
  });

  it('leitet Aktivität aus dem Vertragszeitraum ab und ignoriert kaution_ist aus dem Client', () => {
    expect(service.isCurrentlyActive({ start_datum: '2026-01-01', end_datum: '2026-12-31', aktiv: false }, now)).toBe(true);
    expect(service.isCurrentlyActive({ start_datum: '2027-01-01', end_datum: '', aktiv: true }, now)).toBe(false);
    expect(service.isCurrentlyActive({ start_datum: '2025-01-01', end_datum: '2025-12-31', aktiv: true }, now)).toBe(false);
    const next = service.prepareTenantChange(current, {
      vertrag_id: 'V_DEPOSIT', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01',
      kaution_ist: 999
    });
    expect(next.kaution_ist).toBe(0);
  });

  it('rejects a tenant change with a different unit or invalid period', () => {
    expect(() => service.prepareTenantChange(current, {
      vertrag_id: 'V_NEW', einheit_id: 'OTHER_UNIT', hauptperson_id: 'P_NEW', start_datum: '2026-06-01'
    })).toThrow(/Einheit/);
    expect(() => service.prepareTenantChange(current, {
      vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01', end_datum: '2026-05-31'
    })).toThrow(/Mietende liegt vor dem Mietbeginn/);
  });

  it('reports invalid and incomplete contract periods without throwing', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'V_INVALID', einheit_id: 'WE_1', start_datum: '2026-02-30', end_datum: '' },
      { vertrag_id: 'V_REVERSED', einheit_id: 'WE_2', start_datum: '2026-04-01', end_datum: '2026-03-31' },
      { vertrag_id: 'V_MISSING', einheit_id: 'WE_3', aktiv: true, hauptperson_id: 'P3', soll_gesamt: 500, start_datum: '' }
    ]);
    expect(result.valid).toBe(false);
    expect(result.errors.map(error => error.code)).toEqual(['PERIOD_DATE_INVALID', 'PERIOD_END_BEFORE_START', 'PERIOD_DATE_INVALID']);
  });

  it('ignores inactive vacancy placeholders without a start date', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'VACANCY', einheit_id: 'WE_1', aktiv: false, start_datum: '', soll_gesamt: 0 },
      { vertrag_id: 'ACTIVE_MISSING_START', einheit_id: 'WE_2', aktiv: true, start_datum: '', soll_gesamt: 650 }
    ]);

    expect(result.errors).toEqual([
      expect.objectContaining({ code: 'PERIOD_DATE_INVALID', vertragId: 'ACTIVE_MISSING_START' })
    ]);
  });

  it('erkennt einen leeren Platzhalter auch bei leerem oder stale Aktiv-Flag', () => {
    expect(service.isVacancyPlaceholder({
      vertrag_id: 'VACANCY_STALE_FLAG', einheit_id: 'WE_1', aktiv: true, start_datum: '', soll_gesamt: 0
    })).toBe(true);
    expect(service.validateContractPeriods([
      { vertrag_id: 'VACANCY_STALE_FLAG', einheit_id: 'WE_1', aktiv: true, start_datum: '', soll_gesamt: 0 }
    ]).errors).toEqual([]);
  });

  it('ignores inactive contracts without a start date', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'HISTORICAL_MISSING_START', einheit_id: 'WE_1', aktiv: false, start_datum: '', soll_gesamt: 650 }
    ]);

    expect(result.errors).toEqual([]);
  });

  it('findet Überschneidungen gegen das laufende maximale Vertragsende', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'V_LONG', einheit_id: 'WE_1', start_datum: '2020-01-01', end_datum: '2026-12-31' },
      { vertrag_id: 'V_SHORT', einheit_id: 'WE_1', start_datum: '2021-01-01', end_datum: '2021-06-30' },
      { vertrag_id: 'V_LATE', einheit_id: 'WE_1', start_datum: '2022-01-01', end_datum: '' }
    ]);

    expect(result.errors.map(error => [error.previousVertragId, error.vertragId])).toEqual([
      ['V_LONG', 'V_SHORT'],
      ['V_LONG', 'V_LATE']
    ]);
  });

  it('meldet auch einen neuen Vertrag nach einem offenen Vorgänger als Überschneidung', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'V_OPEN', einheit_id: 'WE_2', start_datum: '2020-01-01', end_datum: '' },
      { vertrag_id: 'V_NEXT', einheit_id: 'WE_2', start_datum: '2026-01-01', end_datum: '' }
    ]);

    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([expect.objectContaining({ code: 'PERIOD_OVERLAP', previousVertragId: 'V_OPEN', vertragId: 'V_NEXT' })]);
  });

  it('berechnet eine Lücke nach einem überlappenden Zwischenvertrag über die echte Abdeckung', () => {
    const result = service.validateContractPeriods([
      { vertrag_id: 'V_LONG', einheit_id: 'WE_3', start_datum: '2020-01-01', end_datum: '2026-12-31' },
      { vertrag_id: 'V_SHORT', einheit_id: 'WE_3', start_datum: '2021-01-01', end_datum: '2021-06-30' },
      { vertrag_id: 'V_LATE', einheit_id: 'WE_3', start_datum: '2027-01-01', end_datum: '' }
    ]);

    expect(result.errors).toHaveLength(1);
    expect(result.warnings).toEqual([]);
  });
});

function backendFixture({ token = 'test-only', writeFailure = false, partyWriteFailure = false, extraContracts = [], extraUnits = [] } = {}) {
  const headers = Object.keys(current).concat(service.fields.filter(key => !(key in current)), ['kaution_ist']);
  const row = headers.map(key => current[key] === undefined ? '' : current[key]);
  const grid = [headers, row].concat(extraContracts.map(item => headers.map(key => item[key] === undefined ? '' : item[key])));
  const log = [service.historyHeaders.slice()];
  const makeSheet = values => ({
    getDataRange: () => ({ getValues: () => values.map(row => row.slice()) }),
    getLastColumn: () => values[0].length, getLastRow: () => values.length,
    getRange(r, c, h = 1, w = 1) {
      return {
        getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => values[r - 1 + i]?.[c - 1 + j] ?? '')),
        getValue: () => values[r - 1]?.[c - 1] ?? '', getFormula: () => '',
        getNumberFormat: () => (values.formats ||= {})[r + ',' + c] || 'General',
        setNumberFormat(format) { (values.formats ||= {})[r + ',' + c] = format; },
        setValue(value) { values[r - 1][c - 1] = value; },
        setValues(rows) {
          if (values === log && writeFailure) throw new Error('History write failed');
          if (values === parties && partyWriteFailure) throw new Error('Party write failed');
          // Wie Sheets: ein führendes Apostroph erzwingt Text und wird nicht gespeichert.
          rows.forEach((row, i) => { values[r - 1 + i] ||= []; row.forEach((value, j) => {
            values[r - 1 + i][c - 1 + j] = typeof value === 'string' && value.startsWith("'") ? value.slice(1) : value;
          }); });
        },
        clearContent() { if (r <= values.length) values.splice(r - 1, 1); }
      };
    }
  });
  const people = [['person_id', 'name', 'vorname'], ['P_OLD', 'Alt', 'Mieter'], ['P_NEW', 'Neu', 'Mieter']];
  const parties = [['vertrag_id', 'person_id', 'rolle', 'ordnet', 'vollmacht'],
    [current.vertrag_id, current.hauptperson_id, 'Hauptmieter', 1, true]];
  const protocol = [service.tenantChangeProtocolHeaders.slice()];
  const sheets = {
    Vertraege: makeSheet(grid), Mietanpassungen: makeSheet(log),
    Einheiten: makeSheet([Object.keys(unit), Object.values(unit)].concat(extraUnits.map(item => Object.keys(unit).map(key => item[key] ?? '')))),
    Personen: makeSheet(people), Vertragsparteien: makeSheet(parties), MieterwechselProtokoll: makeSheet(protocol), _view_aktive_mieter: makeSheet([['vertrag_id']])
  };
  let viewUpdates = 0;
  const source = readFileSync(new URL('../apps-script/Contracts.gs', import.meta.url), 'utf8');
  // Contracts.gs nutzt constantTimeEquals_ aus Code.gs (gemeinsamer globaler Scope in Apps Script).
  const code = backendCode();
  const constantTimeEquals_ = code.match(/function constantTimeEquals_\([\s\S]*?\n}\n/)[0];
  const factory = new Function('PropertiesService', 'Utilities', 'SpreadsheetApp', 'getSheetData_', 'updateAktiveMieterView', `${shared};${constantTimeEquals_};${source};return { handleContractWrite, handleTenantChange, handleNewLease };`);
  const handlers = factory({ getScriptProperties: () => ({ getProperty: () => token }) }, { getUuid: () => 'test-history-id' }, { flush() {} },
    sheet => { const rows = sheet.getDataRange().getValues(); return rows.slice(1).map(row => Object.fromEntries(rows[0].map((key, i) => [key, row[i]]))); },
    () => { viewUpdates++; });
  const ss = { getSheetByName: name => sheets[name] };
  const original = Object.fromEntries(headers.map((key, i) => [key, row[i]]));
  return { grid, log, parties, protocol, people, original, headers, sheets, updates: () => viewUpdates,
    write: payload => handlers.handleContractWrite(ss, { token: 'test-only', vertrag_id: current.vertrag_id,
      erwarteter_stand: service.snapshot(original), ...payload }),
    tenantChange: payload => handlers.handleTenantChange(ss, { ...payload, token: payload.token === undefined ? 'test-only' : payload.token }),
    newLease: payload => handlers.handleNewLease(ss, { ...payload, token: payload.token === undefined ? 'test-only' : payload.token }) };
}

describe('contract backend persistence', () => {
  it('updates by contract id after sorting, not by the old row position', () => {
    const fixture = backendFixture();
    const other = fixture.grid[1].slice();
    other[fixture.headers.indexOf('vertrag_id')] = 'V_DIFFERENT';
    fixture.grid.splice(1, 0, other);
    const result = fixture.write({ data: { vertrag_hinweis: 'Found by id' } });
    expect(result.vertrag.vertrag_id).toBe(current.vertrag_id);
    expect(fixture.grid[1][fixture.headers.indexOf('vertrag_hinweis')]).toBe('');
    expect(fixture.grid[2][fixture.headers.indexOf('vertrag_hinweis')]).toBe('Found by id');
  });
  it('rejects duplicate contract ids rather than updating an arbitrary row', () => {
    const fixture = backendFixture();
    fixture.grid.push(fixture.grid[1].slice());
    expect(() => fixture.write({ data: { vertrag_hinweis: 'No save' } })).toThrow(/eindeutig/);
    expect(fixture.log).toHaveLength(1);
  });
  it('persists an index adjustment and preserves existing history on the next write', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      const fixture = backendFixture();
      const result = fixture.write({ typ: 'INDEX_ANWENDEN', data: input });
      expect(result.vertrag.soll_kaltmiete).toBe(660);
      expect(result.vertrag.soll_nebenkosten).toBe(200);
      expect(result.anpassung.art).toBe('INDEX');
      expect(JSON.parse(result.anpassung.vorher_json).index_basis_wert).toBe(100);
      expect(JSON.parse(result.anpassung.nachher_json).index_basis_wert).toBe(110);
      fixture.write({ typ: 'VERTRAG_AKTUALISIEREN', data: { vertrag_hinweis: 'Second change' },
        erwarteter_stand: service.snapshot(result.vertrag) });
      expect(fixture.log).toHaveLength(3);
      expect(fixture.log[1][service.historyHeaders.indexOf('art')]).toBe('INDEX');
    } finally { vi.useRealTimers(); }
  });
  it('updates only the existing contract and appends old/new history', () => {
    const fixture = backendFixture();
    const result = fixture.write({ typ: 'VERTRAG_AKTUALISIEREN', data: { vertrag_hinweis: 'Test note', vertragsdokument_url: input.erklaerung_url } });
    expect(fixture.grid).toHaveLength(2);
    expect(fixture.log).toHaveLength(2);
    expect(result.vertrag.vertrag_hinweis).toBe('Test note');
    expect(result.vertrag.vertragsdokument_url).toBe(input.erklaerung_url);
    expect(JSON.parse(result.anpassung.vorher_json).soll_kaltmiete).toBe(600);
    expect(JSON.parse(result.anpassung.nachher_json).soll_nebenkosten).toBe(200);
    expect(fixture.updates()).toBe(1);
  });
  it('rejects a save without real changes and writes no history entry', () => {
    const fixture = backendFixture();
    expect(() => fixture.write({ typ: 'VERTRAG_AKTUALISIEREN', data: { vertrag_hinweis: '', soll_nebenkosten: '200,00' } }))
      .toThrow(/Keine Änderungen/);
    expect(fixture.log).toHaveLength(1);
    expect(Object.fromEntries(fixture.headers.map((key, i) => [key, fixture.grid[1][i]]))).toEqual(fixture.original);
  });
  it('completes a missing index series on a legacy contract', () => {
    const fixture = backendFixture();
    fixture.grid[1][fixture.headers.indexOf('index_reihe')] = '';
    const stand = service.snapshot(Object.fromEntries(fixture.headers.map((key, i) => [key, fixture.grid[1][i]])));
    const result = fixture.write({ typ: 'VERTRAG_AKTUALISIEREN', erwarteter_stand: stand,
      data: { index_basis_wert: '100', index_basis_monat: '2024-03', index_reihe: 'VPI Deutschland 2020=100' } });
    expect(result.vertrag.index_reihe).toBe('VPI Deutschland 2020=100');
    expect(fixture.log).toHaveLength(2);
  });
  it('rejects concurrent edits and unconfigured access before writing', () => {
    const fixture = backendFixture();
    expect(() => fixture.write({ data: {}, erwarteter_stand: 'stale' })).toThrow(/inzwischen/);
    expect(fixture.log).toHaveLength(1);
    expect(() => backendFixture({ token: '' }).write({ data: {} })).toThrow(/Zugangsschlüssel für Vertragsänderungen ist falsch/);
  });
  it('restores the original contract if the history write fails', () => {
    const fixture = backendFixture({ writeFailure: true });
    expect(() => fixture.write({ data: { vertrag_hinweis: 'No save' } })).toThrow(/History/);
    expect(Object.fromEntries(fixture.headers.map((key, i) => [key, fixture.grid[1][i]]))).toEqual(fixture.original);
    expect(fixture.log).toHaveLength(1);
  });

  it('speichert einen Mieterwechsel atomar mit beendetem Vorgänger und neuen Vertragsparteien', () => {
    const fixture = backendFixture();
    const result = fixture.tenantChange({
      vertrag_id: current.vertrag_id,
      erwarteter_stand: service.snapshot(fixture.original),
      data: {
        vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW',
        start_datum: '2026-06-01', mietmodell: 'Pauschal', erhoehungs_typ: 'Normal',
        soll_kaltmiete: 650, soll_nebenkosten: 210, kaution_soll: 1300, kaution_ist: 0
      }
    });
    expect(result.status).toBe('success');
    expect(result.vertrag_alt).toMatchObject({ vertrag_id: current.vertrag_id, aktiv: false });
    expect(day(result.vertrag_alt.end_datum)).toBe('2026-05-31');
    expect(result.vertrag_neu).toMatchObject({ vertrag_id: 'V_NEW', aktiv: true, soll_gesamt: 860 });
    expect(day(result.vertrag_neu.start_datum)).toBe('2026-06-01');
    expect(fixture.grid).toHaveLength(3);
    expect(day(fixture.grid[1][fixture.headers.indexOf('end_datum')])).toBe('2026-05-31');
    expect(fixture.grid[1][fixture.headers.indexOf('aktiv')]).toBe(false);
    expect(fixture.parties).toContainEqual(['V_NEW', 'P_NEW', 'Hauptmieter', 1, false]);
    expect(fixture.updates()).toBe(1);
  });

  it('macht einen identischen Mieterwechsel-Retry idempotent und weist eine andere neue ID ab', () => {
    const fixture = backendFixture();
    const payload = {
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' }
    };
    expect(fixture.tenantChange(payload).status).toBe('success');
    const newContract = fixture.grid.find(row => row[fixture.headers.indexOf('vertrag_id')] === 'V_NEW');
    newContract[fixture.headers.indexOf('soll_kaltmiete')] = 999;
    newContract[fixture.headers.indexOf('soll_gesamt')] = 1199;
    newContract[fixture.headers.indexOf('kaution_ist')] = 300;
    fixture.grid[1][fixture.headers.indexOf('vertrag_hinweis')] = 'Vorgänger nachträglich korrigiert';
    const retry = fixture.tenantChange({ ...payload, data: { ...payload.data, end_datum: '' } });
    expect(retry).toMatchObject({ status: 'success', bereits_vorhanden: true });
    expect(fixture.grid).toHaveLength(3);
    expect(fixture.parties).toHaveLength(3);
    expect(fixture.protocol).toHaveLength(2);
    expect(() => fixture.tenantChange({ ...payload, data: { ...payload.data, vertrag_id: 'V_OTHER' } })).toThrow(/bisherige Vertrag wurde inzwischen geändert|Stale|geändert/);
  });

  it('weist denselben Mieterwechsel mit abweichender Miete oder Kaution als ID-Konflikt ab', () => {
    const fixture = backendFixture();
    const payload = {
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01', soll_kaltmiete: 650, kaution_soll: 1300 }
    };
    fixture.tenantChange(payload);
    expect(() => fixture.tenantChange({ ...payload, data: { ...payload.data, soll_kaltmiete: 651 } })).toThrow(/bereits mit anderen Daten/);
    expect(() => fixture.tenantChange({ ...payload, data: { ...payload.data, kaution_soll: 1400 } })).toThrow(/bereits mit anderen Daten/);
    expect(fixture.grid).toHaveLength(3);
  });

  it('setzt einen zukünftigen Mieterwechsel erst zum Vertragsbeginn aktiv', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-21T12:00:00Z'));
    try {
      const fixture = backendFixture();
      const result = fixture.tenantChange({
        vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
        data: { vertrag_id: 'V_FUTURE', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2027-01-01' }
      });
      expect(result.vertrag_alt).toMatchObject({ aktiv: true });
      expect(day(result.vertrag_alt.end_datum)).toBe('2026-12-31');
      expect(result.vertrag_neu).toMatchObject({ aktiv: false });
      expect(day(result.vertrag_neu.start_datum)).toBe('2027-01-01');
      expect(fixture.grid[1][fixture.headers.indexOf('aktiv')]).toBe(true);
      expect(fixture.grid[2][fixture.headers.indexOf('aktiv')]).toBe(false);
    } finally { vi.useRealTimers(); }
  });

  it('verhindert Überschneidungen, unbekannte Personen und veraltete Vertragsstände vor jedem Schreiben', () => {
    const overlap = backendFixture();
    overlap.original.end_datum = '2027-06-30';
    overlap.grid[1][overlap.headers.indexOf('end_datum')] = '2027-06-30';
    expect(() => overlap.tenantChange({
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(overlap.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2027-06-01' }
    })).toThrow(/überschneidet|liegt vor dem Ende/);
    expect(overlap.grid).toHaveLength(2);
    expect(overlap.parties).toHaveLength(2);

    const unknown = backendFixture();
    expect(() => unknown.tenantChange({
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(unknown.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_UNKNOWN', start_datum: '2026-06-01' }
    })).toThrow(/Person ist nicht mehr vorhanden/);
    expect(unknown.grid).toHaveLength(2);

    const stale = backendFixture();
    expect(() => stale.tenantChange({
      vertrag_id: current.vertrag_id, erwarteter_stand: 'stale',
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' }
    })).toThrow(/inzwischen geändert/);
    expect(stale.grid).toHaveLength(2);
  });

  it('rollt den Wechsel zurück, wenn die neuen Vertragsparteien nicht geschrieben werden können', () => {
    const fixture = backendFixture({ partyWriteFailure: true });
    expect(() => fixture.tenantChange({
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' }
    })).toThrow(/Party write failed/);
    expect(fixture.grid).toHaveLength(2);
    expect(fixture.grid[1][fixture.headers.indexOf('end_datum')]).toBe('');
    expect(fixture.grid[1][fixture.headers.indexOf('aktiv')]).toBe(true);
    expect(fixture.parties).toHaveLength(2);
    expect(fixture.updates()).toBe(0);
  });

  it('weist doppelte Vertragsparteien und falsche Tokens ab', () => {
    const duplicate = backendFixture();
    expect(() => duplicate.tenantChange({
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(duplicate.original),
      data: { vertrag_id: 'V_DUPLICATE', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' },
      parteien: [
        { person_id: 'P_NEW', rolle: 'Hauptmieter' },
        { person_id: 'P_NEW', rolle: 'Mitmieter' }
      ]
    })).toThrow(/verschiedene Personen/);

    const forbidden = backendFixture();
    expect(() => forbidden.tenantChange({
      token: 'wrong-token', vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(forbidden.original),
      data: { vertrag_id: 'V_FORBIDDEN', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' }
    })).toThrow(/Zugangsschlüssel für Vertragsänderungen ist falsch/);
  });
});

describe('Neuvermietung und neue Personen (P6.7c, Backend 4.8.20)', () => {
  const VACANT = 'TEST_WE_07';
  const lease = (overrides = {}) => ({
    data: { vertrag_id: '39', einheit_id: VACANT, hauptperson_id: 'P_NEW', start_datum: '2026-12-01',
      mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 700, soll_nebenkosten: 180, kaution_soll: 2100,
      ...overrides.data },
    ...(overrides.parteien ? { parteien: overrides.parteien } : {}),
    ...(overrides.neue_personen ? { neue_personen: overrides.neue_personen } : {})
  });
  const vacantFixture = (options = {}) => backendFixture({ extraUnits: [{ einheit_id: VACANT, typ: 'Wohnung' }], ...options });
  const cell = (fixture, row, key) => row[fixture.headers.indexOf(key)];

  it('legt für eine leerstehende Einheit einen Vertrag ohne Vorgänger an', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
    try {
      const fixture = vacantFixture();
      const result = fixture.newLease(lease());
      expect(result).toMatchObject({ status: 'success', vertrag_neu: { vertrag_id: '39', einheit_id: VACANT, aktiv: true,
        soll_gesamt: 880, kaution_ist: 0, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 } });
      expect(fixture.grid).toHaveLength(3);
      expect(cell(fixture, fixture.grid[1], 'end_datum')).toBe(''); // anderer Vertrag unberührt
      expect(fixture.parties).toContainEqual(['39', 'P_NEW', 'Hauptmieter', 1, false]);
      expect(fixture.protocol[1].slice(1, 3)).toEqual(['', '39']);
      expect(fixture.updates()).toBe(1);
    } finally { vi.useRealTimers(); }
  });

  it('übernimmt nichts von früheren Verträgen der Einheit', () => {
    const fixture = vacantFixture({ extraContracts: [{ vertrag_id: 'V_FRUEHER', einheit_id: VACANT, hauptperson_id: 'P_OLD',
      start_datum: '2020-01-01', end_datum: '2025-12-31', aktiv: false, mietmodell: 'Pauschal', erhoehungs_typ: 'Index',
      soll_kaltmiete: 500, soll_nebenkosten: 100, vertragsdokument_url: 'https://drive.google.com/file/d/alt/view',
      index_basis_wert: 100, letzte_anpassung: '2024-01-01' }] });
    const result = fixture.newLease(lease());
    expect(result.vertrag_neu).toMatchObject({ mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal' });
    expect(result.vertrag_neu.vertragsdokument_url || '').toBe('');
    expect(result.vertrag_neu.index_basis_wert || '').toBe('');
    expect(result.vertrag_neu.letzte_anpassung || '').toBe('');
  });

  it('lehnt ab, wenn die Einheit einen laufenden Vertrag hat; Leerstands-Platzhalter zählen nicht', () => {
    const occupied = backendFixture();
    expect(() => occupied.newLease(lease({ data: { einheit_id: current.einheit_id } }))).toThrow(/laufenden Vertrag \(V_TEST\).*Mieterwechsel/);
    expect(occupied.grid).toHaveLength(2);

    const placeholder = vacantFixture({ extraContracts: [{ vertrag_id: 'V_LEER', einheit_id: VACANT, aktiv: true, soll_gesamt: 0 }] });
    expect(placeholder.newLease(lease()).status).toBe('success');
  });

  it('lehnt eine Überschneidung mit einem zukünftigen oder früheren Vertrag ab', () => {
    const future = vacantFixture({ extraContracts: [{ vertrag_id: 'V_ZUKUNFT', einheit_id: VACANT, hauptperson_id: 'P_OLD',
      start_datum: '2027-03-01', end_datum: '', mietmodell: 'Pauschal', erhoehungs_typ: 'Normal', soll_kaltmiete: 1, soll_nebenkosten: 1 }] });
    let error;
    try { future.newLease(lease({ data: { end_datum: '' } })); } catch (caught) { error = caught; }
    expect(error).toMatchObject({ code: 'CONTRACT_PERIOD_INVALID' });
    expect(future.grid).toHaveLength(3);
    // mit Ende vor dem künftigen Vertrag passt es
    expect(future.newLease(lease({ data: { end_datum: '2027-02-28' } })).status).toBe('success');
  });

  it('unbekannte Einheit, fehlende Pflichtangaben, falsches Token und erfassen-Rechte werden abgewiesen', () => {
    const fixture = vacantFixture();
    expect(() => fixture.newLease(lease({ data: { einheit_id: 'GIBT_ES_NICHT' } }))).toThrow(/Einheit ist nicht mehr vorhanden/);
    expect(() => fixture.newLease(lease({ data: { mietmodell: '' } }))).toThrow(/Mietmodell/);
    expect(() => fixture.newLease(lease({ data: { start_datum: '' } }))).toThrow();
    expect(() => fixture.newLease(lease({ data: { vertrag_id: '' } }))).toThrow(/Vertrags-ID fehlt/);
    expect(() => fixture.newLease({ ...lease(), token: 'falsch' })).toThrow(/Zugangsschlüssel für Vertragsänderungen ist falsch/);
    expect(() => fixture.newLease(lease({ data: { hauptperson_id: 'P_UNBEKANNT' } }))).toThrow(/Person ist nicht mehr vorhanden/);
    expect(fixture.grid).toHaveLength(2);
    expect(fixture.people).toHaveLength(3);
  });

  it('eine identische Wiederholung legt nichts doppelt an; dieselbe ID mit anderen Daten ist ein Konflikt', () => {
    const fixture = vacantFixture();
    const payload = lease({ neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }],
      data: { hauptperson_id: 'P8' } });
    expect(fixture.newLease(payload).status).toBe('success');
    expect(fixture.newLease(payload)).toMatchObject({ status: 'success', bereits_vorhanden: true });
    expect(fixture.grid).toHaveLength(3);
    expect(fixture.people).toHaveLength(4);
    expect(fixture.parties).toHaveLength(3);
    expect(() => fixture.newLease(lease({ data: { soll_kaltmiete: 701 } }))).toThrow(/inzwischen vergeben/);
  });

  it('UX-2: Backend behält das Feld einer ungültigen neuen Person samt Rolle (bis zur Web-App-Antwort)', () => {
    const fieldOf = fn => { try { fn(); } catch (error) { return { field: error.field, code: error.code, message: error.message }; } return null; };
    const parteien = [{ person_id: 'P8', rolle: 'Hauptmieter' }, { person_id: 'P9', rolle: 'Mitmieter' }];
    expect(fieldOf(() => vacantFixture().newLease(lease({ data: { hauptperson_id: 'P8' }, parteien,
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: '' }, { person_id: 'P9', vorname: 'Franz', name: 'Gans' }] }))))
      .toMatchObject({ field: 'hauptmieter-name', code: 'NEW_LEASE_PERSON_INVALID', message: 'Hauptmieter: Nachname fehlt. Bitte eingeben.' });
    expect(fieldOf(() => vacantFixture().newLease(lease({ data: { hauptperson_id: 'P8' }, parteien,
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }, { person_id: 'P9', vorname: '=X', name: 'Gans' }] }))))
      .toMatchObject({ field: 'mitmieter-vorname', message: expect.stringMatching(/^Mitmieter: Vorname darf nicht mit/) });
    // Ohne passende Vertragspartei bleibt das reine Feld erhalten.
    expect(fieldOf(() => vacantFixture().newLease(lease({ data: { hauptperson_id: 'P8' },
      neue_personen: [{ person_id: 'P8', vorname: '', name: 'Gans' }] }))))
      .toMatchObject({ field: 'vorname', message: expect.stringMatching(/^Neue Person: Vorname fehlt/) });
  });

  it('legt neue Personen mit an, schützt Text vor Umdeutung und weist Namenskonflikte ab', () => {
    const fixture = vacantFixture();
    const result = fixture.newLease(lease({
      data: { hauptperson_id: 'P8' },
      neue_personen: [{ person_id: 'P8', vorname: ' Gitta ', name: 'Gans' }, { person_id: 'P9', vorname: 'Franz', name: 'Gans' }],
      parteien: [{ person_id: 'P8', rolle: 'Hauptmieter' }, { person_id: 'P9', rolle: 'Mitmieter' }]
    }));
    expect(result.neue_personen).toEqual([{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }, { person_id: 'P9', vorname: 'Franz', name: 'Gans' }]);
    expect(fixture.people.slice(3)).toEqual([['P8', 'Gans', 'Gitta'], ['P9', 'Gans', 'Franz']]);
    expect(fixture.parties.slice(2).map(row => row.slice(0, 3))).toEqual([['39', 'P8', 'Hauptmieter'], ['39', 'P9', 'Mitmieter']]);

    const conflict = vacantFixture();
    expect(() => conflict.newLease(lease({ data: { hauptperson_id: 'P_NEW' },
      neue_personen: [{ person_id: 'P_NEW', vorname: 'Anders', name: 'Heißend' }] }))).toThrow(/anderen Namen vergeben/);
    expect(() => conflict.newLease(lease({ data: { hauptperson_id: 'P8' },
      neue_personen: [{ person_id: 'P8', vorname: '=HYPERLINK("x")', name: 'Gans' }] }))).toThrow(/darf nicht mit/);
    expect(() => conflict.newLease(lease({ data: { hauptperson_id: 'P_NEW' },
      neue_personen: [{ person_id: 'P8', vorname: 'Ohne', name: 'Vertrag' }] }))).toThrow(/weder Haupt- noch Mitmieter/);
    expect(conflict.people).toHaveLength(3);
    expect(conflict.grid).toHaveLength(2);
  });

  it('rollt Vertrag und neue Personen zurück, wenn die Vertragsparteien nicht geschrieben werden können', () => {
    const fixture = vacantFixture({ partyWriteFailure: true });
    expect(() => fixture.newLease(lease({ data: { hauptperson_id: 'P8' },
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }] }))).toThrow(/Party write failed/);
    expect(fixture.grid).toHaveLength(2);
    expect(fixture.people).toHaveLength(3);
    expect(fixture.protocol).toHaveLength(1);
    expect(fixture.updates()).toBe(0);
  });

  it('Mieterwechsel legt eine neue Person mit an; ohne neue Personen bleibt der Fingerabdruck wie bisher', () => {
    const fixture = backendFixture();
    const payload = {
      vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P8', start_datum: '2026-06-01' },
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }]
    };
    expect(fixture.tenantChange(payload)).toMatchObject({ status: 'success', neue_personen: [{ person_id: 'P8' }] });
    expect(fixture.people[3]).toEqual(['P8', 'Gans', 'Gitta']);
    expect(fixture.tenantChange(payload)).toMatchObject({ status: 'success', bereits_vorhanden: true });
    expect(fixture.people).toHaveLength(4);

    const plain = backendFixture();
    const plainPayload = { vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(plain.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' } };
    plain.tenantChange(plainPayload);
    const stored = plain.protocol[1][service.tenantChangeProtocolHeaders.indexOf('request_fingerprint')];
    expect(stored).toBe(service.snapshot({ vertrag_alt_id: current.vertrag_id,
      data: { einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01', vertrag_id: 'V_NEW' },
      parteien: [{ person_id: 'P_NEW', rolle: 'Hauptmieter', ordnet: 1, vollmacht: false }] }));
  });

  it('nextSequentialId folgt dem vorhandenen Schema', () => {
    expect(service.nextSequentialId([12, '37', 38, 'V_TEST'])).toBe('39');
    expect(service.nextSequentialId(['P1', 'P7', 'P_OLD'], 'P')).toBe('P8');
    expect(service.nextSequentialId(['TEST_V1', 'TEST_V8_ALT'], 'V')).toBe('TEST_V2');
    expect(service.nextSequentialId([], 'P')).toBe('P1');
  });
});

describe('Vertrags-Token (constantTimeEquals_, Backend 4.8.19)', () => {
  it('Contracts.gs vergleicht das Token nur über constantTimeEquals_', () => {
    const source = readFileSync(new URL('../apps-script/Contracts.gs', import.meta.url), 'utf8');
    expect(source).not.toMatch(/token\s*[!=]==?\s*configuredToken|configuredToken\s*[!=]==?/);
    // Vertragsänderung/Index, Mieterwechsel, Neuvermietung (ab 4.8.20)
    expect(source.match(/constantTimeEquals_\(payload\.token, configuredToken\)/g)).toHaveLength(3);
  });

  it('weist gleich lange, verkürzte und fehlende Tokens ab', () => {
    for (const token of ['test-onlx', 'test-onl', 'test-only-', null]) {
      const fixture = backendFixture();
      expect(() => fixture.tenantChange({
        token, vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
        data: { vertrag_id: 'V_T', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2026-06-01' }
      }), String(token)).toThrow(/Zugangsschlüssel für Vertragsänderungen ist falsch/);
    }
  });
});

describe('contract schema preparation', () => {
  it('legt das Protokollblatt für idempotente Mieterwechsel explizit an', () => {
    const contractCode = readFileSync(new URL('../apps-script/ContractService.js', import.meta.url), 'utf8');
    const contractsCode = readFileSync(new URL('../apps-script/Contracts.gs', import.meta.url), 'utf8');
    const schemaHeaders = [...service.fields];
    const sheets = {
      Vertraege: {
        getLastColumn: () => schemaHeaders.length,
        getMaxColumns: () => schemaHeaders.length,
        getRange: () => ({ getValues: () => [schemaHeaders] })
      },
      Objekte: {
        getLastColumn: () => 1,
        getMaxColumns: () => 1,
        insertColumnsAfter: vi.fn(),
        getRange: () => ({
          getValues: () => [['objekt_id']],
          setValues: values => { sheets.Objekte.headers = values[0]; }
        }),
        headers: []
      }
    };
    const insertSheet = name => {
      const sheet = {
        headers: [],
        formatCalls: [],
        getLastColumn: () => sheet.headers.length,
        getMaxRows: () => 10,
        getRange: () => ({
          getValues: () => [sheet.headers],
          setValues: values => { sheet.headers = values[0]; },
          setNumberFormat: value => sheet.formatCalls.push(value)
        })
      };
      sheets[name] = sheet;
      return sheet;
    };
    const SpreadsheetApp = {
      getActiveSpreadsheet: () => ({
        getSheetByName: name => sheets[name],
        insertSheet
      })
    };
    const prepareContractSchema = new Function('SpreadsheetApp', `${contractCode};${contractsCode};return prepareContractSchema;`)(SpreadsheetApp);

    prepareContractSchema();

    expect(sheets.MieterwechselProtokoll.headers).toEqual(service.tenantChangeProtocolHeaders);
    expect(sheets['MieterhöhungsPrüfungen'].headers).toEqual(service.rentIncreaseReviewHeaders);
    expect(sheets.Objekte.headers).toEqual(service.objectRuleFields);
    // Datumsregel: Datums- und Zeitspalten als Datum formatiert, nicht als Text.
    expect(sheets['MieterhöhungsPrüfungen'].formatCalls).toEqual(['dd.MM.yyyy HH:mm:ss', 'dd.MM.yyyy', 'dd.MM.yyyy HH:mm:ss']);
  });
});

describe('contract client data access', () => {
  const cloudSource = readFileSync(new URL('../cloud-service.js', import.meta.url), 'utf8');
  const store = { hv_access_key: 'test-key' };
  const localStorage = { getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); }, removeItem: key => { delete store[key]; } };
  const loadCloud = fetch => new Function('CONFIG', 'fetch', 'localStorage', 'navigator', `${cloudSource};return cloudService;`)(
    { API_URL: 'https://example.test/api' }, fetch, localStorage, { onLine: true });
  const reply = body => ({ ok: true, text: async () => JSON.stringify(body) });
  it('loads legacy contracts, new fields and history through the existing state', () => {
    const source = readFileSync(new URL('../data-service.js', import.meta.url), 'utf8');
    const data = new Function(`${source};return dataService;`)();
    data.setInitialData({ Vertraege: [{ ...current, vertragsdokument_url: input.erklaerung_url }], Mietanpassungen: [{ anpassung_id: 'TEST_LOG' }] });
    expect(data.state.vertraege[0].vertragsdokument_url).toBe(input.erklaerung_url);
    expect(data.state.mietanpassungen).toHaveLength(1);
    data.setInitialData({ Vertraege: [current] });
    expect(data.state.mietanpassungen).toEqual([]);
  });
  it('does not POST contract writes to an old backend', async () => {
    const fetch = vi.fn().mockResolvedValue(reply({ Vertraege: [] }));
    await expect(loadCloud(fetch).saveContract({ typ: 'VERTRAG_AKTUALISIEREN' })).rejects.toThrow(/noch nicht/);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('requires a real acknowledgement and sends financial edits only once', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply({ contract_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'success', vertrag: current, anpassung: { art: 'INDEX' } }));
    const payload = { typ: 'INDEX_ANWENDEN', vertrag_id: current.vertrag_id, data: input };
    expect((await loadCloud(fetch).saveContract(payload)).vertrag).toEqual(current);
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ ...payload, key: 'test-key' });
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({ typ: 'LESEN', view: 'vertrag_capabilities', key: 'test-key' });
  });
  it('sends rent review completion through the backend capability', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply({ rent_increase_review_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'success', review: { vertrag_id: current.vertrag_id, status: 'ERLEDIGT' } }));
    const payload = { typ: 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN', aktion: 'ABSCHLIESSEN', vertrag_id: current.vertrag_id, signatur: 'sig' };
    const result = await loadCloud(fetch).saveRentIncreaseReview(payload);
    expect(result.review.status).toBe('ERLEDIGT');
    expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ ...payload, key: 'test-key' });
  });
  it('reuses a positive rent review capability for five minutes and rechecks after a rejection', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply({ rent_increase_review_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'success', review: { vertrag_id: current.vertrag_id, status: 'ERLEDIGT' } }))
      .mockResolvedValueOnce(reply({ status: 'success', review: { vertrag_id: current.vertrag_id, status: 'OFFEN' } }))
      .mockResolvedValueOnce(reply({ status: 'error', message: 'Keine Berechtigung' }))
      .mockResolvedValueOnce(reply({ rent_increase_review_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'success', review: { vertrag_id: current.vertrag_id, status: 'ERLEDIGT' } }));
    const cloud = loadCloud(fetch);
    const payload = { typ: 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN', aktion: 'ABSCHLIESSEN', vertrag_id: current.vertrag_id };
    await cloud.saveRentIncreaseReview(payload);
    await cloud.saveRentIncreaseReview({ ...payload, aktion: 'WIEDER_OEFFNEN' });
    expect(fetch).toHaveBeenCalledTimes(3);
    await expect(cloud.saveRentIncreaseReview(payload)).rejects.toThrow('Keine Berechtigung');
    await cloud.saveRentIncreaseReview(payload);
    const views = fetch.mock.calls.map(call => JSON.parse(call[1].body).view).filter(Boolean);
    expect(views).toEqual(['vertrag_capabilities', 'vertrag_capabilities']);
  });
  it('does not turn network or backend failures into queued success', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(reply({ contract_writes: true }))
      .mockRejectedValueOnce(new Error('Network failure'));
    await expect(loadCloud(fetch).saveContract({})).rejects.toThrow('Network failure');
    const errorFetch = vi.fn()
      .mockResolvedValueOnce(reply({ contract_writes: true }))
      .mockResolvedValueOnce(reply({ status: 'error', message: 'Conflict' }));
    await expect(loadCloud(errorFetch).saveContract({})).rejects.toThrow('Conflict');
  });
});

describe('contract view', () => {
  it('saves the original selected contract even if selection changes during the request', async () => {
    const source = contractUiSource();
    let resolveSave;
    const saveContract = vi.fn(() => new Promise(resolve => { resolveSave = resolve; }));
    const first = { ...current, erhoehungs_typ: 'Normal' };
    const second = { ...first, vertrag_id: 'V_OTHER' };
    const dataService = { state: { vertraege: [first, second], einheiten: [unit], mietanpassungen: [],
      view_aktive_mieter: [{ vertrag_id: first.vertrag_id, soll_gesamt: 800 }] } };
    const fields = Object.fromEntries(service.editable.map(key => ['contract-' + key, { value: first[key] ?? '' }]));
    fields['contract-message'] = { textContent: '' };
    fields['contract-vertrag_hinweis'].value = 'Neuer Hinweis';
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveContract }, { getElementById: id => fields[id] });
    ui.selectedId = first.vertrag_id;
    ui.loadedSnapshot = service.snapshot(first);
    ui.render = vi.fn();
    const pending = ui.save(false);
    ui.selectedId = second.vertrag_id;
    const changed = { ...first, vertrag_hinweis: 'Neuer Hinweis', soll_gesamt: 820 };
    resolveSave({ vertrag: changed, anpassung: { anpassung_id: 'TEST_LOG' } });
    await pending;
    expect(saveContract.mock.calls[0][0].vertrag_id).toBe(first.vertrag_id);
    expect(saveContract.mock.calls[0][0].data).toEqual({ vertrag_hinweis: 'Neuer Hinweis' });
    expect(dataService.state.vertraege[0].soll_gesamt).toBe(820);
    expect(dataService.state.vertraege[1]).toEqual(second);
    expect(dataService.state.view_aktive_mieter[0].soll_gesamt).toBe(820);
    expect(dataService.state.mietanpassungen).toHaveLength(1);
    expect(ui.busy).toBe(false);
    expect(fields['contract-message'].textContent).toMatch(/Vertragsdaten gespeichert/);
    expect(fields['contract-message'].className).toContain('contract-status-success');
  });
  it('reports a failed save as an error message', async () => {
    const source = contractUiSource();
    const first = { ...current, erhoehungs_typ: 'Normal' };
    const dataService = { state: { vertraege: [first], einheiten: [unit], mietanpassungen: [], view_aktive_mieter: [] } };
    const fields = Object.fromEntries(service.editable.map(key => ['contract-' + key, { value: first[key] ?? '' }]));
    fields['contract-message'] = { textContent: '' };
    fields['contract-vertrag_hinweis'].value = 'Neuer Hinweis';
    const saveContract = vi.fn().mockRejectedValue(new Error('Vertrags-Schreibzugriff nicht freigeschaltet.'));
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveContract }, { getElementById: id => fields[id] });
    ui.selectedId = first.vertrag_id;
    ui.loadedSnapshot = service.snapshot(first);
    ui.render = vi.fn();
    await ui.save(false);
    expect(fields['contract-message'].textContent).toMatch(/nicht freigeschaltet/);
    expect(fields['contract-message'].className).toContain('contract-status-error');
    expect(ui.busy).toBe(false);
  });
  it('fades out success messages but keeps errors, even when messages replace each other', () => {
    vi.useFakeTimers();
    const source = contractUiSource();
    const element = { textContent: '', className: '', setAttribute: vi.fn() };
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
      {}, service, {}, { getElementById: () => element });
    ui.message('✓ Gespeichert', 'success');
    expect(element.setAttribute).toHaveBeenLastCalledWith('role', 'status');
    vi.advanceTimersByTime(6000);
    expect(element.textContent).toBe('');
    ui.message('Erste', 'success');
    vi.advanceTimersByTime(3000);
    ui.message('Zweite', 'success');
    vi.advanceTimersByTime(3500);
    expect(element.textContent).toBe('Zweite');
    vi.advanceTimersByTime(3000);
    expect(element.textContent).toBe('');
    ui.message('Fehler', 'error');
    expect(element.setAttribute).toHaveBeenLastCalledWith('role', 'alert');
    vi.advanceTimersByTime(60000);
    expect(element.textContent).toBe('Fehler');
    vi.useRealTimers();
  });
  it('does not send or require a token when nothing was changed', async () => {
    const source = contractUiSource();
    const saveContract = vi.fn();
    const first = { ...current, erhoehungs_typ: 'Normal' };
    const dataService = { state: { vertraege: [first], einheiten: [unit], mietanpassungen: [], view_aktive_mieter: [] } };
    const fields = Object.fromEntries(service.editable.map(key => ['contract-' + key, { value: first[key] ?? '' }]));
    fields['contract-message'] = { textContent: '' };
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveContract }, { getElementById: id => fields[id] });
    ui.selectedId = first.vertrag_id;
    await ui.save(false);
    expect(saveContract).not.toHaveBeenCalled();
    expect(fields['contract-message'].textContent).toMatch(/Keine Änderungen/);
    expect(ui.busy).toBe(false);
  });
  describe('UX-1: Feldmarkierung beim Speichern', () => {
    const element = (id, value = '', details = null) => {
      const classes = new Set();
      const attributes = {};
      return {
        id, value, classes, attributes, inserted: null, focused: false,
        classList: { add: name => classes.add(name), remove: name => classes.delete(name), contains: name => classes.has(name) },
        setAttribute: (name, val) => { attributes[name] = val; },
        removeAttribute: name => { delete attributes[name]; },
        addEventListener() {},
        insertAdjacentElement(position, node) { this.inserted = node; },
        closest: selector => (selector === 'details' ? details : null),
        focus() { this.focused = true; },
        scrollIntoView() {}
      };
    };
    const setup = (contract, values) => {
      const source = contractUiSource();
      const saveContract = vi.fn();
      const details = { open: false };
      const fields = Object.fromEntries(service.editable.map(key => ['contract-' + key, element('contract-' + key, contract[key] ?? '')]));
      Object.entries(values).forEach(([key, value]) => { fields['contract-' + key].value = value; });
      fields['contract-message'] = { textContent: '', setAttribute() {} };
      const document = {
        getElementById: id => fields[id] || null,
        createElement: () => ({ textContent: '', remove() {} })
      };
      const dataService = { state: { vertraege: [contract], einheiten: [unit], mietanpassungen: [], view_aktive_mieter: [] } };
      const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
        dataService, service, { saveContract }, document);
      ui.selectedId = contract.vertrag_id;
      return { ui, fields, details, saveContract };
    };

    it('Freischalten abgebrochen: nichts senden und sagen, warum', async () => {
      const contract = { ...current, erhoehungs_typ: 'Normal' };
      const { ui, fields, saveContract } = setup(contract, { vertrag_hinweis: 'Neu' });
      ui.writeKey = () => Promise.resolve('');
      await ui.save(false);
      expect(saveContract).not.toHaveBeenCalled();
      expect(fields['contract-message'].textContent).toBe('Nicht gespeichert: Vertragsänderungen sind auf diesem Gerät nicht freigeschaltet.');
      expect(ui.busy).toBe(false);
    });

    it('fehlender Erhöhungstyp wird am Feld markiert und erklärt', async () => {
      const contract = { ...current, erhoehungs_typ: '' };
      const { ui, fields, saveContract } = setup(contract, { vertrag_hinweis: 'Neu' });
      await ui.save(false);
      expect(saveContract).not.toHaveBeenCalled();
      expect(fields['contract-erhoehungs_typ'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-message'].textContent).toMatch(/Erhöhungstyp wählen \(Normal, Staffel oder Index\)/);
    });

    it('mehrere Probleme: alle markieren, erstes Feld fokussieren', async () => {
      const contract = { ...current, erhoehungs_typ: '', mietmodell: '' };
      const { ui, fields } = setup(contract, { vertrag_hinweis: 'Neu' });
      await ui.save(false);
      expect(fields['contract-erhoehungs_typ'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-mietmodell'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-mietmodell'].focused).toBe(true);
      expect(fields['contract-message'].textContent).toBe('Bitte die markierten Felder prüfen.');
    });

    it('Wechsel von Kalendertag (31) auf Werktag setzt den Wert auf den Standard 3', () => {
      const { ui, fields } = setup({ ...current, erhoehungs_typ: 'Normal' }, { zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: '31' });
      ui.updateDeadlineField();
      expect(fields['contract-zahlungsziel_wert'].value).toBe('31');
      expect(fields['contract-zahlungsziel_wert'].max).toBe('31');
      fields['contract-zahlungsziel_typ'].value = 'WERKTAG';
      ui.updateDeadlineField();
      expect(fields['contract-zahlungsziel_wert'].value).toBe('3');
      expect(fields['contract-zahlungsziel_wert'].max).toBe('23');
    });

    it('ungültiger Werktag wird beim Speichern am Feld markiert, nichts gesendet', async () => {
      const contract = { ...current, erhoehungs_typ: 'Normal' };
      const { ui, fields, saveContract } = setup(contract, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '31' });
      await ui.save(false);
      expect(saveContract).not.toHaveBeenCalled();
      expect(fields['contract-zahlungsziel_wert'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-message'].textContent).toBe('Bitte einen Werktag zwischen 1 und 23 eingeben.');
    });

    it('der Schließen-Button leert die Meldung (echter Button mit Beschriftung)', () => {
      const source = contractUiSource();
      const markup = source.match(/<button type="button" class="contract-status-close"[^>]*>/)[0];
      expect(markup).toContain('aria-label="Meldung schließen"');
      const handler = markup.match(/onclick="([^"]*)"/)[1];
      const message = { textContent: 'Bitte die markierten Felder prüfen.' };
      new Function('document', handler)({ getElementById: id => (id === 'contract-message' ? message : null) });
      expect(message.textContent).toBe('');
    });

    it('unlesbare Eingabe im Zahlenfeld: „Bitte eine Zahl eingeben“ statt „fehlt“, nichts senden', async () => {
      const contract = { ...current, erhoehungs_typ: 'Normal' };
      const { ui, fields, saveContract } = setup(contract, { nk_betriebskosten: '' });
      fields['contract-nk_betriebskosten'].validity = { badInput: true };
      await ui.save(false);
      expect(saveContract).not.toHaveBeenCalled();
      expect(fields['contract-nk_betriebskosten'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-message'].textContent).toBe('Betriebskosten: Bitte eine Zahl eingeben.');
    });

    it('ausgeblendete Indexbasis mit unlesbarer Eingabe blockiert einen Normal-Vertrag nicht', async () => {
      const contract = { ...current, erhoehungs_typ: 'Normal' };
      const { ui, fields, saveContract } = setup(contract, { erhoehungs_typ: 'Normal', vertrag_hinweis: 'Neu' });
      fields['contract-index_basis_wert'].validity = { badInput: true };
      await ui.save(false);
      expect(saveContract).toHaveBeenCalledTimes(1);
      expect(fields['contract-index_basis_wert'].classes.has('field-invalid')).toBe(false);
    });

    it('bei Erhöhungstyp Index wird eine unlesbare Indexbasis markiert', async () => {
      const contract = { ...current, erhoehungs_typ: 'Index' };
      const { ui, fields, saveContract } = setup(contract, { erhoehungs_typ: 'Index', vertrag_hinweis: 'Neu' });
      fields['contract-index_basis_wert'].validity = { badInput: true };
      await ui.save(false);
      expect(saveContract).not.toHaveBeenCalled();
      expect(fields['contract-index_basis_wert'].classes.has('field-invalid')).toBe(true);
      expect(fields['contract-message'].textContent).toBe('Verbraucherpreisindex im Bezugsmonat: Bitte eine Zahl eingeben.');
    });

    it('Formulare prüfen selbst (novalidate), damit keine Browser-Blase die Markierung ersetzt', () => {
      ['contract-ui.js', 'contract-create-ui.js', 'payment-ui.js'].forEach(name => {
        const source = readFileSync(new URL('../' + name, import.meta.url), 'utf8');
        const forms = source.match(/<form\b[^>]*>/g);
        expect(forms.length, name).toBeGreaterThan(0);
        forms.forEach(form => expect(form, name).toContain('novalidate'));
      });
    });

    it('vorbelegtes Standard-Zahlungsziel gilt nicht als Änderung', () => {
      const { ui } = setup({ ...current }, {});
      const stored = { zahlungsziel_typ: '', zahlungsziel_wert: '' };
      expect(service.diff(stored, ui.withDeadlineDefaults(stored, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '3' }))).toEqual({});
      expect(service.diff(stored, ui.withDeadlineDefaults(stored, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '5' })))
        .toEqual({ zahlungsziel_wert: '5' });
      expect(service.diff(stored, ui.withDeadlineDefaults(stored, { zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: '3' })))
        .toEqual({ zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: '3' });
      const explicit = { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 };
      expect(service.diff(explicit, ui.withDeadlineDefaults(explicit, { zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '3' }))).toEqual({});
    });
  });
  it('renders existing document links, contract fields and adjustment history safely', () => {
    const source = contractUiSource();
    const fields = {};
    const getElementById = id => fields[id] ||= { innerHTML: '', textContent: '', value: '', addEventListener() {} };
    const escape = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const dataService = { state: { vertraege: [{ ...current,
      vertragsdokument_url: input.erklaerung_url, sondervereinbarungen_url: 'https://drive.google.com/file/d/fictional/addendum',
      vertrag_hinweis: '<script>bad</script>' }],
      einheiten: [unit], personen: [], vertragsparteien: [], mietanpassungen: [
        { vertrag_id: current.vertrag_id, art: 'INDEX', vorher_json: JSON.stringify(current), nachher_json: JSON.stringify({ ...current, soll_kaltmiete: 660 }) }
      ] } };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: escape, isTrueValue: Boolean, formatDashboardNumber: String }, { getElementById });
    ui.render();
    // UX-6b: Vertragsseite = Karte mit Aufgaben-Knöpfen; Formulare und Verlauf sind eigene Ansichten.
    const card = fields['contracts-output'].innerHTML;
    expect(card).toContain(`href="${input.erklaerung_url}"`);
    expect(card).toContain('rel="noopener noreferrer"');
    expect(card).toContain('&lt;script&gt;bad&lt;/script&gt;');
    expect(card).not.toContain('<script>bad');
    expect(card).toContain('Mietvertrag öffnen');
    expect(card).toContain('Sondervereinbarungen öffnen');
    expect(card).toContain('Miete heute');
    expect(card).toContain('Nächste Änderung');
    expect(card).toContain('bis zum 3. Werktag des Monats');
    expect(card).toMatch(/<button type="button" class="contract-status-close" aria-label="Meldung schließen"[^>]*>✕<\/button>/);
    expect(card).toContain('Mieterhöhungsübersicht');
    expect(card).toContain('Keine rechtliche Bewertung');
    expect(card).toContain('Vertrag anzeigen');
    expect(card).toContain('noch nicht freigeschaltet');
    ['rent', 'index', 'edit', 'tenant', 'history'].forEach(task => expect(card).toContain(`data-task="${task}"`));
    expect(card).toContain('Änderungsverlauf (1)');
    expect(card).not.toContain('id="contract-form"');
    expect(card).not.toContain('Aenderungsverlauf');
    expect(card).not.toContain('oeffnen');

    ui.view = 'edit';
    ui.render();
    const edit = fields['contracts-output'].innerHTML;
    expect(edit).toContain('id="contract-task-title"');
    expect(edit).toContain('· Vertragsdaten bearbeiten</h3>');
    expect(edit).toContain('‹ Zurück');
    expect(edit).toContain('contract-soll_nebenkosten');
    expect(edit).toContain('Erhöhungstyp');
    expect(edit).toContain('Mieteingang spätestens am');
    expect(edit).toContain('Werktag (1–23)');
    expect(edit).toContain('value="&lt;script&gt;bad&lt;/script&gt;"');
    expect(edit).not.toContain('Mieterhöhungsübersicht');

    ui.view = 'index';
    ui.render();
    const index = fields['contracts-output'].innerHTML;
    expect(index).toContain('Zugang der Erklärung');
    expect(index).toContain('Erklärung (HTTPS-Link)');
    expect(index).toContain('Dokumentierte Anpassung übernehmen');

    ui.view = 'history';
    ui.render();
    const history = fields['contracts-output'].innerHTML;
    expect(history).toContain('· Änderungsverlauf</h3>');
    expect(history).toContain('600 → 660 EUR');
    expect(history).not.toContain('Aenderungen');
  });
  it('shows rent-increase reminders only for currently active contracts', () => {
    const source = contractUiSource();
    const oldContract = { ...current, vertrag_id: 'V_OLD', end_datum: '2026-01-31', hauptperson_id: 'P_OLD' };
    const activeContract = { ...current, vertrag_id: 'V_ACTIVE', start_datum: '2026-02-01', hauptperson_id: 'P_ACTIVE' };
    const dataService = { state: {
      vertraege: [oldContract, activeContract],
      einheiten: [unit],
      personen: [
        { person_id: 'P_OLD', vorname: 'Historischer', name: 'Mieter' },
        { person_id: 'P_ACTIVE', vorname: 'Aktiver', name: 'Mieter' }
      ],
      vertragsparteien: [],
      mietanpassungen: []
    } };
    const ui = new Function('dataService', 'contractService', 'uiService', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: value => String(value ?? '') }
    );
    const html = ui.renderRentIncreaseOverview([oldContract, activeContract]);
    expect(html).toContain('data-vertrag-id="V_ACTIVE"');
    expect(html).not.toContain('data-vertrag-id="V_OLD"');
  });
  it('focuses the contract editor after opening a reminder', () => {
    const source = contractUiSource();
    const anchor = { scrollIntoView: vi.fn(), focus: vi.fn() };
    const ui = new Function('dataService', 'contractService', 'document', 'requestAnimationFrame', `${source};return contractUiService;`)(
      {}, service, { getElementById: id => id === 'contract-editor' ? anchor : null }, callback => callback()
    );
    ui.render = vi.fn();
    ui.selectContractFromOverview('V_TEST');
    expect(ui.render).toHaveBeenCalledOnce();
    expect(anchor.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(anchor.focus).toHaveBeenCalledWith({ preventScroll: true });
  });
  it('summarizes open rent-increase reviews across objects', () => {
    const source = contractUiSource();
    const other = { ...current, vertrag_id: 'V_OTHER', einheit_id: 'OTHER_WE_01', hauptperson_id: 'P_OTHER' };
    const dataService = { state: {
      vertraege: [current, other],
      einheiten: [unit, { einheit_id: 'OTHER_WE_01', objekt_id: 'OTHER', typ: 'Wohnung', nummer: 'WE 01' }],
      personen: [], vertragsparteien: [], mietanpassungen: []
    } };
    const ui = new Function('dataService', 'contractService', 'uiService', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: value => String(value ?? '') }
    );
    const html = ui.renderRentIncreaseGlobalReminder(dataService.state.vertraege);
    expect(html).toContain('Prüfungen fällig');
    expect(html).toContain('2 Objekte sind betroffen');
    expect(html).toContain('Erste offene Prüfung öffnen');
  });
  it('stores and reopens a completed due review through the backend', async () => {
    const source = contractUiSource();
    const dataService = { state: { vertraege: [current], einheiten: [unit], mietanpassungen: [], mieterhoehungspruefungen: [] } };
    const fields = {
      'contract-message': { textContent: '', className: '', setAttribute() {} },
      ['rent-increase-resurface-' + current.vertrag_id]: { value: '2027-05-15' },
      ['rent-increase-note-' + current.vertrag_id]: { value: 'Unterlagen geprüft' }
    };
    const saveRentIncreaseReview = vi.fn(async payload => ({ status: 'success', review: {
      pruefung_id: `VERTRAG:${payload.vertrag_id}`, vertrag_id: payload.vertrag_id, signatur: payload.signatur || '',
      status: payload.aktion === 'WIEDER_OEFFNEN' ? 'OFFEN' : 'ERLEDIGT', erledigt_am: '2026-11-20 10:00:00',
      wiedervorlage_ab: '2027-11-20', erfasst_von: 'Admin', aktualisiert_am: '2026-11-20 10:00:00'
    } }));
    const ui = new Function('dataService', 'contractService', 'cloudService', 'uiService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveRentIncreaseReview }, { escapeHtml: value => String(value ?? '') }, { getElementById: id => fields[id] || null }
    );
    ui.render = vi.fn();
    await ui.completeRentIncreaseReview(current.vertrag_id);
    expect(saveRentIncreaseReview).toHaveBeenCalledWith(expect.objectContaining({
      wiedervorlage_ab: '2027-05-15', notiz: 'Unterlagen geprüft'
    }));
    expect(ui.rentIncreaseReviewedAt(current, service.rentIncreaseReminder(current, [], new Date()))).toBeTruthy();
    expect(ui.render).toHaveBeenCalledOnce();
    await ui.reopenRentIncreaseReview(current.vertrag_id);
    expect(saveRentIncreaseReview).toHaveBeenCalledTimes(2);
    expect(dataService.state.mieterhoehungspruefungen[0].status).toBe('OFFEN');
    expect(ui.render).toHaveBeenCalledTimes(2);
  });
  it('shows a busy state while saving, ignores repeated taps and restores the button after an error', async () => {
    const source = contractUiSource();
    const dataService = { state: { vertraege: [current], einheiten: [unit], mietanpassungen: [], mieterhoehungspruefungen: [] } };
    const fields = { 'contract-message': { textContent: '', className: '', setAttribute() {} } };
    const classes = new Set();
    const attributes = {};
    const button = {
      textContent: 'Prüfung als erledigt markieren', disabled: false, dataset: {},
      classList: { add: name => classes.add(name), remove: name => classes.delete(name) },
      setAttribute: (name, value) => { attributes[name] = value; },
      removeAttribute: name => { delete attributes[name]; }
    };
    const selectors = [];
    const document = {
      getElementById: id => fields[id] || null,
      querySelectorAll: selector => { selectors.push(selector); return [button]; }
    };
    let rejectSave;
    const saveRentIncreaseReview = vi.fn(() => new Promise((resolve, reject) => { rejectSave = reject; }));
    const ui = new Function('dataService', 'contractService', 'cloudService', 'uiService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveRentIncreaseReview }, { escapeHtml: value => String(value ?? '') }, document
    );
    ui.render = vi.fn();
    const pending = ui.completeRentIncreaseReview(current.vertrag_id);
    expect(button).toMatchObject({ disabled: true, textContent: 'Speichert …' });
    expect(attributes['aria-busy']).toBe('true');
    expect(classes.has('is-busy')).toBe(true);
    expect(selectors[0]).toBe(`button[data-review-action][data-vertrag-id="${current.vertrag_id}"]`);
    const html = ui.renderRentIncreaseItem({ contract: current, tenant: 'Mieter', unit: 'WE 01', reminder: service.rentIncreaseReminder(current, [], new Date()) });
    expect(html).toContain('disabled aria-busy="true"');
    expect(html).toContain('Speichert …');
    await ui.completeRentIncreaseReview(current.vertrag_id);
    expect(saveRentIncreaseReview).toHaveBeenCalledTimes(1);
    rejectSave(new Error('Zeitüberschreitung: keine Antwort vom Server.'));
    await pending;
    expect(button).toMatchObject({ disabled: false, textContent: 'Prüfung als erledigt markieren' });
    expect(attributes['aria-busy']).toBeUndefined();
    expect(classes.has('is-busy')).toBe(false);
    expect(fields['contract-message'].textContent).toContain('Zeitüberschreitung');
  });
  it('reopens a completed review when the reminder signature changes', () => {
    const source = contractUiSource();
    const reminder = service.rentIncreaseReminder(current, [], new Date());
    const dataService = { state: { vertraege: [{ ...current }], einheiten: [unit], mietanpassungen: [], mieterhoehungspruefungen: [{
      vertrag_id: current.vertrag_id, status: 'ERLEDIGT', signatur: '',
      erledigt_am: '2026-11-20 10:00:00', wiedervorlage_ab: '2027-11-20'
    }] } };
    const fields = { 'contract-message': { textContent: '', className: '', setAttribute() {} } };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: value => String(value ?? '') }, { getElementById: id => fields[id] || null }
    );
    ui.render = vi.fn();
    dataService.state.mieterhoehungspruefungen[0].signatur = ui.rentIncreaseReviewSignature(current, reminder);
    const changed = { ...dataService.state.vertraege[0], start_datum: '2023-03-01' };
    const changedReminder = service.rentIncreaseReminder(changed, [], new Date());
    expect(changedReminder.status).toBe('DUE');
    expect(ui.rentIncreaseReviewedAt(changed, changedReminder)).toBe('');
  });
  it('shows a completed review again when the twelve-month resubmission date is reached', () => {
    const source = contractUiSource();
    const dataService = { state: { vertraege: [current], einheiten: [unit], mietanpassungen: [], mieterhoehungspruefungen: [] } };
    const ui = new Function('dataService', 'contractService', 'uiService', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: value => String(value ?? '') }
    );
    const reminder = service.rentIncreaseReminder(current, [], new Date('2026-11-20T12:00:00Z'));
    dataService.state.mieterhoehungspruefungen.push({
      vertrag_id: current.vertrag_id, status: 'ERLEDIGT', signatur: ui.rentIncreaseReviewSignature(current, reminder),
      erledigt_am: '2025-11-20 10:00:00', wiedervorlage_ab: '2026-11-20'
    });
    expect(ui.rentIncreaseReviewState(current, reminder)).toMatchObject({ reviewedAt: '', dueAgain: true });
  });
  it('does not offer or store completion for a required data-fix case', () => {
    const source = contractUiSource();
    const required = { ...current, vertrag_id: 'V_REQUIRED', erhoehungs_typ: 'Normal', start_datum: '' };
    const dataService = { state: { vertraege: [required], einheiten: [unit], mietanpassungen: [], mieterhoehungspruefungen: [] } };
    const fields = { 'contract-message': { textContent: '', className: '', setAttribute() {} } };
    const ui = new Function('dataService', 'contractService', 'uiService', 'document', `${source};return contractUiService;`)(
      dataService, service, { escapeHtml: value => String(value ?? '') }, { getElementById: id => fields[id] || null }
    );
    ui.render = vi.fn();
    const html = ui.renderRentIncreaseOverview([required]);
    ui.completeRentIncreaseReview(required.vertrag_id);
    expect(html).toContain('Prüfung erforderlich');
    expect(html).not.toContain('Prüfung als erledigt markieren');
    expect(dataService.state.mieterhoehungspruefungen).toHaveLength(0);
    expect(ui.render).not.toHaveBeenCalled();
  });
});

describe('Datumsfelder in Vertraege als echtes Datum (Backend 4.8.21)', () => {
  const VACANT = 'TEST_WE_07';
  const col = (fixture, key) => fixture.headers.indexOf(key) + 1;
  const format = (fixture, row, key) => fixture.grid.formats?.[row + ',' + col(fixture, key)];
  const rowRecord = (fixture, index) => Object.fromEntries(fixture.headers.map((key, i) => [key, fixture.grid[index][i]]));

  it('schreibt beim Mieterwechsel Vertragsende und -beginn als Datum im Format dd.MM.yyyy', () => {
    const fixture = backendFixture();
    const result = fixture.tenantChange({ vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2027-02-01',
        end_datum: '2028-01-31', mietmodell: 'Pauschal', erhoehungs_typ: 'Normal', soll_kaltmiete: 650, soll_nebenkosten: 210 } });
    expect(result.status).toBe('success');
    const oldEnd = fixture.grid[1][col(fixture, 'end_datum') - 1];
    const newStart = fixture.grid[2][col(fixture, 'start_datum') - 1];
    const newEnd = fixture.grid[2][col(fixture, 'end_datum') - 1];
    [oldEnd, newStart, newEnd].forEach(value => {
      expect(value).toBeInstanceOf(Date);
      expect([value.getHours(), value.getMinutes()]).toEqual([0, 0]); // lokale Mitternacht, Europe/Berlin
    });
    expect([day(oldEnd), day(newStart), day(newEnd)]).toEqual(['2027-01-31', '2027-02-01', '2028-01-31']);
    expect(format(fixture, 2, 'end_datum')).toBe('dd.MM.yyyy');
    expect(format(fixture, 3, 'start_datum')).toBe('dd.MM.yyyy');
    expect(format(fixture, 3, 'end_datum')).toBe('dd.MM.yyyy');
    // Die Antwort entspricht dem Gespeicherten: eine Folgeänderung ohne Neuladen meldet keinen Konflikt.
    expect(service.snapshot(result.vertrag_neu)).toBe(service.snapshot(rowRecord(fixture, 2)));
  });

  it('stellt beim gescheiterten Mieterwechsel Wert und Format des alten Vertragsendes wieder her', () => {
    const fixture = backendFixture({ partyWriteFailure: true });
    expect(() => fixture.tenantChange({ vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(fixture.original),
      data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2027-02-01' } }))
      .toThrow('Party write failed');
    expect(fixture.grid[1][col(fixture, 'end_datum') - 1]).toBe('');
    expect(format(fixture, 2, 'end_datum')).toBe('General');
  });

  it('schreibt bei der Neuvermietung echte Daten und lässt leere Felder leer', () => {
    const fixture = backendFixture({ extraUnits: [{ einheit_id: VACANT, typ: 'Wohnung' }] });
    const result = fixture.newLease({ data: { vertrag_id: '39', einheit_id: VACANT, hauptperson_id: 'P_NEW', start_datum: '2026-12-01',
      mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 700, soll_nebenkosten: 180 } });
    expect(result.status).toBe('success');
    const stored = rowRecord(fixture, 2);
    expect(stored.start_datum).toBeInstanceOf(Date);
    expect(day(stored.start_datum)).toBe('2026-12-01');
    expect(stored.end_datum).toBe('');
    expect(stored.letzte_anpassung).toBe('');
    expect(format(fixture, 3, 'start_datum')).toBe('dd.MM.yyyy');
    expect(JSON.parse(service.snapshot(result.vertrag_neu)).start_datum).toBe(JSON.parse(service.snapshot(stored)).start_datum);
  });

  it('schreibt letzte_anpassung bei einer Indexanpassung als Datum und stellt bei Fehlern das Format zurück', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      const ok = backendFixture();
      const result = ok.write({ typ: 'INDEX_ANWENDEN', data: input });
      const stored = ok.grid[1][col(ok, 'letzte_anpassung') - 1];
      expect(stored).toBeInstanceOf(Date);
      expect(day(stored)).toBe('2026-09-01');
      expect(format(ok, 2, 'letzte_anpassung')).toBe('dd.MM.yyyy');
      expect(format(ok, 2, 'soll_kaltmiete')).toBeUndefined();
      ok.write({ typ: 'VERTRAG_AKTUALISIEREN', data: { vertrag_hinweis: 'ohne Neuladen' }, erwarteter_stand: service.snapshot(result.vertrag) });

      const failing = backendFixture({ writeFailure: true });
      const before = failing.grid[1][col(failing, 'letzte_anpassung') - 1];
      expect(() => failing.write({ typ: 'INDEX_ANWENDEN', data: input })).toThrow('History write failed');
      expect(failing.grid[1][col(failing, 'letzte_anpassung') - 1]).toBe(before);
      expect(format(failing, 2, 'letzte_anpassung')).toBe('General');
    } finally { vi.useRealTimers(); }
  });
  it('schreibt Änderungshistorie und Mieterwechsel-Protokoll nach der Datumsregel', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      const fixture = backendFixture();
      fixture.write({ typ: 'INDEX_ANWENDEN', data: input });
      const [header, entry] = fixture.log;
      const at = name => entry[header.indexOf(name)];
      expect(at('erfasst_am')).toBeInstanceOf(Date);
      expect(at('erfasst_am').getTime()).toBe(now.getTime());
      expect(day(at('wirksam_ab'))).toBe('2026-09-01');
      expect(day(at('zugang_datum'))).toBe('2026-07-15');
      expect(at('index_neu_monat')).toBe('2026-07'); // Monat bleibt Text
      expect(fixture.log.formats['2,' + (header.indexOf('erfasst_am') + 1)]).toBe('dd.MM.yyyy HH:mm:ss');
      expect(fixture.log.formats['2,' + (header.indexOf('wirksam_ab') + 1)]).toBe('dd.MM.yyyy');

      const change = backendFixture();
      change.tenantChange({ vertrag_id: current.vertrag_id, erwarteter_stand: service.snapshot(change.original),
        data: { vertrag_id: 'V_NEW', einheit_id: current.einheit_id, hauptperson_id: 'P_NEW', start_datum: '2027-02-01' } });
      const protocolHeader = change.protocol[0];
      expect(change.protocol[1][protocolHeader.indexOf('erfasst_am')]).toBeInstanceOf(Date);
      expect(change.protocol.formats['2,' + (protocolHeader.indexOf('erfasst_am') + 1)]).toBe('dd.MM.yyyy HH:mm:ss');
    } finally { vi.useRealTimers(); }
  });
});

describe('UX-2: Fehler mit Feldbezug und verständliche Meldungen', () => {
  const fieldOf = fn => { try { fn(); } catch (error) { return { field: error.field, message: error.message }; } return null; };

  it('ContractService nennt das betroffene Feld', () => {
    expect(fieldOf(() => service.preparePatch({ ...current, erhoehungs_typ: '' }, { vertrag_hinweis: 'Neu' })))
      .toMatchObject({ field: 'erhoehungs_typ', message: expect.stringMatching(/Erhöhungstyp wählen/) });
    expect(fieldOf(() => service.preparePatch(current, { nk_betriebskosten: 'abc' })))
      .toMatchObject({ field: 'nk_betriebskosten', message: expect.stringMatching(/^Betriebskosten: Bitte eine Zahl ab 0/) });
    expect(fieldOf(() => service.preparePatch(current, { soll_nebenkosten: 'abc' })))
      .toMatchObject({ field: 'soll_nebenkosten', message: expect.stringMatching(/^Nebenkosten gesamt lässt sich hier nicht ändern\. Bitte den Bereich „Miete ändern“/) });
    expect(fieldOf(() => service.preparePatch(current, { vertragsdokument_url: 'http://x.de' })))
      .toMatchObject({ field: 'vertragsdokument_url', message: expect.stringMatching(/https:\/\//) });
    expect(fieldOf(() => service.preparePatch(current, { zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: 40 })))
      .toMatchObject({ field: 'zahlungsziel_wert', message: 'Bitte einen Kalendertag zwischen 1 und 31 eingeben.' });
    expect(fieldOf(() => service.prepareNewLease({ einheit_id: unit.einheit_id, vertrag_id: '99', hauptperson_id: 'P1',
      start_datum: '31.04.2027', mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 1, soll_nebenkosten: 1 })))
      .toMatchObject({ field: 'start_datum', message: expect.stringMatching(/Dieses Datum gibt es nicht/) });
  });

  it('Indexanpassung: fehlende Angaben werden einzeln dem Feld zugeordnet', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    try {
      expect(fieldOf(() => service.prepareIndex(current, { ...input, zugang_datum: '' }, unit))).toMatchObject({ field: 'zugang_datum' });
      expect(fieldOf(() => service.prepareIndex(current, { ...input, textform_bestaetigt: false }, unit))).toMatchObject({ field: 'textform_bestaetigt' });
      expect(fieldOf(() => service.prepareIndex(current, { ...input, erklaerung_url: '' }, unit))).toMatchObject({ field: 'erklaerung_url' });
      expect(fieldOf(() => service.prepareIndex(current, { ...input, bestaetigt: false }, unit))).toMatchObject({ field: 'bestaetigt' });
      expect(fieldOf(() => service.prepareIndex(current, { ...input, wirksam_ab: '2026-07-15' }, unit)))
        .toMatchObject({ field: 'wirksam_ab', message: expect.stringMatching(/Monatsersten/) });
    } finally { vi.useRealTimers(); }
  });

  it('Backend gibt Feld und verständlichen Text weiter (falscher Schlüssel, fehlende Spalte)', () => {
    const fixture = backendFixture();
    expect(fieldOf(() => fixture.write({ token: 'falsch', data: { vertrag_hinweis: 'x' } })))
      .toMatchObject({ field: 'token', message: expect.stringMatching(/Zugangsschlüssel für Vertragsänderungen ist falsch/) });
    expect(fieldOf(() => fixture.write({ data: { soll_nebenkosten: 'abc' } }))).toMatchObject({ field: 'soll_nebenkosten' });
    const code = backendCode();
    expect(code).toMatch(/if \(err && err\.field\) response\.field = err\.field;/);
    const contracts = readFileSync(new URL('../apps-script/Contracts.gs', import.meta.url), 'utf8');
    expect(contracts).toMatch(/Die Tabelle ist noch nicht vollständig eingerichtet \(' \+ detail \+ '\)\. Bitte den Administrator informieren\./);
  });

  it('keine Meldung mit ae/oe/ue statt Umlaut in den Schreibwegen der App', () => {
    const ascii = /\b\w*(ungueltig|gueltig|fuer\b|ueber|aender|Aender|erhoeh|Erhoeh|muess|bestaetig|Bestaetig|erklaerung|Erklaerung|zukuenftig|Zukuenftig|frueh|ausserhalb|unzulaessig|pruef|Pruef)\w*/;
    const strings = source => [...source.matchAll(/(?:new Error|fail|contractWriteFailure|contractSetupFailure_)\(\s*(?:[^'`]*?,\s*)?(['`])((?:\\.|(?!\1).)*)\1/g)].map(m => m[2]);
    ['apps-script/ContractService.js', 'apps-script/Contracts.gs'].forEach(name => {
      const offenders = strings(readFileSync(new URL('../' + name, import.meta.url), 'utf8')).filter(text => ascii.test(text));
      expect(offenders, name).toEqual([]);
    });
  });

  it('Vertragsmaske markiert das Feld aus einer Server-Antwort', async () => {
    const source = contractUiSource();
    const first = { ...current, erhoehungs_typ: 'Normal' };
    const dataService = { state: { vertraege: [first], einheiten: [unit], mietanpassungen: [], view_aktive_mieter: [] } };
    const marks = [];
    const element = id => ({ id, value: '', classList: { add: () => marks.push(id), remove() {} }, setAttribute() {}, removeAttribute() {},
      addEventListener() {}, insertAdjacentElement() {}, closest: () => null, focus() {}, scrollIntoView() {} });
    const fields = Object.fromEntries(service.editable.map(key => ['contract-' + key, { ...element('contract-' + key), value: first[key] ?? '' }]));
    fields['contract-message'] = { textContent: '', setAttribute() {} };
    fields['contract-vertrag_hinweis'].value = 'Neuer Hinweis';
    const failure = Object.assign(new Error('Der Link zum Mietvertrag muss mit https:// beginnen.'), { field: 'vertragsdokument_url' });
    const saveContract = vi.fn().mockRejectedValue(failure);
    const document = { getElementById: id => fields[id] || null, createElement: () => ({ textContent: '', remove() {} }) };
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', `${source};return contractUiService;`)(
      dataService, service, { saveContract }, document);
    ui.selectedId = first.vertrag_id;
    ui.loadedSnapshot = service.snapshot(first);
    await ui.save(false);
    expect(marks).toEqual(['contract-vertragsdokument_url']);
    expect(fields['contract-message'].textContent).toMatch(/https:\/\//);
  });

  it('cloudService übernimmt Code und Feld aus der Backend-Antwort', () => {
    const cloudSource = readFileSync(new URL('../cloud-service.js', import.meta.url), 'utf8');
    const cloud = new Function('CONFIG', 'fetch', 'localStorage', 'navigator', 'dataService', `${cloudSource}; return cloudService;`)(
      {}, () => {}, { getItem: () => null, setItem() {}, removeItem() {} }, { onLine: true }, { state: {} });
    const error = cloud.backendError({ status: 'error', message: 'Text', code: 'X', field: 'token' }, 'Fallback');
    expect(error).toMatchObject({ message: 'Text', code: 'X', field: 'token' });
    expect(cloud.backendError(null, 'Fallback').message).toBe('Fallback');
  });
});

describe('UX-2: formFeedback', () => {
  const load = document => new Function('document', `${readFileSync(new URL('../form-feedback.js', import.meta.url), 'utf8')}; return formFeedback;`)(document);
  const fakeElement = (id, details = null) => {
    const listeners = {};
    const el = { id, classes: new Set(), attrs: {}, focused: false, hint: null,
      classList: { add: c => el.classes.add(c), remove: c => el.classes.delete(c) },
      setAttribute: (k, v) => { el.attrs[k] = v; }, removeAttribute: k => { delete el.attrs[k]; },
      addEventListener: (type, fn) => { listeners[type] = fn; }, fire: type => listeners[type] && listeners[type](),
      insertAdjacentElement(position, node) { el.hint = node; hints[node.id] = node; },
      closest: () => details, focus() { el.focused = true; }, scrollIntoView() {} };
    return el;
  };
  const hints = {};
  const document = { getElementById: id => hints[id] || null,
    createElement: () => { const node = { textContent: '', remove() { delete hints[node.id]; } }; return node; } };

  it('markiert, beschreibt und entfernt die Markierung bei der nächsten Eingabe', () => {
    const feedback = load(document);
    const details = { open: false };
    const field = fakeElement('f1', details);
    feedback.markInvalid(field, 'Bitte eingeben.');
    expect(details.open).toBe(true);
    expect(field.classes.has('field-invalid')).toBe(true);
    expect(field.attrs).toMatchObject({ 'aria-invalid': 'true', 'aria-describedby': 'f1-error' });
    expect(field.hint.textContent).toBe('Bitte eingeben.');
    field.fire('input');
    expect(field.classes.has('field-invalid')).toBe(false);
    expect(field.attrs['aria-invalid']).toBeUndefined();
    expect(hints['f1-error']).toBeUndefined();
  });

  it('markAll fokussiert das erste Feld, fromError nutzt den Feldnamen des Fehlers', () => {
    const feedback = load(document);
    const a = fakeElement('a'); const b = fakeElement('b');
    expect(feedback.markAll([{ element: a, text: 'A' }, { element: b, text: 'B' }, { element: null, text: 'C' }])).toBe(2);
    expect(a.focused).toBe(true);
    expect(b.focused).toBe(false);
    const c = fakeElement('contract-token');
    expect(feedback.fromError(Object.assign(new Error('Falscher Schlüssel'), { field: 'token' }), name => (name === 'token' ? c : null))).toBe(true);
    expect(c.classes.has('field-invalid')).toBe(true);
    expect(feedback.fromError(new Error('ohne Feld'), () => c)).toBe(false);
  });
});
