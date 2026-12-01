/**
 * Einmalige Wartungsfunktionen für den Editor.
 * Im Editor ausführbar: `formatDateColumns`.
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

/**
 * Einmalig im Editor (Datei `Wartung.gs`): stellt alle Datumsspalten aus `sheetDates.columns`
 * (SheetDates.js) auf echte Daten mit einheitlichem Format um. Text in einem lesbaren Datums-
 * oder Zeitformat wird umgewandelt. Vorhandene Datumswerte bleiben unverändert (auch nicht auf
 * Mitternacht normalisiert), leere Zellen bleiben leer, Formeln bleiben Formeln. Nicht lesbarer
 * Text bleibt stehen und wird gemeldet. Wiederholbar.
 */
function formatDateColumns() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('LOCK_TIMEOUT: Bitte später erneut ausführen.');
  try {
    if (isMaintenanceActive_()) throw new Error('MAINTENANCE: Rücksicherung aktiv.');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const result = { status: 'success', umgewandelt: 0, formatiert: 0, blaetter: {}, nicht_lesbar: [] };
    Object.keys(sheetDates.columns).forEach(sheetName => {
      const sheet = ss.getSheetByName(sheetName);
      if (!sheet) return;
      const rows = sheet.getDataRange().getValues();
      if (rows.length < 2) return;
      const headers = rows[0].map(header => String(header).trim());
      let converted = 0;
      sheetDates.formatColumns(sheetName, headers).forEach(item => {
        const range = sheet.getRange(2, item.column, rows.length - 1, 1);
        // Formeln bleiben Formeln: setValues schreibt den Formeltext zurück, nicht den berechneten Wert.
        const formulas = range.getFormulas();
        const next = rows.slice(1).map((row, index) => {
          const value = row[item.column - 1];
          if (formulas[index] && formulas[index][0]) return [formulas[index][0]];
          if (value instanceof Date || value === '' || value === null) return [value];
          const cell = sheetDates.toCell(value, item.kind);
          if (cell instanceof Date) {
            converted++;
            return [cell];
          }
          if (result.nicht_lesbar.length < 50) {
            result.nicht_lesbar.push({ blatt: sheetName, zeile: index + 2, spalte: headers[item.column - 1], wert: String(value) });
          }
          return [value];
        });
        range.setValues(next);
        range.setNumberFormat(item.format);
        result.formatiert += next.length;
      });
      result.umgewandelt += converted;
      result.blaetter[sheetName] = converted;
    });
    SpreadsheetApp.flush();
    if (result.umgewandelt) bumpDatenstandSafe();
    console.log(JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}
