/* Reusable synthetic consumption data for the local Entenhausen environment. */
import { moreHousesMeters } from './mock-more-houses-fixtures.mjs';

const meters = [
  { zaehler_id: 'Z_TEST_STROM_1', objekt_id: 'TEST', einheit_id: 'TEST_WE_01', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 1', verbrauchsgruppe: 'Wohnungen' },
  { zaehler_id: 'Z_TEST_STROM_2', objekt_id: 'TEST', einheit_id: 'TEST_WE_02', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 2', verbrauchsgruppe: 'Wohnungen' },
  { zaehler_id: 'Z_TEST_STROM_3', objekt_id: 'TEST', einheit_id: 'TEST_WE_03', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 3', verbrauchsgruppe: 'Wohnungen' },
  { zaehler_id: 'Z_TEST_KW_1', objekt_id: 'TEST', einheit_id: 'TEST_WE_01', medium: 'Kaltwasser', einheit: 'm³', bezeichnung: 'Kaltwasser Wohnung 1', verbrauchsgruppe: 'Wohnungen' },
  { zaehler_id: 'Z_TEST_WW_1', objekt_id: 'TEST', einheit_id: 'TEST_WE_01', medium: 'Warmwasser', einheit: 'm³', bezeichnung: 'Warmwasser Wohnung 1', verbrauchsgruppe: 'Wohnungen' },
  { zaehler_id: 'Z_TEST_OEL_HAUPT', objekt_id: 'TEST', einheit_id: 'TEST_Allgemein', medium: 'Öl', einheit: 'l', bezeichnung: 'Heizöl Haupttank', verbrauchsgruppe: 'Allgemein' },
  ...moreHousesMeters
];

// base, readMonths und readCurrentMonth steuern nur die Erzeugung; ablese_intervall_monate bleibt als Spalte erhalten.
const sheetRow = ({ base, readMonths, readCurrentMonth, ...meter }) => meter;

const monthKey = (year, month) => `${year}-${String(month).padStart(2, '0')}`;

function monthlyValue(meter, year, month) {
  const seasonal = [1.18, 1.08, 1.02, 0.96, 0.9, 0.86, 0.82, 0.86, 0.94, 1.02, 1.1, 1.18][month - 1];
  const yearFactor = year === 2025 ? 0.96 : 1;
  const unitNumber = Number(String(meter.einheit_id).match(/(\d+)/)?.[1] || 1);
  const meterSeed = [...meter.zaehler_id].reduce((sum, character) => sum + character.charCodeAt(0), 0);
  const apartmentFactor = 0.9 + ((unitNumber * 17 + meterSeed) % 23) / 100;
  const monthlyVariation = 0.96 + ((month * 13 + unitNumber * 7 + meterSeed) % 9) / 100;
  const base = meter.base ? meter.base
    : meter.zaehler_id.includes('STROM_1') ? 320
    : meter.zaehler_id.includes('STROM_2') ? 285
      : meter.zaehler_id.includes('STROM_3') ? 260
        : meter.zaehler_id.includes('KW_1') ? 5.2
          : meter.zaehler_id.includes('WW_1') ? 3.6
            : 210;
  return Math.round(base * seasonal * yearFactor * apartmentFactor * monthlyVariation * 100) / 100;
}

/**
 * Erzeugt Verbrauch und Stände ab Januar 2025 bis zum Vormonat von `now` (Stand jeweils am 28.).
 * Zähler mit readCurrentMonth bekommen zusätzlich einen Stand am 1. des laufenden Monats, damit
 * sie zu jedem Datum als abgelesen gelten. Zählerstände laufen über die Jahre weiter.
 */
export function createMockConsumptionData(now = new Date()) {
  const currentYear = Math.max(2026, now.getFullYear());
  const years = Array.from({ length: currentYear - 2025 + 1 }, (_, index) => 2025 + index);
  const lastMonthOf = year => (year < now.getFullYear() ? 12 : year === now.getFullYear() ? now.getMonth() : 0);
  const monthly = [];
  const annual = [];
  const audits = [];
  const balances = [];
  const readings = [];

  meters.forEach(meter => {
    let total = 0;
    years.forEach(year => {
      const lastMonth = lastMonthOf(year);
      if (lastMonth < 1) return;
      const rows = [];
      for (let month = 1; month <= lastMonth; month++) {
        if (meter.zaehler_id === 'Z_TEST_WW_1' && year === 2026 && month === 4) continue;
        const value = monthlyValue(meter, year, month);
        const row = {
          ...sheetRow(meter),
          jahr: year,
          monat: monthKey(year, month),
          verbrauch_monat: value,
          status: meter.zaehler_id === 'Z_TEST_STROM_3' && year === 2026 && month === 5 ? 'PRUEFEN' : 'OK',
          quelle: 'Mock-Fixture'
        };
        monthly.push(row);
        rows.push(row);
        total += value;
        if (!meter.readMonths || meter.readMonths.includes(month)) readings.push({
          stand_id: `ST_${meter.zaehler_id}_${year}_${String(month).padStart(2, '0')}`,
          objekt_id: meter.objekt_id,
          einheit_id: meter.einheit_id,
          zaehler_id: meter.zaehler_id,
          zeitstempel: `${year}-${String(month).padStart(2, '0')}-28 12:00`,
          wert: Math.round(total * 100) / 100,
          quelle: 'Mock-Fixture'
        });
      }
      const yearTotal = rows.reduce((sum, row) => sum + row.verbrauch_monat, 0);
      annual.push({
        ...sheetRow(meter),
        jahr: year,
        verbrauch_jahr: Math.round(yearTotal * 100) / 100,
        verbrauch_monat_durchschnitt: Math.round((yearTotal / rows.length) * 100) / 100,
        anzahl_monate_mit_verbrauch: rows.length,
        status: rows.some(row => row.status !== 'OK') ? 'PRUEFEN' : 'OK',
        quelle: 'Mock-Fixture'
      });
    });
    if (meter.readCurrentMonth) {
      const year = now.getFullYear();
      const month = now.getMonth() + 1;
      readings.push({
        stand_id: `ST_${meter.zaehler_id}_${year}_${String(month).padStart(2, '0')}_01`,
        objekt_id: meter.objekt_id,
        einheit_id: meter.einheit_id,
        zaehler_id: meter.zaehler_id,
        zeitstempel: `${monthKey(year, month)}-01 00:01`,
        wert: Math.round(total * 100) / 100,
        quelle: 'Mock-Fixture'
      });
    }
  });

  audits.push({
    objekt_id: 'TEST', einheit_id: 'TEST_WE_03', zaehler_id: 'Z_TEST_STROM_3', medium: 'Strom', jahr: 2026,
    status: 'PRUEFEN', plausibilitaet_status: 'WARNUNG', hinweis: 'Mai liegt deutlich über dem üblichen Monatswert. Bitte Rohablesung prüfen.',
    readings_count: 11, intervalle_count: 10, monatszeilen: 11
  });
  audits.push({
    objekt_id: 'TEST', einheit_id: 'TEST_WE_01', zaehler_id: 'Z_TEST_WW_1', medium: 'Warmwasser', jahr: 2026,
    status: 'KEINE_ABLESUNG', plausibilitaet_status: 'INFO', hinweis: 'Für April liegt keine Rohablesung vor.',
    readings_count: 10, intervalle_count: 9, monatszeilen: 10
  });

  const groups = [...new Set(annual.map(row => [row.objekt_id, row.medium, row.einheit, row.verbrauchsgruppe].join('|')))].map(key => key.split('|'));
  const yearsWithData = years.filter(year => annual.some(row => row.jahr === year));
  groups.forEach(([objektId, medium, einheit, gruppe]) => yearsWithData.forEach(year => {
    const rows = annual.filter(row => row.objekt_id === objektId && row.medium === medium && row.einheit === einheit && row.verbrauchsgruppe === gruppe && row.jahr === year);
    balances.push({ objekt_id: objektId, jahr: year, medium, einheit, verbrauchsgruppe: gruppe, bezeichnung: `${medium} · ${gruppe}`, verbrauch_jahr: Math.round(rows.reduce((sum, row) => sum + Number(row.verbrauch_jahr || 0), 0) * 100) / 100, status: 'OK', quelle: 'Mock-Fixture' });
  }));

  return {
    zaehler: meters.map(meter => ({ ...sheetRow(meter), aktiv: true, erfassbar: true })),
    zaehlerstaende: readings,
    _view_verbrauch_monat: monthly,
    _view_verbrauch_jahr: annual,
    _view_verbrauch_audit: audits,
    _view_verbrauch_bilanz_jahr: balances
  };
}
