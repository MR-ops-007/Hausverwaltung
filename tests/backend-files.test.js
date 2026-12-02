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

describe('Backend-Dateien (Aufteilung von Code.gs)', () => {
  it('die Test-Zusammenstellung kennt genau die aufgeteilten Dateien', () => {
    expect(Object.keys(EDITOR_FUNCTIONS).sort()).toEqual([...BACKEND_FILES].sort());
    BACKEND_FILES.forEach(name => expect(scriptFiles(), name).toContain(name));
  });

  it('in der Auswahlliste des Editors stehen nur Einstiegspunkte und Editor-Funktionen', () => {
    BACKEND_FILES.forEach(name => {
      const visible = topLevelFunctions(read(name)).filter(fn => !fn.endsWith('_'));
      expect(visible.sort(), name).toEqual([...EDITOR_FUNCTIONS[name]].sort());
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
