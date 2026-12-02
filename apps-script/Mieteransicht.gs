/**
 * Blatt `_view_aktive_mieter` und dessen täglicher Trigger.
 * Im Editor ausführbar: `updateAktiveMieterView`, `installDailyViewTrigger`;
 * `refreshAktiveMieterViewDaily` ist die Trigger-Funktion (Name nicht ändern).
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

function getMieterNameForVertrag_(vertrag, parteienMap, personenMap) {
  const parteienMieter = parteienMap[String(vertrag.vertrag_id)];

  if (parteienMieter && parteienMieter.length > 0) {
    return parteienMieter.join(" / ");
  }

  if (!isBlankValue_(vertrag.hauptperson_id)) {
    return personenMap[String(vertrag.hauptperson_id).trim()] || "Unbekannt";
  }

  return "Leerstand";
}

/**
 * Kernfunktion für die Performance-View (Caching-Logik)
 */
function updateAktiveMieterView(now) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const asOf = now instanceof Date ? now : undefined;

  const getSheet = (name) => ss.getSheetByName(name);

  const sEinheiten = getSheet("Einheiten");
  const sVertraege = getSheet("Vertraege");
  const sPersonen = getSheet("Personen");
  const sParteien = getSheet("Vertragsparteien");
  const sView = getSheet("_view_aktive_mieter");

  if (!sEinheiten || !sVertraege || !sPersonen || !sParteien || !sView) {
    return;
  }

  const einheiten = getSheetData_(sEinheiten);
  const vertraege = getSheetData_(sVertraege);
  const personen = getSheetData_(sPersonen);
  const parteien = getSheetData_(sParteien);

  const personenMap = {};

  personen.forEach(p => {
    personenMap[String(p.person_id).trim()] = `${p.name || ""}, ${p.vorname || ""}`;
  });

  const parteienMap = {};

  parteien.forEach(part => {
    if (String(part.rolle).toLowerCase() === "hauptmieter") {
      const vId = String(part.vertrag_id);

      if (!parteienMap[vId]) {
        parteienMap[vId] = [];
      }

      parteienMap[vId].push(
        personenMap[String(part.person_id).trim()] || "Unbekannt"
      );
    }
  });

  const output = [
    [
      "einheit_id",
      "vertrag_id",
      "mieter_name",
      "start_datum",
      "soll_gesamt"
    ]
  ];

  einheiten.forEach(e => {
    const v = vertraege.find(v =>
      String(v.einheit_id) === String(e.einheit_id) &&
      contractService.isCurrentlyActive(v, asOf)
    );

    if (v) {
      const mieter = getMieterNameForVertrag_(v, parteienMap, personenMap);

      output.push([
        e.einheit_id,
        v.vertrag_id,
        mieter,
        v.start_datum,
        v.soll_gesamt
      ]);
    } else {
      output.push([
        e.einheit_id,
        "",
        "Leerstand",
        "",
        0
      ]);
    }
  });

  sView.clearContents();

  if (output.length > 0) {
    const viewHeaders = output[0];
    const values = [viewHeaders].concat(output.slice(1).map(row => sheetDates.rowToCells('_view_aktive_mieter', viewHeaders, row)));
    sView
      .getRange(1, 1, values.length, viewHeaders.length)
      .setValues(values);
    applySheetDateFormats(sView, '_view_aktive_mieter', viewHeaders, 2, values.length - 1);
  }
}

/** Refresh entry point for the time trigger; Apps Script passes an event object. */
function refreshAktiveMieterViewDaily() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    if (typeof Logger !== 'undefined') Logger.log('refreshAktiveMieterViewDaily übersprungen: Script-Lock ist belegt.');
    return { status: 'skipped', reason: 'LOCK_BUSY' };
  }
  try {
    if (isMaintenanceActive_()) {
      if (typeof Logger !== 'undefined') Logger.log('refreshAktiveMieterViewDaily übersprungen: Wartungssperre (Restore).');
      return { status: 'skipped', reason: 'MAINTENANCE' };
    }
    updateAktiveMieterView();
    return { status: 'success' };
  } finally {
    lock.releaseLock();
  }
}

/** Installs the single daily refresh trigger for the date-derived active view. */
function installDailyViewTrigger_() {
  const triggers = ScriptApp.getProjectTriggers();
  const handler = 'refreshAktiveMieterViewDaily';
  const legacyHandler = 'updateAktiveMieterView';
  let exists = false;
  let removedLegacy = 0;
  let removedDuplicate = 0;
  triggers.forEach(trigger => {
    if (trigger.getEventType() !== ScriptApp.EventType.CLOCK) return;
    const triggerHandler = trigger.getHandlerFunction();
    if (triggerHandler === legacyHandler) {
      ScriptApp.deleteTrigger(trigger);
      removedLegacy++;
    } else if (triggerHandler === handler) {
      if (exists) {
        ScriptApp.deleteTrigger(trigger);
        removedDuplicate++;
      } else {
        exists = true;
      }
    }
  });
  if (!exists) {
    ScriptApp.newTrigger(handler)
      .timeBased()
      .atHour(0)
      .nearMinute(15)
      .everyDays(1)
      .create();
  }
  return { status: 'success', already_present: exists, handler, removed_legacy: removedLegacy, removed_duplicates: removedDuplicate };
}

/** Im Editor ausführen: schreibt das Ergebnis ins Ausführungsprotokoll (sonst bliebe es unsichtbar). */
function installDailyViewTrigger() {
  const result = installDailyViewTrigger_.apply(null, arguments);
  console.log('installDailyViewTrigger – Ergebnis: ' + JSON.stringify(result));
  return result;
}
