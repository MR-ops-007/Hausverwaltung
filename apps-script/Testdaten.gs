/**
 * Testdaten und Stammdaten-Seeds (Objekt `TEST`, Struktur der Lokstedter Straße).
 * Im Editor ausführbar: `ensureProdTestData`, `ensureLokStructureData`.
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

function getProdTestSeedData_() {
  return {
    objekte: [
      {
        objekt_id: "TEST",
        bezeichnung: "Test fuer Produktivsystem",
        strasse: "Am Geldspeicher 1",
        plz: "00000",
        ort: "Entenhausen",
        adresszusatz: "Onkel Dagobert Platz",
        besitzer_id: ""
      }
    ],
    einheiten: [
      {
        einheit_id: "TEST_WE_01",
        objekt_id: "TEST",
        typ: "Wohnung",
        nummer: "WE 01 TEST",
        qm: 55,
        personen_standard: 2
      },
      {
        einheit_id: "TEST_WE_02",
        objekt_id: "TEST",
        typ: "Wohnung",
        nummer: "WE 02 TEST Leerstand",
        qm: 45,
        personen_standard: 1
      },
      {
        einheit_id: "TEST_Allgemein",
        objekt_id: "TEST",
        typ: "Allgemein",
        nummer: "Allgemein TEST",
        qm: 0,
        personen_standard: 0
      }
    ],
    zaehler: [
      {
        zaehler_id: "Z_STROM_KWH_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Wohnung 1 (OVAG)",
        einheit: "KWh",
        einbauort: "Elektroraum",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Wohnung 1 TEST",
        einheit: "m3",
        einbauort: "Heizung",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 4,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_WOHNUNG_1",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_01",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser Wohnung 1 TEST",
        einheit: "m3",
        einbauort: "Heizung",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 2,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_STROM_KWH_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Wohnung 2 TEST Leerstand",
        einheit: "KWh",
        einbauort: "Testbereich",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Wohnung 2 TEST Leerstand",
        einheit: "m3",
        einbauort: "Testbereich",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 4,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_WOHNUNG_2",
        objekt_id: "TEST",
        einheit_id: "TEST_WE_02",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser Wohnung 2 TEST Leerstand",
        einheit: "m3",
        einbauort: "Testbereich",
        stellen: 4,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 2,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Leerstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_STROM_KWH_ALLGEMEIN",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "strom_ht_kwh",
        bezeichnung: "Strom Allgemein TEST",
        einheit: "KWh",
        einbauort: "Testbereich Allgemein",
        stellen: 5,
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_KALTWASSER_KW_HAUPTZAEHLER",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "kaltwasser_m3",
        bezeichnung: "Kaltwasser Hauptzähler TEST",
        einheit: "m3",
        einbauort: "Testbereich Allgemein",
        stellen: 6,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_WARMWASSER_WW_ZULAUF",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "warmwasser_m3",
        bezeichnung: "Warmwasser (WW Zulauf) TEST",
        einheit: "m3",
        einbauort: "Testbereich Allgemein",
        stellen: 6,
        ueberlauf_erlaubt: true,
        max_plausibler_verbrauch: 100,
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Allgemeinbereich",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_OEL_STAND_IN_CM",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "oel_stand_cm",
        bezeichnung: "Heizung Ölstand (cm) TEST",
        einheit: "cm",
        einbauort: "Testbereich Allgemein",
        stellen: "",
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: "",
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Oelstand",
        erfassbar: true,
        berechnet: false
      },
      {
        zaehler_id: "Z_OEL_GETANKT_LITER",
        objekt_id: "TEST",
        einheit_id: "TEST_Allgemein",
        medium: "oel_stand_l",
        bezeichnung: "Heizung Oel getankt (Liter) TEST",
        einheit: "l",
        einbauort: "Testbereich Allgemein",
        stellen: "",
        ueberlauf_erlaubt: false,
        max_plausibler_verbrauch: "",
        aktiv: true,
        ersetzt_durch_zaehler_id: "",
        hinweis: "Testzaehler fuer Oellieferung",
        erfassbar: true,
        berechnet: false
      }
    ]
  };
}

function getLokEinheitEntranceMapping_() {
  return {
    LOK_WE_01: "A",
    LOK_WE_02: "A",
    LOK_WE_03: "A",
    LOK_WE_04: "A",
    LOK_WE_05: "A",
    LOK_WE_06: "B",
    LOK_WE_07: "B",
    LOK_WE_08: "B",
    LOK_WE_09: "B",
    LOK_WE_10_A: "B",
    LOK_WE_10_B: "B",
    LOK_WE_10_S: "B",
    LOK_WE_11: "C",
    LOK_WE_12: "C",
    LOK_WE_13: "C",
    LOK_WE_14: "C",
    LOK_WE_15: "C",
    LOK_GE_01: "A",
    LOK_Allgemein: "Allgemein"
  };
}

function getLokEinheitDisplayName_(einheitId) {
  const explicitNames = {
    LOK_WE_10_A: "Wohnung 10 A",
    LOK_WE_10_B: "Wohnung 10 B",
    LOK_WE_10_S: "Wohnung 10 S",
    LOK_GE_01: "Gewerbe 1",
    LOK_Allgemein: "Allgemein"
  };

  if (explicitNames[einheitId]) {
    return explicitNames[einheitId];
  }

  const wohnungMatch = String(einheitId).match(/^LOK_WE_(\d{2})$/);

  if (wohnungMatch) {
    return "Wohnung " + Number(wohnungMatch[1]);
  }

  return String(einheitId).replace("LOK_", "").replace(/_/g, " ");
}

function getLokEinheitTyp_(einheitId) {
  if (einheitId === "LOK_Allgemein") {
    return "Allgemein";
  }

  if (String(einheitId).indexOf("LOK_GE_") === 0) {
    return "Gewerbe";
  }

  return "Wohnung";
}

function getLokEinheitSeedData_() {
  const entranceMapping = getLokEinheitEntranceMapping_();

  return Object.keys(entranceMapping).map(einheitId => ({
    einheit_id: einheitId,
    objekt_id: "LOK",
    typ: getLokEinheitTyp_(einheitId),
    nummer: getLokEinheitDisplayName_(einheitId),
    qm: "",
    personen_standard: "",
    eingang: entranceMapping[einheitId]
  }));
}

function buildLokZaehlerId_(einheitId, medium, messpunkt) {
  return [
    "Z",
    einheitId,
    medium,
    messpunkt || ""
  ].filter(part => !isBlankValue_(part)).join("_");
}

function createLokWohnungMeters_(einheitId, entrance) {
  const label = getLokEinheitDisplayName_(einheitId);
  const location = entrance === "Allgemein"
    ? "Allgemein"
    : "Eingang " + entrance;

  return [
    {
      zaehler_id: buildLokZaehlerId_(einheitId, "strom_ht_kwh"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "strom_ht_kwh",
      bezeichnung: "Strom " + label,
      einheit: "kWh",
      einbauort: location,
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    },
    {
      zaehler_id: buildLokZaehlerId_(einheitId, "kaltwasser_m3"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "kaltwasser_m3",
      bezeichnung: "Kaltwasser " + label,
      einheit: "m3",
      einbauort: location,
      stellen: 4,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 4,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    },
    {
      zaehler_id: buildLokZaehlerId_(einheitId, "warmwasser_m3"),
      objekt_id: "LOK",
      einheit_id: einheitId,
      medium: "warmwasser_m3",
      bezeichnung: "Warmwasser " + label,
      einheit: "m3",
      einbauort: location,
      stellen: 4,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 2,
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      hinweis: "",
      erfassbar: true,
      berechnet: false
    }
  ];
}

function getLokSeedData_() {
  const entranceMapping = getLokEinheitEntranceMapping_();
  const einheiten = getLokEinheitSeedData_();
  const wohnungAndGewerbeUnitIds = einheiten
    .filter(einheit => einheit.einheit_id !== "LOK_Allgemein")
    .map(einheit => einheit.einheit_id);
  const zaehler = [];

  wohnungAndGewerbeUnitIds.forEach(einheitId => {
    createLokWohnungMeters_(einheitId, entranceMapping[einheitId]).forEach(row => zaehler.push(row));
  });

  [
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "strom_ht_kwh"),
      medium: "strom_ht_kwh",
      bezeichnung: "Strom Allgemein",
      einheit: "kWh",
      einbauort: "Allgemein",
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      hinweis: "Allgemeinstrom Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "strom_nt_kwh"),
      medium: "strom_nt_kwh",
      bezeichnung: "Strom NT Allgemein",
      einheit: "kWh",
      einbauort: "Allgemein",
      stellen: 5,
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: 100,
      hinweis: "Niedertarif Allgemein Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "kaltwasser_m3", "hauptzaehler"),
      medium: "kaltwasser_m3",
      bezeichnung: "Kaltwasser Hauptzähler",
      einheit: "m3",
      einbauort: "Allgemein",
      stellen: 6,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 100,
      hinweis: "Hauptzähler Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "warmwasser_m3", "zulauf"),
      medium: "warmwasser_m3",
      bezeichnung: "Warmwasser Zulauf",
      einheit: "m3",
      einbauort: "Allgemein",
      stellen: 6,
      ueberlauf_erlaubt: true,
      max_plausibler_verbrauch: 100,
      hinweis: "Warmwasser-Zulauf Lokschuppen"
    },
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "oel_stand_cm"),
      medium: "oel_stand_cm",
      bezeichnung: "Heizung Ölstand (cm)",
      einheit: "cm",
      einbauort: "Heizung",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      hinweis: "Rückläufiger Füllstand"
    },
    {
      zaehler_id: buildLokZaehlerId_("LOK_Allgemein", "oel_stand_l"),
      medium: "oel_stand_l",
      bezeichnung: "Heizung Öl getankt (Liter)",
      einheit: "l",
      einbauort: "Heizung",
      stellen: "",
      ueberlauf_erlaubt: false,
      max_plausibler_verbrauch: "",
      hinweis: "Erfassung von Öllieferungen"
    }
  ].forEach(row => {
    zaehler.push(Object.assign({
      objekt_id: "LOK",
      einheit_id: "LOK_Allgemein",
      aktiv: true,
      ersetzt_durch_zaehler_id: "",
      erfassbar: true,
      berechnet: false
    }, row));
  });

  return {
    objekte: [
      {
        objekt_id: "LOK",
        eingange: "A,B,C"
      }
    ],
    einheiten: einheiten,
    zaehler: zaehler
  };
}

function ensureSheetHeaders_(sheet, headerNames) {
  const lastColumn = sheet.getLastColumn();
  const existingHeaders = lastColumn > 0
    ? sheet.getRange(1, 1, 1, lastColumn).getValues()[0].map(header => String(header).trim())
    : [];
  const normalizedExistingHeaders = existingHeaders.map(header => header.toLowerCase());
  const missingHeaders = headerNames.filter(headerName =>
    normalizedExistingHeaders.indexOf(String(headerName).toLowerCase()) === -1
  );

  if (missingHeaders.length === 0) {
    return [];
  }

  sheet.getRange(1, existingHeaders.length + 1, 1, missingHeaders.length).setValues([missingHeaders]);

  return missingHeaders;
}

function updateExistingRowBlankFieldsByKey_(sheet, keyName, item, fieldNames) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 1) {
    throw new Error("Sheet ohne Header: " + sheet.getName());
  }

  const headers = rows[0].map(header => String(header).trim());
  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const keyIndex = normalizedHeaders.indexOf(String(keyName).toLowerCase());

  if (keyIndex === -1) {
    throw new Error("Key-Spalte nicht gefunden: " + keyName + " in " + sheet.getName());
  }

  const rowIndex = rows.findIndex((row, index) =>
    index > 0 && String(row[keyIndex]).trim() === String(item[keyName]).trim()
  );

  if (rowIndex === -1) {
    return false;
  }

  let changed = false;

  fieldNames.forEach(fieldName => {
    const columnIndex = normalizedHeaders.indexOf(String(fieldName).toLowerCase());

    if (columnIndex === -1) {
      return;
    }

    const currentValue = rows[rowIndex][columnIndex];

    if (isBlankValue_(currentValue) && !isBlankValue_(item[fieldName])) {
      sheet.getRange(rowIndex + 1, columnIndex + 1).setValue(item[fieldName]);
      changed = true;
    }
  });

  return changed;
}

function appendIfMissingByKeys_(sheet, keyNames, item) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 1) {
    throw new Error("Sheet ohne Header: " + sheet.getName());
  }

  const headers = rows[0].map(h => String(h).trim());
  const normalizedHeaders = headers.map(h => h.toLowerCase());
  const normalizedKeyNames = keyNames.map(keyName => String(keyName).toLowerCase());
  const keyIndexes = normalizedKeyNames.map(keyName => normalizedHeaders.indexOf(keyName));

  const missingKeyName = normalizedKeyNames.find((keyName, index) => keyIndexes[index] === -1);

  if (missingKeyName) {
    throw new Error("Key-Spalte nicht gefunden: " + missingKeyName + " in " + sheet.getName());
  }

  const exists = rows.slice(1).some(row =>
    keyIndexes.every((keyIndex, index) => {
      const keyName = keyNames[index];
      return String(row[keyIndex]).trim() === String(item[keyName]).trim();
    })
  );

  if (exists) {
    return false;
  }

  sheet.appendRow(
    normalizedHeaders.map(h => getItemValueForHeader_(item, h))
  );

  return true;
}

function appendIfMissingByKey_(sheet, keyName, item) {
  return appendIfMissingByKeys_(sheet, [keyName], item);
}

function getLokReplacementZaehlerId_(einheitId, oldZaehlerId) {
  const oldId = String(oldZaehlerId || "").trim();

  if (oldId === "STROM") {
    return buildLokZaehlerId_(einheitId, "strom_ht_kwh");
  }

  if (oldId === "KW") {
    return buildLokZaehlerId_(einheitId, "kaltwasser_m3");
  }

  if (oldId === "WW") {
    return buildLokZaehlerId_(einheitId, "warmwasser_m3");
  }

  const allgemeinReplacement = {
    STROM_ALLGEMEIN: buildLokZaehlerId_("LOK_Allgemein", "strom_ht_kwh"),
    STROM_NT: buildLokZaehlerId_("LOK_Allgemein", "strom_nt_kwh"),
    KW_HAUPTZAEHLER: buildLokZaehlerId_("LOK_Allgemein", "kaltwasser_m3", "hauptzaehler"),
    WW_ZULAUF: buildLokZaehlerId_("LOK_Allgemein", "warmwasser_m3", "zulauf"),
    OEL_STAND_CM: buildLokZaehlerId_("LOK_Allgemein", "oel_stand_cm"),
    OEL_GETANKT_L: buildLokZaehlerId_("LOK_Allgemein", "oel_stand_l")
  };

  return allgemeinReplacement[oldId] || "";
}

function setRowFieldValue_(sheet, rowNumber, rowValues, normalizedHeaders, fieldName, value) {
  const columnIndex = normalizedHeaders.indexOf(String(fieldName).toLowerCase());

  if (columnIndex === -1) {
    return false;
  }

  if (String(rowValues[columnIndex]) === String(value)) {
    return false;
  }

  sheet.getRange(rowNumber, columnIndex + 1).setValue(value);
  return true;
}

function deactivateObsoleteLokShortCodeMeters_(sheet) {
  const rows = sheet.getDataRange().getValues();

  if (rows.length < 2) {
    return 0;
  }

  const headers = rows[0].map(header => String(header).trim());
  const normalizedHeaders = headers.map(header => header.toLowerCase());
  const objektIndex = normalizedHeaders.indexOf("objekt_id");
  const einheitIndex = normalizedHeaders.indexOf("einheit_id");
  const zaehlerIndex = normalizedHeaders.indexOf("zaehler_id");

  if (objektIndex === -1 || einheitIndex === -1 || zaehlerIndex === -1) {
    throw new Error("Pflichtspalten fehlen in Zaehler: objekt_id, einheit_id oder zaehler_id");
  }

  let changedRows = 0;

  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2;
    const objektId = String(row[objektIndex]).trim();
    const einheitId = String(row[einheitIndex]).trim();
    const zaehlerId = String(row[zaehlerIndex]).trim();
    const replacementId = objektId === "LOK"
      ? getLokReplacementZaehlerId_(einheitId, zaehlerId)
      : "";

    if (!replacementId || replacementId === zaehlerId) {
      return;
    }

    const changed = [
      setRowFieldValue_(sheet, rowNumber, row, normalizedHeaders, "aktiv", false),
      setRowFieldValue_(sheet, rowNumber, row, normalizedHeaders, "erfassbar", false),
      setRowFieldValue_(sheet, rowNumber, row, normalizedHeaders, "ersetzt_durch_zaehler_id", replacementId),
      setRowFieldValue_(sheet, rowNumber, row, normalizedHeaders, "hinweis", "Veraltete LOK-Kurz-ID; ersetzt durch einheitgebundene zaehler_id.")
    ].some(Boolean);

    if (changed) {
      changedRows++;
    }
  });

  return changedRows;
}

function ensureProdTestData_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const seed = getProdTestSeedData_();

  const sObjekte = ss.getSheetByName("Objekte");
  const sEinheiten = ss.getSheetByName("Einheiten");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sObjekte || !sEinheiten || !sZaehler) {
    throw new Error("Mindestens ein Stammdaten-Sheet fehlt: Objekte, Einheiten oder Zaehler");
  }

  let created = 0;

  seed.objekte.forEach(row => {
    if (appendIfMissingByKey_(sObjekte, "objekt_id", row)) created++;
  });

  seed.einheiten.forEach(row => {
    if (appendIfMissingByKey_(sEinheiten, "einheit_id", row)) created++;
  });

  seed.zaehler.forEach(row => {
    if (appendIfMissingByKeys_(sZaehler, ["objekt_id", "einheit_id", "zaehler_id"], row)) created++;
  });

  updateAktiveMieterView();

  return {
    status: "success",
    created: created,
    message: "Prod-Testdaten geprueft/angelegt"
  };
}

/** Im Editor ausführen: schreibt das Ergebnis ins Ausführungsprotokoll (sonst bliebe es unsichtbar). */
function ensureProdTestData() {
  const result = ensureProdTestData_.apply(null, arguments);
  console.log('ensureProdTestData – Ergebnis: ' + JSON.stringify(result));
  return result;
}

function ensureLokStructureData() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const seed = getLokSeedData_();

  const sObjekte = ss.getSheetByName("Objekte");
  const sEinheiten = ss.getSheetByName("Einheiten");
  const sZaehler = ss.getSheetByName("Zaehler");

  if (!sObjekte || !sEinheiten || !sZaehler) {
    throw new Error("Mindestens ein Stammdaten-Sheet fehlt: Objekte, Einheiten oder Zaehler");
  }

  const addedObjectHeaders = ensureSheetHeaders_(sObjekte, ["eingange"]);
  const addedUnitHeaders = ensureSheetHeaders_(sEinheiten, ["eingang"]);
  let updatedObjects = 0;
  let createdUnits = 0;
  let updatedUnits = 0;
  let createdMeters = 0;

  seed.objekte.forEach(row => {
    if (updateExistingRowBlankFieldsByKey_(sObjekte, "objekt_id", row, ["eingange"])) {
      updatedObjects++;
    }
  });

  seed.einheiten.forEach(row => {
    if (appendIfMissingByKey_(sEinheiten, "einheit_id", row)) {
      createdUnits++;
    } else if (updateExistingRowBlankFieldsByKey_(sEinheiten, "einheit_id", row, ["eingang"])) {
      updatedUnits++;
    }
  });

  seed.zaehler.forEach(row => {
    if (appendIfMissingByKeys_(sZaehler, ["objekt_id", "einheit_id", "zaehler_id"], row)) {
      createdMeters++;
    }
  });

  const deactivatedObsoleteMeters = deactivateObsoleteLokShortCodeMeters_(sZaehler);

  updateAktiveMieterView();

  Logger.log("LOK-Struktur aktualisiert: " + JSON.stringify({
    addedObjectHeaders: addedObjectHeaders,
    addedUnitHeaders: addedUnitHeaders,
    updatedObjects: updatedObjects,
    createdUnits: createdUnits,
    updatedUnits: updatedUnits,
    createdMeters: createdMeters,
    deactivatedObsoleteMeters: deactivatedObsoleteMeters
  }));

  return {
    status: "success",
    addedObjectHeaders: addedObjectHeaders,
    addedUnitHeaders: addedUnitHeaders,
    updatedObjects: updatedObjects,
    createdUnits: createdUnits,
    updatedUnits: updatedUnits,
    createdMeters: createdMeters,
    deactivatedObsoleteMeters: deactivatedObsoleteMeters,
    expectedMeters: seed.zaehler.length,
    message: "LOK-Struktur geprueft/angelegt"
  };
}
