import { describe, expect, it } from 'vitest';
import { createMockConsumptionData } from '../tools/mock-consumption-fixtures.mjs';
import { baselineRentalFixture, tenantChangeFixture } from '../tools/mock-rental-fixtures.mjs';
import { createMoreHousesFixture } from '../tools/mock-more-houses-fixtures.mjs';
import { createDatedMockFixtures } from '../tools/mock-dated-fixtures.mjs';

describe('synthetische Mock-Fixtures', () => {
  it('liefert drei Häuser mit stimmigen Einheiten, Verträgen und Zählern', () => {
    const now = new Date(2026, 11, 4, 9);
    const moreHousesFixture = createMoreHousesFixture(now);
    const objectIds = new Set(['TEST', ...moreHousesFixture.objekte.map(row => row.objekt_id)]);
    expect(objectIds.size).toBe(3);
    const units = new Map(moreHousesFixture.einheiten.map(row => [row.einheit_id, row]));
    moreHousesFixture.vertraege.forEach(contract => expect(units.has(contract.einheit_id)).toBe(true));
    const contracts = new Set(moreHousesFixture.vertraege.map(row => row.vertrag_id));
    moreHousesFixture.zahlungen.forEach(row => expect(contracts.has(row.vertrag_id)).toBe(true));
    expect(moreHousesFixture.zahlungen.some(row => row.vertrag_id === 'TEST2_V1' && row.mietmonat === '2026-11')).toBe(false);

    const consumption = createMockConsumptionData(now);
    const meters = consumption.zaehler.filter(row => row.objekt_id !== 'TEST');
    expect(new Set(meters.map(row => row.objekt_id))).toEqual(new Set(['TEST2', 'TEST3']));
    meters.forEach(meter => {
      expect(units.has(meter.einheit_id)).toBe(true);
      ['base', 'readMonths', 'readCurrentMonth'].forEach(key => expect(meter).not.toHaveProperty(key));
    });
    const quarterly = consumption.zaehlerstaende.filter(row => row.zaehler_id === 'Z_TEST2_KW_HAUS').map(row => row.zeitstempel.slice(0, 7));
    expect(quarterly.slice(-2)).toEqual(['2026-07', '2026-10']);
    // „nie“ heißt nicht ablesen: keine Stände.
    expect(consumption.zaehlerstaende.filter(row => row.zaehler_id === 'Z_TEST2_STROM_ALLG')).toEqual([]);
  });

  it('erzeugt die Zustände der weiteren Häuser relativ zum Datum (TEST3 bleibt erledigt)', () => {
    [new Date(2026, 11, 4, 9), new Date(2027, 0, 15, 9), new Date(2027, 6, 2, 9)].forEach(now => {
      const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const fixture = createMoreHousesFixture(now);
      ['TEST2_V2', 'TEST3_V1', 'TEST3_V2'].forEach(id =>
        expect(fixture.zahlungen.some(row => row.vertrag_id === id && row.mietmonat === key)).toBe(true));
      fixture.vertraege.filter(row => row.vertrag_id.startsWith('TEST3')).forEach(row => {
        const months = (now.getFullYear() - Number(row.start_datum.slice(0, 4))) * 12 + now.getMonth() + 1 - Number(row.start_datum.slice(5, 7));
        expect(months).toBeLessThan(12);
      });
      const consumption = createMockConsumptionData(now);
      ['Z_TEST3_STROM_1', 'Z_TEST3_KW_1', 'Z_TEST3_STROM_2'].forEach(id =>
        expect(consumption.zaehlerstaende.some(row => row.zaehler_id === id && row.zeitstempel.startsWith(key))).toBe(true));
      // Stände steigen über den Jahreswechsel weiter.
      const strom = consumption.zaehlerstaende.filter(row => row.zaehler_id === 'Z_TEST_STROM_1').map(row => row.wert);
      strom.slice(1).forEach((value, index) => expect(value).toBeGreaterThan(strom[index]));
    });
  });

  it('erzeugt Zahlungen und Zählerstände mit demselben Stichtag, auch am Monatswechsel', () => {
    [new Date(2026, 10, 30, 23, 59, 59, 999), new Date(2026, 11, 1, 0, 0, 0, 0), new Date(2026, 11, 31, 23, 59, 59, 999)].forEach(now => {
      const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const { mockNow, consumptionFixture, moreHousesFixture } = createDatedMockFixtures(now);
      expect(mockNow.getTime()).toBe(now.getTime());
      // Letzter Mietmonat der Zahlungen = Monat des aktuellen TEST3-Stands = Stichtag.
      const lastPaidMonth = moreHousesFixture.zahlungen.filter(row => row.vertrag_id === 'TEST3_V1').map(row => row.mietmonat).sort().at(-1);
      const currentReading = consumptionFixture.zaehlerstaende.filter(row => row.zaehler_id === 'Z_TEST3_STROM_1').map(row => row.zeitstempel).sort().at(-1);
      expect(lastPaidMonth).toBe(key);
      expect(currentReading.slice(0, 7)).toBe(key);
      expect(moreHousesFixture).toEqual(createMoreHousesFixture(now));
      expect(consumptionFixture).toEqual(createMockConsumptionData(now));
    });
  });

  it('liefert Verbrauchsdaten für alle unterstützten Medien und Jahre', () => {
    const fixture = createMockConsumptionData(new Date(2026, 11, 4, 9));
    expect(fixture._view_verbrauch_monat.length).toBeGreaterThan(100);
    expect(new Set(fixture._view_verbrauch_monat.map(row => row.medium))).toEqual(new Set(['Strom', 'Kaltwasser', 'Warmwasser', 'Öl']));
    expect(new Set(fixture._view_verbrauch_jahr.map(row => row.jahr))).toEqual(new Set([2025, 2026]));
    expect(fixture._view_verbrauch_audit.length).toBeGreaterThan(0);
    expect(fixture._view_verbrauch_bilanz_jahr.length).toBeGreaterThan(0);
  });

  it('bildet einen Mieterwechsel über zwei Verträge derselben Einheit ab', () => {
    const [previous, current] = tenantChangeFixture.vertraege;
    expect(previous.einheit_id).toBe(current.einheit_id);
    expect(previous.end_datum).toBe('2026-05-31');
    expect(current.start_datum).toBe('2026-06-01');
    expect(previous.aktiv).toBe(false);
    expect(current.aktiv).toBe(true);

    const oldPayments = tenantChangeFixture.zahlungen.filter(row => row.vertrag_id === previous.vertrag_id);
    const newPayments = tenantChangeFixture.zahlungen.filter(row => row.vertrag_id === current.vertrag_id);
    expect(oldPayments.filter(row => row.art === 'Miete').map(row => row.mietmonat)).toEqual([
      '2025-06', '2025-07', '2025-08', '2025-09', '2025-10', '2025-11', '2025-12',
      '2026-01', '2026-02', '2026-03', '2026-04', '2026-05'
    ]);
    expect(newPayments.map(row => row.mietmonat).filter(Boolean)).toEqual(['2026-06', '2026-07', '2026-08']);
    expect(tenantChangeFixture.activeViewRow.vertrag_id).toBe(current.vertrag_id);
    expect(tenantChangeFixture.vertragsparteien).toEqual(expect.arrayContaining([
      expect.objectContaining({ vertrag_id: previous.vertrag_id, person_id: 'P8' }),
      expect.objectContaining({ vertrag_id: current.vertrag_id, person_id: 'P9' })
    ]));

    expect(tenantChangeFixture.negativeCases.gap[0].end_datum < tenantChangeFixture.negativeCases.gap[1].start_datum).toBe(true);
    expect(tenantChangeFixture.negativeCases.overlap[0].end_datum >= tenantChangeFixture.negativeCases.overlap[1].start_datum).toBe(true);
    expect(tenantChangeFixture.negativeCases.midMonth[0].end_datum).toBe('2026-06-14');
    expect(tenantChangeFixture.negativeCases.midMonth[1].start_datum).toBe('2026-06-15');
  });

  it('hält den Entenhausen-Grundbestand über 2025 und 2026 konsistent', () => {
    const rentedUnits = baselineRentalFixture.vertraege
      .filter(contract => contract.soll_gesamt > 0)
      .map(contract => contract.einheit_id);
    const coveredBy2025 = baselineRentalFixture.einheiten.map(unit => unit.einheit_id);
    const rentMonths = new Set(baselineRentalFixture.zahlungen.map(row => row.mietmonat));

    expect(new Set(rentedUnits)).toEqual(new Set(['TEST_WE_01', 'TEST_WE_02', 'TEST_WE_03', 'TEST_WE_04', 'TEST_WE_05', 'TEST_WE_06']));
    expect(new Set(coveredBy2025)).toEqual(new Set(['TEST_WE_01', 'TEST_WE_02', 'TEST_WE_03', 'TEST_WE_04', 'TEST_WE_05', 'TEST_WE_06', 'TEST_WE_07']));
    expect(rentMonths.has('2025-01')).toBe(true);
    expect(rentMonths.has('2025-12')).toBe(true);
    expect(baselineRentalFixture.zahlungen).toEqual(expect.arrayContaining([
      expect.objectContaining({ vertrag_id: 'TEST_V3', mietmonat: '2025-07', betrag: 300 }),
      expect.objectContaining({ vertrag_id: 'TEST_V5', mietmonat: '2025-02', betrag: 600 })
    ]));
    expect(tenantChangeFixture.zahlungen).toEqual(expect.arrayContaining([
      expect.objectContaining({ vertrag_id: 'TEST_V8_ALT', mietmonat: '2025-06', betrag: 700 }),
      expect.objectContaining({ vertrag_id: 'TEST_V8_ALT', mietmonat: '2025-12', betrag: 700 })
    ]));
  });
});
