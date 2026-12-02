import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { BACKEND_FILES } from './helpers/backend-code.js';

const DIR = new URL('../apps-script/', import.meta.url);
const read = name => readFileSync(new URL(name, DIR), 'utf8');
const scriptFiles = () => readdirSync(DIR).filter(name => /\.(gs|js)$/.test(name)).sort();
const topLevelFunctions = source => [...source.matchAll(/^(?:async\s+)?function\s+([A-Za-z0-9_$]+)/gm)].map(m => m[1]);

/**
 * Funktionen ohne `_` am Ende erscheinen im Apps-Script-Editor in der Auswahlliste „Ausführen“.
 * Aus dem früheren Code.gs sind das nur Einstiegspunkte (Web-App, Trigger) und Funktionen, die
 * bewusst im Editor ausgeführt werden. Alles andere bleibt intern (Name endet auf `_`).
 */
const EDITOR_FUNCTIONS = {
  'Code.gs': ['doGet', 'doPost'],
  'Datenstand.gs': ['onEdit', 'bumpDatenstandSafe'],
  'Zaehlerstaende.gs': [],
  'Payments.gs': ['preparePaymentSchema'],
  'Testdaten.gs': ['ensureProdTestData', 'ensureLokStructureData'],
  'Verbrauch.gs': ['updateVerbrauchViews'],
  'Mieteransicht.gs': ['updateAktiveMieterView', 'refreshAktiveMieterViewDaily', 'installDailyViewTrigger'],
  'ZaehlerstandMigration.gs': ['previewCanonicalZaehlerstandMigration', 'writeCanonicalZaehlerstandMigrationReport', 'applyCanonicalZaehlerstandMigration'],
  'Wartung.gs': ['formatDateColumns'],
  'Mietaenderungen.gs': ['applyDueRentChanges', 'installDailyRentChangeTrigger']
};

/**
 * Weitere Backend-Dateien mit eigener Auswahlliste (ab 4.8.25). Sie gehören nicht zum früheren
 * Code.gs und werden in den Tests einzeln geladen. Sichtbar bleiben nur die Funktionen, die die
 * Doku zum Ausführen im Editor nennt (`docs/backup-restore.md`, `apps-script/Readme.md`).
 */
const OTHER_EDITOR_FUNCTIONS = {
  // Schreibweg MIETERHOEHUNG_PRUEFUNG: nur doPost ruft handleRentIncreaseReviewWrite_ auf.
  'RentIncreaseReviews.gs': [],
  'Restore.gs': ['restoreFromBackup', 'restoreStatus', 'cancelRestore'],
  'StandIdMigration.gs': [
    'writeStandIdMigrationReport', 'writeStandIdDuplicateReport', 'previewStandIdMigration',
    'previewStandIdDuplicateRows', 'ensureHistoricalCalculatedMeters', 'applyStandIdMigration'
  ]
};

/**
 * Dateien, deren Auswahlliste noch nicht festgelegt ist, mit Grund. Jede neue Datei muss in
 * einer der drei Listen stehen.
 */
const NOT_YET_RESTRICTED = {
  'Contracts.gs': 'nach P6.8a (PR #81) als eigener Schritt',
  'ContractService.js': 'gemeinsames Objekt contractService, keine Funktionen auf oberster Ebene',
  'PaymentRules.js': 'gemeinsames Objekt paymentRules, keine Funktionen auf oberster Ebene',
  'SheetDates.js': 'applySheetDateFormats wird von vielen Dateien gerufen; nach P6.8a',
  'Migration.gs.gs': 'historische Einmal-Migration, bewusst unverändert (ROADMAP „Zurückgestellt“)'
};

describe('Backend-Dateien (Aufteilung von Code.gs)', () => {
  it('die Test-Zusammenstellung kennt genau die aufgeteilten Dateien', () => {
    expect(Object.keys(EDITOR_FUNCTIONS).sort()).toEqual([...BACKEND_FILES].sort());
    BACKEND_FILES.forEach(name => expect(scriptFiles(), name).toContain(name));
  });

  it('in der Auswahlliste des Editors stehen nur Einstiegspunkte und Editor-Funktionen', () => {
    const all = { ...EDITOR_FUNCTIONS, ...OTHER_EDITOR_FUNCTIONS };
    Object.keys(all).forEach(name => {
      const visible = topLevelFunctions(read(name)).filter(fn => !fn.endsWith('_'));
      expect(visible.sort(), name).toEqual([...all[name]].sort());
    });
  });

  it('jede Backend-Datei hat eine festgelegte Auswahlliste oder einen benannten Grund', () => {
    const known = [...Object.keys(EDITOR_FUNCTIONS), ...Object.keys(OTHER_EDITOR_FUNCTIONS), ...Object.keys(NOT_YET_RESTRICTED)];
    expect(scriptFiles()).toEqual([...known].sort());
  });

  it('die in der Doku genannten Editor-Funktionen sind sichtbar', () => {
    const docs = ['../docs/backup-restore.md', '../apps-script/Readme.md']
      .map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n');
    // Die Funktionstabelle in apps-script/Readme.md nennt je Datei genau ihre Editor-Funktionen.
    const readme = readFileSync(new URL('../apps-script/Readme.md', import.meta.url), 'utf8');
    Object.entries(OTHER_EDITOR_FUNCTIONS).forEach(([name, fns]) => {
      const row = readme.split('\n').find(line => line.startsWith('| `' + name + '`'));
      expect(row, name).toBeTruthy();
      fns.forEach(fn => expect(row, `${name}: ${fn}`).toContain('`' + fn + '()`'));
    });
    // Keine Doku verweist auf eine Funktion, die nun intern ist (alter Name ohne `_`).
    // Ausgenommen: Editor-Funktionen mit Protokoll-Hülle (`x()` ruft `x_()` und schreibt das Ergebnis ins Protokoll).
    Object.keys(OTHER_EDITOR_FUNCTIONS).forEach(name => topLevelFunctions(read(name))
      .filter(fn => fn.endsWith('_') && !topLevelFunctions(read(name)).includes(fn.slice(0, -1)))
      .forEach(fn => expect(docs, fn).not.toMatch(new RegExp('`' + fn.slice(0, -1) + '(\\(\\))?`'))));
  });

  it('von Hand ausgeführte Editor-Funktionen schreiben ihr Ergebnis ins Ausführungsprotokoll', () => {
    // Der Editor zeigt Rückgabewerte nicht an; ohne Protokollzeile sieht man nur „Ausführung abgeschlossen“.
    const manual = {
      'Contracts.gs': ['prepareContractSchema'], 'Payments.gs': ['preparePaymentSchema'],
      'Testdaten.gs': ['ensureProdTestData', 'ensureLokStructureData'], 'Verbrauch.gs': ['updateVerbrauchViews'],
      'Mieteransicht.gs': ['installDailyViewTrigger'], 'Wartung.gs': ['formatDateColumns'],
      'ZaehlerstandMigration.gs': ['previewCanonicalZaehlerstandMigration', 'writeCanonicalZaehlerstandMigrationReport', 'applyCanonicalZaehlerstandMigration'],
      'Mietaenderungen.gs': ['applyDueRentChanges', 'installDailyRentChangeTrigger'],
      'Restore.gs': ['restoreFromBackup', 'restoreStatus', 'cancelRestore'],
      'StandIdMigration.gs': ['writeStandIdMigrationReport', 'writeStandIdDuplicateReport', 'previewStandIdMigration',
        'previewStandIdDuplicateRows', 'ensureHistoricalCalculatedMeters', 'applyStandIdMigration']
    };
    Object.entries(manual).forEach(([file, fns]) => {
      const source = read(file);
      fns.forEach(fn => {
        const body = source.split(/\n(?=function [A-Za-z0-9_]+\s*\()/).find(part => part.startsWith('function ' + fn + '('));
        expect(body, `${file}: ${fn}`).toMatch(/console\.(log|info)\(|Logger\.log\(/);
      });
    });
  });

  it('kein Funktionsname ist in zwei Dateien deklariert (gemeinsamer globaler Scope)', () => {
    const seen = new Map();
    const duplicates = [];
    scriptFiles().forEach(name => topLevelFunctions(read(name)).forEach(fn => {
      if (seen.has(fn)) duplicates.push(`${fn}: ${seen.get(fn)} und ${name}`);
      else seen.set(fn, name);
    }));
    expect(duplicates).toEqual([]);
  });

  it('alle Dateien lassen sich in Projektreihenfolge laden, ohne beim Laden auf spätere Dateien zuzugreifen', () => {
    // Apps Script führt die Dateien nacheinander in einem globalen Scope aus. Oberste Ebene darf
    // deshalb nur Deklarationen enthalten, die nichts aus einer anderen Datei sofort auswerten.
    const source = scriptFiles().map(read).join('\n;\n');
    expect(() => new Function(source)()).not.toThrow();
    const reversed = scriptFiles().reverse().map(read).join('\n;\n');
    expect(() => new Function(reversed)()).not.toThrow();
  });
});
