/*
 * Zwei weitere synthetische Häuser für die lokale Entenhausen-Umgebung, damit Funktionen
 * „je Haus“ (Startseite, Zahlungen, Zähler) mit mehr als einem Haus geprüft werden können.
 * Zahlungen, Vertragsbeginne und Stände entstehen relativ zum Datum `now` (Standard: heute),
 * damit die Zustände unten an jedem Tag gelten und nicht nur im Dezember 2026.
 *
 * TEST2 · Gänsehausen: hat offene Punkte
 *   - Gundel Gaukeley (TEST2_V1) hat November 2026 nicht bezahlt → Rückstand
 *   - Franz Gans (TEST2_V2) zahlt pünktlich bis zum laufenden Monat
 *   - Wohnung 3 steht leer
 *   - Strom Wohnung 1 und 2 monatlich, Stand jeweils am 28. → im laufenden Monat fällig
 *   - Kaltwasser Haus alle 3 Monate, Stand Ende Jan/Apr/Jul/Okt → nur im ersten Quartalsmonat fällig
 *   - Strom Treppenhaus mit `nie` → wird nicht abgelesen und hat darum auch keine Stände
 * TEST3 · Quakenbrück: alles erledigt
 *   - Haus-Intervall 12 Monate; Zähler mit Stand am 1. des laufenden Monats
 *   - Verträge begannen vor 9 bzw. 5 Monaten (keine Mieterhöhung prüfbar), bezahlt bis zum laufenden Monat
 */

const payment = (zahlung_id, vertrag_id, mietmonat, betrag, datum, art = 'Miete') => ({
  zahlung_id, vertrag_id, mietmonat, betrag, datum, art
});

const monthKeyOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
const monthsBefore = (now, months) => new Date(now.getFullYear(), now.getMonth() - months, 1);

const monthly = (prefix, vertragId, from, to, amount, skip = []) => {
  const rows = [];
  let [year, month] = from.split('-').map(Number);
  const [toYear, toMonth] = to.split('-').map(Number);
  while (year < toYear || (year === toYear && month <= toMonth)) {
    const key = `${year}-${String(month).padStart(2, '0')}`;
    if (!skip.includes(key)) rows.push(payment(`${prefix}_${key.replace('-', '_')}`, vertragId, key, amount, `${key}-01`));
    month++;
    if (month > 12) { month = 1; year++; }
  }
  return rows;
};

// Zähler für mock-consumption-fixtures: base = Verbrauch je Monat, readMonths = Ablesemonate
// (fehlt = jeden Monat, [] = nie), readCurrentMonth = zusätzlicher Stand am 1. des laufenden Monats.
export const moreHousesMeters = [
  { zaehler_id: 'Z_TEST2_STROM_1', objekt_id: 'TEST2', einheit_id: 'TEST2_WE_01', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 1', verbrauchsgruppe: 'Wohnungen', base: 240 },
  { zaehler_id: 'Z_TEST2_STROM_2', objekt_id: 'TEST2', einheit_id: 'TEST2_WE_02', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 2', verbrauchsgruppe: 'Wohnungen', base: 275 },
  { zaehler_id: 'Z_TEST2_KW_HAUS', objekt_id: 'TEST2', einheit_id: 'TEST2_Allgemein', medium: 'Kaltwasser', einheit: 'm³', bezeichnung: 'Kaltwasser Haus', verbrauchsgruppe: 'Allgemein', base: 11.5, ablese_intervall_monate: 3, readMonths: [1, 4, 7, 10] },
  { zaehler_id: 'Z_TEST2_STROM_ALLG', objekt_id: 'TEST2', einheit_id: 'TEST2_Allgemein', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Treppenhaus', verbrauchsgruppe: 'Allgemein', base: 35, ablese_intervall_monate: 'nie', readMonths: [] },
  { zaehler_id: 'Z_TEST3_STROM_1', objekt_id: 'TEST3', einheit_id: 'TEST3_WE_01', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 1', verbrauchsgruppe: 'Wohnungen', base: 300, readMonths: [6], readCurrentMonth: true },
  { zaehler_id: 'Z_TEST3_KW_1', objekt_id: 'TEST3', einheit_id: 'TEST3_WE_01', medium: 'Kaltwasser', einheit: 'm³', bezeichnung: 'Kaltwasser Wohnung 1', verbrauchsgruppe: 'Wohnungen', base: 4.8, readMonths: [6], readCurrentMonth: true },
  { zaehler_id: 'Z_TEST3_STROM_2', objekt_id: 'TEST3', einheit_id: 'TEST3_WE_02', medium: 'Strom', einheit: 'kWh', bezeichnung: 'Strom Wohnung 2', verbrauchsgruppe: 'Wohnungen', base: 210, readMonths: [6, 11], readCurrentMonth: true }
];

export function createMoreHousesFixture(now = new Date()) {
  const current = monthKeyOf(now);
  const test3Start1 = monthKeyOf(monthsBefore(now, 9));
  const test3Start2 = monthKeyOf(monthsBefore(now, 5));
  return {
    objekte: [
      { objekt_id: 'TEST2', bezeichnung: 'TEST2 · Gänsehausen', ablese_intervall_monate: '' },
      { objekt_id: 'TEST3', bezeichnung: 'TEST3 · Quakenbrück', ablese_intervall_monate: 12 }
    ],
    einheiten: [
      { einheit_id: 'TEST2_WE_01', objekt_id: 'TEST2', typ: 'Wohnung', nummer: 'Wohnung 1' },
      { einheit_id: 'TEST2_WE_02', objekt_id: 'TEST2', typ: 'Wohnung', nummer: 'Wohnung 2' },
      { einheit_id: 'TEST2_WE_03', objekt_id: 'TEST2', typ: 'Wohnung', nummer: 'Wohnung 3' },
      { einheit_id: 'TEST2_Allgemein', objekt_id: 'TEST2', typ: 'Allgemein', nummer: 'Allgemein' },
      { einheit_id: 'TEST3_WE_01', objekt_id: 'TEST3', typ: 'Wohnung', nummer: 'Wohnung 1' },
      { einheit_id: 'TEST3_WE_02', objekt_id: 'TEST3', typ: 'Wohnung', nummer: 'Wohnung 2' },
      { einheit_id: 'TEST3_Allgemein', objekt_id: 'TEST3', typ: 'Allgemein', nummer: 'Allgemein' }
    ],
    personen: [
      { person_id: 'P21', vorname: 'Gundel', name: 'Gaukeley' },
      { person_id: 'P22', vorname: 'Franz', name: 'Gans' },
      { person_id: 'P31', vorname: 'Primus', name: 'von Quack' },
      { person_id: 'P32', vorname: 'Klaas', name: 'Klever' }
    ],
    vertraege: [
      { vertrag_id: 'TEST2_V1', einheit_id: 'TEST2_WE_01', hauptperson_id: 'P21', start_datum: '2025-04-01', aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 480, soll_nebenkosten: 140, soll_gesamt: 620, kaution_soll: 1440, kaution_ist: 1440, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 },
      { vertrag_id: 'TEST2_V2', einheit_id: 'TEST2_WE_02', hauptperson_id: 'P22', start_datum: '2025-01-01', aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 560, soll_nebenkosten: 160, soll_gesamt: 720, kaution_soll: 1680, kaution_ist: 1680, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 },
      { vertrag_id: 'TEST3_V1', einheit_id: 'TEST3_WE_01', hauptperson_id: 'P31', start_datum: `${test3Start1}-01`, aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 900, soll_nebenkosten: 220, soll_gesamt: 1120, kaution_soll: 2700, kaution_ist: 2700, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 },
      { vertrag_id: 'TEST3_V2', einheit_id: 'TEST3_WE_02', hauptperson_id: 'P32', start_datum: `${test3Start2}-01`, aktiv: true, mietmodell: 'Kalt+NK', erhoehungs_typ: 'Normal', soll_kaltmiete: 650, soll_nebenkosten: 180, soll_gesamt: 830, kaution_soll: 1950, kaution_ist: 1950, zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3 }
    ],
    vertragsparteien: [
      { vertrag_id: 'TEST2_V1', person_id: 'P21', rolle: 'Hauptmieter', ordnet: 1 },
      { vertrag_id: 'TEST2_V2', person_id: 'P22', rolle: 'Hauptmieter', ordnet: 1 },
      { vertrag_id: 'TEST3_V1', person_id: 'P31', rolle: 'Hauptmieter', ordnet: 1 },
      { vertrag_id: 'TEST3_V2', person_id: 'P32', rolle: 'Hauptmieter', ordnet: 1 }
    ],
    zahlungen: [
      ...monthly('GUNDEL', 'TEST2_V1', '2025-04', current, 620, ['2026-11']),
      ...monthly('FRANZ', 'TEST2_V2', '2025-01', current, 720),
      ...monthly('PRIMUS', 'TEST3_V1', test3Start1, current, 1120),
      ...monthly('KLAAS', 'TEST3_V2', test3Start2, current, 830)
    ],
    activeViewRows: [
      { objekt_id: 'TEST2', einheit_id: 'TEST2_WE_01', vertrag_id: 'TEST2_V1', mieter_name: 'Gundel Gaukeley', soll_gesamt: 620 },
      { objekt_id: 'TEST2', einheit_id: 'TEST2_WE_02', vertrag_id: 'TEST2_V2', mieter_name: 'Franz Gans', soll_gesamt: 720 },
      { objekt_id: 'TEST2', einheit_id: 'TEST2_WE_03', vertrag_id: '', mieter_name: 'Leerstand', soll_gesamt: 0 },
      { objekt_id: 'TEST3', einheit_id: 'TEST3_WE_01', vertrag_id: 'TEST3_V1', mieter_name: 'Primus von Quack', soll_gesamt: 1120 },
      { objekt_id: 'TEST3', einheit_id: 'TEST3_WE_02', vertrag_id: 'TEST3_V2', mieter_name: 'Klaas Klever', soll_gesamt: 830 }
    ]
  };
}
