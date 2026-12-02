import { readFileSync } from 'node:fs';

/**
 * Dateien, die bis Backend 4.8.21 gemeinsam in `Code.gs` standen, dazu `Mietaenderungen.gs`
 * (ab 4.8.24). Apps Script lädt alle Dateien in einen gemeinsamen globalen Scope; die Tests
 * setzen sie dafür zusammen.
 */
export const BACKEND_FILES = [
  'Code.gs', 'Datenstand.gs', 'Zaehlerstaende.gs', 'Payments.gs', 'Testdaten.gs',
  'Verbrauch.gs', 'Mieteransicht.gs', 'ZaehlerstandMigration.gs', 'Wartung.gs', 'Mietaenderungen.gs'
];

export function backendCode() {
  return BACKEND_FILES
    .map(name => readFileSync(new URL(`../../apps-script/${name}`, import.meta.url), 'utf8'))
    .join('\n;\n');
}
