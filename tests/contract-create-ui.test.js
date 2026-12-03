import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const contractService = new Function(`${read('apps-script/ContractService.js')}; return contractService;`)();
const realContractUi = new Function('contractService', `${read('contract-ui.js')}; return contractUiService;`)(contractService);
const NOW = new Date('2026-11-30T12:00:00Z');

function setup({ vertraege, personen, einheiten } = {}) {
  const state = {
    einheiten: einheiten || [
      { einheit_id: 'TEST_WE_01', objekt_id: 'TEST', nummer: 'Wohnung 1' },
      { einheit_id: 'TEST_WE_07', objekt_id: 'TEST', nummer: 'Wohnung 7' },
      { einheit_id: 'LOK_WE_01', objekt_id: 'LOK', nummer: 'Wohnung 1' },
      { einheit_id: 'TEST_Allgemein', objekt_id: 'TEST', typ: 'Allgemein', nummer: 'Allgemein' }
    ],
    personen: personen || [{ person_id: 'P1', vorname: 'Donald', name: 'Duck' }, { person_id: 'P7', vorname: 'Trick', name: 'Duck' }],
    vertraege: vertraege || [
      { vertrag_id: '37', einheit_id: 'TEST_WE_01', hauptperson_id: 'P1', start_datum: '2025-01-01', end_datum: '', aktiv: true,
        mietmodell: 'Pauschal', erhoehungs_typ: 'Index', soll_kaltmiete: 500, soll_nebenkosten: 150, soll_gesamt: 650,
        kaution_soll: 2000, kaution_ist: 2000, vertragsdokument_url: 'https://drive.google.com/file/d/alt/view',
        index_basis_monat: '2025-01', index_basis_wert: 120, index_reihe: 'VPI Deutschland 2020=100', letzte_anpassung: '2025-06-01' },
      { vertrag_id: '38', einheit_id: 'TEST_WE_07', start_datum: '', aktiv: true, soll_gesamt: 0 } // Leerstands-Platzhalter
    ],
    vertragsparteien: [{ vertrag_id: '37', person_id: 'P1', rolle: 'Hauptmieter', ordnet: 1 }]
  };
  const calls = { saved: [], messages: [], renders: 0 };
  const cloudService = { saveNewContract: vi.fn(async payload => { calls.saved.push(payload); return cloudResult(payload); }) };
  let cloudResult = payload => ({ status: 'success', vertrag_neu: { ...payload.data, aktiv: true }, parteien: payload.parteien.map(p => ({ ...p, vertrag_id: payload.data.vertrag_id })), neue_personen: payload.neue_personen || [] });
  const contractUiService = {
    selectedId: '37',
    message: (text, kind) => calls.messages.push([kind, text]),
    reportInvalid: problems => {
      calls.invalid = problems;
      calls.messages.push(['error', problems[0].message || problems[0].text]);
      return false;
    },
    deadlineLabel: type => realContractUi.deadlineLabel(type),
    applyDeadlineType: (...args) => realContractUi.applyDeadlineType(...args),
    deadlineProblem: (...args) => realContractUi.deadlineProblem(...args),
    render: () => { calls.renders++; },
    // UX-6a/6b: Schlüssel aus der Freischaltung je Gerät; nach dem Speichern zurück zur Vertragsseite.
    writeKey: () => (calls.key === undefined ? 'geheim' : calls.key),
    notUnlockedMessage: () => calls.messages.push(['info', 'Nicht gespeichert: Vertragsänderungen sind auf diesem Gerät nicht freigeschaltet.']),
    finishTask: (text, kind = 'success') => { calls.renders++; calls.messages.push([kind, text]); },
    tenantLabel: contract => `Mieter ${contract.hauptperson_id}`,
    startLabel: contract => String(contract.start_datum).split('-').reverse().join('.')
  };
  const fields = {};
  const document = { getElementById: id => fields[id] || null };
  const dataService = { state, staleWriteBlock: () => '' };
  const uiService = { escapeHtml: value => String(value ?? ''), formatDashboardNumber: value => String(value) };
  // Wie im Browser: formFeedback (form-feedback.js) liegt im selben globalen Scope.
  const formFeedback = new Function('document', `${read('form-feedback.js')}; return formFeedback;`)(document);
  const searchSelect = new Function('document', `${read('search-select.js')}; return searchSelect;`)(document);
  const ui = new Function('dataService', 'contractService', 'cloudService', 'contractUiService', 'uiService', 'document', 'formFeedback', 'searchSelect',
    `${read('contract-create-ui.js')}; return contractCreateUiService;`)(dataService, contractService, cloudService, contractUiService, uiService, document, formFeedback, searchSelect);
  return { ui, state, calls, fields, cloudService, contractUiService, setResult: fn => { cloudResult = fn; } };
}

const baseValues = {
  start_datum: '2026-12-01', end_datum: '', hauptmieter: 'P7', hauptmieter_neu: {}, mitmieter: '', mitmieter_neu: {},
  mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: '700', soll_nebenkosten: '180', kaution_soll: '2100',
  zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '3', vertragsdokument_url: '', vertrag_hinweis: '', index_basis_monat: '', index_basis_wert: ''
};

describe('Vertragsanlage: Modus und IDs', () => {
  it('erkennt Mieterwechsel bei laufendem Vertrag und Neuvermietung bei Leerstand (Platzhalter zählt nicht)', () => {
    const { ui } = setup();
    expect(ui.modeFor('TEST_WE_01', NOW)).toMatchObject({ mode: 'MIETERWECHSEL', predecessor: { vertrag_id: '37' } });
    expect(ui.modeFor('TEST_WE_07', NOW)).toEqual({ mode: 'NEUVERMIETUNG', predecessor: null });
  });

  it('ein beendeter Vertrag macht die Einheit nicht belegt', () => {
    const { ui, state } = setup();
    state.vertraege[0].end_datum = '2026-10-31';
    expect(ui.modeFor('TEST_WE_01', NOW).mode).toBe('NEUVERMIETUNG');
  });

  it('weist auf einen bereits angelegten Folgevertrag hin', () => {
    const { ui, state } = setup();
    state.vertraege.push({ vertrag_id: '40', einheit_id: 'TEST_WE_07', hauptperson_id: 'P7', start_datum: '2099-01-01', end_datum: '' });
    expect(ui.unitOptionLabel(state.einheiten[1])).toBe('Wohnung 7 · leer · Folgevertrag ab 01.01.2099');
    expect(ui.modeText('TEST_WE_07', '')).toMatch(/Neuvermietung.*Achtung: .*Mieter P7 ab 01\.01\.2099/);
    expect(ui.modeText('TEST_WE_01', '2027-01-01')).toMatch(/endet am 31\.12\.2026/);
  });

  it('vergibt Vertrags- und Personen-IDs einmal je Entwurf im vorhandenen Schema', () => {
    const { ui } = setup();
    const ids = ui.ensureDraftIds();
    expect(ids).toEqual({ vertrag_id: '39', person_ids: ['P8', 'P9'] });
    expect(ui.ensureDraftIds()).toBe(ids);
    ui.resetDraft();
    expect(ui.ensureDraftIds()).not.toBe(ids);
  });

  it('zeigt nur Einheiten des gewählten Objekts mit Belegung', () => {
    const { ui } = setup();
    expect(ui.unitsOf('TEST').map(unit => ui.unitOptionLabel(unit))).toEqual(['Wohnung 1 · vermietet an Mieter P1', 'Wohnung 7 · leer']);
  });
});

describe('Vertragsanlage: Anfrage bauen', () => {
  it('Neuvermietung mit bestehender Person', () => {
    const { ui } = setup();
    const { mode, payload, prepared } = ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_07' }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW);
    expect(mode).toBe('NEUVERMIETUNG');
    expect(payload).toMatchObject({ typ: 'NEUVERMIETUNG_ANLEGEN', data: { vertrag_id: '39', einheit_id: 'TEST_WE_07', hauptperson_id: 'P7' },
      parteien: [{ person_id: 'P7', rolle: 'Hauptmieter', ordnet: 1, vollmacht: false }] });
    expect(payload.neue_personen).toBeUndefined();
    expect(payload.vertrag_id).toBeUndefined();
    expect(prepared).toMatchObject({ soll_gesamt: 880, kaution_soll: 2100, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 });
  });

  it('Mieterwechsel mit neuer Hauptperson und neuem Mitmieter; nichts wird vom Vorgänger übernommen', () => {
    const { ui, state } = setup();
    const { mode, payload, prepared } = ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_01',
      hauptmieter: ui.NEW_PERSON, hauptmieter_neu: { vorname: 'Gitta', name: 'Gans' },
      mitmieter: ui.NEW_PERSON, mitmieter_neu: { vorname: 'Franz', name: 'Gans' } }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW);
    expect(mode).toBe('MIETERWECHSEL');
    expect(payload).toMatchObject({ typ: 'MIETERWECHSEL_ANLEGEN', vertrag_id: '37', erwarteter_stand: contractService.snapshot(state.vertraege[0]),
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }, { person_id: 'P9', vorname: 'Franz', name: 'Gans' }],
      parteien: [{ person_id: 'P8', rolle: 'Hauptmieter' }, { person_id: 'P9', rolle: 'Mitmieter', ordnet: 2 }] });
    expect(prepared).toMatchObject({ mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', vertragsdokument_url: '', index_basis_wert: '',
      index_reihe: '', letzte_anpassung: '', kaution_ist: 0, hauptperson_id: 'P8' });
  });

  it('Index-Vertrag übernimmt Indexbasis aus der Maske und die Standardreihe', () => {
    const { ui } = setup();
    const { payload } = ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_07', erhoehungs_typ: 'Index',
      index_basis_monat: '2026-12', index_basis_wert: '125.4' }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW);
    expect(payload.data).toMatchObject({ index_basis_monat: '2026-12', index_basis_wert: '125.4', index_reihe: 'VPI Deutschland 2020=100' });
  });

  it.each([
    [{ einheit_id: '' }, /Einheit wählen/],
    [{ start_datum: '' }, /Mietbeginn fehlt/],
    [{ hauptmieter: '' }, /Bitte einen Hauptmieter auswählen/],
    [{ hauptmieter: '__neu__', hauptmieter_neu: { vorname: 'Gitta', name: '' } }, /Nachname fehlt/],
    [{ mitmieter: 'P7' }, /verschiedene Personen/],
    [{ mietmodell: '' }, /Mietmodell/],
    [{ soll_kaltmiete: '' }, /Nettokaltmiete fehlt/],
    [{ end_datum: '2026-11-01' }, /Mietende liegt vor dem Mietbeginn/],
    [{ vertragsdokument_url: 'http://unsicher.example' }, /HTTPS|https|Link/i]
  ])('weist unvollständige Angaben ab: %o', (override, message) => {
    const { ui } = setup();
    expect(() => ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_07', ...override }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW))
      .toThrow(message);
  });

  it.each([
    [{ einheit_id: '' }, 'einheit_id', 'contract-create-einheit'],
    [{ hauptmieter: '' }, 'hauptmieter', 'contract-create-hauptmieter-search'],
    [{ hauptmieter: '__neu__', hauptmieter_neu: { vorname: 'Gitta', name: '' } }, 'hauptmieter-name', 'contract-create-hauptmieter-name'],
    [{ hauptmieter: '__neu__', hauptmieter_neu: { vorname: '', name: 'Gans' } }, 'hauptmieter-vorname', 'contract-create-hauptmieter-vorname'],
    [{ mitmieter: '__neu__', mitmieter_neu: { vorname: 'Daisy', name: '=SUMME()' } }, 'mitmieter-name', 'contract-create-mitmieter-name'],
    [{ mitmieter: 'P7' }, 'mitmieter', 'contract-create-mitmieter-search'],
    [{ soll_kaltmiete: '' }, 'soll_kaltmiete', 'contract-create-soll_kaltmiete'],
    [{ end_datum: '2026-11-01' }, 'end_datum', 'contract-create-end_datum']
  ])('UX-2: Fehler nennt das Feld der Vertragsanlage: %o', (override, field, elementId) => {
    const { ui, fields } = setup();
    let caught = null;
    try { ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_07', ...override }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW); }
    catch (error) { caught = error; }
    expect(caught && caught.field).toBe(field);
    fields[elementId] = { id: elementId };
    expect(ui.fieldForError(caught.field)).toBe(fields[elementId]);
  });

  it('Mieterwechsel mit Beginn vor dem bisherigen Vertrag wird abgewiesen', () => {
    const { ui } = setup();
    expect(() => ui.buildRequest({ ...baseValues, einheit_id: 'TEST_WE_01', start_datum: '2024-12-01' }, { vertrag_id: '39', person_ids: ['P8', 'P9'] }, NOW))
      .toThrow(/nach dem Beginn des bisherigen Vertrags/);
  });
});

describe('Vertragsanlage: Speichern', () => {
  function fill(fields, values) {
    const map = {
      einheit: values.einheit_id, start_datum: values.start_datum, end_datum: values.end_datum, hauptmieter: values.hauptmieter,
      'hauptmieter-vorname': values.hauptmieter_neu.vorname, 'hauptmieter-name': values.hauptmieter_neu.name,
      mitmieter: values.mitmieter, mietmodell: values.mietmodell, erhoehungs_typ: values.erhoehungs_typ,
      soll_kaltmiete: values.soll_kaltmiete, soll_nebenkosten: values.soll_nebenkosten, kaution_soll: values.kaution_soll,
      zahlungsziel_typ: values.zahlungsziel_typ, zahlungsziel_wert: values.zahlungsziel_wert, token: values.token
    };
    Object.entries(map).forEach(([name, value]) => { fields['contract-create-' + name] = { value: value ?? '' }; });
  }

  it('speichert einen Mieterwechsel, übernimmt das Ergebnis in den Stand und wählt den neuen Vertrag', async () => {
    const { ui, state, calls, fields, setResult, contractUiService } = setup();
    setResult(payload => ({ status: 'success', vertrag_alt: { ...state.vertraege[0], end_datum: '2026-11-30', aktiv: true },
      vertrag_neu: { ...payload.data, aktiv: false }, parteien: [{ vertrag_id: '39', person_id: 'P8', rolle: 'Hauptmieter' }],
      neue_personen: [{ person_id: 'P8', vorname: 'Gitta', name: 'Gans' }] }));
    fill(fields, { ...baseValues, einheit_id: 'TEST_WE_01', hauptmieter: ui.NEW_PERSON, hauptmieter_neu: { vorname: 'Gitta', name: 'Gans' }, token: 'geheim' });
    await ui.save();
    expect(calls.saved[0]).toMatchObject({ typ: 'MIETERWECHSEL_ANLEGEN', token: 'geheim', data: { vertrag_id: '39' } });
    expect(state.vertraege.find(row => row.vertrag_id === '37').end_datum).toBe('2026-11-30');
    expect(state.vertraege.map(row => row.vertrag_id)).toContain('39');
    expect(state.personen.map(row => row.person_id)).toContain('P8');
    expect(state.vertragsparteien).toContainEqual({ vertrag_id: '39', person_id: 'P8', rolle: 'Hauptmieter' });
    expect(contractUiService.selectedId).toBe('39');
    expect(calls.renders).toBe(1);
    expect(calls.messages.at(-1)).toEqual(['success', expect.stringMatching(/Mieterwechsel gespeichert/)]);
    expect(ui.draft).toBeNull();
  });

  it('ohne Freischaltung wird nichts gesendet', async () => {
    const { ui, calls, fields } = setup();
    calls.key = '';
    fill(fields, { ...baseValues, einheit_id: 'TEST_WE_07' });
    await ui.save();
    expect(calls.saved).toHaveLength(0);
    expect(calls.messages.at(-1)).toEqual(['info', expect.stringMatching(/nicht freigeschaltet/)]);
    expect(ui.busy).toBe(false);
  });

  it('hat kein Schlüsselfeld und ist eine eigene Ansicht statt eines aufklappbaren Bereichs (UX-6b)', () => {
    const { ui } = setup();
    const html = ui.renderSection('TEST', 'TEST_WE_07');
    expect(html).not.toMatch(/token|Zugangsschlüssel/i);
    expect(html).not.toContain('<details');
    expect(html).toContain('id="contract-create-form"');
  });

  it('nach einem Netzfehler bleiben die IDs für die Wiederholung gleich; bei ID-Konflikt werden sie neu vergeben', async () => {
    const { ui, calls, fields, setResult } = setup();
    fill(fields, { ...baseValues, einheit_id: 'TEST_WE_07', token: 'geheim' });
    setResult(() => { throw new Error('Netzwerkfehler'); });
    await ui.save();
    const first = ui.draft;
    expect(first).not.toBeNull();
    await ui.save();
    expect(calls.saved.map(payload => payload.data.vertrag_id)).toEqual(['39', '39']);
    setResult(() => { const error = new Error('Die Vertrags-ID 39 ist bereits vergeben. Bitte neu laden.'); error.code = 'NEW_LEASE_ID_CONFLICT'; throw error; });
    await ui.save();
    expect(ui.draft).toBeNull();
    expect(calls.messages.at(-1)).toEqual(['error', expect.stringMatching(/bereits vergeben/)]);
  });

  it('wiederholte Bestätigung („bereits vorhanden“) legt im Stand nichts doppelt an', async () => {
    const { ui, state, fields, setResult, calls } = setup();
    setResult(payload => ({ status: 'success', bereits_vorhanden: true, vertrag_neu: { ...payload.data } }));
    fill(fields, { ...baseValues, einheit_id: 'TEST_WE_07', token: 'geheim' });
    const before = state.vertraege.length;
    await ui.save();
    expect(state.vertraege).toHaveLength(before);
    expect(calls.messages.at(-1)).toEqual(['success', expect.stringMatching(/bereits gespeichert/)]);
  });
});

describe('cloudService.saveNewContract', () => {
  const cloud = () => new Function('CONFIG', 'fetch', 'localStorage', 'navigator', 'dataService', `${read('cloud-service.js')}; return cloudService;`)(
    { API_URL: 'https://example.invalid/exec', ENVIRONMENT: 'test' }, vi.fn(), { getItem: () => null, setItem() {}, removeItem() {} },
    { onLine: true }, { state: {} });

  it('prüft die Capability je Vorgang und nennt die nötige Backend-Version', async () => {
    const service = cloud();
    service.loadCapabilities = async () => ({ tenant_change_writes: true });
    service.post = vi.fn(async () => ({ status: 'success', vertrag_neu: {} }));
    await expect(service.saveNewContract({ typ: 'NEUVERMIETUNG_ANLEGEN' })).rejects.toThrow(/4\.8\.20/);
    await expect(service.saveNewContract({ typ: 'MIETERWECHSEL_ANLEGEN' })).resolves.toMatchObject({ status: 'success' });
    service.loadCapabilities = async () => ({ tenant_change_writes: false, new_lease_writes: false });
    await expect(service.saveNewContract({ typ: 'NEUVERMIETUNG_ANLEGEN' })).rejects.toThrow(/darf keine Verträge/);
    await expect(service.saveNewContract({ typ: 'ZAHLUNG' })).rejects.toThrow(/Unbekannter/);
  });

  it('gibt den Fehlercode des Backends weiter und wird nie in die Queue gelegt', async () => {
    const service = cloud();
    service.loadCapabilities = async () => ({ new_lease_writes: true });
    service.post = vi.fn(async () => ({ status: 'error', code: 'NEW_LEASE_UNIT_OCCUPIED', message: 'Die Einheit hat einen laufenden Vertrag.' }));
    service.saveTransaction = vi.fn();
    await expect(service.saveNewContract({ typ: 'NEUVERMIETUNG_ANLEGEN' })).rejects.toMatchObject({ code: 'NEW_LEASE_UNIT_OCCUPIED' });
    expect(service.saveTransaction).not.toHaveBeenCalled();
  });
});

describe('Vertragsanlage: Zahlungsziel (UX-1, U7)', () => {
  it('zeigt die Werktag-Regel samt Obergrenze an', () => {
    const { ui } = setup();
    const html = ui.renderSection('TEST', 'TEST_WE_07');
    expect(html).toContain('<span id="contract-create-zahlungsziel_wert-label">Werktag (1–23)</span>');
    expect(html).toMatch(/id="contract-create-zahlungsziel_wert" type="number" min="1" max="23"/);
    expect(html).toMatch(/id="contract-create-zahlungsziel_typ" onchange="contractCreateUiService\.updateDynamicParts\(\)"/);
  });

  it('passt Beschriftung und Obergrenze beim Wechsel auf Kalendertag an', () => {
    const { ui, fields } = setup();
    fields['contract-create-zahlungsziel_typ'] = { value: 'KALENDERTAG' };
    fields['contract-create-zahlungsziel_wert-label'] = { textContent: '' };
    fields['contract-create-zahlungsziel_wert'] = { value: '3', max: '23' };
    ui.updateDynamicParts();
    expect(fields['contract-create-zahlungsziel_wert-label'].textContent).toBe('Kalendertag (1–31)');
    expect(fields['contract-create-zahlungsziel_wert'].max).toBe('31');
    fields['contract-create-zahlungsziel_typ'].value = 'WERKTAG';
    ui.updateDynamicParts();
    expect(fields['contract-create-zahlungsziel_wert-label'].textContent).toBe('Werktag (1–23)');
    expect(fields['contract-create-zahlungsziel_wert'].max).toBe('23');
  });

  it('setzt 31 beim Wechsel von Kalendertag auf Werktag auf den Standard 3 zurück', () => {
    const { ui, fields } = setup();
    fields['contract-create-zahlungsziel_typ'] = { value: 'KALENDERTAG' };
    fields['contract-create-zahlungsziel_wert'] = { value: '31', max: '31' };
    ui.updateDynamicParts();
    expect(fields['contract-create-zahlungsziel_wert'].value).toBe('31');
    fields['contract-create-zahlungsziel_typ'].value = 'WERKTAG';
    ui.updateDynamicParts();
    expect(fields['contract-create-zahlungsziel_wert'].value).toBe('3');
  });

  it('ungültiger Werktag wird beim Speichern am Feld markiert, nichts gesendet', async () => {
    const { ui, calls, fields } = setup();
    Object.entries({ ...baseValues, einheit_id: 'TEST_WE_07', zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: '31', token: 'x' })
      .forEach(([name, value]) => { fields['contract-create-' + name] = { value: value ?? '' }; });
    await ui.save();
    expect(calls.saved).toHaveLength(0);
    expect(calls.invalid.map(problem => problem.element)).toEqual([fields['contract-create-zahlungsziel_wert']]);
    expect(calls.invalid[0].text).toBe('Bitte einen Werktag zwischen 1 und 23 eingeben.');
  });
});

describe('Vertragsanlage: unlesbare Zahlen (UX-2)', () => {
  // Wie fill() oben: Formularfelder heißen teils anders als die Datenfelder (einheit, hauptmieter-vorname …).
  const fillFields = (fields, values) => {
    const { einheit_id, hauptmieter_neu = {}, mitmieter_neu = {}, ...rest } = values;
    Object.entries({ ...rest, einheit: einheit_id, 'hauptmieter-vorname': hauptmieter_neu.vorname, 'hauptmieter-name': hauptmieter_neu.name,
      'mitmieter-vorname': mitmieter_neu.vorname, 'mitmieter-name': mitmieter_neu.name })
      .forEach(([name, value]) => { fields['contract-create-' + name] = { value: value ?? '' }; });
  };

  it('unlesbare Nebenkosten werden markiert, nichts gesendet', async () => {
    const { ui, calls, fields } = setup();
    fillFields(fields, { ...baseValues, einheit_id: 'TEST_WE_07', token: 'x' });
    fields['contract-create-soll_nebenkosten'].validity = { badInput: true };
    await ui.save();
    expect(calls.saved).toHaveLength(0);
    expect(calls.invalid.map(problem => problem.element)).toEqual([fields['contract-create-soll_nebenkosten']]);
    expect(calls.invalid[0].text).toBe('Nebenkosten gesamt: Bitte eine Zahl eingeben.');
  });

  it('ausgeblendete Indexbasis blockiert eine Normal-Vermietung nicht', async () => {
    const { ui, calls, fields } = setup();
    fillFields(fields, { ...baseValues, einheit_id: 'TEST_WE_07', erhoehungs_typ: 'Normal', token: 'x' });
    fields['contract-create-index_basis_wert'] = { value: '', validity: { badInput: true } };
    await ui.save();
    expect(calls.saved).toHaveLength(1);
    expect(calls.messages.at(-1)[0]).toBe('success');
  });

  it('bei Index wird die unlesbare Indexbasis markiert', async () => {
    const { ui, calls, fields } = setup();
    fillFields(fields, { ...baseValues, einheit_id: 'TEST_WE_07', erhoehungs_typ: 'Index', token: 'x' });
    fields['contract-create-index_basis_wert'] = { value: '', validity: { badInput: true } };
    await ui.save();
    expect(calls.saved).toHaveLength(0);
    expect(calls.invalid.map(problem => problem.element)).toEqual([fields['contract-create-index_basis_wert']]);
  });
});

describe('Vertragsanlage: Personensuche (UX-3)', () => {
  it('zeigt Suchfelder statt Auswahllisten und „Neue Person anlegen“ als Schaltfläche', () => {
    const { ui } = setup();
    const html = ui.renderSection('TEST', 'TEST_WE_07');
    expect(html).not.toMatch(/<select id="contract-create-(hauptmieter|mitmieter)"/);
    expect(html).toContain('id="contract-create-hauptmieter-search"');
    expect(html).toContain('<input id="contract-create-hauptmieter" type="hidden"');
    expect(html).toContain(`onclick="contractCreateUiService.startNewPerson('hauptmieter')">Neue Person anlegen</button>`);
    expect(html).toContain(`onclick="contractCreateUiService.startNewPerson('mitmieter')">Neue Person anlegen</button>`);
  });

  it('„Neue Person anlegen“ setzt die Auswahl und zeigt die Namensfelder', () => {
    const { ui, fields } = setup();
    ui.renderSection('TEST', 'TEST_WE_07');
    fields['contract-create-hauptmieter'] = { value: 'P7' };
    fields['contract-create-hauptmieter-search'] = { value: 'Donald Duck', placeholder: '' };
    fields['contract-create-hauptmieter-neu'] = { hidden: true };
    const focus = vi.fn();
    fields['contract-create-hauptmieter-vorname'] = { value: '', focus };
    ui.startNewPerson('hauptmieter');
    expect(fields['contract-create-hauptmieter'].value).toBe(ui.NEW_PERSON);
    expect(fields['contract-create-hauptmieter-search'].value).toBe('');
    expect(fields['contract-create-hauptmieter-neu'].hidden).toBe(false);
    expect(focus).toHaveBeenCalled();
  });
});
