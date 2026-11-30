// Stellt die gemeinsame Datumsregel (apps-script/SheetDates.js) wie in Apps Script und im
// Browser global bereit, damit alle Harnesses Code.gs, Contracts.gs und die UI-Dateien laden können.
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../../apps-script/SheetDates.js', import.meta.url), 'utf8');
const loaded = new Function(`${source}; return { sheetDates, applySheetDateFormats };`)();
globalThis.sheetDates = loaded.sheetDates;
globalThis.applySheetDateFormats = loaded.applySheetDateFormats;
