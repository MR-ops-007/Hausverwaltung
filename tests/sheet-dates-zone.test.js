import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * Datumsregel unabhängig von der Zeitzone der Laufzeit (ab 4.8.25). `npm test` führt diese Datei
 * zweimal aus: mit TZ=Europe/Berlin und mit TZ=America/New_York. Alle Erwartungen gelten in
 * beiden Läufen gleich; Eingaben sind Text oder ISO-Zeitpunkte (UTC), nie lokale `new Date(y, m, d)`.
 */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const sheetDatesSource = readFileSync(new URL('../apps-script/SheetDates.js', import.meta.url), 'utf8');
const dates = new Function(`${sheetDatesSource}; return sheetDates;`)();

function ui(state = {}) {
  const source = readFileSync(new URL('../ui-service.js', import.meta.url), 'utf8');
  return new Function('dataService', 'sheetDates', `${source}; return uiService;`)({ state }, dates);
}

describe(`SheetDates ohne Laufzeit-Zeitzone (Lauf: ${zone})`, () => {
  it('liest Text ohne Zone als Uhrzeit in Europe/Berlin', () => {
    expect(dates.parse('30.11.2026 20:59').toISOString()).toBe('2026-11-30T19:59:00.000Z');
    expect(dates.parse('2026-07-01 08:15:30').toISOString()).toBe('2026-07-01T06:15:30.000Z'); // Sommerzeit
    expect(dates.parse('2027-01-31').toISOString()).toBe('2027-01-30T23:00:00.000Z');
    expect(dates.parse('31.01.2027').toISOString()).toBe('2027-01-30T23:00:00.000Z');
  });

  it('lässt ISO-Zeitpunkte (UTC) aus Sheets-Datumszellen unverändert', () => {
    // Apps Script liefert Datumszellen im JSON als UTC-Zeitpunkt; Mitternacht Berlin ist 22:00 oder 23:00 UTC.
    expect(dates.parse('2026-05-31T22:00:00.000Z').toISOString()).toBe('2026-05-31T22:00:00.000Z');
    expect(dates.dateKey('2026-05-31T22:00:00.000Z')).toBe('2026-06-01');
    expect(dates.dateKey('2026-12-31T23:00:00.000Z')).toBe('2027-01-01');
    expect(dates.display('2026-12-31T23:00:00.000Z', 'date')).toBe('01.01.2027');
    expect(dates.display('2026-11-30T19:59:02.735Z', 'timestamp')).toBe('30.11.2026 20:59');
    expect(dates.timestampKey('2026-03-29T01:30:00Z')).toBe('2026-03-29 03:30:00');
  });

  it('schreibt ein Datum als Mitternacht in Europe/Berlin', () => {
    expect(dates.toCell('2026-03-29', 'date').toISOString()).toBe('2026-03-28T23:00:00.000Z'); // Tag der Umstellung
    expect(dates.toCell('2026-05-30T22:00:00.000Z', 'date').toISOString()).toBe('2026-05-30T22:00:00.000Z');
    expect(dates.toCell('2026-05-31T05:00:00.000Z', 'date').toISOString()).toBe('2026-05-30T22:00:00.000Z');
  });

  it('behandelt die Sommerzeitumstellung wie eine Laufzeit auf Europe/Berlin', () => {
    expect(dates.parse('29.03.2026 02:30')).toBeNull(); // Lücke: diese Uhrzeit gibt es nicht
    expect(dates.instant(2026, 3, 29, 3, 0).toISOString()).toBe('2026-03-29T01:00:00.000Z');
    // Rückstellung: 02:30 kommt zweimal vor; es gilt die frühere (Sommerzeit).
    expect(dates.instant(2026, 10, 25, 2, 30).toISOString()).toBe('2026-10-25T00:30:00.000Z');
    expect(dates.instant(2026, 10, 25, 3, 0).toISOString()).toBe('2026-10-25T02:00:00.000Z');
    expect(dates.instant(2026, 2, 29)).toBeNull();
    expect(dates.instant(2028, 2, 29).toISOString()).toBe('2028-02-28T23:00:00.000Z');
  });
});

describe(`Datumshelfer der Oberfläche (Lauf: ${zone})`, () => {
  it('parseGermanDate liefert denselben Zeitpunkt wie die Datumsregel', () => {
    const service = ui();
    expect(service.parseGermanDate('30.10.2026 09:00')).toBe(Date.parse('2026-10-30T08:00:00Z'));
    expect(service.parseGermanDate('30.10.2026 09:00:15')).toBe(Date.parse('2026-10-30T08:00:15Z'));
    expect(service.parseGermanDate('2026-10-30T08:00:00.000Z')).toBe(Date.parse('2026-10-30T08:00:00Z'));
    expect(service.parseGermanDate(new Date('2026-10-30T08:00:00Z'))).toBe(Date.parse('2026-10-30T08:00:00Z'));
    expect(service.parseGermanDate('')).toBe(0);
    expect(service.parseGermanDate('unbekannt')).toBe(0);
    expect(service.parseGermanDate(new Date(NaN))).toBe(0);
  });

  it('zeigt Datum und Zeitstempel in Europe/Berlin', () => {
    const service = ui();
    expect(service.formatGermanDateOnly('2026-12-31T23:00:00.000Z')).toBe('01.01.2027');
    expect(service.formatGermanDateOnly(new Date('2026-05-31T22:00:00Z'))).toBe('01.06.2026');
    expect(service.formatGermanDateOnly('31.01.2027')).toBe('31.01.2027');
    expect(service.formatGermanDateOnly('')).toBe('');
    expect(service.formatGermanTimestamp(new Date('2026-11-30T19:59:40Z'))).toBe('30.11.2026 20:59');
    expect(service.formatReadingTimestamp('2026-07-01T06:15:00.000Z')).toBe('01.07.2026 08:15');
    expect(service.formatReadingTimestamp('30.11.2026 20:59')).toBe('30.11.2026 20:59');
    expect(service.formatReadingTimestamp('frei')).toBe('frei');
  });

  it('leitet Jahre aus Zählerständen in Europe/Berlin ab (Silvester als UTC-Zeitpunkt)', () => {
    const service = ui({ zaehlerstaende: [
      { zeitstempel: '2026-12-31T23:30:00.000Z' }, // 01.01.2027 00:30 in Berlin
      { zeitstempel: '15.06.2025 10:00' },
      { zeitstempel: '' }
    ] });
    expect(service.getAvailableConsumptionYears()).toEqual(['2027', '2025']);
  });

  it('bildet Verbrauchszeiträume als Kalendermonate und -jahre in Europe/Berlin', () => {
    const service = ui();
    const month = service.getConsumptionMonthRowDateRange({ monat: '2026-02' });
    expect(month.start.toISOString()).toBe('2026-01-31T23:00:00.000Z');
    expect(month.end.toISOString()).toBe('2026-02-28T22:59:59.999Z');
    const december = service.getConsumptionMonthRowDateRange({ monat: '2026-12' });
    expect(december.end.toISOString()).toBe('2026-12-31T22:59:59.999Z');
    const year = service.getConsumptionMonthRowDateRange({ jahr: 2026 });
    expect([year.start.toISOString(), year.end.toISOString()]).toEqual(['2025-12-31T23:00:00.000Z', '2026-12-31T22:59:59.999Z']);
    const fromCells = service.getConsumptionMonthRowDateRange({ start_datum: '2026-02-28T23:00:00.000Z', end_datum: '2026-03-30T22:00:00.000Z' });
    expect(service.getConsumptionPeriodDisplay({ anzahl_monate_mit_verbrauch: 1 }, [{ monat: '2026-03', start_datum: '2026-02-28T23:00:00.000Z', end_datum: '2026-03-30T22:00:00.000Z' }]).rangeText)
      .toBe('Quellintervalle: 01.03.2026 - 31.03.2026');
    expect(fromCells.start.toISOString()).toBe('2026-02-28T23:00:00.000Z');
  });

  it('rechnet die laufende Nutzung ab Einzug mit Berliner Kalendertagen', () => {
    const service = ui({ view_aktive_mieter: [{ einheit_id: 'WE1', start_datum: '2025-03-31T22:00:00.000Z' }] });
    service.toDashboardNumber = value => (value === '' || value === null || value === undefined ? null : Number(value));
    const usage = service.getConsumptionRunningUsage({ einheit_id: 'WE1', jahr: 2025 },
      [{ monat: '2025-04', verbrauch_monat: 30 }], 2025);
    expect(usage.isPartial).toBe(true);
    expect(usage.note).toBe('unterjährig · ab Einzug 01.04.2025');
    expect(usage.rangeText).toBe('01.04.2025 - 31.12.2025');
    expect(usage.value).toBeCloseTo(30);
  });
});
