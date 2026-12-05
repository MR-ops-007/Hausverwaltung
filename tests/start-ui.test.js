import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

// UX-7a: Startseite „Was ist zu tun?“ (docs/ux-konzept.md 4.2) und neue Navigation (4.1).
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const contractService = new Function(`${read('apps-script/ContractService.js')}; return contractService;`)();
const source = `${read('apps-script/PaymentRules.js')};\n${read('payment-ui.js')};\n${read('start-ui.js')};\nreturn { startUiService, paymentUiService };`;

function unit(nr) {
  return { einheit_id: `HAUS_WE_0${nr}`, objekt_id: 'HAUS', nummer: `Wohnung ${nr}`, typ: 'Wohnung' };
}
function contract(nr, extra = {}) {
  return { vertrag_id: `V${nr}`, einheit_id: `HAUS_WE_0${nr}`, objekt_id: 'HAUS', hauptperson_id: `P${nr}`, aktiv: true,
    start_datum: '2026-11-01', end_datum: '', soll_kaltmiete: 500, soll_nebenkosten: 100, soll_gesamt: 600,
    zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3, ...extra };
}

function setup({ units = [unit(1), unit(2)], contracts = [contract(1), contract(2)], payments = [], rows = [],
  unlock = { known: true, allowed: true }, queue = { pending: 0, rejected: 0, problems: [] }, reviews = [] } = {}) {
  const elements = {};
  const element = id => elements[id] ||= { id, innerHTML: '', textContent: '', hidden: false, style: { display: 'none' },
    dataset: {}, setAttribute() {}, removeAttribute() {}, addEventListener() {}, querySelectorAll: () => [] };
  element('start-section').style.display = 'block';
  const document = { getElementById: element };
  const dataService = { state: {
    objekte: [{ objekt_id: 'HAUS', bezeichnung: 'Testhaus' }], einheiten: units, vertraege: contracts,
    personen: contracts.map(c => ({ person_id: c.hauptperson_id, vorname: 'Mieter', name: c.vertrag_id })),
    vertragsparteien: [], zahlungen: payments, mietanpassungen: rows, fullDataLoaded: true
  } };
  const notices = [];
  const pageDialog = { notify: (text, options) => notices.push({ text, ...options }), confirm: async () => true };
  const cloudService = {
    getQueueSummary: () => ({ entries: [], values: 0, ...queue }),
    processOfflineQueue: vi.fn(async () => ({ pending: 0, rejected: 0 }))
  };
  const contractUiService = {
    objectId: c => String(c.objekt_id || ''),
    unitLabel: c => units.find(u => u.einheit_id === c.einheit_id)?.nummer || c.einheit_id,
    rentIncreaseRows: () => reviews.map(r => ({ contract: contracts.find(c => c.vertrag_id === r.vertrag_id), unit: r.unit, reminder: { status: r.status } })),
    rentIncreaseReviewState: () => ({ reviewedAt: '' }),
    show: vi.fn(), selectedId: ''
  };
  const uiService = { escapeHtml: v => String(v ?? ''), setNavigationState: vi.fn(), currentSelection: '' };
  const window = { scrollTo: vi.fn() };
  const { startUiService, paymentUiService } = new Function('dataService', 'contractService', 'cloudService', 'pageDialog',
    'contractUnlock', 'contractUiService', 'uiService', 'document', 'window', source)(
    dataService, contractService, cloudService, pageDialog, unlock, contractUiService, uiService, document, window);
  paymentUiService.show = vi.fn();
  startUiService.expanded = {};
  return { start: startUiService, payment: paymentUiService, elements, cloudService, contractUiService, notices, uiService,
    html: () => elements['start-output'].innerHTML };
}

describe('Startseite (UX-7a)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 10, 20, 12, 0)); });
  afterEach(() => vi.useRealTimers());

  it('fasst fehlende Mieteingänge je Haus zu einer Karte mit Summe zusammen', () => {
    const { start, html } = setup();
    start.render();
    const cards = start.buildCards(start.collect());
    const overdue = cards.filter(card => card.kind === 'overdue');
    expect(overdue).toHaveLength(1);
    expect(overdue[0].area).toBe('now');
    expect(overdue[0].title).toBe('2 Mieteingänge für November 2026 fehlen');
    expect(overdue[0].detail).toBe('Zusammen 1.200,00 EUR offen · Wohnung 1, Wohnung 2');
    expect(html()).toContain('Jetzt zu tun');
    expect(html()).toContain('Offene Miete · Testhaus');
    expect(html()).toContain('>Ansehen</button>');
  });

  it('zählt bezahlte und noch nicht fällige Monate nicht', () => {
    vi.setSystemTime(new Date(2026, 10, 3, 12, 0)); // vor dem 3. Werktag (04.11.2026)
    const { start } = setup({ payments: [] });
    expect(start.collect().filter(item => item.kind === 'overdue')).toEqual([]);
    vi.setSystemTime(new Date(2026, 10, 20, 12, 0));
    const paid = setup({ payments: [
      { zahlung_id: 'Z1', vertrag_id: 'V1', betrag: 600, monat: '2026-11', zahlungsdatum: '2026-11-02', art: 'Miete' },
      { zahlung_id: 'Z2', vertrag_id: 'V2', betrag: 600, monat: '2026-11', zahlungsdatum: '2026-11-02', art: 'Miete' }
    ] });
    expect(paid.start.collect().filter(item => item.kind === 'overdue')).toEqual([]);
  });

  it('nennt bei vielen Wohnungen nur drei und die Zahl der übrigen', () => {
    const units = [1, 2, 3, 4, 5].map(unit);
    const { start } = setup({ units, contracts: [1, 2, 3, 4, 5].map(nr => contract(nr)) });
    const card = start.buildCards(start.collect()).find(c => c.kind === 'overdue');
    expect(card.detail).toBe('Zusammen 3.000,00 EUR offen · Wohnung 1, Wohnung 2, Wohnung 3 und 2 weitere');
  });

  it('zeigt geplante Änderungen der nächsten 30 Tage unter „Demnächst“, spätere nicht', () => {
    const rows = [
      { anpassung_id: 'A1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2026-12-01' },
      { anpassung_id: 'A2', vertrag_id: 'V2', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2027-02-01' },
      { anpassung_id: 'A3', vertrag_id: 'V2', art: 'MIETAENDERUNG', status: 'STORNIERT', wirksam_ab: '2026-12-01' }
    ];
    const { start } = setup({ rows });
    const planned = start.buildCards(start.collect()).filter(c => c.kind === 'planned');
    expect(planned).toHaveLength(1);
    expect(planned[0].area).toBe('soon');
    expect(planned[0].title).toBe('Ab 01.12.2026: Mietänderung Wohnung 1');
    expect(planned[0].action).toMatchObject({ type: 'contract', contractId: 'V1' });
  });

  it('führt mögliche Mieterhöhungen nie als Pflicht, sondern unter „Zur Information“', () => {
    const { start } = setup({ reviews: [{ vertrag_id: 'V1', unit: 'Wohnung 1', status: 'DUE' }, { vertrag_id: 'V2', unit: 'Wohnung 2', status: 'PENDING' }] });
    const review = start.buildCards(start.collect()).filter(c => c.kind === 'review');
    expect(review).toHaveLength(1);
    expect(review[0]).toMatchObject({ area: 'info', title: 'Mieterhöhung prüfbar: Wohnung 1' });
    expect(review[0].action.label).toBe('Prüfen');
  });

  it('zeigt ohne Vertragsrechte (Rolle erfassen) keine Vertragskarten und blendet „Mieter“ aus', () => {
    const rows = [{ anpassung_id: 'A1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2026-12-01' }];
    const { start, elements } = setup({ rows, unlock: { known: true, allowed: false },
      reviews: [{ vertrag_id: 'V1', unit: 'Wohnung 1', status: 'DUE' }] });
    const kinds = start.buildCards(start.collect()).map(c => c.kind);
    expect(kinds).toContain('overdue');
    expect(kinds).not.toContain('planned');
    expect(kinds).not.toContain('review');
    start.applyRights();
    expect(elements['nav-contracts'].hidden).toBe(true);
  });

  it('zeigt „Mieter“ und Vertragskarten, solange die Rechte noch nicht geladen sind', () => {
    const rows = [{ anpassung_id: 'A1', vertrag_id: 'V1', art: 'MIETAENDERUNG', status: 'GEPLANT', wirksam_ab: '2026-12-01' }];
    const { start, elements } = setup({ rows, unlock: { known: false, allowed: false } });
    start.applyRights();
    expect(elements['nav-contracts'].hidden).toBe(false);
    expect(start.buildCards(start.collect()).map(c => c.kind)).toContain('planned');
  });

  it('zeigt Leerstand als Information', () => {
    const { start } = setup({ units: [unit(1), unit(2), unit(3)] });
    const vacancy = start.buildCards(start.collect()).find(c => c.kind === 'vacancy');
    expect(vacancy).toMatchObject({ area: 'info', title: 'Wohnung 3 steht leer', detail: 'Bisher nie vermietet.' });
  });

  it('zeigt höchstens 5 Karten je Bereich und darunter „Alle … ansehen“', () => {
    const { start, html } = setup();
    const items = Array.from({ length: 7 }, (_, i) => ({ kind: 'vacancy', area: 'info', objectId: `O${i}`, unit: `W${i}`, since: '' }));
    start.collect = () => items;
    start.render();
    expect((html().match(/class="start-card /g) || []).length).toBe(5);
    expect(html()).toContain('Alle 7 ansehen');
    start.expanded.info = true;
    start.render();
    expect((html().match(/class="start-card /g) || []).length).toBe(7);
    expect(html()).toContain('Weniger anzeigen');
  });

  it('meldet „Alles erledigt.“ mit Stand, wenn nichts zu tun ist', () => {
    const { start, html } = setup({ units: [], contracts: [] });
    start.render();
    expect(html()).toContain('Alles erledigt.');
    expect(html()).toContain('Stand 20.11.2026');
  });

  it('bietet wartende Offline-Einträge zum Senden an und meldet das Ergebnis', async () => {
    const { start, cloudService, notices } = setup({ units: [], contracts: [], queue: { pending: 3, rejected: 0, problems: [] } });
    const card = start.buildCards(start.collect())[0];
    expect(card).toMatchObject({ kind: 'queue', area: 'now', title: 'Offline: 3 Einträge warten auf Übertragung' });
    const button = { disabled: false, textContent: 'Jetzt senden' };
    const running = start.run(card.action, button);
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Wird gesendet …');
    await running;
    expect(cloudService.processOfflineQueue).toHaveBeenCalledWith({ force: true });
    expect(notices).toEqual([{ text: 'Alle Einträge wurden übertragen.', kind: 'success' }]);
  });

  it('öffnet beim Ansehen Geld mit Haus und Jahr bzw. den Vertrag', async () => {
    const { start, payment, contractUiService } = setup();
    await start.run({ type: 'payments', objectId: 'HAUS', year: '2026' });
    expect(payment.show).toHaveBeenCalledWith({ objectId: 'HAUS', year: '2026' });
    await start.run({ type: 'contract', contractId: 'V2' });
    expect(contractUiService.selectedId).toBe('V2');
    expect(contractUiService.show).toHaveBeenCalled();
  });

  it('zeichnet nur neu, wenn die Startseite sichtbar ist', () => {
    const { start, elements } = setup();
    elements['start-section'].style.display = 'none';
    start.refresh();
    expect(elements['start-output']?.innerHTML || '').toBe('');
  });
});

describe('Navigation (UX-7a)', () => {
  const html = read('index.html');
  it('hat vier Bereiche Start, Zähler, Mieter, Geld und öffnet mit der Startseite', () => {
    const nav = html.slice(html.indexOf('<nav class="main-nav"'), html.indexOf('</nav>'));
    const labels = [...nav.matchAll(/<span>([^<]+)<\/span><\/button>/g)].map(m => m[1]);
    expect(labels).toEqual(['Start', 'Zähler', 'Mieter', 'Geld']);
    expect(html).toContain('<section id="start-section" style="display:block;">');
    expect(html).toContain('<section id="object-selector-section" style="display:none;">');
  });

  it('führt Verbrauch als Unterpunkt von Zähler', () => {
    expect(html).toMatch(/<div id="meter-subnav"[^>]*hidden>/);
    expect(html).toContain('>Verbrauch anzeigen</button>');
  });

  it('wird mit ausgeliefert', () => {
    expect(read('.github/workflows/pages.yml')).toContain('start-ui.js');
    expect(html).toMatch(/<script src="start-ui\.js\?v=[^"]+"><\/script>/);
  });
});
