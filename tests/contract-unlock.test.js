import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// UX-6a: „Vertragsänderungen freischalten“ einmal je Gerät statt Schlüsselfeld an jedem Vertragsformular.
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const unlockSource = read('contract-unlock.js');
const shared = read('apps-script/ContractService.js');
const contractService = new Function(`${shared}; return contractService;`)();
const contractUiSource = read('form-feedback.js') + ';\n' + read('contract-ui.js');

function fakeStorage(initial = {}) {
  const store = { ...initial };
  return {
    store,
    getItem: key => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value); },
    removeItem: key => { delete store[key]; }
  };
}

function fakeDialog({ askAnswer = 'geheim', confirmAnswer = true } = {}) {
  return {
    notes: [],
    asks: [],
    confirms: [],
    notify(text, options) { this.notes.push({ text, kind: options && options.kind }); },
    async ask(text, options) { this.asks.push({ text, options }); return askAnswer; },
    async confirm(text, options) { this.confirms.push({ text, options }); return confirmAnswer; }
  };
}

function loadUnlock({ environment = 'test', storage = fakeStorage(), dialog = fakeDialog(), elements = {} } = {}) {
  const document = { getElementById: id => elements[id] || null };
  const unlock = new Function('CONFIG', 'localStorage', 'pageDialog', 'document', `${unlockSource}; return contractUnlock;`)(
    { ENVIRONMENT: environment }, storage, dialog, document);
  return { unlock, storage, dialog, elements };
}

const element = () => ({ hidden: false, className: '', textContent: '', attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } });

describe('Freischaltung je Gerät (contract-unlock.js)', () => {
  it('fragt den Schlüssel verdeckt in der Seite ab und speichert ihn je Umgebung', async () => {
    const { unlock, storage, dialog } = loadUnlock();
    expect(unlock.isUnlocked()).toBe(false);
    expect(await unlock.unlock({ reason: 'Zum Speichern bitte einmal freischalten.' })).toBe('geheim');
    expect(storage.store['hv_contract_unlock:test']).toBe('geheim');
    expect(storage.store['hv_contract_unlock:production']).toBeUndefined();
    expect(dialog.asks[0].options).toMatchObject({ title: 'Vertragsänderungen freischalten', secret: true, yes: 'Freischalten' });
    expect(dialog.asks[0].text).toMatch(/^Zum Speichern bitte einmal freischalten\. Gilt nur für Vertragsdaten, Mietänderungen, Mieterwechsel und Neuvermietungen\. Nach einmaligem Freischalten/);
    expect(dialog.notes.at(-1)).toEqual({ text: 'Vertragsänderungen sind auf diesem Gerät freigeschaltet.', kind: 'success' });
    expect(unlock.isUnlocked()).toBe(true);
  });

  it('speichert bei Abbruch nichts und meldet nichts', async () => {
    const { unlock, storage, dialog } = loadUnlock({ dialog: fakeDialog({ askAnswer: null }) });
    expect(await unlock.unlock()).toBe('');
    expect(storage.store).toEqual({});
    expect(dialog.notes).toEqual([]);
  });

  it('sperrt erst nach Rückfrage und meldet es sichtbar', async () => {
    const storage = fakeStorage({ 'hv_contract_unlock:test': 'geheim' });
    const { unlock, dialog } = loadUnlock({ storage });
    expect(await unlock.toggle()).toBe(true);
    expect(dialog.confirms[0].options).toMatchObject({ title: 'Vertragsänderungen sperren?', yes: 'Ja, sperren' });
    expect(unlock.isUnlocked()).toBe(false);
    expect(dialog.notes.at(-1)).toEqual({ text: 'Vertragsänderungen sind auf diesem Gerät gesperrt.', kind: 'success' });
  });

  it('bleibt freigeschaltet, wenn das Sperren abgebrochen wird', async () => {
    const storage = fakeStorage({ 'hv_contract_unlock:test': 'geheim' });
    const { unlock } = loadUnlock({ storage, dialog: fakeDialog({ confirmAnswer: false }) });
    expect(await unlock.lock()).toBe(false);
    expect(unlock.isUnlocked()).toBe(true);
  });

  it('zeigt das Schloss nur Geräten mit Vertragsrechten und nennt den Zustand in Worten', () => {
    const elements = { 'unlock-status': element(), 'unlock-section': element(), 'unlock-info': element(), 'unlock-toggle': element() };
    const storage = fakeStorage();
    const { unlock } = loadUnlock({ storage, elements });
    unlock.setAllowed(false);
    expect(elements['unlock-status'].hidden).toBe(true);
    expect(elements['unlock-section'].hidden).toBe(true);
    unlock.setAllowed(true);
    expect(elements['unlock-status'].hidden).toBe(false);
    expect(elements['unlock-status'].textContent).toBe('🔒 Vertragsänderungen gesperrt');
    expect(elements['unlock-toggle'].textContent).toBe('Vertragsänderungen freischalten');
    storage.setItem('hv_contract_unlock:test', 'geheim');
    unlock.render();
    expect(elements['unlock-status'].textContent).toBe('🔓 Vertragsänderungen freigeschaltet');
    expect(elements['unlock-status'].className).toContain('is-unlocked');
    expect(elements['unlock-toggle'].textContent).toBe('Vertragsänderungen sperren');
    expect(elements['unlock-info'].textContent).toMatch(/Zahlungen, Kosten und alles andere gehen ohne Freischaltung/);
  });

  it('nennt nirgends das Wort „Token“', () => {
    const visibleTexts = unlockSource.match(/'[^']*'/g).join(' ');
    expect(visibleTexts).not.toMatch(/token/i);
  });
});

describe('Vertragsformulare mit Freischaltung', () => {
  const contract = {
    vertrag_id: 'V_TEST', einheit_id: 'TEST_WE_01', hauptperson_id: 'P1', start_datum: '2024-03-01', end_datum: '',
    aktiv: true, mietmodell: 'Pauschal', erhoehungs_typ: 'Normal', letzte_anpassung: '',
    soll_kaltmiete: 600, soll_nebenkosten: 200, soll_gesamt: 800, kaution_soll: 1200, kaution_ist: 1200,
    index_basis_monat: '', index_basis_wert: '', index_reihe: ''
  };

  function setup({ stored = '', askAnswer = 'geheim', saveContract } = {}) {
    const storage = fakeStorage(stored ? { 'hv_contract_unlock:test': stored } : {});
    const dialog = fakeDialog({ askAnswer });
    const { unlock } = loadUnlock({ storage, dialog });
    const dataService = { state: { vertraege: [contract], einheiten: [{ einheit_id: contract.einheit_id, typ: 'Wohnung' }],
      mietanpassungen: [], view_aktive_mieter: [] } };
    const fields = Object.fromEntries(contractService.editable.map(key => ['contract-' + key, { value: contract[key] ?? '' }]));
    fields['contract-message'] = { textContent: '' };
    fields['contract-vertrag_hinweis'].value = 'Neuer Hinweis';
    const save = saveContract || vi.fn(async () => ({ vertrag: { ...contract, vertrag_hinweis: 'Neuer Hinweis' }, anpassung: { anpassung_id: 'A1' } }));
    const ui = new Function('dataService', 'contractService', 'cloudService', 'document', 'contractUnlock',
      `${contractUiSource};return contractUiService;`)(dataService, contractService, { saveContract: save },
      { getElementById: id => fields[id] }, unlock);
    ui.selectedId = contract.vertrag_id;
    ui.loadedSnapshot = contractService.snapshot(contract);
    ui.render = vi.fn();
    return { ui, save, storage, dialog, fields, unlock };
  }

  it('zeigt keine Schlüsselfelder mehr an den Formularen (UX-6b: alter Pfad entfernt)', () => {
    const source = read('contract-ui.js') + read('contract-create-ui.js');
    expect(source).not.toMatch(/tokenInput|tokenField|data-contract-token|contract-token|rent-token/);
  });

  it('speichert mit dem gespeicherten Schlüssel, ohne nachzufragen', async () => {
    const { ui, save, dialog, fields } = setup({ stored: 'geheim' });
    await ui.save(false);
    expect(dialog.asks).toEqual([]);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ typ: 'VERTRAG_AKTUALISIEREN', token: 'geheim' }));
    expect(fields['contract-message'].textContent).toMatch(/Vertragsdaten gespeichert/);
  });

  it('fragt beim ersten Speichern einmal nach und speichert danach direkt', async () => {
    const { ui, save, dialog, storage } = setup();
    await ui.save(false);
    expect(dialog.asks).toHaveLength(1);
    expect(storage.store['hv_contract_unlock:test']).toBe('geheim');
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ token: 'geheim' }));
  });

  it('speichert nicht und sagt es, wenn das Freischalten abgebrochen wird', async () => {
    const { ui, save, fields } = setup({ askAnswer: null });
    await ui.save(false);
    expect(save).not.toHaveBeenCalled();
    expect(fields['contract-message'].textContent).toBe('Nicht gespeichert: Vertragsänderungen sind auf diesem Gerät nicht freigeschaltet.');
    expect(ui.busy).toBe(false);
  });

  it('löscht eine abgelehnte Freischaltung und lässt die Eingaben stehen', async () => {
    const rejected = Object.assign(new Error('Der Zugangsschlüssel für Vertragsänderungen ist falsch.'),
      { code: 'CONTRACT_WRITE_FORBIDDEN', field: 'token' });
    const { ui, storage, fields } = setup({ stored: 'alt', saveContract: vi.fn().mockRejectedValue(rejected) });
    await ui.save(false);
    expect(storage.store['hv_contract_unlock:test']).toBeUndefined();
    expect(fields['contract-message'].textContent).toMatch(/^Nicht gespeichert: Die Freischaltung auf diesem Gerät ist nicht mehr gültig/);
    expect(fields['contract-message'].textContent).toMatch(/Ihre Eingaben bleiben stehen/);
    expect(fields['contract-vertrag_hinweis'].value).toBe('Neuer Hinweis');
  });
});

describe('Einbindung der Freischaltung', () => {
  const index = read('index.html');
  it('lädt contract-unlock.js nach page-dialog.js und vor den Vertragsansichten', () => {
    const position = name => index.indexOf(`<script src="${name}?`);
    expect(position('contract-unlock.js')).toBeGreaterThan(position('page-dialog.js'));
    expect(position('contract-unlock.js')).toBeLessThan(position('contract-ui.js'));
  });

  it('veröffentlicht contract-unlock.js mit GitHub Pages', () => {
    expect(read('.github/workflows/pages.yml')).toContain('contract-unlock.js');
  });

  it('hat Schloss und Abschnitt im Info-Bereich', () => {
    expect(index).toMatch(/id="unlock-status"[^>]*hidden/);
    expect(index).toMatch(/id="unlock-section"[^>]*hidden/);
    expect(index).toContain('contractUnlock.setAllowed(Boolean(capabilities && capabilities.contract_writes === true))');
  });
});
