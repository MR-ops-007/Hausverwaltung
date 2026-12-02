import { backendCode } from './helpers/backend-code.js';
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

// Datumsregel (apps-script/SheetDates.js): Datum als echtes Datum `dd.MM.yyyy`, Zeitpunkt als
// echtes Datum `dd.MM.yyyy HH:mm:ss`, Monate bleiben Text. `sheetDates` kommt aus tests/setup.

const read = name => readFileSync(new URL(`../apps-script/${name}`, import.meta.url), 'utf8');
const contractService = new Function(`${read('ContractService.js')}; return contractService;`)();

describe('SheetDates: Lesen, Schlüssel und Anzeige', () => {
  it('liest alle bisher gespeicherten Formen als denselben Zeitpunkt', () => {
    const forms = ['30.11.2026 20:59', '30.11.2026 20:59:00', '2026-11-30 20:59:00', '2026-11-30T19:59:00.000Z',
      new Date(2026, 10, 30, 20, 59)];
    forms.forEach(value => expect(sheetDates.timestampKey(value)).toBe('2026-11-30 20:59:00'));
    ['2027-01-31', '31.01.2027', '2027-01-30T23:00:00.000Z', new Date(2027, 0, 31)]
      .forEach(value => expect(sheetDates.dateKey(value)).toBe('2027-01-31'));
  });

  it('lässt Leeres, Unlesbares und ungültige Kalendertage unverändert', () => {
    ['', null, undefined, 'unbekannt', '2023-13-40', '31.02.2026', '2026-05'].forEach(value => {
      expect(sheetDates.parse(value)).toBeNull();
      expect(sheetDates.toCell(value, 'date')).toBe(value);
      expect(sheetDates.toCell(value, 'timestamp')).toBe(value);
    });
  });

  it('schreibt ein Datum als lokale Mitternacht und einen Zeitpunkt unverändert', () => {
    const day = sheetDates.toCell('2026-03-29', 'date'); // Tag der Sommerzeitumstellung
    expect([day.getFullYear(), day.getMonth(), day.getDate(), day.getHours()]).toEqual([2026, 2, 29, 0]);
    expect(sheetDates.dateKey(sheetDates.toCell('2026-05-30T22:00:00.000Z', 'date'))).toBe('2026-05-31');
    const instant = sheetDates.toCell('2026-11-30T19:59:02.735Z', 'timestamp');
    expect(instant.toISOString()).toBe('2026-11-30T19:59:02.735Z');
    expect(sheetDates.toCell('2026-11-30', 'text')).toBe('2026-11-30');
  });

  it('zeigt deutsch an, auch für UTC-Zeitpunkte aus dem JSON', () => {
    expect(sheetDates.display('2026-11-30T19:59:00.000Z', 'timestamp')).toBe('30.11.2026 20:59');
    expect(sheetDates.display('2027-01-30T23:00:00.000Z', 'date')).toBe('31.01.2027');
    expect(sheetDates.display('2026-06-30T22:00:00.000Z', 'date')).toBe('01.07.2026'); // Sommerzeit
    expect(sheetDates.display('frei', 'date')).toBe('frei');
  });

  it('kennt die Formate und ordnet Spalten zu', () => {
    expect(sheetDates.FORMATS).toEqual({ date: 'dd.MM.yyyy', timestamp: 'dd.MM.yyyy HH:mm:ss' });
    expect(sheetDates.formatColumns('Zahlungen', ['zahlung_id', 'datum', 'mietmonat']))
      .toEqual([{ column: 2, format: 'dd.MM.yyyy', kind: 'date' }]);
    expect(sheetDates.kind('Zahlungen', 'mietmonat')).toBe('');
  });
});

describe('Betriebsannahme Europe/Berlin', () => {
  it('Apps Script und Testlauf stehen auf Europe/Berlin', () => {
    const manifest = JSON.parse(read('appsscript.json'));
    expect(manifest.timeZone).toBe('Europe/Berlin');
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(pkg.scripts.test).toMatch(/^TZ=Europe\/Berlin /);
    // Ab 4.8.25: die Datumsregel hängt nicht mehr von der Laufzeit-Zeitzone ab; ein zweiter Lauf prüft das.
    expect(pkg.scripts.test).toContain('TZ=America/New_York vitest run tests/sheet-dates-zone.test.js');
    expect(new Date(2026, 6, 1).getTimezoneOffset()).toBe(-120); // dieser Lauf: Sommerzeit Berlin
    expect(new Date(2026, 0, 1).getTimezoneOffset()).toBe(-60);
  });
});

describe('Datumsregel gilt für alle Blätter', () => {
  const code = backendCode();
  const constant = name => new Function(`${code}; return ${name};`)();
  const dateLike = header => /(^datum$|_datum$|zeitstempel$|_am$|_ab$|_bis$)/.test(header);
  const headerSets = {
    Vertraege: contractService.tenantChangeFields,
    Mietanpassungen: contractService.historyHeaders,
    MieterwechselProtokoll: contractService.tenantChangeProtocolHeaders,
    'MieterhöhungsPrüfungen': contractService.rentIncreaseReviewHeaders,
    Zahlungen: ['zahlung_id', 'vertrag_id', 'datum', 'betrag', 'art', 'mietmonat', 'storno_von', 'gegen_art', 'zahlungsgruppe_id'],
    Zaehlerstaende: ['stand_id', 'zaehler_id', 'wert', 'zeitstempel', 'quelle'],
    Zaehlerstand_Korrekturen: constant('KORREKTUR_HEADERS'),
    _view_aktive_mieter: ['einheit_id', 'vertrag_id', 'mieter_name', 'start_datum', 'soll_gesamt'],
    _view_verbrauch_monat: constant('VERBRAUCH_MONAT_HEADERS'),
    _view_verbrauch_jahr: constant('VERBRAUCH_JAHR_HEADERS'),
    _view_verbrauch_audit: constant('VERBRAUCH_AUDIT_HEADERS'),
    _view_verbrauch_bilanz_jahr: constant('VERBRAUCH_BILANZ_JAHR_HEADERS')
  };

  it('jede Datums- oder Zeitspalte, die die App schreibt, steht in sheetDates.columns', () => {
    const missing = [];
    Object.entries(headerSets).forEach(([sheet, headers]) => {
      headers.filter(dateLike).forEach(header => { if (!sheetDates.kind(sheet, header)) missing.push(`${sheet}.${header}`); });
    });
    expect(missing).toEqual([]);
    expect(Object.keys(sheetDates.columns).sort()).toEqual(Object.keys(headerSets).sort());
  });

  it('jede Funktion, die in eine Tabelle schreibt, wendet die Regel an oder ist begründet ausgenommen', () => {
    // Ausnahmen schreiben nachweislich keine Datumswerte der App (Kopfzeilen, Stammdaten-Seeds ohne
    // Datumsspalten, Migrationsberichte, unveränderte Rückschreibungen gelesener Werte).
    const exempt = {
      'Zaehlerstaende.gs': { ensureKorrekturSheet_: 'nur Kopfzeile' },
      'Testdaten.gs': {
        ensureSheetHeaders_: 'nur Kopfzeile',
        appendIfMissingByKeys_: 'Seeds für Objekte, Einheiten, Zaehler (ohne Datumsspalten)',
        updateExistingRowBlankFieldsByKey_: 'Seeds für Objekte und Einheiten (Eingänge)',
        setRowFieldValue_: 'Zaehler-Status und Hinweise'
      },
      'ZaehlerstandMigration.gs': {
        writeCanonicalZaehlerstandMigrationReport: 'Migrationsbericht',
        applyCanonicalZaehlerstandMigration: 'schreibt gelesene Zellwerte unverändert zurück'
      },
      'Contracts.gs': { prepareContractSchema_: 'nur Kopfzeilen und Formate' },
      'Payments.gs': { preparePaymentSchema_: 'nur Kopfzeilen' },
      'Migration.gs.gs': { migrateOldData: 'historische Einmal-Migration, nicht erneut ausführen' },
      'StandIdMigration.gs': { applyStandIdMigration_: 'schreibt gelesene Zellwerte zurück', writeStandIdMigrationSection_: 'Bericht' },
      'Restore.gs': { writeRestoredSheet_: 'Rücksicherung mit den Formaten der Kopie' }
    };
    const offenders = [];
    readdirSync(new URL('../apps-script/', import.meta.url)).filter(name => /\.(gs|js)$/.test(name)).forEach(name => {
      const source = read(name);
      const functions = source.split(/\n(?=function [A-Za-z0-9_]+\s*\()/);
      functions.forEach(body => {
        const match = body.match(/^function ([A-Za-z0-9_]+)/);
        if (!match || !/\.(appendRow|setValues|setValue)\(/.test(body)) return;
        const fn = match[1];
        const applies = /sheetDates\.|applySheetDateFormats\(|contractSheetValue_\(/.test(body);
        if (!applies && !(exempt[name] && exempt[name][fn])) offenders.push(`${name}: ${fn}`);
      });
    });
    expect(offenders).toEqual([]);
  });
});

describe('formatDateColumns() stellt Bestandsdaten um', () => {
  function harness({ maintenance = false, lockFree = true } = {}) {
    const data = {
      Vertraege: [['vertrag_id', 'start_datum', 'end_datum', 'letzte_anpassung', 'vertrag_hinweis'],
        ['1', new Date(2020, 0, 1), '2027-01-31', '', '2027-01-31'],
        ['2', ' 2024-03-01 ', new Date(2025, 11, 31), 'unbekannt', '']],
      Zahlungen: [['zahlung_id', 'datum', 'mietmonat'], ['Z1', '2026-11-11', '2026-11'], ['Z2', '11.11.2026', '2026-10']],
      'MieterhöhungsPrüfungen': [['pruefung_id', 'erledigt_am', 'wiedervorlage_ab', 'aktualisiert_am'],
        ['VERTRAG:1', '2026-11-30 20:59:00', '2027-11-30', '2026-11-30 20:59:00']],
      Mietanpassungen: [['anpassung_id', 'erfasst_am', 'wirksam_ab'], ['A1', '2026-11-30T19:59:02.735Z', '2026-09-01']],
      // Formel in einer Datumsspalte: berechneter Wert ist Text, darf aber nicht ersetzt werden.
      Zaehlerstaende: [['stand_id', 'zeitstempel'], ['S1', '2026-11-30 20:59']]
    };
    const formulaCells = { 'Zaehlerstaende.2.2': '=TEXT(NOW();"yyyy-mm-dd hh:mm")' };
    const formats = {};
    const sheetFor = name => ({
      getDataRange: () => ({ getValues: () => data[name].map(row => row.slice()) }),
      getRange: (r, c, h) => ({
        getFormulas: () => Array.from({ length: h }, (_, i) => [formulaCells[`${name}.${r + i}.${c}`] || '']),
        setValues: rows => rows.forEach((row, i) => { data[name][r - 1 + i][c - 1] = row[0]; }),
        setNumberFormat: format => { formats[`${name}.${data[name][0][c - 1]}`] = format; }
      })
    });
    const props = {};
    let released = false;
    const globals = {
      SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: name => data[name] ? sheetFor(name) : null }), flush() {} },
      LockService: { getScriptLock: () => ({ tryLock: () => lockFree, releaseLock: () => { released = true; } }) },
      PropertiesService: { getScriptProperties: () => ({
        getProperty: key => key === 'HV_RESTORE_STATE' && maintenance ? JSON.stringify({ state: 'running' }) : props[key] || null,
        setProperty: (key, value) => { props[key] = value; }
      }) },
      console: { log() {} }
    };
    const run = new Function(...Object.keys(globals), `${read('PaymentRules.js')};${backendCode()};return formatDateColumns;`)(...Object.values(globals));
    return { run, data, formats, props, released: () => released };
  }

  it('wandelt lesbaren Text um, lässt Datumswerte, Leeres und Monate stehen und meldet Unlesbares', () => {
    const h = harness();
    const result = h.run();
    expect(result).toMatchObject({ status: 'success', umgewandelt: 9 });
    expect(result.blaetter).toEqual({ Vertraege: 2, Zahlungen: 2, Zaehlerstaende: 0, 'MieterhöhungsPrüfungen': 3, Mietanpassungen: 2 });
    expect(result.nicht_lesbar).toEqual([{ blatt: 'Vertraege', zeile: 3, spalte: 'letzte_anpassung', wert: 'unbekannt' }]);
    expect(sheetDates.dateKey(h.data.Vertraege[1][2])).toBe('2027-01-31');
    expect(h.data.Vertraege[1][4]).toBe('2027-01-31'); // andere Spalte unberührt
    expect(h.data.Vertraege[1][3]).toBe('');
    expect(h.data.Zahlungen[2][1]).toBeInstanceOf(Date);
    expect(h.data.Zahlungen[1][2]).toBe('2026-11');
    expect(h.data.Zaehlerstaende[1][1]).toBe('=TEXT(NOW();"yyyy-mm-dd hh:mm")'); // Formel bleibt erhalten
    expect(result.blaetter.Zaehlerstaende).toBe(0);
    expect(sheetDates.timestampKey(h.data.Mietanpassungen[1][1])).toBe('2026-11-30 20:59:02');
    expect(h.formats).toMatchObject({
      'Vertraege.start_datum': 'dd.MM.yyyy', 'Zahlungen.datum': 'dd.MM.yyyy',
      'MieterhöhungsPrüfungen.erledigt_am': 'dd.MM.yyyy HH:mm:ss', 'Mietanpassungen.erfasst_am': 'dd.MM.yyyy HH:mm:ss'
    });
    expect(h.formats['Zahlungen.mietmonat']).toBeUndefined();
    expect(Object.keys(h.props).filter(key => key.startsWith('HV_DATENSTAND_')).sort()).toEqual(['HV_DATENSTAND_DATEN', 'HV_DATENSTAND_VERBRAUCH']);
    expect(h.released()).toBe(true);
    expect(h.run().umgewandelt).toBe(0); // wiederholbar
  });

  it('ändert nichts während einer Rücksicherung oder ohne Lock', () => {
    const blocked = harness({ maintenance: true });
    expect(() => blocked.run()).toThrow('MAINTENANCE');
    expect(blocked.formats).toEqual({});
    expect(blocked.released()).toBe(true);
    expect(() => harness({ lockFree: false }).run()).toThrow('LOCK_TIMEOUT');
  });
});

describe('Berechnete Übersichten nach der Datumsregel', () => {
  function sheetStore(initial) {
    const data = {};
    const formats = {};
    const sheet = name => ({
      getDataRange: () => ({ getValues: () => data[name].map(row => row.slice()) }),
      clearContents: () => { data[name] = []; },
      getRange: (r, c, h = 1, w = 1) => ({
        setValues: rows => rows.forEach((row, i) => { data[name][r - 1 + i] = row.slice(); }),
        setNumberFormat: format => { formats[`${name}.${c}`] = format; }
      })
    });
    Object.assign(data, initial);
    const ss = { getSheetByName: name => data[name] ? sheet(name) : null, insertSheet: name => { data[name] = []; return sheet(name); } };
    return { data, formats, ss };
  }
  const load = (ss, names) => new Function('SpreadsheetApp', `${read('ContractService.js')};${read('PaymentRules.js')};${backendCode()};return { ${names} };`)(
    { getActiveSpreadsheet: () => ss, flush() {} });

  it('schreibt Datum und Berechnungszeitpunkt der Verbrauchsviews als Datum', () => {
    const store = sheetStore({});
    const { writeViewSheet_ } = load(store.ss, 'writeViewSheet_');
    writeViewSheet_(store.ss, '_view_verbrauch_monat', ['zaehler_id', 'start_datum', 'end_datum', 'berechnet_am', 'monat'],
      [{ zaehler_id: 'Z1', start_datum: '2026-10-01', end_datum: '2026-10-31', berechnet_am: '2026-11-30 21:05', monat: '2026-10' }]);
    const row = store.data._view_verbrauch_monat[1];
    expect(sheetDates.dateKey(row[1])).toBe('2026-10-01');
    expect(row[2]).toBeInstanceOf(Date);
    expect(sheetDates.timestampKey(row[3])).toBe('2026-11-30 21:05:00');
    expect(row[4]).toBe('2026-10');
    expect(store.formats).toEqual({ '_view_verbrauch_monat.2': 'dd.MM.yyyy', '_view_verbrauch_monat.3': 'dd.MM.yyyy', '_view_verbrauch_monat.4': 'dd.MM.yyyy HH:mm:ss' });
  });

  it('schreibt den Mietbeginn in _view_aktive_mieter als Datum', () => {
    const store = sheetStore({
      Einheiten: [['einheit_id'], ['E1']],
      Vertraege: [['vertrag_id', 'einheit_id', 'start_datum', 'end_datum', 'aktiv', 'soll_gesamt'], ['V1', 'E1', '2024-03-01', '', true, 800]],
      Personen: [['person_id', 'name', 'vorname'], ['P1', 'Duck', 'Donald']],
      Vertragsparteien: [['vertrag_id', 'person_id', 'rolle'], ['V1', 'P1', 'Hauptmieter']],
      _view_aktive_mieter: [['einheit_id']]
    });
    const { updateAktiveMieterView } = load(store.ss, 'updateAktiveMieterView');
    updateAktiveMieterView(new Date(2026, 10, 30));
    const [header, row] = store.data._view_aktive_mieter;
    expect(row[header.indexOf('start_datum')]).toBeInstanceOf(Date);
    expect(sheetDates.dateKey(row[header.indexOf('start_datum')])).toBe('2024-03-01');
    expect(store.formats[`_view_aktive_mieter.${header.indexOf('start_datum') + 1}`]).toBe('dd.MM.yyyy');
  });
});

describe('Oberfläche liest gespeicherte Daten unabhängig von der Form', () => {
  it('erkennt eine fällige Wiedervorlage auch als Date-JSON', () => {
    const source = readFileSync(new URL('../contract-ui.js', import.meta.url), 'utf8');
    const ui = new Function('dataService', 'contractService', 'document', `${source};return contractUiService;`)(
      { state: { mieterhoehungspruefungen: [] } }, contractService, {});
    const record = { status: 'ERLEDIGT', signatur: 'sig', erledigt_am: '2026-11-30T19:59:00.000Z', wiedervorlage_ab: '2027-11-29T23:00:00.000Z' };
    vi.spyOn(ui, 'rentIncreaseReviewRecord').mockReturnValue(record);
    vi.spyOn(ui, 'rentIncreaseReviewSignature').mockReturnValue('sig');
    expect(ui.rentIncreaseReviewState({}, { today: '2027-11-29' })).toMatchObject({ dueAgain: false, reviewedAt: '2026-11-30 20:59:00' });
    expect(ui.rentIncreaseReviewState({}, { today: '2027-11-30' })).toMatchObject({ dueAgain: true, reviewedAt: '' });
  });
});
