import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { tenantChangeFixture } from '../tools/mock-rental-fixtures.mjs';

const paymentCode = readFileSync(new URL('../payment-ui.js', import.meta.url), 'utf8');
const paymentRulesCode = readFileSync(new URL('../apps-script/PaymentRules.js', import.meta.url), 'utf8');
const contractCode = readFileSync(new URL('../apps-script/ContractService.js', import.meta.url), 'utf8');
const contractService = new Function(`${contractCode}; return contractService;`)();

function loadPaymentService(state, document = {}, cloudService = {}, uiOptions = {}) {
  const dataService = { state: { ...state } };
  const uiService = { escapeHtml: value => String(value ?? ''), setNavigationState() {}, closeModal() {}, ...uiOptions };
  const confirm = typeof uiOptions.confirm === 'function' ? uiOptions.confirm : () => true;
  const factory = new Function('dataService', 'uiService', 'document', 'cloudService', 'pageDialog', 'contractService', `${paymentRulesCode}; ${paymentCode}; return paymentUiService;`);
  const pageDialog = { confirm: async (...args) => confirm(...args) };
  return factory(dataService, uiService, document, cloudService, pageDialog, contractService);
}

function baseState(overrides = {}) {
  return {
    objekte: [{ objekt_id: 'O1', bezeichnung: 'Hauptstraße 29' }],
    einheiten: [{ einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1' }],
    personen: [{ person_id: 'P1', vorname: 'Donald', name: 'Duck' }],
    vertraege: [{ vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650 }],
    vertragsparteien: [],
    zahlungen: [],
    fullDataLoaded: true,
    fullDataError: false,
    fullDataErrorCode: '',
    ...overrides
  };
}

describe('paymentUiService Standardjahr', () => {
  it('öffnet im aktuellen Jahr, auch wenn ein Vertrag in der Zukunft endet', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T12:00:00Z'));
    try {
      const service = loadPaymentService(baseState({
        vertraege: [{ vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650,
          start_datum: '2020-01-01', end_datum: '2028-12-31' }]
      }));
      const years = service.getYears();
      expect(years[0]).toBe('2028');
      expect(service.defaultYear(years)).toBe('2026');
    } finally {
      vi.useRealTimers();
    }
  });

  it('bietet immer das Folgejahr an (Vorauszahlungen, Änderungen zum Jahreswechsel), öffnet aber im aktuellen', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-03T12:00:00Z'));
    try {
      const service = loadPaymentService(baseState({
        vertraege: [{ vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650,
          start_datum: '2025-01-01', end_datum: '' }]
      }));
      const years = service.getYears();
      expect(years).toEqual(['2027', '2026', '2025']);
      expect(service.defaultYear(years)).toBe('2026');
    } finally {
      vi.useRealTimers();
    }
  });

  it('nimmt das neueste Jahr, falls das aktuelle nicht in der Liste steht', () => {
    const service = loadPaymentService(baseState());
    expect(service.defaultYear(['2024', '2023'])).toBe('2024');
  });
});

describe('paymentUiService Monatsstatus', () => {
  it('erkennt mögliche Dubletten anhand Vertrag, Eingangstag, Betrag, Mietmonat und Zahlungsart', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'EXISTING', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Miete' }
    ] }));

    expect(service.findPossibleDuplicatePayments({ vertrag_id: 'V1', datum: '11.11.2026', mietmonat: '2026-02', betrag: '650,00', art: 'Miete' }).map(row => row.zahlung_id)).toEqual(['EXISTING']);
    expect(service.findPossibleDuplicatePayments({ vertrag_id: 'V1', datum: '2026-11-12', mietmonat: '2026-02', betrag: 650, art: 'Miete' })).toEqual([]);
    expect(service.findPossibleDuplicatePayments({ vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Nachzahlung' })).toEqual([]);
  });

  it('ordnet eine historische Zahlung ohne mietmonat für die Dublettenprüfung dem Eingangsmonat zu', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'LEGACY', vertrag_id: 'V1', datum: '2026-02-05', mietmonat: '', betrag: 650, art: 'Miete' }
    ] }));

    expect(service.findPossibleDuplicatePayments({ vertrag_id: 'V1', datum: '05.02.2026', mietmonat: '2026-02', betrag: 650, art: 'Miete' })).toHaveLength(1);
  });

  it('ignoriert eine bereits stornierte Zahlung bei der Dublettenprüfung', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'PAY', vertrag_id: 'V1', datum: '2026-02-05', mietmonat: '2026-02', betrag: 650, art: 'Miete' },
      { zahlung_id: 'STORNO_PAY', vertrag_id: 'V1', datum: '2026-11-14', mietmonat: '2026-02', betrag: -650, art: 'Storno', storno_von: 'PAY' }
    ] }));

    expect(service.findPossibleDuplicatePayments({
      vertrag_id: 'V1', datum: '2026-02-05', mietmonat: '2026-02', betrag: 650, art: 'Miete'
    })).toEqual([]);
  });

  it('ignoriert beim Retry dieselbe zahlung_id als eigene Dublette', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'RETRY_PAY', vertrag_id: 'V1', datum: '2026-02-05', mietmonat: '2026-02', betrag: 650, art: 'Miete' }
    ] }));

    expect(service.findPossibleDuplicatePayments({
      zahlung_id: 'RETRY_PAY', vertrag_id: 'V1', datum: '2026-02-05', mietmonat: '2026-02', betrag: 650, art: 'Miete'
    })).toEqual([]);
  });

  it('lässt eine mögliche Dublette abbrechen und speichert sie nach ausdrücklicher Bestätigung', async () => {
    const fields = {
      'payment-amount': { value: '250' },
      'payment-date': { value: '2026-11-11' },
      'payment-art': { value: 'Miete' }
    };
    const requests = [];
    let allowDuplicate = false;
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'EXISTING', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 250, art: 'Miete' }
    ] }), { getElementById: id => fields[id] || null }, {
      saveTransaction: async transaction => { requests.push(transaction); return { status: 'success', angelegt: 1 }; }
    }, { confirm: () => allowDuplicate });

    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(requests).toHaveLength(0);
    allowDuplicate = true;
    expect(await service.savePayment('V1', '2026-02')).toMatchObject({ status: 'success' });
    expect(requests).toHaveLength(1);
  });

  it('summiert Zahlungen und unterscheidet bezahlt, teilbezahlt, überfällig und zukünftig', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'JAN', vertrag_id: 'V1', datum: '2026-01-05', betrag: 650, art: 'Miete' },
      { zahlung_id: 'FEB', vertrag_id: 'V1', datum: '2026-02-05', betrag: 300, art: 'Miete' }
    ] }));
    const contract = service.getContracts()[0];

    expect(service.summarizeMonth(contract, '2026-01', new Date(2026, 10, 11))).toMatchObject({ status: 'bezahlt', paid: 650, remaining: 0 });
    expect(service.summarizeMonth(contract, '2026-02', new Date(2026, 10, 11))).toMatchObject({ status: 'teilbezahlt', paid: 300, remaining: 350, verspaetet: true });
    expect(service.summarizeMonth(contract, '2026-03', new Date(2026, 10, 11)).status).toBe('überfällig');
    expect(service.summarizeMonth(contract, '2026-12', new Date(2026, 10, 11)).status).toBe('zukünftig');
  });

  it('trennt Mietstatus und Kaution bei einem Mieterwechsel über die Vertrags-ID', () => {
    const service = loadPaymentService(baseState({
      personen: [...baseState().personen, ...tenantChangeFixture.personen],
      einheiten: [...baseState().einheiten, ...tenantChangeFixture.einheiten],
      vertraege: tenantChangeFixture.vertraege,
      vertragsparteien: tenantChangeFixture.vertragsparteien,
      zahlungen: tenantChangeFixture.zahlungen
    }));
    const previous = tenantChangeFixture.vertraege[0];
    const current = tenantChangeFixture.vertraege[1];
    const now = new Date(2026, 10, 30);

    expect(service.summarizeMonth(previous, '2026-05', now)).toMatchObject({ status: 'bezahlt', paid: 700, due: 700 });
    expect(service.summarizeMonth(previous, '2026-06', now)).toMatchObject({ status: 'nach_mietende', paid: 0, due: 0 });
    expect(service.summarizeMonth(current, '2026-06', now)).toMatchObject({ status: 'bezahlt', paid: 800, due: 800 });
    expect(service.summarizeMonth(current, '2026-07', now)).toMatchObject({ status: 'teilbezahlt', paid: 400, due: 800 });
    expect(service.summarizeMonth(previous, '2026-04', now)).toMatchObject({ paid: 700, due: 700, status: 'bezahlt', verspaetet: true });
    expect(service.getPaymentsEnteredInMonth(previous.vertrag_id, '2026-06').map(row => row.zahlung_id)).toEqual([
      'PLUTO_NACH_04', 'PLUTO_NACH_04_STORNO'
    ]);
    const beforeStorno = loadPaymentService(baseState({
      vertraege: tenantChangeFixture.vertraege,
      zahlungen: tenantChangeFixture.zahlungen.filter(row => row.zahlung_id !== 'PLUTO_NACH_04_STORNO')
    }));
    expect(beforeStorno.summarizeMonth(previous, '2026-04', now)).toMatchObject({ paid: 750, due: 700, credit: 50, status: 'bezahlt' });
    expect(service.summarizeDeposit(previous)).toMatchObject({ due: 1500, paid: 1500, remaining: 0, status: 'vollständig' });
    expect(service.summarizeDeposit(current)).toMatchObject({ due: 1800, paid: 900, remaining: 900, status: 'teilweise' });
  });

  it('zeigt Monate vor dem neuen Mietbeginn neutral in der neuen Vertragszeile', () => {
    const service = loadPaymentService(baseState({
      objekte: [{ objekt_id: 'TEST', bezeichnung: 'TEST · Entenhausen' }],
      einheiten: tenantChangeFixture.einheiten,
      personen: tenantChangeFixture.personen,
      vertraege: tenantChangeFixture.vertraege,
      vertragsparteien: tenantChangeFixture.vertragsparteien,
      zahlungen: tenantChangeFixture.zahlungen
    }));
    const current = tenantChangeFixture.vertraege[1];

    expect(service.summarizeMonth(current, '2026-04', new Date(2026, 10, 30))).toMatchObject({
      status: 'vor_mietbeginn', due: 0, paid: 0
    });
    expect(service.getPaymentsFor('TEST_V8_ALT', '2026-04').map(row => row.zahlung_id)).toEqual([
      'PLUTO_2026_04', 'PLUTO_NACH_04', 'PLUTO_NACH_04_STORNO'
    ]);
  });

  it('zeigt je Jahr alle Vertragsperioden, die eine Einheit abdecken', () => {
    const service = loadPaymentService(baseState({
      einheiten: tenantChangeFixture.einheiten,
      personen: tenantChangeFixture.personen,
      vertraege: tenantChangeFixture.vertraege,
      vertragsparteien: tenantChangeFixture.vertragsparteien,
      zahlungen: tenantChangeFixture.zahlungen
    }));

    expect(service.getContractsForYear('TEST', '2025').map(row => row.vertrag_id)).toEqual(['TEST_V8_ALT']);
    expect(service.getContractsForYear('TEST', '2026').map(row => row.vertrag_id)).toEqual(['TEST_V8_ALT', 'TEST_V8']);
  });

  it('bietet auch Zwischenjahre ohne Vertrag für die Jahresansicht an', () => {
    const service = loadPaymentService(baseState({ vertraege: [
      { vertrag_id: 'OLD', einheit_id: 'O1_WE_01', start_datum: '2023-01-01', end_datum: '2023-12-31', aktiv: false, soll_gesamt: 650 },
      { vertrag_id: 'NEW', einheit_id: 'O1_WE_01', start_datum: '2025-01-01', end_datum: '', aktiv: true, soll_gesamt: 700 }
    ] }));

    expect(service.getYears()).toContain('2024');
    expect(service.buildUnitRows(baseState().einheiten, [], '2024')).toEqual([
      expect.objectContaining({ rowType: 'leerstand', unitId: 'O1_WE_01' })
    ]);
  });

  it('baut die Jahreszeilen aus dem Einheitenbestand und nicht nur aus Verträgen', () => {
    const units = [
      { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1' },
      { einheit_id: 'O1_WE_02', objekt_id: 'O1', nummer: 'Wohnung 2' },
      { einheit_id: 'O1_WE_10', objekt_id: 'O1', nummer: 'Wohnung 10' }
    ];
    const contracts = [
      { vertrag_id: 'OLD', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', start_datum: '2025-01-01', end_datum: '2026-05-31', aktiv: false, soll_gesamt: 650 },
      { vertrag_id: 'NEW', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', start_datum: '2026-06-01', end_datum: '', aktiv: true, soll_gesamt: 700 },
      { vertrag_id: 'UNKNOWN', objekt_id: 'O1', einheit_id: 'O1_WE_99', hauptperson_id: 'P1', start_datum: '2026-01-01', end_datum: '', aktiv: true, soll_gesamt: 500 }
    ];
    const service = loadPaymentService(baseState({ einheiten: units, vertraege: contracts }));
    const rows = service.buildUnitRows(units, contracts, '2026');

    expect(rows.filter(row => row.unitId === 'O1_WE_01').map(row => row.contract.vertrag_id)).toEqual(['OLD', 'NEW']);
    expect(rows.find(row => row.unitId === 'O1_WE_02')).toMatchObject({ rowType: 'leerstand' });
    expect(rows.find(row => row.unitId === 'O1_WE_99')).toMatchObject({ rowType: 'vertrag_warnung', contract: { vertrag_id: 'UNKNOWN' } });
    expect(rows.map(row => service.unitNameFromRecord(row.unit))).toEqual(['Wohnung 1', 'Wohnung 1', 'Wohnung 2', 'Wohnung 10', 'Einheit unbekannt (O1_WE_99)']);

    const matrix = service.buildMatrix({ rows, year: '2026' });
    expect(service.summarizeOverview(matrix, '2026')).toMatchObject({ unitCount: 3, contractCount: 3, vacantUnits: 2, dataWarningCount: 1 });
  });

  it('zeigt alle Einheiten in einem vertragsfreien Jahr als Leerstand und warnt bei Überschneidungen', () => {
    const units = [
      { einheit_id: 'O1_WE_02', objekt_id: 'O1', nummer: 'Wohnung 2' },
      { einheit_id: 'O1_WE_10', objekt_id: 'O1', nummer: 'Wohnung 10' }
    ];
    const overlap = [
      { vertrag_id: 'OVERLAP_A', einheit_id: 'O1_WE_02', start_datum: '2026-01-01', end_datum: '2026-06-30', aktiv: false, soll_gesamt: 500 },
      { vertrag_id: 'OVERLAP_B', einheit_id: 'O1_WE_02', start_datum: '2026-06-15', end_datum: '', aktiv: true, soll_gesamt: 600 }
    ];
    const service = loadPaymentService(baseState({ einheiten: units, vertraege: overlap }));
    const vacancyRows = service.buildUnitRows(units, [], '2024');
    const vacancyMatrix = service.buildMatrix({ rows: vacancyRows, year: '2024' });

    expect(vacancyRows.every(row => row.rowType === 'leerstand')).toBe(true);
    expect(service.summarizeOverview(vacancyMatrix, '2024')).toMatchObject({ unitCount: 2, contractCount: 0, vacantUnits: 2, openAmount: 0, creditAmount: 0, depositDue: 0 });
    expect(service.buildContractWarnings(units, overlap, '2026')).toEqual([
      expect.objectContaining({ code: 'PERIOD_OVERLAP', severity: 'error', unitId: 'O1_WE_02' })
    ]);
  });

  it('behandelt inaktive leere Vertragszeilen als Leerstand ohne Datumswarnung', () => {
    const unit = { einheit_id: 'O1_WE_07', objekt_id: 'O1', nummer: 'Wohnung 7' };
    const placeholder = {
      vertrag_id: 'VACANCY_07', einheit_id: unit.einheit_id, aktiv: true,
      start_datum: '', end_datum: '', soll_gesamt: 0, kaution_soll: 0
    };
    const service = loadPaymentService(baseState({ einheiten: [unit], vertraege: [placeholder] }));

    expect(service.getContractsForYear('O1', '2026')).toEqual([]);
    expect(service.buildUnitRows([unit], [placeholder], '2026')).toEqual([
      expect.objectContaining({ rowType: 'leerstand', unitId: unit.einheit_id, contract: null })
    ]);
    expect(service.buildContractWarnings([unit], [placeholder], '2026')).toEqual([]);
  });

  it('meldet einen aktiven Vertrag ohne Startdatum weiterhin', () => {
    const unit = { einheit_id: 'O1_WE_08', objekt_id: 'O1', nummer: 'Wohnung 8' };
    const contract = {
      vertrag_id: 'ACTIVE_MISSING_START', einheit_id: unit.einheit_id, objekt_id: 'O1',
      aktiv: true, start_datum: '', end_datum: '', soll_gesamt: 650, hauptperson_id: 'P1'
    };
    const service = loadPaymentService(baseState({ einheiten: [unit], vertraege: [contract] }));

    expect(service.buildContractWarnings([unit], [contract], '2026')).toEqual([
      expect.objectContaining({ code: 'PERIOD_DATE_INVALID', vertragId: contract.vertrag_id, unitId: unit.einheit_id })
    ]);
  });

  it('nutzt die zentrale Zeitraumprüfung für Hinweise und schließt nicht mietrelevante Einheiten aus', () => {
    const units = [
      { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1', typ: 'Wohnung' },
      { einheit_id: 'O1_WE_02', objekt_id: 'O1', nummer: 'Hausflur', typ: 'Allgemein' },
      { einheit_id: 'O1_WE_03', objekt_id: 'O1', nummer: 'Gemeinschaft', typ: 'Gemeinschaft' }
    ];
    const contracts = [
      { vertrag_id: 'MID_A', einheit_id: 'O1_WE_01', start_datum: '2025-01-01', end_datum: '2026-06-14', aktiv: false, soll_gesamt: 500 },
      { vertrag_id: 'MID_B', einheit_id: 'O1_WE_01', start_datum: '2026-06-15', end_datum: '', aktiv: true, soll_gesamt: 600 },
      { vertrag_id: 'BAD_OBJECT', einheit_id: 'O1_WE_01', objekt_id: 'O2', start_datum: '2027-01-01', end_datum: '', aktiv: true, soll_gesamt: 600 }
    ];
    const service = loadPaymentService(baseState({ einheiten: units, vertraege: contracts }));

    expect(service.getUnits('O1').map(unit => unit.einheit_id)).toEqual(['O1_WE_01']);
    expect(service.buildContractWarnings(units, contracts.slice(0, 2), '2026')).toEqual([
      expect.objectContaining({ code: 'MID_MONTH_CHANGE', severity: 'warning', unitId: 'O1_WE_01' })
    ]);
    expect(service.buildContractWarnings(units, [contracts[2]], '2027')).toEqual([
      expect.objectContaining({ code: 'OBJECT_ID_CONFLICT', severity: 'error', vertragId: 'BAD_OBJECT' })
    ]);
  });

  it('zeigt eine Einheit mit Vertrag auch bei nicht standardisiertem Typ und erzeugt dort keinen Falschwarnhinweis', () => {
    const unit = { einheit_id: 'O1_GARAGE_01', objekt_id: 'O1', nummer: 'Garage 1', typ: 'Stellplatz' };
    const contract = { vertrag_id: 'GARAGE_CONTRACT', einheit_id: unit.einheit_id, start_datum: '2026-01-01', end_datum: '2026-12-31', aktiv: true, soll_gesamt: 100 };
    const service = loadPaymentService(baseState({ einheiten: [unit], vertraege: [contract] }));

    expect(service.getUnits('O1', '2026')).toEqual([unit]);
    expect(service.getUnits('O1', '2027')).toEqual([]);
    expect(service.buildUnitRows([unit], [contract], '2026')).toEqual([
      expect.objectContaining({ rowType: 'vertrag', unitId: unit.einheit_id, contract })
    ]);
    expect(service.buildUnitRows([], [contract], '2026')).toEqual([
      expect.objectContaining({ rowType: 'vertrag', unitId: unit.einheit_id, unit, contract })
    ]);
    expect(service.buildContractWarnings([unit], [contract], '2026')).toEqual([]);

    const withoutContract = loadPaymentService(baseState({ einheiten: [unit], vertraege: [] }));
    expect(withoutContract.getUnits('O1')).toEqual([]);
    expect(withoutContract.buildUnitRows([], [], '2026')).toEqual([]);
  });

  it('erzeugt beim direkten Matrix-Aufruf keine fremden Leerstandszeilen aus dem globalen State', () => {
    const service = loadPaymentService(baseState({ einheiten: [
      { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1' },
      { einheit_id: 'O2_WE_01', objekt_id: 'O2', nummer: 'Wohnung 1' }
    ] }));

    const matrix = service.buildMatrix({ contracts: service.getContracts(), year: '2026' });
    expect(matrix).toHaveLength(1);
    expect(matrix[0]).toMatchObject({ rowType: 'vertrag', unitId: 'O1_WE_01' });
  });

  it('behält bei leerer Einheitenliste beide Vertragsperioden einer Einheit', () => {
    const service = loadPaymentService(baseState({
      objekte: [{ objekt_id: 'TEST', bezeichnung: 'TEST · Entenhausen' }],
      einheiten: tenantChangeFixture.einheiten,
      vertraege: tenantChangeFixture.vertraege
    }));

    const rows = service.buildUnitRows([], tenantChangeFixture.vertraege, '2026');
    expect(rows.filter(row => row.unitId === 'TEST_WE_08').map(row => row.contract.vertrag_id)).toEqual([
      'TEST_V8_ALT', 'TEST_V8'
    ]);
  });

  it('Leerstand zwischen zwei Verträgen ist kein Datenfehler: Prüfung kennt die Lücke, die Warnliste nicht', () => {
    const unit = { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1', typ: 'Wohnung' };
    const contracts = [
      { vertrag_id: 'GAP_OLD', einheit_id: unit.einheit_id, start_datum: '2023-01-01', end_datum: '2024-12-31', aktiv: false, soll_gesamt: 500 },
      { vertrag_id: 'GAP_NEW', einheit_id: unit.einheit_id, start_datum: '2026-01-01', end_datum: '', aktiv: true, soll_gesamt: 600 }
    ];
    const service = loadPaymentService(baseState({ einheiten: [unit], vertraege: contracts }));

    expect(contractService.validateContractPeriods(contracts).warnings).toEqual([
      expect.objectContaining({ code: 'PERIOD_GAP', from: '2025-01-01', to: '2025-12-31' })
    ]);
    expect(service.buildContractWarnings([unit], contracts, '2025')).toEqual([]);
    expect(service.buildContractWarnings([unit], contracts, '2026')).toEqual([]);
    expect(service.periodWarningAffectsYear({ code: 'UNKNOWN_REVIEW_CODE' }, '2026')).toBe(true);
  });

  it('charakterisiert Lücke und Monatsmitte beim aktuellen Vertragsmodell', () => {
    const service = loadPaymentService(baseState());
    const [gapPreviousRaw, gapCurrentRaw] = tenantChangeFixture.negativeCases.gap;
    const [midPreviousRaw, midCurrentRaw] = tenantChangeFixture.negativeCases.midMonth;
    const withRent = (contract, amount) => ({ ...contract, soll_gesamt: amount, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 });
    const gapPrevious = withRent(gapPreviousRaw, 700);
    const gapCurrent = withRent(gapCurrentRaw, 800);
    const midPrevious = withRent(midPreviousRaw, 700);
    const midCurrent = withRent(midCurrentRaw, 800);
    const now = new Date(2026, 10, 30);

    expect(service.summarizeMonth(gapPrevious, '2026-06', now)).toMatchObject({ status: 'nach_mietende', due: 0, paid: 0 });
    expect(service.summarizeMonth(gapCurrent, '2026-06', now)).toMatchObject({ status: 'vor_mietbeginn', due: 0, paid: 0 });
    // Characterization: until the pro-rata rule is decided, both contract rows
    // receive their full June Soll. Update these expectations with that decision.
    const midPreviousJune = service.summarizeMonth(midPrevious, '2026-06', now);
    const midCurrentJune = service.summarizeMonth(midCurrent, '2026-06', now);
    expect(midPreviousJune.due).toBe(700);
    expect(midCurrentJune.due).toBe(800);
    // At unit level the current model therefore exposes 1,500 EUR for June.
    expect(midPreviousJune.due + midCurrentJune.due).toBe(1500);
  });

  it('verwendet für historische Mietmonate den dokumentierten Sollbetrag', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 860 }],
      mietanpassungen: [{
        vertrag_id: 'V1', art: 'INDEX', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_kaltmiete: 600, soll_nebenkosten: 200, soll_gesamt: 800 }),
        nachher_json: JSON.stringify({ soll_kaltmiete: 660, soll_nebenkosten: 200, soll_gesamt: 860 })
      }]
    }));
    const contract = service.getContracts()[0];
    expect(service.summarizeMonth(contract, '2026-08').due).toBe(800);
    expect(service.summarizeMonth(contract, '2026-08').dueFromHistory).toBe(true);
    expect(service.summarizeMonth(contract, '2026-09').due).toBe(860);
    expect(service.summarizeMonth(contract, '2026-09').dueHistorySource.phase).toBe('current');
    expect(service.statusTitle(service.summarizeMonth(contract, '2026-08'))).toContain('Historischer Sollbetrag');
  });

  it('verwendet nach dem letzten Historieneintrag den aktuellen Vertrag und markiert Abweichungen', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 900 }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 800 }),
        nachher_json: JSON.stringify({ soll_gesamt: 860 })
      }]
    }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-10');
    expect(summary.due).toBe(900);
    expect(summary.dueHistoryInconsistent).toBe(true);
    expect(service.statusTitle(summary)).toContain('Historie prüfen');
  });

  it('markiert eine geschätzte Wirksamkeit aus dem Legacy-Fallback', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700 }],
      mietanpassungen: [{
        vertrag_id: 'V1', art: 'STAMMDATEN', wirksam_ab: '', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 650 }),
        nachher_json: JSON.stringify({ soll_gesamt: 700, letzte_anpassung: '2026-08-01' })
      }]
    }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-08');
    expect(summary.due).toBe(700);
    expect(summary.dueHistoryEstimated).toBe(true);
    expect(service.statusTitle(summary)).toContain('Wirksamkeitsmonat ist geschätzt');
  });

  it('markiert bei mehreren Einträgen nur das unsichere Übergangsfenster als geschätzt', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 900 }],
      mietanpassungen: [
        {
          vertrag_id: 'V1', wirksam_ab: '2026-06-01', erfasst_am: '2026-05-01',
          vorher_json: JSON.stringify({ soll_gesamt: 650 }),
          nachher_json: JSON.stringify({ soll_gesamt: 800 })
        },
        {
          vertrag_id: 'V1', wirksam_ab: '', erfasst_am: '2026-07-15',
          vorher_json: JSON.stringify({ soll_gesamt: 800 }),
          nachher_json: JSON.stringify({ soll_gesamt: 900, letzte_anpassung: '2026-08-01' })
        }
      ]
    }));
    const contract = service.getContracts()[0];
    expect(service.summarizeMonth(contract, '2026-05').dueHistoryEstimated).toBe(false);
    expect(service.summarizeMonth(contract, '2026-06').dueHistoryEstimated).toBe(true);
    expect(service.summarizeMonth(contract, '2026-07').dueHistoryEstimated).toBe(true);
    expect(service.summarizeMonth(contract, '2026-08').dueHistoryEstimated).toBe(true);
    expect(service.summarizeMonth(contract, '2026-09').dueHistoryEstimated).toBe(false);
  });

  it('markiert eine unvollständige Sollhistorie ohne Vorher-Snapshot', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700 }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-08-01', erfasst_am: '2026-07-15',
        vorher_json: '',
        nachher_json: JSON.stringify({ soll_gesamt: 700 })
      }]
    }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-07');
    expect(summary.dueHistoryIncomplete).toBe(true);
    expect(service.statusTitle(summary)).toContain('Sollhistorie ist unvollständig');
  });

  it('verwendet bei zwei Anpassungen im selben Monat den zuletzt erfassten Betrag', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 900 }],
      mietanpassungen: [
        {
          vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-10',
          vorher_json: JSON.stringify({ soll_gesamt: 650 }),
          nachher_json: JSON.stringify({ soll_gesamt: 800 })
        },
        {
          vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-20',
          vorher_json: JSON.stringify({ soll_gesamt: 800 }),
          nachher_json: JSON.stringify({ soll_gesamt: 900 })
        }
      ]
    }));
    expect(service.summarizeMonth(service.getContracts()[0], '2026-08').due).toBe(650);
    expect(service.summarizeMonth(service.getContracts()[0], '2026-09').due).toBe(900);
  });

  it('wendet einen zukünftigen Wirksamkeitsmonat erst ab diesem Monat an', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 860 }],
      mietanpassungen: [
        {
          vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-10',
          vorher_json: JSON.stringify({ soll_gesamt: 800 }),
          nachher_json: JSON.stringify({ soll_gesamt: 860 })
        },
        {
          vertrag_id: 'V1', wirksam_ab: '2027-01-01', erfasst_am: '2026-11-10',
          vorher_json: JSON.stringify({ soll_gesamt: 860 }),
          nachher_json: JSON.stringify({ soll_gesamt: 900 })
        }
      ]
    }));
    const contract = service.getContracts()[0];
    expect(service.summarizeMonth(contract, '2026-12', new Date(2026, 10, 15)).due).toBe(860);
    expect(service.summarizeMonth(contract, '2027-01', new Date(2026, 10, 15)).due).toBe(900);
  });

  it('verteilt Überzahlungen mit den historischen Sollbeträgen der offenen Monate', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 860 }],
      zahlungen: Array.from({ length: 7 }, (_, index) => ({
        zahlung_id: `JAN_${index + 1}`,
        vertrag_id: 'V1',
        datum: `2026-${String(index + 1).padStart(2, '0')}-05`,
        mietmonat: `2026-${String(index + 1).padStart(2, '0')}`,
        betrag: 800,
        art: 'Miete'
      })),
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 800 }),
        nachher_json: JSON.stringify({ soll_gesamt: 860 })
      }]
    }));
    const plan = service.planPaymentAllocation('V1', '2026-08', 860, 'Miete', new Date(2026, 10, 11));
    expect(plan.allocations.find(row => row.month === '2026-08')).toMatchObject({ amount: 800 });
    expect(plan.allocations.find(row => row.month === '2026-09')).toMatchObject({ amount: 60 });
  });

  it('ignoriert dokumentierte Vertragsänderungen ohne Solländerung', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 650 }],
      mietanpassungen: [{
        vertrag_id: 'V1', art: 'STAMMDATEN', wirksam_ab: '', erfasst_am: '2026-09-15',
        vorher_json: JSON.stringify({ soll_gesamt: 650 }),
        nachher_json: JSON.stringify({ soll_gesamt: 650, dokument_url: 'https://example.test/vertrag.pdf' })
      }]
    }));

    const summary = service.summarizeMonth(service.getContracts()[0], '2026-10');
    expect(summary.due).toBe(650);
    expect(summary.dueFromHistory).toBe(false);
    expect(summary.dueHistorySource).toBeNull();
  });

  it('verwendet bei älteren Stammdatenänderungen den dokumentierten Legacy-Monat', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700 }],
      mietanpassungen: [{
        vertrag_id: 'V1', art: 'STAMMDATEN', wirksam_ab: '', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 650 }),
        nachher_json: JSON.stringify({ soll_gesamt: 700, letzte_anpassung: '2026-08-01' })
      }]
    }));

    expect(service.summarizeMonth(service.getContracts()[0], '2026-07').due).toBe(650);
    expect(service.summarizeMonth(service.getContracts()[0], '2026-08').due).toBe(700);
  });

  it('meldet eine Anpassung am Vertrag ohne Historieneintrag', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700, letzte_anpassung: '2026-08-01' }]
    }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-08');
    expect(summary.dueHistoryMissing).toBe(true);
    expect(service.statusTitle(summary)).toContain('kein Historieneintrag vorhanden');
  });

  it('erkennt eine neuere Vertragsanpassung ohne passende Historienzeile', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700, letzte_anpassung: '2026-10-01' }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-08-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 650 }),
        nachher_json: JSON.stringify({ soll_gesamt: 700 })
      }]
    }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-10');
    expect(summary.dueHistoryMissing).toBe(true);
  });

  it('begrenzt fehlende und unvollständige Historienhinweise auf die betroffenen Monate', () => {
    const incompleteService = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700 }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-08-01', erfasst_am: '2026-07-15',
        vorher_json: '',
        nachher_json: JSON.stringify({ soll_gesamt: 700 })
      }]
    }));
    const incompleteContract = incompleteService.getContracts()[0];
    expect(incompleteService.summarizeMonth(incompleteContract, '2026-07').dueHistoryIncomplete).toBe(true);
    expect(incompleteService.summarizeMonth(incompleteContract, '2026-08').dueHistoryIncomplete).toBe(false);

    const missingService = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700, letzte_anpassung: '2026-08-01' }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-06-01', erfasst_am: '2026-05-15',
        vorher_json: JSON.stringify({ soll_gesamt: 650 }),
        nachher_json: JSON.stringify({ soll_gesamt: 700 })
      }]
    }));
    const missingContract = missingService.getContracts()[0];
    expect(missingService.summarizeMonth(missingContract, '2026-07').dueHistoryMissing).toBe(false);
    expect(missingService.summarizeMonth(missingContract, '2026-08').dueHistoryMissing).toBe(true);
  });

  it('ignoriert unvollständige Historien-Snapshots und fällt auf das aktuelle Soll zurück', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 700 }],
      mietanpassungen: [{
        vertrag_id: 'V1', art: 'INDEX', wirksam_ab: '2026-08-01', erfasst_am: '2026-07-15',
        vorher_json: '',
        nachher_json: JSON.stringify({ dokument_url: 'https://example.test/vertrag.pdf' })
      }]
    }));

    const summary = service.summarizeMonth(service.getContracts()[0], '2026-08');
    expect(summary.due).toBe(700);
    expect(summary.dueFromHistory).toBe(false);
  });

  it('berechnet die Frist als Werktag und überspringt Feiertage', () => {
    const service = loadPaymentService(baseState());
    const contract = service.getContracts()[0];
    expect(service.formatDate(service.paymentDeadlineDate(contract, '2026-03'))).toBe('04.03.2026');
    expect(service.formatDate(service.paymentDeadlineDate(contract, '2026-05'))).toBe('06.05.2026');
    expect(service.paymentDeadlineLabel(contract, '2026-05')).toContain('3. Werktag');
  });

  it('markiert einen offenen Monat am Fälligkeitstag noch nicht als überfällig', () => {
    const service = loadPaymentService(baseState());
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-11', new Date(2026, 10, 4, 18, 30));
    expect(service.formatDate(summary.dueDate)).toBe('04.11.2026');
    expect(summary.status).toBe('offen');
    expect(summary.verspaetet).toBe(false);
  });

  it('berücksichtigt individuellen Kalendertag und Mietbeginn im ersten Monat', () => {
    const service = loadPaymentService(baseState({ vertraege: [{ ...baseState().vertraege[0], start_datum: '2026-01-15', zahlungsziel_typ: 'KALENDERTAG', zahlungsziel_wert: 15 }] }));
    const contract = service.getContracts()[0];
    expect(service.formatDate(service.paymentDeadlineDate(contract, '2026-01'))).toBe('15.01.2026');
    expect(service.formatDate(service.paymentDeadlineDate(contract, '2026-02'))).toBe('16.02.2026');
  });

  it('führt Leerstand sichtbar, aber ohne offene Sollmiete', () => {
    const placeholder = { vertrag_id: 'V7', einheit_id: 'O1_WE_01', hauptperson_id: '', aktiv: true, soll_gesamt: 0 };
    const service = loadPaymentService(baseState({
      vertraege: [placeholder]
    }));
    expect(service.getContracts()).toEqual([]);
    expect(service.buildUnitRows(baseState().einheiten, [placeholder], '2026')).toEqual([
      expect.objectContaining({ rowType: 'leerstand', unitId: 'O1_WE_01', contract: null })
    ]);
  });

  it('berücksichtigt Stornos append-only als Gegenbuchung', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'PAY', vertrag_id: 'V1', datum: '2026-10-03', betrag: 650, art: 'Miete' },
      { zahlung_id: 'STORNO_PAY', vertrag_id: 'V1', datum: '2026-10-04', betrag: -650, art: 'Storno' }
    ] }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-10', new Date(2026, 10, 11));
    expect(summary.paid).toBe(0);
    expect(summary.status).toBe('überfällig');
  });

  it('ordnet einen später eingegangenen Betrag dem ausgewählten Mietmonat zu', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'FEB_NACHZAHLUNG', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Miete' }
    ] }));
    const february = service.summarizeMonth(service.getContracts()[0], '2026-02', new Date(2026, 10, 11));
    const november = service.summarizeMonth(service.getContracts()[0], '2026-11', new Date(2026, 10, 11));
    expect(february).toMatchObject({ paid: 650, status: 'bezahlt', verspaetet: true });
    expect(november.paid).toBe(0);
  });

  it('findet eine fachlich zugeordnete Zahlung zusätzlich im Eingangsmonat', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'FEB_NACHZAHLUNG', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-03', betrag: 100, art: 'Miete' }
    ] }));
    expect(service.getPaymentsEnteredInMonth('V1', '2026-11').map(row => row.zahlung_id)).toEqual(['FEB_NACHZAHLUNG']);
    expect(service.getPaymentsFor('V1', '2026-11')).toEqual([]);
  });

  it('behandelt alte Zahlungen mit leerer optionaler Spalte weiter nach Eingangsmonat', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'LEGACY', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '', betrag: 650, art: 'Miete' },
      { zahlung_id: 'CREDIT', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '', betrag: 100, art: 'Miete', zahlungsgruppe_id: 'ZG_1' }
    ] }));
    expect(service.getPaymentsFor('V1', '2026-11')).toHaveLength(1);
    expect(service.getPaymentsFor('V1', '2026-11')[0].zahlung_id).toBe('LEGACY');
    expect(service.getEffectivePaymentMonth(service.getPaymentsFor('V1', '2026-11')[0])).toBe('2026-11');
    expect(service.getEffectivePaymentMonth({ zahlung_id: 'CREDIT', mietmonat: '', zahlungsgruppe_id: 'ZG_1', datum: '2026-11-11' })).toBe('');
  });

  it('normalisiert einen als Date gelieferten Mietmonat aus Google Sheets', () => {
    const service = loadPaymentService(baseState());
    expect(service.getPaymentMonth({ mietmonat: new Date(2026, 1, 1) })).toBe('2026-02');
    expect(service.getEffectivePaymentMonth({ mietmonat: new Date(2026, 1, 1), datum: '2026-11-11' })).toBe('2026-02');
  });

  it('normalisiert ISO-Datumswerte aus Google Sheets in deutscher Zeitzone', () => {
    const service = loadPaymentService(baseState());
    expect(service.getPaymentMonth({ mietmonat: '2026-08-31T22:00:00.000Z' })).toBe('2026-09');
    expect(service.formatDate('2026-11-12T23:00:00.000Z')).toBe('13.11.2026');
  });

  it('zeigt historische Zahlungsdaten im Dialog als deutsches Datum statt ISO-UTC-String', () => {
    const modal = { style: {} };
    const body = { innerHTML: '' };
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'ISO_DATE', vertrag_id: 'V1', datum: '2026-11-13T23:00:00.000Z', mietmonat: '2026-11', betrag: 1, art: 'Miete' }
    ] }), {
      getElementById(id) {
        return id === 'modal-container' ? modal : id === 'modal-body' ? body : null;
      }
    });

    service.openPaymentDialog('V1', '2026-11');

    expect(body.innerHTML).toContain('14.11.2026 · Monat 2026-11 · 1,00 EUR · Miete');
    expect(body.innerHTML).not.toContain('2026-11-13T23:00:00.000Z');
  });

  it('zeigt eine fachlich zugeordnete Erstattung im Mietmonat und lässt den Status bezahlt', () => {
    const modal = { style: {} };
    const body = { innerHTML: '' };
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'RENT_FEB', vertrag_id: 'V1', datum: '2026-02-04', mietmonat: '2026-02', betrag: 800, art: 'Miete' },
      { zahlung_id: 'REFUND_FEB', vertrag_id: 'V1', datum: '2026-11-14', mietmonat: '2026-02', betrag: -1, art: 'Erstattung' }
    ] }), {
      getElementById(id) {
        return id === 'modal-container' ? modal : id === 'modal-body' ? body : null;
      }
    });

    service.openPaymentDialog('V1', '2026-02');
    const contract = service.getContracts()[0];

    expect(body.innerHTML).toContain('800,00 EUR · Miete');
    expect(body.innerHTML).toContain('-1,00 EUR · Erstattung');
    expect(service.summarizeMonth(contract, '2026-02').status).toBe('bezahlt');
  });

  it('ordnet ein Altzahlungs-Storno im lokalen State sofort dem Originalmonat zu', async () => {
    let request;
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'LEGACY', vertrag_id: 'V1', datum: '2026-03-05', mietmonat: '', betrag: 650, art: 'Miete' }
    ] }), { getElementById: () => null }, {
      saveTransaction: async transaction => {
        request = transaction;
        return { status: 'success', angelegt: 1 };
      }
    });
    service.render = () => {};
    service.showMessage = () => {};

    await service.saveStorno('V1', '2026-11', 'LEGACY', 650, 'Miete', '');

    expect(request.data[0]).toMatchObject({ mietmonat: '2026-03', storno_von: 'LEGACY' });
    expect(service.getPaymentsFor('V1', '2026-03').map(row => row.zahlung_id)).toContain('Storno_LEGACY');
    expect(service.getPaymentsFor('V1', '2026-11').map(row => row.zahlung_id)).not.toContain('Storno_LEGACY');
  });

  it('erzeugt für gleiche Buchungen unterschiedliche Aktions-IDs', () => {
    const service = loadPaymentService(baseState());
    const first = service.makePaymentId('V1', '2026-11', '', 'Miete');
    const second = service.makePaymentId('V1', '2026-11', '', 'Miete');
    expect(first).not.toBe(second);
    expect(service.makeStornoId('PAYMENT_1')).toBe('Storno_PAYMENT_1');
  });

  it('plant eine Überzahlung zuerst im angeklickten und danach im ältesten offenen Mietmonat', () => {
    const service = loadPaymentService(baseState());
    const plan = service.planPaymentAllocation('V1', '2026-02', 900, 'Miete', new Date(2026, 10, 11));
    expect(plan.allocations.slice(0, 2)).toEqual([
      expect.objectContaining({ month: '2026-02', amount: 650 }),
      expect.objectContaining({ month: '2026-01', amount: 250 })
    ]);
    expect(plan.unassigned).toBe(0);
  });

  it('erzeugt für eine Verteilung eindeutige Teilbuchungen mit gemeinsamer Zahlungsgruppe', () => {
    const service = loadPaymentService(baseState());
    const plan = service.planPaymentAllocation('V1', '2026-02', 900);
    const rows = service.buildAllocationRows(plan, '2026-11-11');
    expect(rows.reduce((sum, row) => sum + row.betrag, 0)).toBe(900);
    expect(new Set(rows.map(row => row.zahlung_id)).size).toBe(rows.length);
    expect(new Set(rows.map(row => row.zahlungsgruppe_id)).size).toBe(1);
    expect(rows.map(row => row.mietmonat)).toEqual(['2026-02', '2026-01']);
  });

  it('führt einen nicht zugeordneten Rest als Guthaben und nicht als Mietmonat', () => {
    const service = loadPaymentService(baseState());
    const plan = service.planPaymentAllocation('V1', '2026-02', 8000);
    expect(plan.unassigned).toBe(200);
    const rows = service.buildAllocationRows(plan, '2026-11-11');
    expect(rows.at(-1)).toMatchObject({ mietmonat: '', betrag: 200, zahlungsgruppe_id: rows[0].zahlungsgruppe_id });
  });

  it('rechnet unzugeordnetes Mietguthaben in die Übersicht ein', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'CREDIT', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '', betrag: 100, art: 'Miete', zahlungsgruppe_id: 'ZG_CREDIT' }
    ] }));
    const matrix = service.buildMatrix({ units: service.getUnits('O1'), contracts: service.getContracts(), year: '2026', now: new Date(2026, 10, 11) });
    expect(service.summarizeOverview(matrix, '2026', new Date(2026, 10, 11))).toMatchObject({ unassignedCredit: 100, creditAmount: 100 });
    expect(service.summarizeMonth(service.getContracts()[0], '2026-11', new Date(2026, 10, 11)).paid).toBe(0);
  });

  it('speichert beim Februar-Dialog den angeklickten Mietmonat statt des Eingangsmonats', async () => {
    const fields = {
      'payment-amount': { value: '250' },
      'payment-date': { value: '2026-11-11' },
      'payment-art': { value: 'Miete' }
    };
    let request;
    const service = loadPaymentService(
      baseState(),
      { getElementById: id => fields[id] || null },
      { saveTransaction: async transaction => { request = transaction; return { status: 'success', angelegt: 1 }; } }
    );

    await service.savePayment('V1', '2026-02');

    expect(request.data[0]).toMatchObject({
      datum: '2026-11-11',
      mietmonat: '2026-02',
      betrag: 250,
      art: 'Miete'
    });
  });

  it('verwendet bei einem Timeout und erneutem Speichern dieselbe Zahlungs-ID', async () => {
    const fields = {
      'payment-amount': { value: '250' },
      'payment-date': { value: '2026-11-11' },
      'payment-art': { value: 'Miete' }
    };
    const ids = [];
    let attempts = 0;
    const service = loadPaymentService(
      baseState(),
      { getElementById: id => fields[id] || null },
      { saveTransaction: async transaction => {
        ids.push(transaction.data[0].zahlung_id);
        if (attempts++ === 0) throw new Error('Zeitüberschreitung');
        return { status: 'success', angelegt: 1 };
      } }
    );
    service.showMessage = () => {};

    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(await service.savePayment('V1', '2026-02')).toMatchObject({ status: 'success' });
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
  });

  it('öffnet bei einer Überzahlung zuerst die explizite Verteilung statt still zu buchen', async () => {
    const fields = {
      'payment-amount': { value: '900' },
      'payment-date': { value: '2026-11-11' },
      'payment-art': { value: 'Miete' }
    };
    let pending;
    let request = false;
    const service = loadPaymentService(
      baseState(),
      { getElementById: id => fields[id] || null },
      { saveTransaction: async () => { request = true; return { status: 'success' }; } }
    );
    service.showAllocationDialog = value => { pending = value; };

    await service.savePayment('V1', '2026-02');

    expect(pending.plan).toMatchObject({ amount: 900, selectedMonth: '2026-02' });
    expect(pending.plan.allocations[0]).toMatchObject({ month: '2026-02', amount: 650 });
    expect(request).toBe(false);
  });

  it('zeigt bei einer falschen Verteilung direkt im Dialog „Bitte Summe prüfen“', () => {
    const inputs = [
      { value: '500', addEventListener(_event, handler) { this.handler = handler; } },
      { value: '400', addEventListener(_event, handler) { this.handler = handler; } },
      { value: '0', addEventListener(_event, handler) { this.handler = handler; } }
    ];
    const total = { textContent: '' };
    const message = { textContent: '', hidden: true, className: '' };
    const save = { disabled: false };
    const body = {
      innerHTML: '',
      querySelectorAll: () => inputs,
      querySelector(selector) {
        if (selector === '[data-payment-allocation-total]') return total;
        if (selector === '[data-payment-allocation-message]') return message;
        if (selector === '[data-payment-allocation-save]') return save;
        return null;
      }
    };
    const service = loadPaymentService(baseState(), {
      getElementById: id => id === 'modal-body' ? body : id === 'modal-container' ? { style: {} } : null
    });
    const contract = service.getContracts()[0];

    service.showAllocationDialog({
      contract,
      date: '2026-11-11',
      plan: {
        contractId: 'V1', selectedMonth: '2026-02', amount: 900, art: 'Miete', unassigned: 0,
        allocations: [
          { month: '2026-02', remaining: 500, amount: 500, verspaetet: true },
          { month: '2026-11', remaining: 650, amount: 400, verspaetet: true }
        ]
      }
    });

    expect(save.disabled).toBe(false);
    inputs[0].value = '499';
    inputs[0].handler();
    expect(save.disabled).toBe(true);
    expect(message.hidden).toBe(false);
    expect(message.textContent).toContain('Bitte Summe prüfen');
    expect(message.textContent).toContain('899,00 EUR');
  });

  it('behält die Aufteilung nach einem fehlgeschlagenen Speichern zur Wiederholung', async () => {
    const inputs = [
      { value: '650', getAttribute: () => '2026-02' },
      { value: '250', getAttribute: () => '2026-01' },
      { value: '0', getAttribute: () => '' }
    ];
    const body = {
      innerHTML: '',
      querySelectorAll: () => inputs,
      querySelector: () => null
    };
    const service = loadPaymentService(baseState(), {
      getElementById: id => id === 'modal-body' ? body : id === 'modal-container' ? { style: {} } : null
    });
    service.pendingAllocation = {
      contract: service.getContracts()[0],
      date: '2026-11-11',
      intentId: 'zahlung_RETRY',
      plan: {
        contractId: 'V1', selectedMonth: '2026-02', amount: 900, art: 'Miete', unassigned: 0,
        allocations: [{ month: '2026-02', remaining: 650, amount: 650 }]
      }
    };
    service.persistPayment = async () => null;

    expect(await service.confirmPaymentAllocation()).toBeNull();
    expect(service.pendingAllocation).not.toBeNull();
  });

  it('hält Kaution außerhalb der Monatsmiete und berechnet den Kautionsstatus', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], kaution_soll: 2000 }],
      zahlungen: [{ zahlung_id: 'K1', vertrag_id: 'V1', datum: '2026-01-02', mietmonat: '', betrag: 1200, art: 'Kaution' }]
    }));
    const contract = service.getContracts()[0];
    expect(service.summarizeMonth(contract, '2026-01').paid).toBe(0);
    expect(service.summarizeDeposit(contract)).toMatchObject({ due: 2000, paid: 1200, remaining: 800, status: 'teilweise' });
  });

  it('führt Erstattungen separat und verschlechtert den Mietstatus nicht', () => {
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'RENT', vertrag_id: 'V1', datum: '2026-03-05', mietmonat: '2026-03', betrag: 650, art: 'Miete' },
      { zahlung_id: 'REFUND', vertrag_id: 'V1', datum: '2026-03-20', mietmonat: '2026-03', betrag: -100, art: 'Erstattung' }
    ] }));
    const summary = service.summarizeMonth(service.getContracts()[0], '2026-03', new Date(2026, 10, 11));
    expect(summary.paid).toBe(650);
    expect(summary.status).toBe('bezahlt');
    expect(summary.refunds).toHaveLength(1);
    expect(summary.remaining).toBe(0);
  });

  it('speichert eine Erstattung auch bei positiver Eingabe als negativen Betrag', async () => {
    const fields = {
      'payment-amount': { value: '100' },
      'payment-date': { value: '2026-11-11' },
      'payment-art': { value: 'Erstattung' }
    };
    let request;
    const service = loadPaymentService(
      baseState(),
      { getElementById: id => fields[id] || null },
      { saveTransaction: async transaction => { request = transaction; return { status: 'success', angelegt: 1 }; } }
    );

    await service.savePayment('V1', '2026-03');

    expect(request.data[0]).toMatchObject({ mietmonat: '2026-03', betrag: -100, art: 'Erstattung' });
  });

  it('baut eine Matrix nur für aktive Verträge', () => {
    const service = loadPaymentService(baseState({ vertraege: [
      baseState().vertraege[0],
      { vertrag_id: 'V2', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: false, soll_gesamt: 500 }
    ] }));
    const matrix = service.buildMatrix({ units: service.getUnits('O1'), contracts: service.getContracts(), year: '2026', now: new Date(2026, 10, 11) });
    expect(matrix).toHaveLength(1);
    expect(matrix[0].months).toHaveLength(12);
  });
});

describe('paymentUiService CSV-Import', () => {
  it('warnt beim CSV-Import vor einer möglichen Dublette und lässt den Import abbrechen', async () => {
    let request = false;
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'EXISTING', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Miete' }
    ] }), { getElementById: () => null }, {
      saveTransaction: async () => { request = true; return { status: 'success' }; }
    }, { confirm: () => false });
    service.renderImportRows = () => {};
    service.importRows = [{ datum: '11.11.2026', mietmonat: '2026-02', betrag: 650, vertrag_id: 'V1', name: 'Donald Duck' }];

    expect(await service.importPayment(0)).toBeNull();
    expect(request).toBe(false);
    expect(service.importRows).toHaveLength(1);
  });

  it('zeigt eine mögliche CSV-Dublette bereits vor der Übernahme an', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({ zahlungen: [
      { zahlung_id: 'EXISTING', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Miete' }
    ] }), {
      getElementById: id => id === 'payment-import-output' ? output : null
    });
    service.importRows = [{ datum: '11.11.2026', mietmonat: '2026-02', betrag: 650, vertrag_id: 'V1', name: 'Donald Duck', matchReason: 'Vorschlag' }];

    service.renderImportRows();

    expect(output.innerHTML).toContain('Mögliche Doppelbuchung');
    expect(output.innerHTML).toContain('Bitte prüfen, ob der Eingang schon gespeichert ist.');
  });

  it('liest deutsche Semikolon-CSV mit Dezimalkomma und Anführungszeichen', () => {
    const service = loadPaymentService(baseState());
    const rows = service.parseCsv('Datum;Betrag;Name;Verwendungszweck\n01.11.2026;"1.234,50";"Duck, Donald";Miete Wohnung 1');
    expect(rows).toEqual([expect.objectContaining({ datum: '2026-11-01', datumText: '01.11.2026', betrag: 1234.5, name: 'Duck, Donald', verwendungszweck: 'Miete Wohnung 1' })]);
  });

  it('schlägt Vertrag über Namen und Sollbetrag vor und lässt unklare Buchungen offen', () => {
    const service = loadPaymentService(baseState({ vertraege: [
      { vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650 },
      { vertrag_id: 'V2', einheit_id: 'O1_WE_01', hauptperson_id: 'P2', aktiv: true, soll_gesamt: 500 }
    ], personen: [
      { person_id: 'P1', vorname: 'Donald', name: 'Duck' },
      { person_id: 'P2', vorname: 'Mickey', name: 'Mouse' }
    ] }));
    const rows = service.suggestImportRows([
      { datum: '01.11.2026', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete' },
      { datum: '02.11.2026', betrag: 123.45, name: 'Unbekannt', verwendungszweck: 'Ohne Vertrag' }
    ]);
    expect(rows[0].vertrag_id).toBe('V1');
    expect(rows[0].matchReason).toContain('Donald Duck');
    expect(rows[1].vertrag_id).toBe('');
    expect(rows[1].matchReason).toContain('Keine eindeutige Zuordnung');
  });

  it('bewertet einen CSV-Betrag mit dem Soll des erkannten historischen Mietmonats', () => {
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 860 }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 800 }),
        nachher_json: JSON.stringify({ soll_gesamt: 860 })
      }]
    }));
    const rows = service.suggestImportRows([
      { datum: '05.08.2026', betrag: 800, name: 'Donald Duck', verwendungszweck: 'Miete' }
    ], undefined, new Date(2026, 10, 15));
    expect(rows[0].mietmonat).toBe('2026-08');
    expect(rows[0].vertrag_id).toBe('V1');
    expect(rows[0].matchReason).toContain('Name und Betrag passen');
  });

  // Aufbau wie der Sparkassen-Export „CSV-CAMT V2“ (Windows-1252, zweistelliges Jahr), synthetische Werte.
  const SPARKASSE_HEADER = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Glaeubiger ID";"Mandatsreferenz";"Kundenreferenz (End-to-End)";"Sammlerreferenz";"Lastschrift Ursprungsbetrag";"Auslagenersatz Ruecklastschrift";"Beguenstigter/Zahlungspflichtiger";"Kontonummer/IBAN";"BIC (SWIFT-Code)";"Betrag";"Waehrung";"Info"';
  const sparkasseLine = (day, text, purpose, name, amount, info = 'Umsatz gebucht') =>
    `"DE00000000000000000000";"${day}";"${day}";"${text}";"${purpose}";"";"";"";"";"";"";"${name}";"DE11111111111111111111";"XXXXDEXXXXX";"${amount}";"EUR";"${info}"`;

  it('liest einen Sparkassen-Export (CSV-CAMT V2) mit den richtigen Spalten', () => {
    const service = loadPaymentService(baseState());
    const csv = [SPARKASSE_HEADER,
      sparkasseLine('03.12.26', 'GUTSCHR. UEBERWEISUNG', 'Miete Dezember 2026 Wohnung 1', 'Donald Duck', '650,00'),
      sparkasseLine('02.12.26', 'GUTSCHR. UEBERWEISUNG', 'Miete 12/2026', 'Dagobert Duck', '1.450,00'),
      sparkasseLine('01.12.26', 'FOLGELASTSCHRIFT', 'Abschlag Strom', 'Stadtwerke', '-80,00'),
      sparkasseLine('05.12.26', 'GUTSCHR. UEBERWEISUNG', 'Miete', 'Daisy Duck', '750,00', 'Umsatz vorgemerkt')
    ].join('\r\n');
    const result = service.parseCsvDetailed(csv);
    expect(result.bank).toBe('Sparkasse');
    expect(result.outgoing).toBe(1);
    expect(result.rows.map(row => [row.datum, row.betrag, row.name, row.verwendungszweck, row.buchungstext, row.vorgemerkt])).toEqual([
      ['2026-12-03', 650, 'Donald Duck', 'Miete Dezember 2026 Wohnung 1', 'GUTSCHR. UEBERWEISUNG', false],
      ['2026-12-02', 1450, 'Dagobert Duck', 'Miete 12/2026', 'GUTSCHR. UEBERWEISUNG', false],
      ['2026-12-05', 750, 'Daisy Duck', 'Miete', 'GUTSCHR. UEBERWEISUNG', true]
    ]);
  });

  it('liest auch den älteren Sparkassen-Export (CSV-MT940)', () => {
    const service = loadPaymentService(baseState());
    const csv = '"Auftragskonto";"Buchungstag";"Valutadatum";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Kontonummer";"BLZ";"Betrag";"Waehrung";"Info"\n'
      + '"1234567";"30.11.26";"30.11.26";"GUTSCHRIFT";"Miete Dez.";"DUCK, DONALD";"7654321";"10000000";"650,00";"EUR";"Umsatz gebucht"';
    const rows = service.parseCsvDetailed(csv).rows;
    expect(rows).toEqual([expect.objectContaining({ datum: '2026-11-30', betrag: 650, name: 'DUCK, DONALD', verwendungszweck: 'Miete Dez.' })]);
  });

  it('erkennt Windows-1252 (ANSI) und UTF-8 und behält Umlaute', () => {
    const service = loadPaymentService(baseState());
    const ansi = Uint8Array.from([0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72]); // „Müller“ in Windows-1252
    const utf8 = new TextEncoder().encode('Müller');
    expect(service.decodeCsvBytes(ansi)).toBe('Müller');
    expect(service.decodeCsvBytes(utf8.buffer)).toBe('Müller');
  });

  it('überspringt einen Vorspann vor der Kopfzeile und meldet fehlende Spalten', () => {
    const service = loadPaymentService(baseState());
    const csv = 'Umsatzanzeige;Datei erstellt am: 05.12.2026\n\nIBAN;DE00 0000\nZeitraum;01.12.2026 - 05.12.2026\n\n'
      + 'Buchung;Valuta;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n'
      + '03.12.2026;03.12.2026;Donald Duck;Gutschrift;Miete Dezember 2026;10.000,00;EUR;650,00;EUR';
    expect(service.parseCsvDetailed(csv).rows).toEqual([expect.objectContaining({ datum: '2026-12-03', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete Dezember 2026' })]);
    expect(service.parseCsvDetailed('Spalte A;Spalte B\nx;y').found).toBe(false);
  });

  it('erkennt den Mietmonat in üblichen Schreibweisen, aber nicht in einem vollständigen Datum', () => {
    const service = loadPaymentService(baseState());
    const month = (text, booking = '2026-12-03') => service.detectPaymentMonth(text, booking).month;
    expect(month('Miete 2026-02')).toBe('2026-02');
    expect(month('Miete 02/2026')).toBe('2026-02');
    expect(month('Miete 2.2026')).toBe('2026-02');
    expect(month('Miete Februar 2026')).toBe('2026-02');
    expect(month('MIETE FEB. 26')).toBe('2026-02');
    expect(month('Miete März')).toBe('2027-03');
    expect(month('Miete Dezember')).toBe('2026-12');
    expect(month('Miete Januar', '2026-12-28')).toBe('2027-01');
    expect(month('Miete Nov', '2026-12-02')).toBe('2026-11');
    expect(month('Ueberweisung vom 03.12.2026')).toBe('');
    expect(month('Zahlung 2026-12-03')).toBe('');
    expect(month('Rechnung 4711')).toBe('');
    expect(service.detectPaymentMonth('Miete Dezember 2026 Wohnung 1').text).toBe('Dezember 2026');
  });

  it('zeigt, woher Mietmonat und Vorschlag kommen, und lässt Gleichstand offen', () => {
    const service = loadPaymentService(baseState({ vertraege: [
      { vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650 },
      { vertrag_id: 'V2', einheit_id: 'O1_WE_01', hauptperson_id: 'P2', aktiv: true, soll_gesamt: 650 }
    ], personen: [
      { person_id: 'P1', vorname: 'Donald', name: 'Duck' },
      { person_id: 'P2', vorname: 'Mickey', name: 'Mouse' }
    ] }));
    const rows = service.suggestImportRows([
      { datum: '2026-12-03', betrag: 650, name: 'DUCK, DONALD', verwendungszweck: 'Miete Dezember 2026' },
      { datum: '2026-12-04', betrag: 650, name: 'Unbekannt', verwendungszweck: 'Miete' }
    ]);
    expect(rows[0]).toMatchObject({ vertrag_id: 'V1', mietmonat: '2026-12', monthSource: 'erkannt aus „Dezember 2026“' });
    expect(rows[0].matchReason).toContain('Name und Betrag passen');
    expect(rows[1]).toMatchObject({ vertrag_id: '', mietmonat: '2026-12', monthSource: 'aus dem Buchungsdatum' });
    expect(rows[1].matchReason).toContain('Mehrere Verträge passen gleich gut');
  });

  it('übernimmt den fachlichen Mietmonat aus Verwendungszweck oder Eingangsdatum', () => {
    const service = loadPaymentService(baseState());
    const rows = service.suggestImportRows([
      { datum: '30.01.2026', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete 2026-02' },
      { datum: '05.03.2026', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete' }
    ]);
    expect(rows.map(row => row.mietmonat)).toEqual(['2026-02', '2026-03']);
  });

  it('sendet beim CSV-Import den geprüften fachlichen Mietmonat', async () => {
    let request;
    const service = loadPaymentService(baseState(), { getElementById: () => null }, {
      saveTransaction: async transaction => { request = transaction; return { status: 'success', angelegt: 1 }; }
    });
    service.renderImportRows = () => {};
    service.importRows = [{ datum: '30.01.2026', mietmonat: '2026-02', betrag: 650, vertrag_id: 'V1', name: 'Donald Duck' }];
    await service.importPayment(0);
    expect(request.data[0]).toMatchObject({ mietmonat: '2026-02', vertrag_id: 'V1', betrag: 650 });
    expect(service.importNotice).toBe('Gespeichert: 30.01.2026 · 650,00 EUR von Donald Duck für Februar 2026.');
  });

  // Tab-getrennter Export einer Finanz-App (Kopfzeile wie vom Product Owner geliefert), synthetische Werte.
  it('liest einen tab-getrennten Export mit Empfaenger-Spalte und lässt Umbuchungen aus', () => {
    const service = loadPaymentService(baseState());
    const header = 'Buchungsdatum\tWertstellungsdatum\tEmpfaenger\tVerwendungszweck\tBuchungstext\tBetrag\tIBAN\tBIC\tKategorie\tKonto\tUmbuchung\tNotiz\tSchlagworte\tSteuerKategorie\tParentKategorie\tAbweichenderEmpfaenger\tSplitbuchung\tAuswertungsdatum';
    const line = (date, name, purpose, amount, transfer = 'false') =>
      [date, date, name, purpose, 'Gutschrift', amount, 'DE11111111111111111111', 'XXXXDEXXXXX', 'Mieteinnahmen', 'Girokonto', transfer, '', '', '', '', '', 'false', date].join('\t');
    const csv = [header,
      line('03.12.2026', 'Donald Duck', 'Miete Dezember', '650,00'),
      line('02.12.2026', 'Eigenes Konto', 'Übertrag', '500,00', 'true'),
      line('01.12.2026', 'Stadtwerke', 'Abschlag', '-80,00 €')
    ].join('\n');
    const result = service.parseCsvDetailed(csv);
    expect(result).toMatchObject({ found: true, outgoing: 1, transfers: 1 });
    expect(result.rows).toEqual([expect.objectContaining({ datum: '2026-12-03', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete Dezember', buchungstext: 'Gutschrift' })]);
    expect(service.importSummaryText(result, service.suggestImportRows(result.rows))).toBe('1 Eingang · 1 davon mit Vorschlag · 1 Abbuchung ausgelassen · 1 Umbuchung ausgelassen');
  });

  it('blendet Buchungen als nicht relevant aus, merkt sie sich und kann sie zurückholen', async () => {
    const store = {};
    vi.stubGlobal('localStorage', { getItem: key => store[key] ?? null, setItem: (key, value) => { store[key] = String(value); } });
    try {
      const output = { innerHTML: '' };
      const document = { getElementById: id => (id === 'payment-import-output' ? output : null) };
      const service = loadPaymentService(baseState(), document);
      service.showMessage = () => {};
      service.clearMessage = () => {};
      const csv = 'Buchungsdatum;Empfaenger;Verwendungszweck;Betrag\n03.12.2026;Donald Duck;Miete;650,00\n04.12.2026;Finanzamt;Erstattung Steuer;120,00';
      const file = { name: 'umsatz.csv', text: async () => csv };
      await service.handleImportFile(file);
      expect(service.importRows).toHaveLength(2);
      service.ignoreImportRow(1);
      expect(service.importRows.map(row => row.name)).toEqual(['Donald Duck']);
      expect(service.importNotice).toContain('Als nicht relevant ausgeblendet: 04.12.2026 · 120,00 EUR von Finanzamt');
      expect(output.innerHTML).toContain('Rückgängig');
      expect(output.innerHTML).toContain('1 als nicht relevant ausgeblendet');

      // Beim nächsten Einlesen derselben Datei bleibt die Buchung ausgeblendet.
      await service.handleImportFile(file);
      expect(service.importRows.map(row => row.name)).toEqual(['Donald Duck']);
      expect(service.importSummary).toContain('1 als nicht relevant ausgeblendet');

      service.restoreIgnoredImportRows();
      expect(service.importRows.map(row => row.name)).toEqual(['Donald Duck', 'Finanzamt']);
      await service.handleImportFile(file);
      expect(service.importRows).toHaveLength(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('lässt je Buchung die Zahlungsart wählen und speichert Kaution ohne Mietmonat', async () => {
    const requests = [];
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState(), { getElementById: id => (id === 'payment-import-output' ? output : null) }, {
      saveTransaction: async transaction => { requests.push(transaction); return { status: 'success', angelegt: 1 }; }
    });
    const rows = service.suggestImportRows([
      { datum: '2026-12-01', betrag: 1950, name: 'Donald Duck', verwendungszweck: 'Kaution Wohnung 1' },
      { datum: '2026-12-03', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete' }
    ]);
    expect(rows.map(row => row.art)).toEqual(['Kaution', 'Miete']);
    service.importRows = rows;
    service.importRows[0].vertrag_id = 'V1';
    service.renderImportRows();
    expect(output.innerHTML).toContain('Kaution ohne Mietmonat');
    expect(output.innerHTML).toContain('<option value="Nachzahlung" >Nachzahlung</option>');
    await service.importPayment(0);
    expect(requests[0].data[0]).toMatchObject({ art: 'Kaution', mietmonat: '', betrag: 1950 });
    expect(service.importNotice).toBe('Gespeichert: 01.12.2026 · 1.950,00 EUR von Donald Duck als Kaution.');

    service.setImportArt(0, 'Nachzahlung');
    service.setImportArt(0, 'Nebenkosten');
    expect(service.importRows[0].art).toBe('Nachzahlung');
    await service.importPayment(0);
    expect(requests[1].data[0]).toMatchObject({ art: 'Nachzahlung', mietmonat: '2026-12', betrag: 650 });
  });

  it('erfasst separat vereinbarte Stromkosten, ohne dass sie die Miete decken', async () => {
    const requests = [];
    const output = { innerHTML: '' };
    const state = baseState({ zahlungen: [
      { zahlung_id: 'S1', vertrag_id: 'V1', datum: '2026-11-03', mietmonat: '2026-11', betrag: 45, art: 'Strom' },
      { zahlung_id: 'S2', vertrag_id: 'V1', datum: '2026-10-03', mietmonat: '2026-10', betrag: 45, art: 'Strom' },
      { zahlung_id: 'Storno_S2', vertrag_id: 'V1', datum: '2026-10-05', mietmonat: '2026-10', betrag: -45, art: 'Storno', storno_von: 'S2', gegen_art: 'Strom' }
    ] });
    const service = loadPaymentService(state, { getElementById: id => (id === 'payment-import-output' ? output : null) }, {
      saveTransaction: async transaction => { requests.push(transaction); return { status: 'success', angelegt: 1 }; }
    });
    const contract = state.vertraege[0];
    // Strom deckt die Miete nicht, auch ein Storno gegen Strom öffnet keinen Rückstand.
    expect(service.summarizeMonth(contract, '2026-11', new Date(2026, 11, 6)).paid).toBe(0);
    expect(service.summarizeMonth(contract, '2026-10', new Date(2026, 11, 6)).paid).toBe(0);
    expect(service.electricityYearTotal('V1', '2026')).toBe(45);
    expect(service.getElectricityPayments('V1', '2026-11').map(row => row.zahlung_id)).toEqual(['S1']);

    const rows = service.suggestImportRows([{ datum: '2026-12-03', betrag: 45, name: 'Donald Duck', verwendungszweck: 'Strom Dezember' }]);
    expect(rows[0]).toMatchObject({ art: 'Strom', mietmonat: '2026-12', vertrag_id: 'V1' });
    service.importRows = rows;
    service.renderImportRows();
    expect(output.innerHTML).toContain('Für Monat');
    await service.importPayment(0);
    expect(requests[0].data[0]).toMatchObject({ art: 'Strom', mietmonat: '2026-12', betrag: 45 });
    expect(service.importNotice).toBe('Gespeichert: 03.12.2026 · 45,00 EUR von Donald Duck als Strom für Dezember 2026.');
  });

  it('vergibt Importzeilen individuelle IDs und behält sie bei Wiederholung', () => {
    const service = loadPaymentService(baseState());
    service.importRows = [{ datum: '01.11.2026', betrag: 650, name: 'Donald Duck', verwendungszweck: 'Miete', vertrag_id: 'V1' }];
    const first = service.importRows[0].zahlung_id || (service.importRows[0].zahlung_id = service.makeActionId('Import'));
    const second = service.importRows[0].zahlung_id || (service.importRows[0].zahlung_id = service.makeActionId('Import'));
    expect(first).toBe(second);
    expect(first).toMatch(/^Import_/);
    expect(service.makePaymentId('V1', '2026-11', 'voll')).toMatch(/^Miete_V1_2026-11_voll$/);
  });

  it('rendert die Monatsmatrix mit Status, Sollbetrag und Importbereich', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState(), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();
    expect(output.innerHTML).toContain('Mieteingänge');
    expect(output.innerHTML).toContain('Wohnung 1');
    expect(output.innerHTML).toContain('Überfällig');
    expect(output.innerHTML).toContain('Guthaben / Überzahlungen');
    expect(output.innerHTML).toContain('Kontoauszug als CSV');
    expect((output.innerHTML.match(/payment-unit-group/g) || []).length).toBe(0);
  });

  it('zeigt historische Verträge und verlinkt den Vorgängermonat zur Erfassung', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      objekte: [{ objekt_id: 'TEST', bezeichnung: 'TEST · Entenhausen' }],
      einheiten: tenantChangeFixture.einheiten,
      personen: tenantChangeFixture.personen,
      vertraege: tenantChangeFixture.vertraege,
      vertragsparteien: tenantChangeFixture.vertragsparteien,
      zahlungen: tenantChangeFixture.zahlungen
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'TEST';
    service.selectedYear = '2026';
    service.render();

    expect(output.innerHTML).toContain('Pluto');
    expect(output.innerHTML).toContain('Goofy');
    expect(output.innerHTML).toContain('Vor Mietbeginn');
    expect(output.innerHTML).not.toContain('openHistoricalMonth');
    expect(output.innerHTML).toContain('Offene Posten ehemaliger Verträge fließen bereits in die Übersicht ein.');
    expect((output.innerHTML.match(/payment-row-historical/g) || []).length).toBe(1);
    expect((output.innerHTML.match(/payment-unit-group/g) || []).length).toBe(0);
    expect(output.innerHTML).toContain('<th scope="col" class="payment-unit-header">Einheit</th><th scope="col" class="payment-tenant-header">Mieter / Vertrag</th>');
    expect(output.innerHTML).toContain('<th scope="rowgroup" rowspan="2" class="payment-unit-cell payment-unit-cell-grouped payment-unit-cell-grouped-first">Wohnung 8</th>');
    expect(output.innerHTML).toContain('<span class="payment-change-marker">Mieterwechsel · 01.06.2026</span>');
    expect((output.innerHTML.match(/>Wohnung 8</g) || []).length).toBe(1);
  });

  it('gruppiert Verträge ohne Einheit nicht als Mieterwechsel', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      vertraege: [
        { vertrag_id: 'MISSING_A', objekt_id: 'O1', einheit_id: '', start_datum: '2026-01-01', end_datum: '', aktiv: true, soll_gesamt: 500 },
        { vertrag_id: 'MISSING_B', objekt_id: 'O1', einheit_id: '', start_datum: '2026-06-01', end_datum: '', aktiv: true, soll_gesamt: 600 }
      ]
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();

    expect((output.innerHTML.match(/payment-change-marker/g) || []).length).toBe(0);
    expect((output.innerHTML.match(/payment-data-warning-badge/g) || []).length).toBe(2);
    expect((output.innerHTML.match(/rowspan=/g) || []).length).toBe(0);
  });

  it('markiert überlappende Vertragsperioden nicht als Mieterwechsel', () => {
    const output = { innerHTML: '' };
    const unit = { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1', typ: 'Wohnung' };
    const service = loadPaymentService(baseState({
      einheiten: [unit],
      vertraege: [
        { vertrag_id: 'OVERLAP_A', objekt_id: 'O1', einheit_id: unit.einheit_id, start_datum: '2026-01-01', end_datum: '2026-06-30', aktiv: false, soll_gesamt: 500 },
        { vertrag_id: 'OVERLAP_B', objekt_id: 'O1', einheit_id: unit.einheit_id, start_datum: '2026-06-01', end_datum: '', aktiv: true, soll_gesamt: 600 }
      ]
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();

    expect((output.innerHTML.match(/payment-change-marker/g) || []).length).toBe(0);
    expect(output.innerHTML).toContain('rowspan="2"');
    expect(output.innerHTML).toContain('PERIOD_OVERLAP');
  });

  it('zeigt Datenwarnungen mit Einheit und Vertragskontext', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      vertraege: [
        { vertrag_id: 'UNKNOWN', objekt_id: 'O1', einheit_id: 'O1_WE_99', start_datum: '2026-01-01', end_datum: '', aktiv: true, soll_gesamt: 500 }
      ]
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();

    expect(output.innerHTML).toContain('Einheit unbekannt (O1_WE_99) · Vertrag UNKNOWN:');
  });

  it('zeigt im Vorjahr Pluto und nicht den erst später eingezogenen Goofy', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      objekte: [{ objekt_id: 'TEST', bezeichnung: 'TEST · Entenhausen' }],
      einheiten: tenantChangeFixture.einheiten,
      personen: tenantChangeFixture.personen,
      vertraege: tenantChangeFixture.vertraege,
      vertragsparteien: tenantChangeFixture.vertragsparteien,
      zahlungen: tenantChangeFixture.zahlungen
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'TEST';
    service.selectedYear = '2025';
    service.render();

    expect(output.innerHTML).toContain('Pluto');
    expect(output.innerHTML).not.toContain('Goofy');
    expect(output.innerHTML).toContain('für 2025');
    expect(output.innerHTML).toContain('700,00 EUR / Monat · historisch');
  });

  it('kennzeichnet historische Sollbeträge in Matrix und Zahlungshinweis', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], soll_gesamt: 860 }],
      mietanpassungen: [{
        vertrag_id: 'V1', wirksam_ab: '2026-09-01', erfasst_am: '2026-07-15',
        vorher_json: JSON.stringify({ soll_gesamt: 800 }),
        nachher_json: JSON.stringify({ soll_gesamt: 860 })
      }]
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();

    expect(output.innerHTML).toContain('historisches Soll');
    expect(output.innerHTML).toContain('Historischer Sollbetrag aus dem dokumentierten Änderungsverlauf');
  });

  it('stellt eine offene CSV-Importliste nach einem Hintergrund-Refresh wieder her', () => {
    const output = { innerHTML: '' };
    const importOutput = { innerHTML: '' };
    const service = loadPaymentService(baseState(), {
      getElementById(id) {
        if (id === 'payments-output') return output;
        if (id === 'payment-import-output') return importOutput;
        return null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.importRows = [{ datum: '11.11.2026', betrag: 650, name: 'Donald Duck', vertrag_id: 'V1', mietmonat: '2026-11', matchReason: 'Manuell zugeordnet' }];

    service.render();

    expect(output.innerHTML).toContain('payment-import-output');
    expect(importOutput.innerHTML).toContain('1 Eingang zum Prüfen');
    expect(importOutput.innerHTML).toContain('Donald Duck');
  });

  it('sperrt die Zahlungserfassung bis zum vollständigen Hintergrundladen', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({ fullDataLoaded: false }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });

    service.render();

    expect(output.innerHTML).toContain('Zahlungsdaten werden noch vollständig geladen');
  });

  it('zeigt nach einem fehlgeschlagenen Hintergrundladen einen Retry-Hinweis', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({ fullDataLoaded: false, fullDataError: true }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });

    service.render();

    expect(output.innerHTML).toContain('Zahlungsdaten konnten nicht vollständig geladen werden');
    expect(output.innerHTML).toContain('Zahlungserfassung ist deshalb gesperrt');
    expect(output.innerHTML).toContain('Erneut laden');
    expect(output.innerHTML).not.toContain('gleich freigeschaltet');
  });

  it('weist bei abgelehntem Schlüssel auf die Zugangsdaten hin', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({ fullDataLoaded: false, fullDataError: true, fullDataErrorCode: 'UNAUTHORIZED' }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });

    service.render();

    expect(output.innerHTML).toContain('Zugangsschlüssel prüfen');
    expect(output.innerHTML).toContain('retryFullDataLoad');
  });

  it('übernimmt beim Öffnen den zuvor gewählten Objektkontext', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      objekte: [
        { objekt_id: 'O1', bezeichnung: 'Hauptstraße 29' },
        { objekt_id: 'O2', bezeichnung: 'TEST · Entenhausen' }
      ],
      einheiten: [
        { einheit_id: 'O1_WE_01', objekt_id: 'O1', nummer: 'Wohnung 1' },
        { einheit_id: 'O2_WE_01', objekt_id: 'O2', nummer: 'Wohnung 2' }
      ],
      vertraege: [
        { vertrag_id: 'V1', einheit_id: 'O1_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 650 },
        { vertrag_id: 'V2', einheit_id: 'O2_WE_01', hauptperson_id: 'P1', aktiv: true, soll_gesamt: 800 }
      ],
      zahlungen: [{ zahlung_id: 'P2', vertrag_id: 'V2', datum: '2026-11-11', mietmonat: '2026-11', betrag: 800, art: 'Miete' }]
    }), {
      getElementById(id) {
        if (id === 'payments-output') return output;
        return { style: {} };
      }
    }, {}, { currentSelection: 'O2' });

    service.selectedObject = 'O1';
    service.show();

    expect(service.selectedObject).toBe('O2');
    expect(output.innerHTML).toContain('Wohnung 2');
    expect(output.innerHTML).toContain('800,00 EUR / Monat');
    expect(output.innerHTML).not.toContain('Wohnung 1');
  });

  it('zeigt den Kautionsstatus prominent in der Vertragsübersicht', () => {
    const output = { innerHTML: '' };
    const service = loadPaymentService(baseState({
      vertraege: [{ ...baseState().vertraege[0], kaution_soll: 2000 }],
      zahlungen: [{ zahlung_id: 'K1', vertrag_id: 'V1', art: 'Kaution', datum: '2026-01-02', betrag: 1200 }]
    }), {
      getElementById(id) {
        return id === 'payments-output' ? output : null;
      }
    });
    service.selectedObject = 'O1';
    service.selectedYear = '2026';
    service.render();
    expect(output.innerHTML).toContain('Vertragsstatus');
    expect(output.innerHTML).toContain('payment-contract-summary-overall');
    expect(output.innerHTML).toContain('onclick="paymentUiService.toggleLegend(this)"');
    expect(output.innerHTML).toContain('Kaution: 1.200,00 / 2.000,00 EUR');
    expect(output.innerHTML).toContain('800,00 EUR offen');
  });

  it('zeigt eine vorgemerkte Offline-Zahlung nicht vorzeitig als gespeichert an', async () => {
    const messages = [];
    const state = baseState();
    const service = loadPaymentService(
      state,
      { getElementById: () => null },
      { saveTransaction: async () => ({ status: 'success', queued: true }) }
    );
    service.render = () => {};
    service.showMessage = message => messages.push(message);

    const result = await service.persistPayment({
      zahlung_id: 'Miete_V1_2026-11_voll',
      vertrag_id: 'V1',
      datum: '2026-11-11',
      betrag: 650,
      art: 'Miete'
    });

    expect(result.queued).toBe(true);
    expect(state.zahlungen).toHaveLength(0);
    expect(messages.at(-1)).toContain('vorgemerkt');
  });

  it('schreibt keine Zahlung, wenn das Backend das Zahlungsschema nicht freigibt', async () => {
    const messages = [];
    let wrote = false;
    const service = loadPaymentService(
      baseState(),
      { getElementById: () => null },
      {
        loadPaymentCapabilities: async () => { throw new Error('Der Zahlungsbereich ist im Backend noch nicht freigegeben.'); },
        saveTransaction: async () => { wrote = true; return { status: 'success' }; }
      }
    );
    service.showMessage = message => messages.push(message);

    await service.persistPayment({ zahlung_id: 'PAYMENT_1', vertrag_id: 'V1', datum: '2026-11-12', mietmonat: '2026-11', betrag: 650, art: 'Miete' });

    expect(wrote).toBe(false);
    expect(messages.at(-1)).toContain('Zahlungsbereich');
  });

  it('lässt einen vorübergehenden Capability-Netzfehler in den Queue-fähigen Schreibweg durch', async () => {
    let wrote = false;
    const service = loadPaymentService(
      baseState(),
      { getElementById: () => null },
      {
        loadPaymentCapabilities: async () => { const error = new TypeError('Netzwerk getrennt'); throw error; },
        isTransient: error => error instanceof TypeError,
        saveTransaction: async () => { wrote = true; return { status: 'success', queued: true }; }
      }
    );
    service.render = () => {};
    service.showMessage = () => {};

    const result = await service.persistPayment({ zahlung_id: 'QUEUE_AFTER_PREFLIGHT', vertrag_id: 'V1', datum: '2026-11-12', mietmonat: '2026-11', betrag: 650, art: 'Miete' });

    expect(wrote).toBe(true);
    expect(result).toMatchObject({ status: 'success', queued: true });
  });

  it('sendet eine aufgeteilte Zahlung als mehrere Zeilen an den Schreibweg', async () => {
    let request;
    const state = baseState();
    const service = loadPaymentService(state, { getElementById: () => null }, {
      saveTransaction: async transaction => { request = transaction; return { status: 'success', angelegt: 2 }; }
    });
    service.render = () => {};
    await service.persistPayment([
      { zahlung_id: 'SPLIT_1', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, art: 'Miete', zahlungsgruppe_id: 'ZG_1' },
      { zahlung_id: 'SPLIT_2', vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-01', betrag: 250, art: 'Miete', zahlungsgruppe_id: 'ZG_1' }
    ]);
    expect(request.data).toHaveLength(2);
    expect(new Set(request.data.map(row => row.zahlungsgruppe_id))).toEqual(new Set(['ZG_1']));
    expect(state.zahlungen.map(row => row.zahlung_id)).toEqual(['SPLIT_1', 'SPLIT_2']);
  });
});

describe('paymentUiService Sperre während des Speicherns', () => {
  function withIndicator(run) {
    const calls = [];
    globalThis.busyIndicator = {
      hold: vi.fn(text => { calls.push(['hold', text]); return 41; }),
      end: vi.fn((id, options) => { calls.push(['end', id, options]); })
    };
    return Promise.resolve(run(calls)).finally(() => { delete globalThis.busyIndicator; });
  }
  const payment = { zahlung_id: 'Z1', vertrag_id: 'V1', datum: '2026-11-25', mietmonat: '2026-11', betrag: 10, art: 'Miete' };

  it('sperrt schon vor der Rechteprüfung und stempelt erst nach bestätigtem Speichern', () => withIndicator(async calls => {
    const service = loadPaymentService(baseState(), {}, {
      loadPaymentCapabilities: async () => { calls.push(['capabilities']); },
      saveTransaction: async () => { calls.push(['save']); return { status: 'success', angelegt: 1 }; }
    });
    service.render = () => {};
    service.showMessage = () => {};
    await service.persistPayment(payment);
    expect(calls).toEqual([
      ['hold', 'Zahlung wird gespeichert …'], ['capabilities'], ['save'], ['end', 41, { ok: true }]
    ]);
  }));

  it('zeigt bei Fehler oder nur vorgemerkter Zahlung keinen Erfolgsstempel', () => withIndicator(async calls => {
    const failing = loadPaymentService(baseState(), {}, { saveTransaction: async () => ({ status: 'error', message: 'nein' }) });
    failing.showMessage = () => {};
    await failing.persistPayment(payment);
    const queued = loadPaymentService(baseState(), {}, { saveTransaction: async () => ({ status: 'success', queued: true }) });
    queued.render = () => {};
    queued.showMessage = () => {};
    await queued.persistPayment(payment);
    expect(calls.filter(call => call[0] === 'end')).toEqual([['end', 41, { ok: false }], ['end', 41, { ok: false }]]);
  }));

  it('löscht eine alte Fehlermeldung, bevor erneut gespeichert wird', async () => {
    const message = { textContent: 'Bitte einen gültigen Betrag eingeben.', hidden: false };
    const fields = {
      'payment-amount': { value: '10' }, 'payment-date': { value: '2026-11-25' }, 'payment-art': { value: 'Miete' },
      'modal-body': { querySelector: () => message }
    };
    let seenMessage;
    const service = loadPaymentService(baseState(), { getElementById: id => fields[id] || null }, {
      saveTransaction: async () => { seenMessage = message.hidden ? '' : message.textContent; return { status: 'success', angelegt: 1 }; }
    });
    service.render = () => {};
    service.showMessage = () => {};
    await service.savePayment('V1', '2026-11');
    expect(seenMessage).toBe('');
  });
});

describe('paymentUiService Sperre je Einstiegspunkt', () => {
  function setup(calls, { confirmAnswer = true, document = {} } = {}) {
    globalThis.busyIndicator = {
      hold: vi.fn(() => { calls.push('hold'); return 7; }),
      end: vi.fn((id, options) => { calls.push(`end:${options.ok}`); })
    };
    const service = loadPaymentService(baseState(), document, {
      saveTransaction: async () => { calls.push('save'); return { status: 'success', angelegt: 1 }; }
    }, { confirm: () => { calls.push('confirm'); return confirmAnswer; } });
    service.render = () => {};
    service.showMessage = () => {};
    service.renderImportRows = () => {};
    return service;
  }
  afterEach(() => { delete globalThis.busyIndicator; });

  it('Storno: sperrt direkt nach der Rückfrage, bei Abbruch gar nicht', async () => {
    const calls = [];
    await setup(calls).saveStorno('V1', '2026-02', 'Z1', 650, 'Miete', '2026-02');
    expect(calls).toEqual(['confirm', 'hold', 'save', 'end:true']);

    const cancelled = [];
    await setup(cancelled, { confirmAnswer: false }).saveStorno('V1', '2026-02', 'Z1', 650, 'Miete', '2026-02');
    expect(cancelled).toEqual(['confirm']);
  });

  it('Verteilung: keine Sperre beim Öffnen, Sperre erst beim Bestätigen', async () => {
    const calls = [];
    const fields = {
      'payment-amount': { value: '900' }, 'payment-date': { value: '2026-11-11' }, 'payment-art': { value: 'Miete' }
    };
    const inputs = [
      { value: '650', getAttribute: () => '2026-02' },
      { value: '250', getAttribute: () => '2026-01' },
      { value: '0', getAttribute: () => '' }
    ];
    const body = { innerHTML: '', querySelectorAll: () => inputs, querySelector: () => null };
    const service = setup(calls, { document: { getElementById: id => (id === 'modal-body' ? body : fields[id] || null) } });
    let pending;
    service.showAllocationDialog = value => { pending = value; service.pendingAllocation = value; };

    await service.savePayment('V1', '2026-02');
    expect(pending).toBeTruthy();
    expect(calls).toEqual([]);

    await service.confirmPaymentAllocation();
    expect(calls).toEqual(['hold', 'save', 'end:true']);
  });

  it('CSV-Import: sperrt beim Übernehmen einer Zeile', async () => {
    const calls = [];
    const service = setup(calls);
    service.importRows = [{ vertrag_id: 'V1', datum: '2026-11-11', mietmonat: '2026-02', betrag: 650, name: 'Duck' }];
    await service.importPayment(0);
    expect(calls).toEqual(['hold', 'save', 'end:true']);
    expect(service.importRows).toHaveLength(0);
  });
});

describe('paymentUiService Feldmarkierung (UX-2)', () => {
  const feedbackCode = readFileSync(new URL('../form-feedback.js', import.meta.url), 'utf8');
  const element = (id, value) => {
    const el = { id, value, classes: new Set(), attrs: {}, focused: false,
      classList: { add: c => el.classes.add(c), remove: c => el.classes.delete(c) },
      setAttribute: (k, v) => { el.attrs[k] = v; }, removeAttribute: k => { delete el.attrs[k]; },
      addEventListener() {}, insertAdjacentElement() {}, closest: () => null, focus() { el.focused = true; }, scrollIntoView() {} };
    return el;
  };
  const load = (fields, cloudService) => {
    const document = { getElementById: id => fields[id] || null, createElement: () => ({ textContent: '', remove() {} }) };
    const factory = new Function('dataService', 'uiService', 'document', 'cloudService', 'pageDialog', 'contractService',
      `${feedbackCode}; ${paymentRulesCode}; ${paymentCode}; return paymentUiService;`);
    return factory({ state: baseState() }, { escapeHtml: v => String(v ?? ''), setNavigationState() {}, closeModal() {} },
      document, cloudService, { confirm: async () => true }, contractService);
  };

  it('markiert einen Betrag von 0 am Feld und sendet nichts', async () => {
    const fields = { 'payment-amount': element('payment-amount', '0'), 'payment-date': element('payment-date', '2026-11-11'),
      'payment-art': { value: 'Miete' } };
    const saveTransaction = vi.fn();
    const service = load(fields, { saveTransaction });
    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(saveTransaction).not.toHaveBeenCalled();
    expect(fields['payment-amount'].classes.has('field-invalid')).toBe(true);
    expect(fields['payment-amount'].focused).toBe(true);
  });

  it('markiert ein unlesbares Eingangsdatum', async () => {
    const fields = { 'payment-amount': element('payment-amount', '100'), 'payment-date': element('payment-date', '2026-02-30'),
      'payment-art': { value: 'Miete' } };
    const saveTransaction = vi.fn();
    const service = load(fields, { saveTransaction });
    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(saveTransaction).not.toHaveBeenCalled();
    expect(fields['payment-date'].classes.has('field-invalid')).toBe(true);
  });

  it('unlesbarer Betrag (badInput) wird markiert und verständlich gemeldet', async () => {
    const amount = element('payment-amount', '');
    amount.validity = { badInput: true };
    const fields = { 'payment-amount': amount, 'payment-date': element('payment-date', '2026-11-11'), 'payment-art': { value: 'Miete' } };
    const saveTransaction = vi.fn();
    const service = load(fields, { saveTransaction });
    const messages = [];
    service.showMessage = (text, kind) => messages.push([kind, text]);
    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(saveTransaction).not.toHaveBeenCalled();
    expect(amount.classes.has('field-invalid')).toBe(true);
    expect(messages.at(-1)).toEqual(['error', 'Betrag: Bitte eine Zahl eingeben.']);
  });

  it('markiert das Feld aus einer Fehlerantwort des Servers', async () => {
    const fields = { 'payment-amount': element('payment-amount', '100'), 'payment-date': element('payment-date', '2026-11-11'),
      'payment-art': { value: 'Miete' } };
    const saveTransaction = vi.fn(async () => ({ status: 'error', code: 'PAYMENT_AMOUNT_INVALID', field: 'betrag', message: 'Der Betrag darf nicht 0 sein.' }));
    const service = load(fields, { saveTransaction });
    expect(await service.savePayment('V1', '2026-02')).toBeNull();
    expect(saveTransaction).toHaveBeenCalledTimes(1);
    expect(fields['payment-amount'].classes.has('field-invalid')).toBe(true);
  });
});

describe('cloudService.saveTransaction gibt das Feld der Fehlerantwort weiter (UX-2)', () => {
  it('übernimmt field neben code und message', async () => {
    const cloudSource = readFileSync(new URL('../cloud-service.js', import.meta.url), 'utf8');
    const cloud = new Function('CONFIG', 'fetch', 'localStorage', 'navigator', 'dataService', `${cloudSource}; return cloudService;`)(
      {}, () => {}, { getItem: () => null, setItem() {}, removeItem() {} }, { onLine: true }, { state: {} });
    cloud.post = async () => ({ status: 'error', code: 'PAYMENT_MONTH_INVALID', field: 'mietmonat', message: 'Text' });
    cloud.assertFreshData = () => {};
    const result = await cloud.saveTransaction({ typ: 'ZAHLUNG', data: [] });
    expect(result).toMatchObject({ status: 'error', code: 'PAYMENT_MONTH_INVALID', field: 'mietmonat', message: 'Text' });
  });
});

describe('Payments.gs nennt das Feld bei Eingabefehlern (UX-2)', () => {
  it('Betrag, Mietmonat und Art tragen field', () => {
    const source = readFileSync(new URL('../apps-script/Payments.gs', import.meta.url), 'utf8');
    expect(source).toMatch(/PAYMENT_AMOUNT_INVALID'[^;]*\{ field: 'betrag' \}/);
    expect(source).toMatch(/PAYMENT_MONTH_INVALID'[^;]*\{ field: 'mietmonat' \}/);
    expect(source).toMatch(/PAYMENT_ART_INVALID'[^;]*\{ field: 'art' \}/);
  });
});

describe('paymentUiService Leerstand als Hinweis', () => {
  const unit = { einheit_id: 'O1_WE_04', objekt_id: 'O1', nummer: 'WE 04', typ: 'Wohnung' };
  const NOW = new Date('2026-12-02T10:00:00Z');
  const storage = () => {
    const data = {};
    return { getItem: key => (key in data ? data[key] : null), setItem: (key, value) => { data[key] = String(value); }, data };
  };
  const load = (contracts, localStorage) => {
    const factory = new Function('dataService', 'uiService', 'document', 'cloudService', 'pageDialog', 'contractService', 'localStorage',
      `${paymentRulesCode}; ${paymentCode}; return paymentUiService;`);
    const service = factory({ state: baseState({ einheiten: [unit], vertraege: contracts }) }, { escapeHtml: v => String(v ?? '') },
      {}, {}, { confirm: async () => true }, contractService, localStorage);
    service.render = vi.fn();
    return service;
  };

  it('aktueller Leerstand nach einem beendeten Vertrag: Hinweis mit „leer seit“', () => {
    const contracts = [{ vertrag_id: 'A', einheit_id: unit.einheit_id, start_datum: '2020-01-01', end_datum: '2026-09-30', aktiv: false }];
    expect(load(contracts, storage()).buildVacancyNotices([unit], contracts, NOW))
      .toEqual([expect.objectContaining({ unitId: 'O1_WE_04', since: '2026-10-01', key: 'O1_WE_04|2026-10-01' })]);
  });

  it('wieder vermietet (auch mit Beginn in der Zukunft): kein Hinweis', () => {
    const old = { vertrag_id: 'A', einheit_id: unit.einheit_id, start_datum: '2020-01-01', end_datum: '2026-09-30', aktiv: false };
    expect(load([], storage()).buildVacancyNotices([unit], [old, { vertrag_id: 'B', einheit_id: unit.einheit_id, start_datum: '2026-12-01', aktiv: true }], NOW)).toEqual([]);
    expect(load([], storage()).buildVacancyNotices([unit], [old, { vertrag_id: 'C', einheit_id: unit.einheit_id, start_datum: '2027-02-01', aktiv: true }], NOW)).toEqual([]);
  });

  it('nie vermietet: Hinweis ohne Datum', () => {
    expect(load([], storage()).buildVacancyNotices([unit], [], NOW)).toEqual([expect.objectContaining({ since: '', key: 'O1_WE_04|nie' })]);
  });

  it('bewusster Leerstand: ausblenden, nach 12 Monaten wieder sichtbar, neue Leerstandsphase sofort sichtbar', () => {
    const contracts = [{ vertrag_id: 'A', einheit_id: unit.einheit_id, start_datum: '2020-01-01', end_datum: '2026-09-30', aktiv: false }];
    const local = storage();
    const service = load(contracts, local);
    service.dismissVacancy('O1_WE_04|2026-10-01', NOW);
    expect(service.render).toHaveBeenCalled();
    expect(service.buildVacancyNotices([unit], contracts, NOW)).toEqual([]);
    expect(service.buildVacancyNotices([unit], contracts, new Date('2027-12-02T09:59:00Z'))).toEqual([]);
    expect(service.buildVacancyNotices([unit], contracts, new Date('2027-12-02T10:00:00Z'))).toHaveLength(1);
    const later = [...contracts, { vertrag_id: 'B', einheit_id: unit.einheit_id, start_datum: '2026-12-01', end_datum: '2027-03-31', aktiv: false }];
    expect(service.buildVacancyNotices([unit], later, new Date('2027-05-01T10:00:00Z')))
      .toEqual([expect.objectContaining({ since: '2027-04-01' })]);
  });
});
