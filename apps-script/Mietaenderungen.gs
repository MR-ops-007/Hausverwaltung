/**
 * Tägliche Übernahme geplanter Mietänderungen (P6.8a, ab Backend 4.8.24).
 * Im Editor ausführbar: `applyDueRentChanges` (auch manuell, z. B. bei der TEST-Abnahme) und
 * `installDailyRentChangeTrigger` (einmalig nach dem Deploy). `applyDueRentChanges` ist zugleich
 * die Trigger-Funktion (Name nicht ändern). Die fachlichen Regeln stehen in Contracts.gs
 * (`applyDueRentChangesTo_`) und ContractService.js.
 */

/** Übernimmt fällige geplante Mietänderungen unter dem Script-Lock; doppelt ausgeführt ändert sich nichts. */
function applyDueRentChanges() {
  const lock = LockService.getScriptLock();
  // Großzügig warten: Ein übersprungener Lauf verschiebt die Übernahme um einen Tag.
  if (!lock.tryLock(120000)) {
    if (typeof Logger !== 'undefined') Logger.log('applyDueRentChanges übersprungen: Script-Lock ist belegt.');
    return { status: 'skipped', reason: 'LOCK_BUSY', applied: [], errors: [] };
  }
  try {
    if (isMaintenanceActive_()) {
      if (typeof Logger !== 'undefined') Logger.log('applyDueRentChanges übersprungen: Wartungssperre (Restore).');
      return { status: 'skipped', reason: 'MAINTENANCE', applied: [], errors: [] };
    }
    const result = applyDueRentChangesTo_(SpreadsheetApp.getActiveSpreadsheet(), new Date());
    if (result.applied && result.applied.length) {
      try { updateAktiveMieterView(); } catch (error) { result.view_warning = error && error.message ? error.message : String(error); }
      bumpDatenstandSafe(['DATEN']);
    }
    if (typeof Logger !== 'undefined') Logger.log('applyDueRentChanges: ' + JSON.stringify(result));
    return result;
  } finally {
    lock.releaseLock();
  }
}

/** Richtet genau einen täglichen Trigger für applyDueRentChanges ein (vor der Mieteransicht um 00:15). */
function installDailyRentChangeTrigger_() {
  const handler = 'applyDueRentChanges';
  let exists = false;
  let removedDuplicate = 0;
  ScriptApp.getProjectTriggers().forEach(trigger => {
    if (trigger.getEventType() !== ScriptApp.EventType.CLOCK || trigger.getHandlerFunction() !== handler) return;
    if (exists) {
      ScriptApp.deleteTrigger(trigger);
      removedDuplicate++;
    } else {
      exists = true;
    }
  });
  if (!exists) {
    ScriptApp.newTrigger(handler)
      .timeBased()
      .atHour(0)
      .nearMinute(5)
      .everyDays(1)
      .create();
  }
  return { status: 'success', already_present: exists, handler, removed_duplicates: removedDuplicate };
}

/** Im Editor ausführen: schreibt das Ergebnis ins Ausführungsprotokoll (sonst bliebe es unsichtbar). */
function installDailyRentChangeTrigger() {
  const result = installDailyRentChangeTrigger_.apply(null, arguments);
  console.log('installDailyRentChangeTrigger – Ergebnis: ' + JSON.stringify(result));
  return result;
}
