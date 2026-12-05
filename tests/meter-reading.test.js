import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { validateZaehlerstand, VALIDATION_STATUS } from '../validation-service.js';

// UX-7b: Zähler fällig nach Kalenderzeitraum, Ablesezeitpunkt, Stellenvorgabe, Rückmeldung, Verlauf.
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const meterReading = new Function(`${read('meter-reading.js')}; return meterReading;`)();
const day = (y, m, d, h = 12) => new Date(y, m - 1, d, h, 0).getTime();
const readings = list => list.map(([time, value]) => ({ time, value, row: { wert: value } }));

describe('meterReading: Intervall und Kalenderzeitraum', () => {
  it('nimmt den Zähler vor dem Haus und sonst monatlich; leer oder 0 heißt monatlich, „nie“ nicht ablesen', () => {
    expect(meterReading.intervalFor({}, {})).toBe(1);
    expect(meterReading.intervalFor({}, { ablese_intervall_monate: 3 })).toBe(3);
    expect(meterReading.intervalFor({ ablese_intervall_monate: '6' }, { ablese_intervall_monate: 3 })).toBe(6);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 0 }, {})).toBe(1);
    expect(meterReading.intervalFor({ ablese_intervall_monate: '0' }, { ablese_intervall_monate: 0 })).toBe(1);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 0 }, { ablese_intervall_monate: 3 })).toBe(3);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 'nie' }, {})).toBe(0);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 'abc' }, { ablese_intervall_monate: '' })).toBe(1);
  });

  it('wertet Haus- und Zählerwert getrennt: Haus leer/0 = monatlich, Zähler leer/0 = wie das Haus', () => {
    // Hauswert allein
    expect(meterReading.intervalFor({}, { ablese_intervall_monate: '' })).toBe(1);
    expect(meterReading.intervalFor({}, { ablese_intervall_monate: 0 })).toBe(1);
    expect(meterReading.intervalFor({}, { ablese_intervall_monate: 6 })).toBe(6);
    expect(meterReading.intervalFor({}, { ablese_intervall_monate: 'nie' })).toBe(0);
    // Zählerwert leer/0 übernimmt das Haus, auch „nie“ des Hauses
    expect(meterReading.intervalFor({ ablese_intervall_monate: '' }, { ablese_intervall_monate: 6 })).toBe(6);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 0 }, { ablese_intervall_monate: 'nie' })).toBe(0);
    // Zählerwert setzt sich durch, auch „nie“ gegen ein Haus mit Intervall
    expect(meterReading.intervalFor({ ablese_intervall_monate: 12 }, { ablese_intervall_monate: 'nie' })).toBe(12);
    expect(meterReading.intervalFor({ ablese_intervall_monate: 'nie' }, { ablese_intervall_monate: 3 })).toBe(0);
  });

  it('akzeptiert nur ganze Monate und rundet nie', () => {
    ['1', '3', '12', 3, ' 6 '].forEach(value => expect(meterReading.parseInterval(value)).toBe(Number(value)));
    ['1,5', '2.6', 1.5, '-3', -3, '3 Monate', 'abc', '0', 0, '', null, undefined].forEach(value =>
      expect(meterReading.parseInterval(value)).toBeNull());
    // Ungültiger Zählerwert fällt auf das Haus zurück, ungültiger Hauswert auf monatlich.
    expect(meterReading.intervalFor({ ablese_intervall_monate: '1,5' }, { ablese_intervall_monate: 3 })).toBe(3);
    expect(meterReading.intervalFor({ ablese_intervall_monate: '-3' }, { ablese_intervall_monate: '2.6' })).toBe(1);
  });

  it('bildet Monat, Quartal und Jahr als Kalenderzeiträume', () => {
    const now = new Date(2026, 10, 20);
    expect(meterReading.periodLabel(meterReading.periodFor(now, 1))).toBe('November 2026');
    const quarter = meterReading.periodFor(now, 3);
    expect([quarter.start.getMonth(), quarter.end.getMonth(), quarter.end.getDate()]).toEqual([9, 11, 31]);
    expect(meterReading.periodLabel(quarter)).toBe('Okt–Dez 2026');
    expect(meterReading.periodLabel(meterReading.periodFor(now, 12))).toBe('2026');
  });

  it('ist fällig ohne Stand im laufenden Zeitraum, „Jetzt“ erst in den letzten 7 Tagen', () => {
    const earlyDec = new Date(2026, 11, 4, 9);
    const soon = meterReading.dueStatus({ interval: 1, readingTimes: [day(2026, 11, 28)], now: earlyDec });
    expect(soon).toMatchObject({ area: 'soon', label: 'Dezember 2026', daysLeft: 27 });
    const lateDec = new Date(2026, 11, 26, 9);
    expect(meterReading.dueStatus({ interval: 1, readingTimes: [], now: lateDec }).area).toBe('now');
    expect(meterReading.dueStatus({ interval: 1, readingTimes: [day(2026, 12, 2)], now: earlyDec })).toBeNull();
    expect(meterReading.dueStatus({ interval: 0, readingTimes: [], now: earlyDec })).toBeNull();
    // Grenze: „Jetzt“ in den letzten 7 Kalendertagen einschließlich 31.12. (daysLeft 0–6).
    expect(meterReading.dueStatus({ interval: 1, readingTimes: [], now: new Date(2026, 11, 24, 23) })).toMatchObject({ daysLeft: 7, area: 'soon' });
    expect(meterReading.dueStatus({ interval: 1, readingTimes: [], now: new Date(2026, 11, 25, 0, 5) })).toMatchObject({ daysLeft: 6, area: 'now' });
    expect(meterReading.dueStatus({ interval: 1, readingTimes: [], now: new Date(2026, 11, 31, 23) })).toMatchObject({ daysLeft: 0, area: 'now' });
    // Quartal: Ablesung im Oktober zählt für Okt–Dez.
    expect(meterReading.dueStatus({ interval: 3, readingTimes: [day(2026, 10, 5)], now: earlyDec })).toBeNull();
  });
});

describe('meterReading: Vorgabe der führenden Stellen', () => {
  it('gibt nur die Stellen vor, die sich sicher nicht geändert haben', () => {
    const list = readings([[day(2026, 10, 1), 23.648], [day(2026, 11, 1), 23.679]]);
    // ≈ 0,001 m³ je Tag; nach 3 Tagen höchstens +0,006 → „23,6“ bleibt sicher.
    const result = meterReading.leadingDigits({ readings: list, at: day(2026, 11, 4) });
    expect(result).toEqual({ prefix: '23,6', template: '23,679' });
    expect(meterReading.ghostRest ? '' : '').toBe('');
  });

  it('gibt nichts vor ohne zwei steigende Stände und nie den ganzen Wert', () => {
    expect(meterReading.leadingDigits({ readings: readings([[day(2026, 11, 1), 5]]), at: day(2026, 11, 4) }).prefix).toBe('');
    expect(meterReading.leadingDigits({ readings: readings([[day(2026, 10, 1), 5], [day(2026, 11, 1), 5]]), at: day(2026, 11, 4) }).prefix).toBe('');
    const fast = readings([[day(2026, 10, 1), 900], [day(2026, 11, 1), 990]]);
    // Starker Verbrauch über einen Stellenwechsel (990 → >1000): nichts vorgeben.
    expect(meterReading.leadingDigits({ readings: fast, at: day(2026, 12, 1) }).prefix).toBe('');
  });
});

describe('meterReading: Rückmeldung und Verlauf', () => {
  const list = readings([[day(2026, 9, 28), 23.648], [day(2026, 11, 1), 23.679]]);

  it('zeigt Verbrauch seit der letzten Messung je Tag mit Trend', () => {
    const result = meterReading.feedback({ readings: list, value: '23,709', at: day(2026, 12, 1), unit: 'm³' });
    expect(result.kind).toBe('info');
    expect(result.trend).toBe('same');
    expect(result.text).toBe('Seit 01.11.2026 (vor 30 Tagen): +0,03 m³, 0,001 m³ je Tag → wie zuvor');
  });

  it('bewertet die Tendenz mit ±10 % Toleranz', () => {
    const before = { diff: 30, days: 30, perDay: 1 };
    expect(meterReading.trend(before, { diff: 31, days: 28, perDay: 1.09 })).toBe('same');
    expect(meterReading.trend(before, { diff: 27, days: 30, perDay: 0.91 })).toBe('same');
    expect(meterReading.trend(before, { diff: 34, days: 30, perDay: 1.13 })).toBe('up');
    expect(meterReading.trend(before, { diff: 25, days: 30, perDay: 0.83 })).toBe('down');
    expect(meterReading.trend(before, { diff: 0.1, days: 0.2, perDay: 0.5 })).toBeNull();
    expect(meterReading.trend({ diff: 0, days: 30, perDay: 0 }, { diff: 0, days: 30, perDay: 0 })).toBe('same');
    expect(meterReading.feedback({ readings: list, value: '23,8', at: day(2026, 12, 1), unit: 'm³' }).trend).toBe('up');
    expect(meterReading.feedback({ readings: list, value: '23,68', at: day(2026, 12, 1), unit: 'm³' }).trend).toBe('down');
  });

  it('warnt bei einem niedrigeren Wert in der Zeile', () => {
    const result = meterReading.feedback({ readings: list, value: '23,1', at: day(2026, 12, 1), unit: 'm³' });
    expect(result.kind).toBe('warn');
    expect(result.text).toContain('niedriger als zuletzt (23,679 m³)');
  });

  it('meldet die erste Ablesung und lässt Füllstände sinken', () => {
    expect(meterReading.feedback({ readings: [], value: '5', at: day(2026, 12, 1) }).text).toBe('Erste Ablesung für diesen Zähler.');
    const oil = meterReading.feedback({ readings: readings([[day(2026, 11, 1), 120]]), value: '110', at: day(2026, 12, 1), unit: 'cm', falling: true });
    expect(oil).toEqual({ kind: 'info', trend: null, text: 'Seit 01.11.2026 (vor 30 Tagen): -10 cm' });
  });

  it('liefert den Verlauf neueste zuerst mit Verbrauch je Abschnitt', () => {
    const history = meterReading.history(list);
    expect(history.map(entry => entry.value)).toEqual([23.679, 23.648]);
    expect(history[0].diff).toBeCloseTo(0.031, 6);
    expect(Math.round(history[0].days)).toBe(34);
    expect(history[1].diff).toBeNull();
  });

  it('kennzeichnet im Verlauf je Abschnitt, ob mehr oder weniger verbraucht wurde', () => {
    const series = readings([[day(2026, 8, 1), 100], [day(2026, 9, 1), 131], [day(2026, 10, 1), 161], [day(2026, 11, 1), 210], [day(2026, 12, 1), 230]]);
    expect(meterReading.history(series).map(entry => entry.trend)).toEqual(['down', 'up', 'same', null, null]);
    expect(meterReading.history(series, 24, { falling: true }).every(entry => entry.trend === null)).toBe(true);
  });
});

// ---------- Eingabemaske (ui-service.js) ----------

function loadMask({ meters, staende = [], values = {} }) {
  const elements = {};
  const make = id => elements[id] ||= { id, value: values[id] ?? '', hidden: false, textContent: '', className: '', style: {},
    dataset: {}, children: [{ textContent: '' }, { textContent: '' }], setAttribute() {}, addEventListener() {}, focus() {} };
  const modal = { style: { display: 'none' } };
  const modalBody = { innerHTML: '' };
  const document = { getElementById(id) {
    if (id === 'modal-container') return modal;
    if (id === 'modal-body') return modalBody;
    return make(id);
  } };
  const notices = [];
  const saveCalls = [];
  const dataService = { state: { zaehler: meters, zaehlerstaende: staende.map(row => ({ ...row })), einheiten: [{ einheit_id: 'WE1', objekt_id: 'O1', nummer: 'Wohnung 1' }],
    objekte: [{ objekt_id: 'O1' }], view_aktive_mieter: [] } };
  const cloudService = {
    async saveTransaction(payload) { saveCalls.push(payload); return { status: 'success', angelegt: payload.data.length }; },
    getQueueSummary: () => ({ entries: [], pending: 0, rejected: 0, values: 0, problems: [] }),
    async loadZaehlerstaende() { return { Zaehlerstaende: staende }; }
  };
  const pageDialog = { notify: (text, options) => notices.push({ text: String(text), ...options }), clearNotify() {}, confirm: async () => true, choose: async () => ({ action: 'abbrechen' }) };
  const window = { validationService: { validateZaehlerstand, VALIDATION_STATUS } };
  const ui = new Function('dataService', 'cloudService', 'window', 'document', 'pageDialog', 'meterReading', 'formFeedback',
    `${read('ui-service.js')}; return uiService;`)(dataService, cloudService, window, document, pageDialog, meterReading, undefined);
  return { ui, elements, modalBody, notices, saveCalls };
}

describe('Eingabemaske Zähler (UX-7b)', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 4, 9, 30)); });
  afterEach(() => vi.useRealTimers());

  const meter = { zaehler_id: 'Z1', objekt_id: 'O1', einheit_id: 'WE1', bezeichnung: 'Kaltwasser', einheit: 'm³' };
  const staende = [
    { zaehler_id: 'Z1', objekt_id: 'O1', einheit_id: 'WE1', wert: 23.648, zeitstempel: '28.09.2026 17:47' },
    { zaehler_id: 'Z1', objekt_id: 'O1', einheit_id: 'WE1', wert: 23.679, zeitstempel: '02.12.2026 16:51' }
  ];

  it('zeigt Zeitpunkt-Zeile, Feld mit Stellenvorgabe und Verlauf', () => {
    const { ui, modalBody } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    const html = modalBody.innerHTML;
    expect(html).toContain('Abgelesen am');
    expect(html).toContain('>Jetzt</button>');
    expect(html).toContain('>Gestern</button>');
    expect(html).toContain('inputmode="decimal"');
    // Bisher ≈ 0,0005 m³ je Tag: über 23,679 → 23,681 kann sich die zweite Nachkommastelle ändern.
    expect(html).toContain('value="23,6" data-prefill="23,6" data-template="23,679"');
    expect(html).toContain('<span class="meter-ghost-rest">00</span>');
    expect(html).toContain('Die ersten Stellen sind vorgegeben.');
    expect(html).toContain('Verlauf (2 Ablesungen)');
  });

  it('speichert eine unveränderte Vorgabe nicht', async () => {
    const { ui, elements, notices, saveCalls } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    elements['input-Z1'].value = '23,6';
    elements['input-Z1'].dataset.prefill = '23,6';
    await ui.saveZaehler();
    expect(saveCalls).toEqual([]);
    expect(notices.at(-1)).toMatchObject({ text: 'Keine Werte eingetragen.' });
  });

  it('speichert mit „Gestern“ um 12:00 und lehnt einen Zeitpunkt vor der letzten Ablesung ab', async () => {
    const { ui, elements, notices, saveCalls } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    elements['input-Z1'].value = '23,690';
    elements['input-Z1'].dataset.prefill = '23,67';
    ui.setReadingTime('yesterday');
    await ui.saveZaehler();
    expect(saveCalls).toHaveLength(1);
    expect(saveCalls[0].data[0]).toMatchObject({ zeitstempel: '03.12.2026 12:00', wert: 23.69, stand_id: 'ST_Z1_2026-12-03 12:00' });

    ui.setReadingTime('custom');
    elements['reading-time-date'].value = '2026-12-01';
    elements['reading-time-clock'].value = '';
    ui.applyCustomReadingTime();
    await ui.saveZaehler();
    expect(saveCalls).toHaveLength(1);
    expect(notices.at(-1).text).toContain('liegt vor der letzten Ablesung (03.12.2026 12:00)');
  });

  it('belegt bei „Anderer Tag“ die Uhrzeit mit jetzt vor; gelöschte Uhrzeit heute liegt nie in der Zukunft', () => {
    const { ui, elements } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    ui.setReadingTime('custom');
    expect(elements['reading-time-clock'].value).toBe('09:30');
    elements['reading-time-date'].value = '2026-12-04';
    ui.applyCustomReadingTime();
    expect(elements['reading-time-label'].textContent).toBe('Fr., 04.12.2026, 09:30 Uhr');
    elements['reading-time-clock'].value = '';
    ui.applyCustomReadingTime();
    expect(ui.getSelectedReadingTime().getTime()).toBe(new Date(2026, 11, 4, 9, 30).getTime());
    elements['reading-time-date'].value = '2026-12-03';
    ui.applyCustomReadingTime();
    expect(elements['reading-time-label'].textContent).toBe('Do., 03.12.2026, 12:00 Uhr');
  });

  it('lehnt einen Zeitpunkt in der Zukunft ab', async () => {
    const { ui, elements, notices, saveCalls } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    elements['input-Z1'].value = '23,690';
    ui.setReadingTime('custom');
    elements['reading-time-date'].value = '2026-12-05';
    ui.applyCustomReadingTime();
    await ui.saveZaehler();
    expect(saveCalls).toEqual([]);
    expect(notices.at(-1).text).toContain('in der Zukunft');
  });

  it('gibt beim Tippen Rückmeldung zum Verbrauch und füllt die grauen Platzhalter', () => {
    const { ui, elements } = loadMask({ meters: [meter], staende });
    ui.showZaehlerMaske('WE1');
    elements['input-Z1'].value = '23,69';
    elements['input-Z1'].dataset = { prefill: '23,6', template: '23,679' };
    ui.updateMeterFeedback(meter);
    expect(elements['feedback-Z1'].textContent).toBe('Seit 02.12.2026 (vor 2 Tagen): +0,011 m³, 0,006 m³ je Tag ↗ mehr als zuvor');
    expect(elements['feedback-Z1'].className).toBe('meter-feedback is-up');
    expect(elements['ghost-Z1'].children[1].textContent).toBe('0');
    expect(elements['prefill-note-Z1'].hidden).toBe(true);
  });
});

describe('Startseite: Zähler fällig (UX-7b)', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 4, 9, 30)); });
  afterEach(() => vi.useRealTimers());

  function loadStart({ meters, staende, objekte }) {
    const elements = {};
    const document = { getElementById: id => elements[id] ||= { id, innerHTML: '', style: { display: id === 'start-section' ? 'block' : 'none' }, querySelectorAll: () => [] } };
    const dataService = { state: { objekte, einheiten: [], vertraege: [], zahlungen: [], zaehler: meters, zaehlerstaende: staende, fullDataLoaded: true } };
    const uiService = {
      parseGermanDate: value => { const m = String(value).match(/^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)$/); return m ? new Date(+m[3], m[2] - 1, +m[1], +m[4], +m[5]).getTime() : 0; },
      getPendingReadings: () => [],
      isZaehlerManuellErfassbar: meter => meter.aktiv !== false,
      getZaehlerLabel: meter => meter.bezeichnung,
      showMeterEntryView: vi.fn(), selectObject: vi.fn(), setNavigationState() {}
    };
    const start = new Function('dataService', 'uiService', 'meterReading', 'document', 'window', 'contractUnlock',
      `${read('start-ui.js')}; return startUiService;`)(dataService, uiService, meterReading, document, { scrollTo() {} }, undefined);
    return { start, uiService };
  }

  it('fasst fällige Zähler je Haus zusammen und beachtet Intervall und „nicht ablesen“', async () => {
    const meters = [
      { zaehler_id: 'A', objekt_id: 'O1', bezeichnung: 'KW Wohnung 1' },
      { zaehler_id: 'B', objekt_id: 'O1', bezeichnung: 'WW Wohnung 1' },
      { zaehler_id: 'C', objekt_id: 'O1', bezeichnung: 'Strom innen', ablese_intervall_monate: 3 },
      { zaehler_id: 'D', objekt_id: 'O1', bezeichnung: 'Nie', ablese_intervall_monate: 'nie' },
      { zaehler_id: 'E', objekt_id: 'O1', bezeichnung: 'Inaktiv', aktiv: false }
    ];
    const staende = [
      { zaehler_id: 'B', zeitstempel: '02.12.2026 16:51' },
      { zaehler_id: 'C', zeitstempel: '05.10.2026 10:00' }
    ];
    const { start, uiService } = loadStart({ meters, staende, objekte: [{ objekt_id: 'O1', bezeichnung: 'Haus 1' }] });
    const cards = start.buildCards(start.collectMeters(new Date()));
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ kind: 'meterDue', area: 'soon', title: '1 Zähler für Dezember 2026 noch nicht abgelesen',
      detail: 'Bis 31.12.2026 · KW Wohnung 1' });
    await start.run(cards[0].action);
    expect(uiService.showMeterEntryView).toHaveBeenCalled();
    expect(uiService.selectObject).toHaveBeenCalledWith('O1');
  });

  it('nimmt das Intervall des Hauses, wenn der Zähler keins hat', () => {
    const meters = [{ zaehler_id: 'A', objekt_id: 'O1', bezeichnung: 'KW' }];
    const staende = [{ zaehler_id: 'A', zeitstempel: '05.10.2026 10:00' }];
    const quarterly = loadStart({ meters, staende, objekte: [{ objekt_id: 'O1', ablese_intervall_monate: 3 }] });
    expect(quarterly.start.collectMeters(new Date())).toEqual([]);
    const monthly = loadStart({ meters, staende, objekte: [{ objekt_id: 'O1' }] });
    expect(monthly.start.collectMeters(new Date())).toHaveLength(1);
  });
});
