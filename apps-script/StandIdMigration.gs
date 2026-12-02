const STAND_ID_MIGRATION_DEFAULT_OBJEKT_ID = "Ra-HS-29";

const STAND_ID_MIGRATION_EINHEIT_OVERRIDES = {
  Z_STROM_KWH_PRIVAT_NT: "Ra-HS-29_GE_02",
  Z_STROM_KWH_PRIVAT_HT: "Ra-HS-29_GE_02",
  Z_MASCHINENSTUNDEN_PRIVAT: "Ra-HS-29_GE_02",
  Z_STROM_KWH_FLUR: "Ra-HS-29_Allgemein_Flur",
  Z_STROM_KWH_HEIZUNG: "Ra-HS-29_Allgemein_Heizung",
  Z_WARMWASSER_WW_GESAMT_BERECHNET: "Ra-HS-29_Allgemein_Heizung",
  Z_WARMWASSER_WW_WOHNUNG_10: "Ra-HS-29_WE_10",
  Z_WARMWASSER_WW_WOHNUNG_11: "Ra-HS-29_WE_11"
};

function getHistoricalCalculatedMeterSeedData_() {
  return [
    {
      zaehler_id: "Z_WARMWASSER_WW_GESAMT_BERECHNET",
      objekt_id: "Ra-HS-29",
      einheit_id: "Ra-HS-29_Allgemein_Heizung",
      medium: "warmwasser_m3",
      bezeichnung: "Warmwasser gesamt berechnet",
      einheit: "m3",
      einbauort: "berechneter Wert, kein Zaehler",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "Historischer berechneter Wert: Warmwasser gesamt abzüglich Verbrauch Wohnung 4 KW",
      erfassbar: false,
      berechnet: true
    }
  ];
}

function getHistoricalCalculatedConsumptionZaehlerId_(zaehlerId) {
  return String(zaehlerId || "").trim() + "_VERBRAUCH_BERECHNET";
}

function getHistoricalCalculatedConsumptionMedium_(zaehlerId) {
  const key = normalizeMigrationKey_(zaehlerId);

  if (key.indexOf("KALTWASSER") !== -1 || key.indexOf("_KW_") !== -1) {
    return "kaltwasser_m3";
  }

  if (key.indexOf("WARMWASSER") !== -1 || key.indexOf("_WW_") !== -1) {
    return "warmwasser_m3";
  }

  if (key.indexOf("STROM") !== -1 || key.indexOf("KWH") !== -1) {
    return "strom_ht_kwh";
  }

  if (key.indexOf("OEL") !== -1) {
    return "oel_stand_l";
  }

  return "";
}

function getHistoricalCalculatedConsumptionUnit_(medium) {
  if (String(medium || "").indexOf("kwh") !== -1) {
    return "kWh";
  }

  if (String(medium || "").indexOf("_m3") !== -1) {
    return "m3";
  }

  if (String(medium || "").indexOf("_l") !== -1) {
    return "l";
  }

  return "";
}

function getHistoricalCalculatedConsumptionLabel_(zaehlerId) {
  return String(zaehlerId || "").trim() + " Verbrauch berechnet";
}

function ensureHistoricalCalculatedMeters() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Zaehler");

  if (!sheet) {
    throw new Error("Sheet 'Zaehler' fehlt.");
  }

  let created = 0;

  getHistoricalCalculatedMeterSeedData_().forEach(row => {
    if (appendIfMissingByKeys_(sheet, ["objekt_id", "einheit_id", "zaehler_id"], row)) {
      created++;
    }
  });

  getHistoricalCalculatedConsumptionMeterSeedDataFromSpreadsheet_(ss).forEach(row => {
    if (appendIfMissingByKeys_(sheet, ["objekt_id", "einheit_id", "zaehler_id"], row)) {
      created++;
    }
  });

  Logger.log("Historische berechnete Zähler angelegt: " + created);

  return {
    created: created
  };
}

function normalizeMigrationKey_(value) {
  return String(value || "").trim().toUpperCase();
}

function deriveEinheitIdFromLegacyZaehlerId_(zaehlerId, objektId) {
  const objectId = isBlankValue_(objektId)
    ? STAND_ID_MIGRATION_DEFAULT_OBJEKT_ID
    : String(objektId).trim();
  const key = normalizeMigrationKey_(zaehlerId);

  if (isBlankValue_(key)) {
    return "";
  }

  if (STAND_ID_MIGRATION_EINHEIT_OVERRIDES[key]) {
    return STAND_ID_MIGRATION_EINHEIT_OVERRIDES[key];
  }

  const wohnungMatch = key.match(/(?:^|_)WOHNUNG_(\d+)(?:_|$)/);

  if (wohnungMatch) {
    return objectId + "_WE_" + pad2_(Number(wohnungMatch[1]));
  }

  const weMatch = key.match(/(?:^|_)WE_(\d+)(?:_|$)/);

  if (weMatch) {
    return objectId + "_WE_" + pad2_(Number(weMatch[1]));
  }

  const gewerbeMatch = key.match(/(?:^|_)(?:GEWERBE|GE)_(\d+)(?:_|$)/);

  if (gewerbeMatch) {
    return objectId + "_GE_" + pad2_(Number(gewerbeMatch[1]));
  }

  if (
    key.indexOf("ALLGEMEIN") !== -1 ||
    key.indexOf("HAUPTZAEHLER") !== -1 ||
    key.indexOf("ZULAUF") !== -1 ||
    key.indexOf("OEL") !== -1 ||
    key.indexOf("HEIZUNG") !== -1
  ) {
    return objectId + "_Allgemein";
  }

  return "";
}

function getMigrationMappingKey_(objektId, zaehlerId) {
  return normalizeMigrationKey_(objektId) + "|" + normalizeMigrationKey_(zaehlerId);
}

function buildExistingEinheitMappingFromRows_(headers, rows, options) {
  const opts = options || {};
  const indexes = getMigrationHeaderIndexes_(headers);
  const mappingCandidates = {};
  const mapping = {};
  const conflicts = [];

  if (indexes.zaehler_id === undefined || indexes.einheit_id === undefined) {
    return {
      mapping: mapping,
      conflicts: conflicts
    };
  }

  rows.forEach((row, index) => {
    const zaehlerId = row[indexes.zaehler_id];
    const einheitId = row[indexes.einheit_id];
    const objektId = indexes.objekt_id === undefined || isBlankValue_(row[indexes.objekt_id])
      ? (opts.defaultObjektId || STAND_ID_MIGRATION_DEFAULT_OBJEKT_ID)
      : row[indexes.objekt_id];

    if (isBlankValue_(zaehlerId) || isBlankValue_(einheitId)) {
      return;
    }

    const key = getMigrationMappingKey_(objektId, zaehlerId);

    if (!mappingCandidates[key]) {
      mappingCandidates[key] = {
        objekt_id: String(objektId).trim(),
        zaehler_id: String(zaehlerId).trim(),
        einheit_ids: {},
        rows: []
      };
    }

    mappingCandidates[key].einheit_ids[String(einheitId).trim()] = true;
    mappingCandidates[key].rows.push(index + 2);
  });

  Object.keys(mappingCandidates).forEach(key => {
    const candidate = mappingCandidates[key];
    const einheitIds = Object.keys(candidate.einheit_ids);

    if (STAND_ID_MIGRATION_EINHEIT_OVERRIDES[normalizeMigrationKey_(candidate.zaehler_id)]) {
      mapping[key] = STAND_ID_MIGRATION_EINHEIT_OVERRIDES[normalizeMigrationKey_(candidate.zaehler_id)];
    } else if (einheitIds.length === 1) {
      mapping[key] = einheitIds[0];
    } else if (einheitIds.length > 1) {
      conflicts.push({
        key: key,
        objekt_id: candidate.objekt_id,
        zaehler_id: candidate.zaehler_id,
        einheit_ids: einheitIds.join(", "),
        rows: candidate.rows.join(", ")
      });
    }
  });

  return {
    mapping: mapping,
    conflicts: conflicts
  };
}

function getMigrationHeaderIndexes_(headers) {
  const indexes = {};

  headers.forEach((header, index) => {
    indexes[String(header).trim().toLowerCase()] = index;
  });

  return indexes;
}

function getMigrationItemFromRow_(row, headers) {
  const item = {};

  headers.forEach((header, index) => {
    item[String(header).trim().toLowerCase()] = row[index];
  });

  return item;
}

function buildMigratedZaehlerstandItem_(item, options) {
  const opts = options || {};
  const objektId = isBlankValue_(item.objekt_id)
    ? (opts.defaultObjektId || STAND_ID_MIGRATION_DEFAULT_OBJEKT_ID)
    : String(item.objekt_id).trim();
  const existingMapping = opts.existingEinheitMapping || {};
  const mappedEinheitId = existingMapping[getMigrationMappingKey_(objektId, item.zaehler_id)];
  const einheitId = isBlankValue_(item.einheit_id)
    ? (mappedEinheitId || deriveEinheitIdFromLegacyZaehlerId_(item.zaehler_id, objektId))
    : String(item.einheit_id).trim();

  if (isBlankValue_(item.zaehler_id)) {
    return {
      status: "unresolved",
      reason: "MISSING_ZAEHLER_ID",
      item: item
    };
  }

  if (isBlankValue_(item.zeitstempel)) {
    return {
      status: "unresolved",
      reason: "MISSING_ZEITSTEMPEL",
      item: item
    };
  }

  if (isBlankValue_(einheitId)) {
    return {
      status: "unresolved",
      reason: "UNKNOWN_EINHEIT_ID",
      item: item
    };
  }

  const migrated = Object.assign({}, item, {
    objekt_id: objektId,
    einheit_id: einheitId
  });
  const calculatedConsumptionResolution = opts.calculatedConsumptionDuplicateResolutions &&
    opts.calculatedConsumptionDuplicateResolutions[opts.sheetRow];

  if (calculatedConsumptionResolution) {
    migrated.zaehler_id = calculatedConsumptionResolution.zaehler_id;
  }

  const newStandId = buildStandId_(migrated);

  migrated.stand_id = newStandId;
  migrated["stand.id"] = newStandId;

  return {
    status: "ok",
    oldStandId: item.stand_id || item["stand.id"] || "",
    newStandId: newStandId,
    item: migrated,
    calculatedConsumptionResolution: calculatedConsumptionResolution || null,
    changed: String(item.stand_id || item["stand.id"] || "") !== String(newStandId) ||
      String(item.objekt_id || "") !== String(objektId) ||
      String(item.einheit_id || "") !== String(einheitId) ||
      String(item.zaehler_id || "") !== String(migrated.zaehler_id || "")
  };
}

function parseMigrationNumber_(value) {
  if (typeof value === "number") {
    return value;
  }

  const parsed = parseFloat(String(value || "").replace(",", ".").trim());
  return isNaN(parsed) ? null : parsed;
}

function buildCalculatedConsumptionDuplicateResolutions_(headers, rows, options) {
  const indexes = getMigrationHeaderIndexes_(headers);
  const resolutions = {};
  const groups = {};

  if (indexes.wert === undefined) {
    return resolutions;
  }

  rows.forEach((row, index) => {
    const sheetRow = index + 2;
    const item = getMigrationItemFromRow_(row, headers);
    const migration = buildMigratedZaehlerstandItem_(item, options);

    if (migration.status !== "ok") {
      return;
    }

    if (!groups[migration.newStandId]) {
      groups[migration.newStandId] = [];
    }

    groups[migration.newStandId].push({
      row: sheetRow,
      item: migration.item,
      numericValue: parseMigrationNumber_(migration.item.wert)
    });
  });

  Object.keys(groups).forEach(newStandId => {
    const group = groups[newStandId];

    if (group.length !== 2) {
      return;
    }

    if (group[0].numericValue === null || group[1].numericValue === null) {
      return;
    }

    if (group[0].numericValue === group[1].numericValue) {
      return;
    }

    const lowerEntry = group[0].numericValue < group[1].numericValue
      ? group[0]
      : group[1];
    const higherEntry = group[0].numericValue < group[1].numericValue
      ? group[1]
      : group[0];

    resolutions[lowerEntry.row] = {
      reason: "LOWER_VALUE_IS_CALCULATED_CONSUMPTION",
      original_zaehler_id: lowerEntry.item.zaehler_id,
      zaehler_id: getHistoricalCalculatedConsumptionZaehlerId_(lowerEntry.item.zaehler_id),
      referenceRow: higherEntry.row,
      referenceValue: higherEntry.numericValue
    };
  });

  return resolutions;
}

function getHistoricalCalculatedConsumptionMeterSeedDataFromRows_(headers, rows, options) {
  const mappingResult = buildExistingEinheitMappingFromRows_(headers, rows, options);
  const baseOptions = Object.assign({}, options || {}, {
    existingEinheitMapping: mappingResult.mapping
  });
  const resolutions = buildCalculatedConsumptionDuplicateResolutions_(headers, rows, baseOptions);
  const seedsByKey = {};

  rows.forEach((row, index) => {
    const sheetRow = index + 2;
    const resolution = resolutions[sheetRow];

    if (!resolution) {
      return;
    }

    const item = getMigrationItemFromRow_(row, headers);
    const migration = buildMigratedZaehlerstandItem_(item, Object.assign({}, baseOptions, {
      sheetRow: sheetRow,
      calculatedConsumptionDuplicateResolutions: resolutions
    }));

    if (migration.status !== "ok") {
      return;
    }

    const medium = getHistoricalCalculatedConsumptionMedium_(resolution.original_zaehler_id);
    const key = [
      migration.item.objekt_id,
      migration.item.einheit_id,
      migration.item.zaehler_id
    ].join("|");

    seedsByKey[key] = {
      zaehler_id: migration.item.zaehler_id,
      objekt_id: migration.item.objekt_id,
      einheit_id: migration.item.einheit_id,
      medium: medium,
      bezeichnung: getHistoricalCalculatedConsumptionLabel_(resolution.original_zaehler_id),
      einheit: getHistoricalCalculatedConsumptionUnit_(medium),
      einbauort: "berechneter Wert, kein Zaehler",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "Historischer berechneter Verbrauch aus Import-Duplikat; niedriger Wert der Doppelzeile",
      erfassbar: false,
      berechnet: true
    };
  });

  return Object.keys(seedsByKey).map(key => seedsByKey[key]);
}

function getHistoricalCalculatedConsumptionMeterSeedDataFromSpreadsheet_(ss) {
  const staendeSheet = ss.getSheetByName("Zaehlerstaende");

  if (!staendeSheet) {
    return [];
  }

  const values = staendeSheet.getDataRange().getValues();

  if (values.length <= 1) {
    return [];
  }

  const headers = values[0].map(header => String(header).trim().toLowerCase());
  return getHistoricalCalculatedConsumptionMeterSeedDataFromRows_(headers, values.slice(1));
}

function analyzeStandIdMigrationRows_(headers, rows, options) {
  const indexes = getMigrationHeaderIndexes_(headers);
  const requiredHeaders = ["stand_id", "objekt_id", "einheit_id", "zaehler_id", "zeitstempel"];
  const missingHeaders = requiredHeaders.filter(header => indexes[header] === undefined);
  const result = {
    totalRows: rows.length,
    migratableRows: 0,
    changedRows: 0,
    unchangedRows: 0,
    unresolvedRows: 0,
    duplicateRows: 0,
    missingHeaders: missingHeaders,
    mappingConflictRows: 0,
    mappingConflicts: [],
    unresolved: [],
    duplicates: [],
    changes: []
  };

  if (missingHeaders.length > 0) {
    return result;
  }

  const seenStandIds = {};
  const mappingResult = buildExistingEinheitMappingFromRows_(headers, rows, options);
  const migrationOptions = Object.assign({}, options || {}, {
    existingEinheitMapping: mappingResult.mapping
  });
  migrationOptions.calculatedConsumptionDuplicateResolutions =
    buildCalculatedConsumptionDuplicateResolutions_(headers, rows, migrationOptions);

  result.mappingConflicts = mappingResult.conflicts;
  result.mappingConflictRows = mappingResult.conflicts.length;

  rows.forEach((row, index) => {
    const sheetRow = index + 2;
    const item = getMigrationItemFromRow_(row, headers);
    const migration = buildMigratedZaehlerstandItem_(item, Object.assign({}, migrationOptions, {
      sheetRow: sheetRow
    }));

    if (migration.status !== "ok") {
      result.unresolvedRows++;
      result.unresolved.push({
        row: sheetRow,
        reason: migration.reason,
        stand_id: item.stand_id || "",
        zaehler_id: item.zaehler_id || "",
        zeitstempel: item.zeitstempel || ""
      });
      return;
    }

    result.migratableRows++;

    if (seenStandIds[migration.newStandId]) {
      result.duplicateRows++;
      result.duplicates.push({
        row: sheetRow,
        duplicateOfRow: seenStandIds[migration.newStandId],
        stand_id: migration.newStandId
      });
    } else {
      seenStandIds[migration.newStandId] = sheetRow;
    }

    if (migration.changed) {
      result.changedRows++;
      result.changes.push({
        row: sheetRow,
        oldStandId: migration.oldStandId,
        newStandId: migration.newStandId,
        objekt_id: migration.item.objekt_id,
        einheit_id: migration.item.einheit_id,
        zaehler_id: migration.item.zaehler_id,
        migrationNote: migration.calculatedConsumptionResolution
          ? migration.calculatedConsumptionResolution.reason
          : ""
      });
    } else {
      result.unchangedRows++;
    }
  });

  return result;
}

function normalizeDuplicateCompareValue_(value) {
  if (value instanceof Date) {
    return formatStandIdTimestamp_(value);
  }

  return String(value === null || value === undefined ? "" : value).trim();
}

function getDuplicateCompareValue_(item, header) {
  return normalizeDuplicateCompareValue_(item[String(header).trim().toLowerCase()]);
}

function getDuplicateValueStatus_(firstItem, duplicateItem) {
  return getDuplicateCompareValue_(firstItem, "wert") === getDuplicateCompareValue_(duplicateItem, "wert")
    ? "SAME_VALUE"
    : "VALUE_DIFFERS";
}

function analyzeStandIdDuplicateRows_(headers, rows, options) {
  const indexes = getMigrationHeaderIndexes_(headers);
  const requiredHeaders = ["stand_id", "objekt_id", "einheit_id", "zaehler_id", "zeitstempel", "wert"];
  const missingHeaders = requiredHeaders.filter(header => indexes[header] === undefined);
  const result = {
    totalRows: rows.length,
    duplicateGroups: 0,
    duplicateRows: 0,
    conversionRows: 0,
    deleteCandidateRows: 0,
    reviewRows: 0,
    missingHeaders: missingHeaders,
    rows: []
  };

  if (missingHeaders.length > 0) {
    return result;
  }

  const mappingResult = buildExistingEinheitMappingFromRows_(headers, rows, options);
  const migrationOptions = Object.assign({}, options || {}, {
    existingEinheitMapping: mappingResult.mapping
  });
  const calculatedConsumptionDuplicateResolutions =
    buildCalculatedConsumptionDuplicateResolutions_(headers, rows, migrationOptions);
  const groups = {};

  rows.forEach((row, index) => {
    const sheetRow = index + 2;
    const item = getMigrationItemFromRow_(row, headers);
    const migration = buildMigratedZaehlerstandItem_(item, migrationOptions);

    if (migration.status !== "ok") {
      return;
    }

    if (!groups[migration.newStandId]) {
      groups[migration.newStandId] = [];
    }

    groups[migration.newStandId].push({
      row: sheetRow,
      oldStandId: migration.oldStandId,
      newStandId: migration.newStandId,
      item: migration.item,
      calculatedConsumptionResolution: calculatedConsumptionDuplicateResolutions[sheetRow] || null
    });
  });

  Object.keys(groups).forEach(newStandId => {
    const group = groups[newStandId];

    if (group.length <= 1) {
      return;
    }

    result.duplicateGroups++;
    result.duplicateRows += group.length - 1;

    const first = group[0];
    const groupId = "DUP_" + pad2_(result.duplicateGroups);
    const hasCalculatedConsumptionResolution = group.some(entry => entry.calculatedConsumptionResolution);

    group.forEach((entry, index) => {
      const isFirst = index === 0;
      const valueStatus = isFirst
        ? "REFERENCE"
        : getDuplicateValueStatus_(first.item, entry.item);
      const recommendation = entry.calculatedConsumptionResolution
        ? "CONVERT_LOWER_VALUE_TO_CALCULATED_CONSUMPTION"
        : (hasCalculatedConsumptionResolution
          ? "KEEP"
          : (isFirst
          ? "KEEP"
          : (valueStatus === "SAME_VALUE" ? "CANDIDATE_DELETE_EXACT_DUPLICATE" : "REVIEW_VALUE_DIFFERS")));

      if (recommendation === "CONVERT_LOWER_VALUE_TO_CALCULATED_CONSUMPTION") {
        result.conversionRows++;
      } else if (recommendation === "CANDIDATE_DELETE_EXACT_DUPLICATE") {
        result.deleteCandidateRows++;
      } else if (recommendation === "REVIEW_VALUE_DIFFERS") {
        result.reviewRows++;
      }

      result.rows.push({
        group: groupId,
        row: entry.row,
        duplicateOfRow: isFirst ? "" : first.row,
        recommendation: recommendation,
        valueStatus: valueStatus,
        oldStandId: entry.oldStandId,
        newStandId: newStandId,
        objekt_id: entry.item.objekt_id,
        einheit_id: entry.item.einheit_id,
        zaehler_id: entry.item.zaehler_id,
        calculated_zaehler_id: entry.calculatedConsumptionResolution
          ? entry.calculatedConsumptionResolution.zaehler_id
          : "",
        zeitstempel: entry.item.zeitstempel,
        wert: entry.item.wert,
        quelle: entry.item.quelle || ""
      });
    });
  });

  return result;
}

function previewStandIdMigration(options) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Zaehlerstaende");

  if (!sheet) {
    throw new Error("Sheet 'Zaehlerstaende' fehlt.");
  }

  const values = sheet.getDataRange().getValues();

  if (values.length <= 1) {
    return analyzeStandIdMigrationRows_([], [], options);
  }

  const headers = values[0].map(header => String(header).trim().toLowerCase());
  const rows = values.slice(1);
  const result = analyzeStandIdMigrationRows_(headers, rows, options);

  Logger.log(JSON.stringify({
    totalRows: result.totalRows,
    migratableRows: result.migratableRows,
    changedRows: result.changedRows,
    unchangedRows: result.unchangedRows,
    unresolvedRows: result.unresolvedRows,
    duplicateRows: result.duplicateRows,
    mappingConflictRows: result.mappingConflictRows,
    missingHeaders: result.missingHeaders
  }));

  return result;
}

function previewStandIdDuplicateRows(options) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Zaehlerstaende");

  if (!sheet) {
    throw new Error("Sheet 'Zaehlerstaende' fehlt.");
  }

  const values = sheet.getDataRange().getValues();

  if (values.length <= 1) {
    return analyzeStandIdDuplicateRows_([], [], options);
  }

  const headers = values[0].map(header => String(header).trim().toLowerCase());
  const rows = values.slice(1);
  const result = analyzeStandIdDuplicateRows_(headers, rows, options);

  Logger.log(JSON.stringify({
    totalRows: result.totalRows,
    duplicateGroups: result.duplicateGroups,
    duplicateRows: result.duplicateRows,
    conversionRows: result.conversionRows,
    deleteCandidateRows: result.deleteCandidateRows,
    reviewRows: result.reviewRows,
    missingHeaders: result.missingHeaders
  }));

  return result;
}

function applyStandIdMigration_(options) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getSheetByName("Zaehlerstaende");

  if (!sheet) {
    throw new Error("Sheet 'Zaehlerstaende' fehlt.");
  }

  const values = sheet.getDataRange().getValues();

  if (values.length <= 1) {
    return previewStandIdMigration(options);
  }

  const headers = values[0].map(header => String(header).trim().toLowerCase());
  const rows = values.slice(1);
  const preview = analyzeStandIdMigrationRows_(headers, rows, options);

  if (preview.missingHeaders.length > 0) {
    throw new Error("Fehlende Spalten: " + preview.missingHeaders.join(", "));
  }

  if (preview.unresolvedRows > 0 || preview.duplicateRows > 0 || preview.mappingConflictRows > 0) {
    throw new Error("Migration abgebrochen: " + preview.unresolvedRows + " unklare Zeilen, " + preview.duplicateRows + " doppelte neue stand_id, " + preview.mappingConflictRows + " Mapping-Konflikte.");
  }

  const indexes = getMigrationHeaderIndexes_(headers);
  const mappingResult = buildExistingEinheitMappingFromRows_(headers, rows, options);
  const migrationOptions = Object.assign({}, options || {}, {
    existingEinheitMapping: mappingResult.mapping
  });
  migrationOptions.calculatedConsumptionDuplicateResolutions =
    buildCalculatedConsumptionDuplicateResolutions_(headers, rows, migrationOptions);
  const migratedRows = rows.map((row, index) => {
    const sheetRow = index + 2;
    const item = getMigrationItemFromRow_(row, headers);
    const migration = buildMigratedZaehlerstandItem_(item, Object.assign({}, migrationOptions, {
      sheetRow: sheetRow
    }));
    const nextRow = row.slice();

    nextRow[indexes.stand_id] = migration.item.stand_id;
    nextRow[indexes.objekt_id] = migration.item.objekt_id;
    nextRow[indexes.einheit_id] = migration.item.einheit_id;
    nextRow[indexes.zaehler_id] = migration.item.zaehler_id;

    return nextRow;
  });

  sheet.getRange(2, 1, migratedRows.length, headers.length).setValues(migratedRows);

  return preview;
}

/** Im Editor ausführen: schreibt das Ergebnis ins Ausführungsprotokoll (sonst bliebe es unsichtbar). */
function applyStandIdMigration() {
  const result = applyStandIdMigration_.apply(null, arguments);
  console.log('applyStandIdMigration – Ergebnis: ' + JSON.stringify(result));
  return result;
}

function getOrCreateStandIdMigrationReportSheet_(ss) {
  const sheetName = "_migration_stand_id_report";
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  sheet.clear();
  return sheet;
}

function writeStandIdMigrationSection_(sheet, startRow, title, headers, rows) {
  sheet.getRange(startRow, 1).setValue(title);
  sheet.getRange(startRow, 1).setFontWeight("bold");

  if (headers.length > 0) {
    sheet.getRange(startRow + 1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(startRow + 1, 1, 1, headers.length).setFontWeight("bold");
  }

  if (rows.length > 0) {
    sheet.getRange(startRow + 2, 1, rows.length, headers.length).setValues(rows);
  }

  return startRow + Math.max(rows.length, 1) + 4;
}

function writeStandIdMigrationReport(options) {
  const preview = previewStandIdMigration(options);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = getOrCreateStandIdMigrationReportSheet_(ss);
  let nextRow = 1;

  const summaryRows = [
    ["totalRows", preview.totalRows],
    ["migratableRows", preview.migratableRows],
    ["changedRows", preview.changedRows],
    ["unchangedRows", preview.unchangedRows],
    ["unresolvedRows", preview.unresolvedRows],
    ["duplicateRows", preview.duplicateRows],
    ["mappingConflictRows", preview.mappingConflictRows],
    ["missingHeaders", preview.missingHeaders.join(", ")]
  ];

  nextRow = writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Summary",
    ["metric", "value"],
    summaryRows
  );

  nextRow = writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Unresolved Rows",
    ["row", "reason", "stand_id", "zaehler_id", "zeitstempel"],
    preview.unresolved.map(item => [
      item.row,
      item.reason,
      item.stand_id,
      item.zaehler_id,
      item.zeitstempel
    ])
  );

  nextRow = writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Mapping Conflicts",
    ["key", "objekt_id", "zaehler_id", "einheit_ids", "rows"],
    preview.mappingConflicts.map(item => [
      item.key,
      item.objekt_id,
      item.zaehler_id,
      item.einheit_ids,
      item.rows
    ])
  );

  nextRow = writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Duplicate New stand_id Rows",
    ["row", "duplicateOfRow", "new stand_id"],
    preview.duplicates.map(item => [
      item.row,
      item.duplicateOfRow,
      item.stand_id
    ])
  );

  writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Changed Rows",
    ["row", "oldStandId", "newStandId", "objekt_id", "einheit_id", "zaehler_id", "migrationNote"],
    preview.changes.map(item => [
      item.row,
      item.oldStandId,
      item.newStandId,
      item.objekt_id,
      item.einheit_id,
      item.zaehler_id,
      item.migrationNote
    ])
  );

  reportSheet.autoResizeColumns(1, 7);
  Logger.log("Migrationsreport geschrieben: _migration_stand_id_report");

  return {
    sheetName: "_migration_stand_id_report",
    totalRows: preview.totalRows,
    migratableRows: preview.migratableRows,
    changedRows: preview.changedRows,
    unresolvedRows: preview.unresolvedRows,
    duplicateRows: preview.duplicateRows,
    mappingConflictRows: preview.mappingConflictRows
  };
}

function getOrCreateStandIdDuplicateReportSheet_(ss) {
  const sheetName = "_migration_duplicate_report";
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  sheet.clear();
  return sheet;
}

function writeStandIdDuplicateReport(options) {
  const preview = previewStandIdDuplicateRows(options);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const reportSheet = getOrCreateStandIdDuplicateReportSheet_(ss);
  let nextRow = 1;

  const summaryRows = [
    ["totalRows", preview.totalRows],
    ["duplicateGroups", preview.duplicateGroups],
    ["duplicateRows", preview.duplicateRows],
    ["conversionRows", preview.conversionRows],
    ["deleteCandidateRows", preview.deleteCandidateRows],
    ["reviewRows", preview.reviewRows],
    ["missingHeaders", preview.missingHeaders.join(", ")]
  ];

  nextRow = writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Summary",
    ["metric", "value"],
    summaryRows
  );

  writeStandIdMigrationSection_(
    reportSheet,
    nextRow,
    "Duplicate Groups",
    [
      "group",
      "row",
      "duplicateOfRow",
      "recommendation",
      "valueStatus",
      "oldStandId",
      "newStandId",
      "objekt_id",
      "einheit_id",
      "zaehler_id",
      "calculated_zaehler_id",
      "zeitstempel",
      "wert",
      "quelle"
    ],
    preview.rows.map(item => [
      item.group,
      item.row,
      item.duplicateOfRow,
      item.recommendation,
      item.valueStatus,
      item.oldStandId,
      item.newStandId,
      item.objekt_id,
      item.einheit_id,
      item.zaehler_id,
      item.calculated_zaehler_id,
      item.zeitstempel,
      item.wert,
      item.quelle
    ])
  );

  reportSheet.autoResizeColumns(1, 14);
  Logger.log("Duplikatreport geschrieben: _migration_duplicate_report");

  return {
    sheetName: "_migration_duplicate_report",
    totalRows: preview.totalRows,
    duplicateGroups: preview.duplicateGroups,
    duplicateRows: preview.duplicateRows,
    conversionRows: preview.conversionRows,
    deleteCandidateRows: preview.deleteCandidateRows,
    reviewRows: preview.reviewRows
  };
}
