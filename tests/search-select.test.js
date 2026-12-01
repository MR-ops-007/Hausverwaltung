import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

/** Minimaler DOM-Ersatz: Elemente nach ID, Ereignisse, classList, Attribute. */
function fakeDocument() {
  const elements = {};
  const make = id => {
    const listeners = {};
    const classes = new Set();
    const el = {
      id, value: '', hidden: false, innerHTML: '', attrs: {}, dataset: {}, classes, listeners,
      classList: { add: c => classes.add(c), remove: c => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
      setAttribute: (k, v) => { el.attrs[k] = String(v); }, removeAttribute: k => { delete el.attrs[k]; },
      getAttribute: k => el.attrs[k],
      addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
      fire: (type, event = {}) => (listeners[type] || []).forEach(fn => fn({ preventDefault: vi.fn(), ...event })),
      querySelectorAll: () => [], scrollIntoView() {}
    };
    elements[id] = el;
    return el;
  };
  return { elements, make, getElementById: id => elements[id] || null };
}

function load(doc) {
  return new Function('document', `${read('search-select.js')}; return searchSelect;`)(doc);
}

const people = [
  { value: 'P1', label: 'Donald Duck' },
  { value: 'P2', label: 'Daisy Duck' },
  { value: 'P3', label: 'Gustav Gans', keywords: 'Glückspilz' },
  { value: 'P4', label: 'Dagobert Duck', detail: 'Ra-HS-29 · Wohnung 3' },
  { value: 'P5', label: 'Gitta Gänsewein' }
];

describe('searchSelect: Suche', () => {
  const s = load({ getElementById: () => null });

  it('findet unabhängig von Groß-/Kleinschreibung, Umlauten und Akzenten', () => {
    expect(s.filter(people, 'gansewein').items.map(o => o.value)).toEqual(['P5']);
    expect(s.filter(people, 'GLUCKSPILZ').items.map(o => o.value)).toEqual(['P3']);
  });

  it('alle Wörter müssen vorkommen, auch in Zusatzangaben', () => {
    expect(s.filter(people, 'duck d').items.map(o => o.value)).toEqual(['P1', 'P2', 'P4']);
    expect(s.filter(people, 'duck wohnung 3').items.map(o => o.value)).toEqual(['P4']);
    expect(s.filter(people, 'P2').items.map(o => o.value)).toEqual(['P2']);
  });

  it('begrenzt die Trefferzahl und meldet den Rest', () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ value: String(i), label: 'Mieter ' + i }));
    const result = s.filter(many, 'mieter', 30);
    expect(result.items).toHaveLength(30);
    expect(result.more).toBe(15);
    expect(s.filter(many, '').items).toHaveLength(30);
  });

  it('Pfeiltasten laufen im Kreis', () => {
    expect(s.move(-1, 3, 'ArrowDown')).toBe(0);
    expect(s.move(2, 3, 'ArrowDown')).toBe(0);
    expect(s.move(0, 3, 'ArrowUp')).toBe(2);
    expect(s.move(1, 0, 'ArrowDown')).toBe(-1);
  });

  it('render maskiert Texte und belegt einen vorhandenen Wert vor', () => {
    const html = s.render({ id: 'x', label: 'Hauptmieter', options: [{ value: 'P"1', label: '<b>Böse</b>' }], value: 'P"1' });
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-controls="x-list"');
    expect(html).toContain('value="&lt;b&gt;Böse&lt;/b&gt;"');
    expect(html).toContain('<input id="x" type="hidden" value="P&quot;1">');
    expect(html).not.toContain('<b>Böse</b>');
  });
});

describe('searchSelect: Bedienung', () => {
  function setup() {
    const doc = fakeDocument();
    const s = load(doc);
    const onSelect = vi.fn();
    s.render({ id: 'p', label: 'Person', options: people, onSelect });
    const input = doc.make('p-search');
    const hidden = doc.make('p');
    const list = doc.make('p-list');
    list.hidden = true;
    people.forEach((_, i) => doc.make('p-option-' + i));
    s.attach('p', doc);
    return { doc, s, input, hidden, list, onSelect };
  }

  it('Tippen öffnet gefilterte Vorschläge, Enter übernimmt den markierten Treffer', () => {
    const { input, hidden, list, onSelect } = setup();
    input.value = 'gans';
    input.fire('input');
    expect(list.hidden).toBe(false);
    expect(input.attrs['aria-expanded']).toBe('true');
    expect(list.innerHTML).toContain('Gustav Gans');
    expect(list.innerHTML).not.toContain('Donald Duck');
    const enter = { key: 'Enter', preventDefault: vi.fn() };
    input.fire('keydown', enter);
    expect(hidden.value).toBe('P3');
    expect(input.value).toBe('Gustav Gans');
    expect(list.hidden).toBe(true);
    expect(onSelect).toHaveBeenLastCalledWith('P3', expect.objectContaining({ label: 'Gustav Gans' }));
  });

  it('Pfeil nach unten wechselt den markierten Treffer', () => {
    const { input, hidden, doc } = setup();
    input.value = 'duck';
    input.fire('input');
    input.fire('keydown', { key: 'ArrowDown' });
    expect(input.attrs['aria-activedescendant']).toBe('p-option-1');
    expect(doc.elements['p-option-1'].attrs['aria-selected']).toBe('true');
    input.fire('keydown', { key: 'Enter' });
    expect(hidden.value).toBe('P2');
  });

  it('Text nach einer Auswahl ändern hebt die Auswahl auf', () => {
    const { input, hidden, onSelect } = setup();
    input.value = 'donald';
    input.fire('input');
    input.fire('keydown', { key: 'Enter' });
    expect(hidden.value).toBe('P1');
    input.value = 'donal';
    input.fire('input');
    expect(hidden.value).toBe('');
    expect(onSelect).toHaveBeenLastCalledWith('', null);
  });

  it('ohne Treffer gibt es einen Hinweis, Escape schließt', () => {
    const { input, list } = setup();
    input.value = 'zzz';
    input.fire('input');
    expect(list.innerHTML).toContain('Keine Treffer');
    input.fire('keydown', { key: 'Escape' });
    expect(list.hidden).toBe(true);
    expect(input.attrs['aria-expanded']).toBe('false');
  });
});

describe('Vertragsansicht: „Vertrag suchen“ (UX-3)', () => {
  const contractService = new Function(`${read('apps-script/ContractService.js')}; return contractService;`)();
  const state = {
    objekte: [{ objekt_id: 'Ra-HS-29', bezeichnung: 'Hauptstraße 29' }],
    einheiten: [{ einheit_id: 'WE1', objekt_id: 'Ra-HS-29', nummer: 'Wohnung 1' }, { einheit_id: 'WE2', objekt_id: 'Ra-HS-29', nummer: 'Wohnung 2' }],
    personen: [{ person_id: 'P1', vorname: 'Minnie', name: 'Mouse' }, { person_id: 'P2', vorname: 'Micky', name: 'Maus' }],
    vertragsparteien: [{ vertrag_id: '1', person_id: 'P1', rolle: 'Hauptmieter' }, { vertrag_id: '2', person_id: 'P2', rolle: 'Hauptmieter' }],
    vertraege: [
      { vertrag_id: '1', einheit_id: 'WE1', hauptperson_id: 'P1', start_datum: '2024-01-01', aktiv: true },
      { vertrag_id: '2', einheit_id: 'WE2', hauptperson_id: 'P2', start_datum: '2020-01-01', end_datum: '2023-12-31', aktiv: false },
      { vertrag_id: '3', einheit_id: 'WE2', start_datum: '', aktiv: true }
    ]
  };
  const ui = new Function('dataService', 'contractService', 'document', `${read('contract-ui.js')}; return contractUiService;`)(
    { state }, contractService, { getElementById: () => null });

  it('enthält alle echten Verträge, laufende zuerst, mit Objekt und Zeitraum', () => {
    const options = ui.contractSearchOptions(state.vertraege);
    expect(options.map(o => o.value)).toEqual(['1', '2']);
    expect(options[0]).toMatchObject({ group: 'Laufende Verträge', label: expect.stringContaining('Minnie Mouse') });
    expect(options[0].detail).toContain('Hauptstraße 29');
    expect(options[1]).toMatchObject({ group: 'Frühere und künftige Verträge' });
    expect(options[1].detail).toMatch(/ab 01\.01\.2020 bis 31\.12\.2023/);
    expect(options[1].keywords).toContain('WE2');
  });
});
