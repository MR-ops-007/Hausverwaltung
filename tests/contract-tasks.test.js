import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// UX-6b: Vertragsseite als Karte, jede Aufgabe eine eigene Ansicht mit Zurück, Rückfrage und Browser-Zurück.
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const contractService = new Function(`${read('apps-script/ContractService.js')}; return contractService;`)();
const source = read('form-feedback.js') + ';\n' + read('contract-ui.js');

const contract = {
  vertrag_id: 'V1', einheit_id: 'TEST_WE_01', hauptperson_id: 'P1', start_datum: '2024-03-01', end_datum: '',
  aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', letzte_anpassung: '',
  soll_kaltmiete: 600, soll_nebenkosten: 200, soll_gesamt: 800, kaution_soll: 1200, kaution_ist: 1200,
  index_basis_monat: '', index_basis_wert: '', index_reihe: '', zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3
};

function setup({ rows = [], unlock = { known: true, allowed: true }, confirmAnswer = true, erhoehungs_typ = 'Normal' } = {}) {
  const elements = {};
  const element = id => elements[id] ||= { id, innerHTML: '', textContent: '', value: '', className: '', hidden: false,
    style: { display: 'block' }, setAttribute() {}, addEventListener() {}, focus: vi.fn(), scrollIntoView: vi.fn() };
  const document = { getElementById: element, activeElement: null };
  const history = { entries: [{ state: null }], index: 0,
    pushState(state) { this.entries = this.entries.slice(0, this.index + 1).concat([{ state }]); this.index++; },
    back: vi.fn(function () { this.index--; }) };
  const listeners = {};
  const window = { history, scrollY: 0, scrollTo: vi.fn((x, y) => { window.scrollY = y; }),
    addEventListener: (type, fn) => { listeners[type] = fn; } };
  const dialog = { confirms: [], async confirm(text, options) { this.confirms.push({ text, options }); return confirmAnswer; } };
  const dataService = { state: {
    vertraege: [{ ...contract, erhoehungs_typ }], einheiten: [{ einheit_id: contract.einheit_id, objekt_id: 'HAUS', nummer: 'WE 01', typ: 'Wohnung' }],
    objekte: [{ objekt_id: 'HAUS', bezeichnung: 'Testhaus' }], personen: [{ person_id: 'P1', vorname: 'Gustav', name: 'Gans' }],
    vertragsparteien: [], mietanpassungen: rows, view_aktive_mieter: [] } };
  const uiService = { escapeHtml: value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    formatDashboardNumber: String, setNavigationState() {} };
  const ui = new Function('dataService', 'contractService', 'uiService', 'document', 'window', 'pageDialog', 'contractUnlock', 'sheetDates',
    `${source}; return contractUiService;`)(dataService, contractService, uiService, document, window, dialog, unlock,
    { display: value => String(value), dateKey: value => String(value || '').slice(0, 10), timestampKey: value => String(value || '') });
  const form = { value: 'leer' };
  ui.formState = () => form.value;
  // Ein Browser-Zurück löst popstate mit dem Zustand des vorigen Eintrags aus.
  const popstate = () => listeners.popstate({ state: history.entries[history.index].state });
  return { ui, elements, history, window, dialog, form, popstate, html: () => elements['contracts-output'].innerHTML };
}

describe('Vertragsseite (UX-6b)', () => {
  it('zeigt eine Karte mit dem Wesentlichen und Aufgaben als Knöpfe statt aller Formulare', () => {
    const { ui, html } = setup({ rows: [
      { anpassung_id: 'A1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2099-01-01',
        nachher_json: JSON.stringify({ soll_gesamt: 850 }) },
      { anpassung_id: 'A0', vertrag_id: 'V1', art: 'NEBENKOSTEN', status: 'WIRKSAM', wirksam_ab: '2025-01-01',
        vorher_json: JSON.stringify({ soll_gesamt: 780 }), nachher_json: JSON.stringify({ soll_gesamt: 800 }) },
      { anpassung_id: 'AS', vertrag_id: 'V1', art: 'STAMMDATEN', status: 'WIRKSAM', wirksam_ab: '2026-06-01',
        vorher_json: JSON.stringify({ soll_gesamt: 800 }), nachher_json: JSON.stringify({ soll_gesamt: 800 }) },
      { anpassung_id: 'AX', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'STORNIERT', wirksam_ab: '2098-01-01' }
    ] });
    ui.render();
    const card = html();
    expect(card).toContain('<h3 id="contract-card-title">Gustav Gans</h3>');
    expect(card).toContain('Testhaus · Wohnung 1 · Vertrag ab 01.03.2024');
    expect(card).toContain('800 EUR');
    expect(card).toContain('Mietänderung ab 01.01.2099 · Gesamtmiete 850 EUR');
    expect(card).toContain('Nebenkostenanpassung ab 01.01.2025');
    expect(card).not.toContain('Vertragsdaten ab 01.06.2026');
    expect(card).not.toContain('2098');
    expect(card).toContain('bis zum 3. Werktag des Monats');
    expect(card).toContain('data-task="rent"');
    expect(card).toContain('data-task="edit"');
    expect(card).toContain('data-task="tenant"');
    expect(card).toContain('Änderungsverlauf (4)');
    expect(card).not.toContain('data-task="index"');
    expect(card).not.toContain('id="contract-form"');
    expect(card).not.toContain('id="rent-change-form"');
  });

  it('Indexanpassung erscheint nur bei Indexmiete', () => {
    const { ui, html } = setup({ erhoehungs_typ: 'Index' });
    ui.render();
    expect(html()).toContain('data-task="index"');
  });

  it('ohne Vertragsrechte nur der Verlauf, ohne „Stornieren“', () => {
    const rows = [{ anpassung_id: 'A1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2099-01-01' }];
    const { ui, html } = setup({ rows, unlock: { known: true, allowed: false } });
    ui.render();
    expect(html()).not.toMatch(/data-task="(rent|edit|tenant|index)"/);
    expect(html()).toContain('data-task="history"');
    ui.openTask('rent');
    expect(ui.view).toBe('card');
    ui.openTask('history');
    expect(html()).not.toContain('Stornieren');
  });

  it('Rechte kommen nach der Karte: setAllowed(false) zeichnet neu, nur der Verlauf bleibt', () => {
    const unlock = { known: false, allowed: false };
    const { ui, html, elements } = setup({ unlock });
    elements['contracts-section'] = { style: { display: 'block' } };
    ui.render();
    expect(html()).toContain('data-task="rent"');
    // contract-unlock.js mit derselben Vertragsseite: setAllowed(false) nach dem ersten Zeichnen.
    const realUnlock = new Function('CONFIG', 'localStorage', 'pageDialog', 'document', 'contractUiService',
      `${read('contract-unlock.js')}; return contractUnlock;`)({ ENVIRONMENT: 'test' },
      { getItem: () => null, setItem() {}, removeItem() {} }, null, { getElementById: () => null }, ui);
    Object.assign(unlock, { known: true, allowed: false });
    const refresh = vi.spyOn(ui, 'refresh');
    realUnlock.setAllowed(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(html()).not.toMatch(/data-task="(rent|edit|tenant|index)"/);
    expect(html()).toContain('data-task="history"');
  });

  it('solange die Rechte unbekannt sind, bleiben alle Aufgaben sichtbar (Backend prüft)', () => {
    const { ui, html } = setup({ unlock: { known: false, allowed: false } });
    ui.render();
    expect(html()).toContain('data-task="rent"');
  });
});

describe('Aufgabenansichten (UX-6b)', () => {
  it('öffnet eine eigene Ansicht mit Kontext im Titel und eigenem Browser-Eintrag', () => {
    const { ui, html, history, elements } = setup();
    ui.render();
    ui.openTask('rent');
    expect(ui.view).toBe('rent');
    expect(history.entries.at(-1).state).toEqual({ contractTask: 'rent', vertrag_id: 'V1' });
    expect(html()).toContain('Testhaus · Wohnung 1 · Miete oder Nebenkosten ändern</h3>');
    expect(html()).toContain('Gustav Gans · Vertrag ab 01.03.2024');
    expect(html()).toContain('‹ Zurück');
    expect(html()).toContain('id="rent-change-form"');
    expect(html()).not.toContain('data-task=');
    expect(elements['contract-task-title'].focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('Zurück ohne Eingaben: über den Browser-Verlauf zur Karte, Scrollposition wie vorher', async () => {
    const { ui, history, window, popstate } = setup();
    ui.render();
    window.scrollY = 640;
    ui.openTask('edit');
    window.scrollY = 0;
    await ui.back();
    expect(history.back).toHaveBeenCalledTimes(1);
    popstate();
    expect(ui.view).toBe('card');
    expect(window.scrollTo).toHaveBeenLastCalledWith(0, 640);
  });

  it('Zurück mit ungespeicherten Eingaben fragt in der Seite; „Weiter bearbeiten“ bleibt in der Ansicht', async () => {
    const { ui, dialog, form, history } = setup({ confirmAnswer: false });
    ui.render();
    ui.openTask('edit');
    form.value = 'geändert';
    await ui.back();
    expect(dialog.confirms[0].options).toMatchObject({ title: 'Änderungen verwerfen?', yes: 'Verwerfen', no: 'Weiter bearbeiten', danger: true });
    expect(ui.view).toBe('edit');
    expect(history.back).not.toHaveBeenCalled();
  });

  it('Browser-Zurück mit ungespeicherten Eingaben: Eintrag bleibt, Rückfrage, erst „Verwerfen“ verlässt die Ansicht', async () => {
    const { ui, dialog, form, history, popstate } = setup({ confirmAnswer: true });
    ui.render();
    ui.openTask('rent');
    form.value = 'geändert';
    history.index--; // Nutzer tippt Browser-Zurück
    popstate();
    expect(ui.view).toBe('rent');
    expect(history.entries[history.index].state).toEqual({ contractTask: 'rent', vertrag_id: 'V1' });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(dialog.confirms).toHaveLength(1);
    expect(history.back).toHaveBeenCalledTimes(1);
    popstate();
    expect(ui.view).toBe('card');
  });

  it('nach dem Speichern zurück zur Karte; die Erfolgsmeldung erscheint dort', () => {
    const { ui, elements, popstate } = setup();
    ui.render();
    ui.openTask('rent');
    ui.finishTask('✓ Mietänderung geplant.');
    expect(ui.view).toBe('rent');
    popstate();
    expect(ui.view).toBe('card');
    expect(elements['contract-message'].textContent).toBe('✓ Mietänderung geplant.');
    expect(elements['contract-message'].className).toContain('contract-status-success');
  });

  it('ohne Browser-Verlauf (z. B. Test, eingebettet) geht Zurück direkt zur Karte', async () => {
    const { ui } = setup();
    ui.hasHistoryApi = () => false;
    ui.render();
    ui.openTask('history');
    await ui.back();
    expect(ui.view).toBe('card');
  });

  it('frische Daten überschreiben keine Eingaben in einer offenen Ansicht', () => {
    const { ui, form } = setup();
    ui.render();
    ui.openTask('edit');
    form.value = 'geändert';
    const render = vi.spyOn(ui, 'render');
    ui.refresh();
    expect(render).not.toHaveBeenCalled();
    form.value = 'leer';
    ui.refresh();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('die Navigation „Verträge“ führt immer zur Karte', () => {
    const { ui } = setup();
    ui.render();
    ui.openTask('edit');
    ui.show();
    expect(ui.view).toBe('card');
  });

  it('Indexmiete: in „Miete ändern“ ist die Nettokaltmiete gesperrt, nur Nebenkosten änderbar', () => {
    const { ui, html, elements } = setup({ erhoehungs_typ: 'Index' });
    ui.render();
    expect(html()).toContain('Neue Nebenkosten ab einem Datum');
    ui.openTask('rent');
    expect(html()).toContain('data-index-locked');
    expect(html()).toContain('Bei einer Indexmiete ändert sich die Nettokaltmiete nur über „Indexanpassung“');
    const cold = elements['rent-soll_kaltmiete'];
    expect(cold.readOnly).toBe(true);
    expect(cold.value).toBe('600');
    cold.value = '700';
    elements['rent-soll_nebenkosten'].value = '220';
    elements['rent-wirksam_ab'].value = '2099-01-01';
    expect(ui.rentChangeInput()).toMatchObject({ aktion: 'NEU', soll_kaltmiete: '600', soll_nebenkosten: '220' });
  });

  it('Indexanpassung ohne Indexmiete fällt auf die Karte zurück', () => {
    const { ui } = setup();
    ui.view = 'index';
    ui.render();
    expect(ui.view).toBe('card');
  });
});
