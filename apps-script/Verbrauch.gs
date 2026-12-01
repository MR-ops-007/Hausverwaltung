/**
 * Verbrauchsberechnung und die Blätter `_view_verbrauch_*`.
 * Im Editor ausführbar: `updateVerbrauchViews`.
 *
 * Funktionen mit `_` am Ende sind intern und erscheinen nicht in der Auswahlliste des Editors.
 */

const VERBRAUCH_MONAT_HEADERS = [
  "jahr",
  "monat",
  "objekt_id",
  "einheit_id",
  "einheit_name",
  "mieter_name",
  "einheit_typ",
  "verbrauchsgruppe",
  "untergruppe",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "einbauort",
  "start_datum",
  "start_wert",
  "end_datum",
  "end_wert",
  "differenz_gesamt",
  "tage_gesamt",
  "tage_im_monat",
  "anteil_im_monat",
  "verbrauch_monat",
  "einheit",
  "berechnungsmethode",
  "plausibilitaet_status",
  "plausibilitaet_hinweis",
  "pruefung_erforderlich",
  "in_summe_beruecksichtigen",
  "berechnet_am"
];

const VERBRAUCH_JAHR_HEADERS = [
  "jahr",
  "objekt_id",
  "einheit_id",
  "einheit_name",
  "mieter_name",
  "einheit_typ",
  "verbrauchsgruppe",
  "untergruppe",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "verbrauch_jahr",
  "verbrauch_monat_durchschnitt",
  "anzahl_monate_mit_verbrauch",
  "anzahl_warnungen",
  "plausibilitaet_status",
  "in_summe_beruecksichtigen",
  "berechnet_am"
];

const VERBRAUCH_AUDIT_HEADERS = [
  "status",
  "objekt_id",
  "einheit_id",
  "zaehler_id",
  "medium",
  "bezeichnung",
  "aktiv",
  "readings_count",
  "intervalle_count",
  "erwartete_monatszeilen",
  "monatszeilen",
  "jahreszeilen",
  "source_keys",
  "hinweis",
  "berechnet_am"
];

const VERBRAUCH_BILANZ_JAHR_HEADERS = [
  "jahr",
  "objekt_id",
  "bilanz_id",
  "label",
  "medium",
  "einheit",
  "wert",
  "wert_monat_durchschnitt",
  "anzahl_monate_mit_verbrauch",
  "source_zaehler_ids",
  "missing_source_zaehler_ids",
  "formel_text",
  "plausibilitaet_status",
  "berechnet_am"
];

function toVerbrauchNumber_(value) {
  if (isBlankValue_(value)) {
    return null;
  }

  const normalized = typeof value === "string"
    ? value.replace(",", ".").trim()
    : value;
  const number = Number(normalized);

  return isFinite(number) ? number : null;
}

function formatVerbrauchDate_(value) {
  const date = value instanceof Date ? value : parseTimestampForStandId_(value);

  return [
    date.getFullYear(),
    pad2_(date.getMonth() + 1),
    pad2_(date.getDate())
  ].join("-");
}

function formatVerbrauchTimestamp_(value) {
  const date = value instanceof Date ? value : parseTimestampForStandId_(value);
  return Utilities.formatDate(date, "Europe/Berlin", "yyyy-MM-dd HH:mm");
}

function formatVerbrauchMonth_(date) {
  return [
    date.getFullYear(),
    pad2_(date.getMonth() + 1)
  ].join("-");
}

function daysBetween_(startDate, endDate) {
  return (endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000);
}

function overlapDays_(startA, endA, startB, endB) {
  const start = Math.max(startA.getTime(), startB.getTime());
  const end = Math.min(endA.getTime(), endB.getTime());

  return Math.max(0, (end - start) / (24 * 60 * 60 * 1000));
}

function buildLookupByKey_(rows, keyName) {
  const result = {};

  (rows || []).forEach(row => {
    if (!isBlankValue_(row[keyName])) {
      result[String(row[keyName]).trim()] = row;
    }
  });

  return result;
}

function buildVerbrauchMeterKey_(objektId, einheitId, zaehlerId) {
  return [objektId, einheitId, zaehlerId].map(value => String(value || "").trim()).join("||");
}

function normalizeLegacyZaehlerIdForLookup_(zaehlerId) {
  const id = String(zaehlerId || "").trim().toUpperCase();

  return id
    .replace(/^Z_STROM_HT_KWH_/, "Z_STROM_KWH_")
    .replace(/^Z_STROM_NT_KWH_/, "Z_STROM_KWH_");
}

function setUniqueLookupValue_(lookup, key, value) {
  if (isBlankValue_(key)) {
    return;
  }

  if (!lookup[key]) {
    lookup[key] = value;
    return;
  }

  if (lookup[key] !== value) {
    lookup[key] = "__AMBIGUOUS__";
  }
}

function buildVerbrauchMeterIndexes_(zaehlerRows) {
  const byExactKey = {};
  const byObjectAndZaehlerId = {};
  const byObjectAndNormalizedZaehlerId = {};

  (zaehlerRows || []).forEach(zaehler => {
    const exactKey = buildVerbrauchMeterKey_(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const objectId = String(zaehler.objekt_id || "").trim();
    const zaehlerId = String(zaehler.zaehler_id || "").trim();
    const normalizedZaehlerId = normalizeLegacyZaehlerIdForLookup_(zaehlerId);

    byExactKey[exactKey] = zaehler;
    setUniqueLookupValue_(byObjectAndZaehlerId, [objectId, zaehlerId].join("||"), exactKey);
    setUniqueLookupValue_(byObjectAndNormalizedZaehlerId, [objectId, normalizedZaehlerId].join("||"), exactKey);
  });

  return {
    byExactKey: byExactKey,
    byObjectAndZaehlerId: byObjectAndZaehlerId,
    byObjectAndNormalizedZaehlerId: byObjectAndNormalizedZaehlerId
  };
}

function resolveVerbrauchReadingMeter_(row, indexes) {
  const exactKey = buildVerbrauchMeterKey_(row.objekt_id, row.einheit_id, row.zaehler_id);

  if (indexes.byExactKey[exactKey]) {
    return {
      key: exactKey,
      zaehler: indexes.byExactKey[exactKey],
      sourceKey: exactKey,
      status: "EXAKT"
    };
  }

  const objectId = String(row.objekt_id || "").trim();
  const zaehlerId = String(row.zaehler_id || "").trim();
  const objectZaehlerKey = [objectId, zaehlerId].join("||");
  const uniqueByZaehlerId = indexes.byObjectAndZaehlerId[objectZaehlerKey];

  if (uniqueByZaehlerId && uniqueByZaehlerId !== "__AMBIGUOUS__") {
    return {
      key: uniqueByZaehlerId,
      zaehler: indexes.byExactKey[uniqueByZaehlerId],
      sourceKey: exactKey,
      status: "KANONISCHE_EINHEIT"
    };
  }

  const normalizedZaehlerId = normalizeLegacyZaehlerIdForLookup_(zaehlerId);
  const normalizedKey = [objectId, normalizedZaehlerId].join("||");
  const uniqueByAlias = indexes.byObjectAndNormalizedZaehlerId[normalizedKey];

  if (uniqueByAlias && uniqueByAlias !== "__AMBIGUOUS__") {
    return {
      key: uniqueByAlias,
      zaehler: indexes.byExactKey[uniqueByAlias],
      sourceKey: exactKey,
      status: "KANONISCHE_ZAEHLER_ID"
    };
  }

  return {
    key: exactKey,
    zaehler: null,
    sourceKey: exactKey,
    status: "UNGELOEST"
  };
}

function getVerbrauchsgruppe_(einheit, zaehler) {
  const typ = String((einheit && einheit.typ) || "").toLowerCase();
  const einheitId = String(zaehler.einheit_id || "").toLowerCase();
  const bezeichnung = String(zaehler.bezeichnung || "").toLowerCase();

  if (String(zaehler.berechnet).toLowerCase() === "true" || zaehler.berechnet === true) {
    return "BERECHNET";
  }

  if (bezeichnung.indexOf("hauptzähler") !== -1 || bezeichnung.indexOf("gesamt") !== -1 || bezeichnung.indexOf("zulauf") !== -1) {
    return "HAUPTZAEHLER";
  }

  if (typ === "gewerbe" || einheitId.indexOf("_ge_") !== -1) {
    return "GEWERBE";
  }

  if (typ === "allgemein" || einheitId.indexOf("allgemein") !== -1) {
    return "ALLGEMEIN";
  }

  return "WOHNUNG";
}

function getVerbrauchUntergruppe_(einheit, zaehler) {
  const text = [
    zaehler.einheit_id || "",
    zaehler.bezeichnung || "",
    zaehler.einbauort || ""
  ].join(" ").toLowerCase();

  if (text.indexOf("flur") !== -1) return "FLUR";
  if (text.indexOf("heizung") !== -1) return "HEIZUNG";
  if (text.indexOf("privat nt") !== -1 || text.indexOf(" nt") !== -1) return "PRIVAT_NT";
  if (text.indexOf("privat ht") !== -1 || text.indexOf(" ht") !== -1) return "PRIVAT_HT";
  if (text.indexOf("zulauf") !== -1) return "WW_ZULAUF";
  if (text.indexOf("hauptzähler") !== -1) return "HAUPTZAEHLER";

  return "";
}

function isReverseFillLevelMedium_(zaehler) {
  const medium = String(zaehler.medium || "").toLowerCase();
  const zaehlerId = String(zaehler.zaehler_id || "").toLowerCase();

  return medium === "oel_stand_cm" || zaehlerId.indexOf("oel_stand_in_cm") !== -1;
}

function calculateVerbrauchDifference_(startWert, endWert, zaehler) {
  const start = toVerbrauchNumber_(startWert);
  const end = toVerbrauchNumber_(endWert);

  if (start === null || end === null) {
    return {
      verbrauch: "",
      methode: "NICHT_BERECHENBAR",
      status: "NICHT_BERECHENBAR",
      hinweis: "Start- oder Endwert ist keine Zahl.",
      pruefung: true,
      inSumme: false
    };
  }

  if (isReverseFillLevelMedium_(zaehler)) {
    if (end <= start) {
      return {
        verbrauch: start - end,
        methode: "OEL_FUELLSTAND",
        status: "OK",
        hinweis: "",
        pruefung: false,
        inSumme: true
      };
    }

    return {
      verbrauch: 0,
      methode: "OEL_FUELLSTAND",
      status: "WARNUNG_FUELLSTAND_GESTIEGEN",
      hinweis: "Füllstand ist gestiegen. Bitte Betankung, Korrektur oder Messfehler prüfen.",
      pruefung: true,
      inSumme: true
    };
  }

  if (end >= start) {
    return {
      verbrauch: end - start,
      methode: "DIREKT",
      status: "OK",
      hinweis: "",
      pruefung: false,
      inSumme: true
    };
  }

  const stellen = toVerbrauchNumber_(zaehler.stellen);
  const ueberlaufErlaubt = zaehler.ueberlauf_erlaubt === true ||
    String(zaehler.ueberlauf_erlaubt).toLowerCase() === "true";

  if (ueberlaufErlaubt && stellen !== null && stellen > 0) {
    const basis = Math.pow(10, stellen);

    return {
      verbrauch: basis - start + end,
      methode: "UEBERLAUF",
      status: "WARNUNG_UEBERLAUF",
      hinweis: "Endwert ist niedriger als Startwert. Verbrauch wurde als Überlauf berechnet und muss fachlich geprüft werden.",
      pruefung: true,
      inSumme: true
    };
  }

  return {
    verbrauch: "",
    methode: "NICHT_BERECHENBAR",
    status: "WARNUNG_RUECKLAEUFIG",
    hinweis: "Endwert ist niedriger als Startwert. Bitte Zählerwechsel, Korrektur oder Eingabefehler prüfen.",
    pruefung: true,
    inSumme: false
  };
}

function buildMonatsSegmente_(startDate, endDate) {
  const segmente = [];
  let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
  const totalDays = daysBetween_(startDate, endDate);

  while (cursor.getTime() < endDate.getTime()) {
    const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
    const tageImMonat = overlapDays_(startDate, endDate, monthStart, monthEnd);

    if (tageImMonat > 0) {
      segmente.push({
        jahr: monthStart.getFullYear(),
        monat: formatVerbrauchMonth_(monthStart),
        tageImMonat: tageImMonat,
        anteil: totalDays > 0 ? tageImMonat / totalDays : 0
      });
    }

    cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
  }

  return segmente;
}

function buildVerbrauchViewData_(data, options) {
  const zaehlerRows = data.zaehler || data.Zaehler || [];
  const zaehlerstaendeRows = data.zaehlerstaende || data.Zaehlerstaende || [];
  const einheitenRows = data.einheiten || data.Einheiten || [];
  const aktiveMieterRows = data.view_aktive_mieter || data._view_aktive_mieter || [];
  const berechnetAm = (options && options.berechnetAm) || formatVerbrauchDate_(new Date());

  const einheitenById = buildLookupByKey_(einheitenRows, "einheit_id");
  const mieterByEinheitId = buildLookupByKey_(aktiveMieterRows, "einheit_id");
  const meterIndexes = buildVerbrauchMeterIndexes_(zaehlerRows);
  const readingsByMeter = {};
  const auditByMeter = {};
  const unresolvedReadingGroups = {};

  zaehlerRows.forEach(zaehler => {
    const key = buildVerbrauchMeterKey_(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);

    auditByMeter[key] = {
      zaehler: zaehler,
      readings_count: 0,
      intervalle_count: 0,
      erwartete_monatszeilen: 0,
      monatszeilen: 0,
      jahreszeilen: 0,
      sourceKeys: {}
    };
  });

  zaehlerstaendeRows.forEach(row => {
    const resolved = resolveVerbrauchReadingMeter_(row, meterIndexes);

    if (!resolved.zaehler) {
      const unresolvedKey = resolved.sourceKey;

      if (!unresolvedReadingGroups[unresolvedKey]) {
        unresolvedReadingGroups[unresolvedKey] = {
          row: row,
          readings_count: 0
        };
      }

      unresolvedReadingGroups[unresolvedKey].readings_count++;
      return;
    }

    const key = resolved.key;

    if (!readingsByMeter[key]) {
      readingsByMeter[key] = [];
    }

    readingsByMeter[key].push(row);

    if (!auditByMeter[key]) {
      auditByMeter[key] = {
        zaehler: resolved.zaehler,
        readings_count: 0,
        intervalle_count: 0,
        erwartete_monatszeilen: 0,
        monatszeilen: 0,
        jahreszeilen: 0,
        sourceKeys: {}
      };
    }

    auditByMeter[key].readings_count++;
    auditByMeter[key].sourceKeys[resolved.sourceKey] = true;
  });

  Object.keys(readingsByMeter).forEach(key => {
    readingsByMeter[key].sort((a, b) => parseTimestampForStandId_(a.zeitstempel).getTime() - parseTimestampForStandId_(b.zeitstempel).getTime());
    auditByMeter[key].intervalle_count = Math.max(0, readingsByMeter[key].length - 1);
  });

  const monatRows = [];

  zaehlerRows.forEach(zaehler => {
    const key = buildVerbrauchMeterKey_(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const readings = readingsByMeter[key] || [];
    const einheit = einheitenById[String(zaehler.einheit_id || "").trim()] || {};
    const mieter = mieterByEinheitId[String(zaehler.einheit_id || "").trim()] || {};
    const audit = auditByMeter[key];

    for (let index = 1; index < readings.length; index++) {
      const startReading = readings[index - 1];
      const endReading = readings[index];
      const startDate = parseTimestampForStandId_(startReading.zeitstempel);
      const endDate = parseTimestampForStandId_(endReading.zeitstempel);

      if (!(endDate.getTime() > startDate.getTime())) {
        continue;
      }

      const totalDays = daysBetween_(startDate, endDate);
      const diff = calculateVerbrauchDifference_(startReading.wert, endReading.wert, zaehler);
      const segmente = buildMonatsSegmente_(startDate, endDate);
      const verbrauchsgruppe = getVerbrauchsgruppe_(einheit, zaehler);
      const untergruppe = getVerbrauchUntergruppe_(einheit, zaehler);

      if (audit) {
        audit.erwartete_monatszeilen += segmente.length;
      }

      segmente.forEach(segment => {
        const verbrauchMonat = diff.verbrauch === "" ? "" : diff.verbrauch * segment.anteil;

        if (audit) {
          audit.monatszeilen++;
        }

        monatRows.push({
          jahr: segment.jahr,
          monat: segment.monat,
          objekt_id: zaehler.objekt_id || "",
          einheit_id: zaehler.einheit_id || "",
          einheit_name: einheit.nummer || einheit.bezeichnung || zaehler.einheit_id || "",
          mieter_name: mieter.mieter_name || "",
          einheit_typ: einheit.typ || "",
          verbrauchsgruppe: verbrauchsgruppe,
          untergruppe: untergruppe,
          zaehler_id: zaehler.zaehler_id || "",
          medium: zaehler.medium || "",
          bezeichnung: zaehler.bezeichnung || zaehler.zaehler_id || "",
          einbauort: zaehler.einbauort || "",
          start_datum: formatVerbrauchDate_(startDate),
          start_wert: startReading.wert,
          end_datum: formatVerbrauchDate_(endDate),
          end_wert: endReading.wert,
          differenz_gesamt: diff.verbrauch,
          tage_gesamt: totalDays,
          tage_im_monat: segment.tageImMonat,
          anteil_im_monat: segment.anteil,
          verbrauch_monat: verbrauchMonat,
          einheit: zaehler.einheit || "",
          berechnungsmethode: diff.methode,
          plausibilitaet_status: diff.status,
          plausibilitaet_hinweis: diff.hinweis,
          pruefung_erforderlich: diff.pruefung,
          in_summe_beruecksichtigen: diff.inSumme,
          berechnet_am: berechnetAm
        });
      });
    }
  });

  const jahrMap = {};

  monatRows.forEach(row => {
    const key = [
      row.jahr,
      row.objekt_id,
      row.einheit_id,
      row.zaehler_id
    ].join("||");

    if (!jahrMap[key]) {
      jahrMap[key] = {
        jahr: row.jahr,
        objekt_id: row.objekt_id,
        einheit_id: row.einheit_id,
        einheit_name: row.einheit_name,
        mieter_name: row.mieter_name,
        einheit_typ: row.einheit_typ,
        verbrauchsgruppe: row.verbrauchsgruppe,
        untergruppe: row.untergruppe,
        zaehler_id: row.zaehler_id,
        medium: row.medium,
        bezeichnung: row.bezeichnung,
        verbrauch_jahr: 0,
        monate: {},
        anzahl_warnungen: 0,
        statusSet: {},
        in_summe_beruecksichtigen: true,
        berechnet_am: row.berechnet_am
      };
    }

    const item = jahrMap[key];

    if (row.verbrauch_monat !== "") {
      item.verbrauch_jahr += Number(row.verbrauch_monat);
      item.monate[row.monat] = true;
    }

    if (String(row.plausibilitaet_status) !== "OK") {
      item.anzahl_warnungen++;
      item.statusSet[row.plausibilitaet_status] = true;
    }

    if (row.in_summe_beruecksichtigen === false) {
      item.in_summe_beruecksichtigen = false;
    }
  });

  const jahrRows = Object.keys(jahrMap).map(key => {
    const item = jahrMap[key];
    const monateMitVerbrauch = Object.keys(item.monate).length;
    const statuses = Object.keys(item.statusSet);

    return {
      jahr: item.jahr,
      objekt_id: item.objekt_id,
      einheit_id: item.einheit_id,
      einheit_name: item.einheit_name,
      mieter_name: item.mieter_name,
      einheit_typ: item.einheit_typ,
      verbrauchsgruppe: item.verbrauchsgruppe,
      untergruppe: item.untergruppe,
      zaehler_id: item.zaehler_id,
      medium: item.medium,
      bezeichnung: item.bezeichnung,
      verbrauch_jahr: item.verbrauch_jahr,
      verbrauch_monat_durchschnitt: monateMitVerbrauch > 0 ? item.verbrauch_jahr / monateMitVerbrauch : "",
      anzahl_monate_mit_verbrauch: monateMitVerbrauch,
      anzahl_warnungen: item.anzahl_warnungen,
      plausibilitaet_status: statuses.length > 0 ? statuses.join("|") : "OK",
      in_summe_beruecksichtigen: item.in_summe_beruecksichtigen,
      berechnet_am: item.berechnet_am
    };
  });

  jahrRows.forEach(row => {
    const key = buildVerbrauchMeterKey_(row.objekt_id, row.einheit_id, row.zaehler_id);

    if (auditByMeter[key]) {
      auditByMeter[key].jahreszeilen++;
    }
  });

  const auditRows = Object.keys(auditByMeter).map(key => {
    const audit = auditByMeter[key];
    const zaehler = audit.zaehler;
    const sourceKeys = Object.keys(audit.sourceKeys);
    const expectedCanonicalKey = buildVerbrauchMeterKey_(zaehler.objekt_id, zaehler.einheit_id, zaehler.zaehler_id);
    const hasOnlyCanonicalSource = sourceKeys.length === 0 ||
      (sourceKeys.length === 1 && sourceKeys[0] === expectedCanonicalKey);
    let status = "OK";
    let hinweis = "";

    if (audit.readings_count === 0) {
      status = "KEINE_ABLESUNG";
      hinweis = "Für diesen Zähler wurden keine passenden Zählerstände gefunden.";
    } else if (audit.readings_count === 1) {
      status = "NUR_EIN_WERT";
      hinweis = "Für diesen Zähler gibt es nur einen Zählerstand; daraus kann kein Verbrauchsintervall gebildet werden.";
    } else if (audit.erwartete_monatszeilen !== audit.monatszeilen) {
      status = "MONATSZEILEN_ABWEICHUNG";
      hinweis = "Die Anzahl erzeugter Monatszeilen entspricht nicht der Anzahl erwarteter Monatssegmente.";
    } else if (!hasOnlyCanonicalSource) {
      status = "KANONISCH_ZUGEORDNET";
      hinweis = "Mindestens ein historischer Zählerstand wurde eindeutig den aktuellen Zähler-Stammdaten zugeordnet.";
    }

    return {
      status: status,
      objekt_id: zaehler.objekt_id || "",
      einheit_id: zaehler.einheit_id || "",
      zaehler_id: zaehler.zaehler_id || "",
      medium: zaehler.medium || "",
      bezeichnung: zaehler.bezeichnung || "",
      aktiv: zaehler.aktiv === undefined ? "" : zaehler.aktiv,
      readings_count: audit.readings_count,
      intervalle_count: audit.intervalle_count,
      erwartete_monatszeilen: audit.erwartete_monatszeilen,
      monatszeilen: audit.monatszeilen,
      jahreszeilen: audit.jahreszeilen,
      source_keys: sourceKeys.join(" | "),
      hinweis: hinweis,
      berechnet_am: berechnetAm
    };
  });

  Object.keys(unresolvedReadingGroups).forEach(key => {
    const group = unresolvedReadingGroups[key];
    const row = group.row;

    auditRows.push({
      status: "UNGELOESTE_MESSWERTE",
      objekt_id: row.objekt_id || "",
      einheit_id: row.einheit_id || "",
      zaehler_id: row.zaehler_id || "",
      medium: "",
      bezeichnung: "",
      aktiv: "",
      readings_count: group.readings_count,
      intervalle_count: Math.max(0, group.readings_count - 1),
      erwartete_monatszeilen: 0,
      monatszeilen: 0,
      jahreszeilen: 0,
      source_keys: key,
      hinweis: "Diese Zählerstände konnten keinem eindeutigen Zähler aus der Tabelle Zaehler zugeordnet werden.",
      berechnet_am: berechnetAm
    });
  });

  const bilanzJahrRows = buildVerbrauchBilanzJahrRows_(jahrRows, {
    berechnetAm: berechnetAm
  });

  return {
    monatRows: monatRows,
    jahrRows: jahrRows,
    auditRows: auditRows,
    bilanzJahrRows: bilanzJahrRows
  };
}

function buildVerbrauchJahrLookup_(jahrRows) {
  const lookup = {};

  (jahrRows || []).forEach(row => {
    const key = [
      row.jahr,
      row.objekt_id,
      row.einheit_id,
      row.zaehler_id
    ].map(value => String(value || "").trim()).join("||");

    lookup[key] = row;
  });

  return lookup;
}

function getVerbrauchJahrRow_(lookup, jahr, objektId, einheitId, zaehlerId) {
  const key = [jahr, objektId, einheitId, zaehlerId]
    .map(value => String(value || "").trim())
    .join("||");

  return lookup[key] || null;
}

function buildBlackInnStromBilanzRow_(jahr, jahrLookup, options) {
  const plusSources = [
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_PRIVAT_HT",
      label: "Strom · Black Inn · Privat HT"
    },
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_PRIVAT_NT",
      label: "Strom · Black Inn · Privat NT"
    }
  ];
  const minusSources = [
    {
      einheit_id: "Ra-HS-29_Allgemein_Flur",
      zaehler_id: "Z_STROM_KWH_FLUR",
      label: "Strom · Flur"
    },
    {
      einheit_id: "Ra-HS-29_Allgemein_Heizung",
      zaehler_id: "Z_STROM_KWH_HEIZUNG",
      label: "Strom · Heizung"
    },
    {
      einheit_id: "Ra-HS-29_GE_02",
      zaehler_id: "Z_STROM_KWH_BUERO",
      label: "Strom · Black Inn · Büro"
    },
    {
      einheit_id: "Ra-HS-29_WE_03",
      zaehler_id: "Z_STROM_KWH_WOHNUNG_3",
      label: "Strom Wohnung 3 Zwischenzähler"
    },
    {
      einheit_id: "Ra-HS-29_WE_04",
      zaehler_id: "Z_STROM_KWH_WOHNUNG_4",
      label: "Strom Wohnung 4 Zwischenzähler"
    }
  ];
  const missing = [];
  const used = [];
  let wert = 0;
  let monate = 0;
  let warnungen = 0;

  plusSources.forEach(source => {
    const row = getVerbrauchJahrRow_(jahrLookup, jahr, "Ra-HS-29", source.einheit_id, source.zaehler_id);

    if (!row || row.in_summe_beruecksichtigen === false || String(row.in_summe_beruecksichtigen).toLowerCase() === "false") {
      missing.push(source.zaehler_id);
      return;
    }

    wert += Number(row.verbrauch_jahr || 0);
    monate = Math.max(monate, Number(row.anzahl_monate_mit_verbrauch || 0));
    warnungen += Number(row.anzahl_warnungen || 0);
    used.push(source.zaehler_id);
  });

  minusSources.forEach(source => {
    const row = getVerbrauchJahrRow_(jahrLookup, jahr, "Ra-HS-29", source.einheit_id, source.zaehler_id);

    if (!row || row.in_summe_beruecksichtigen === false || String(row.in_summe_beruecksichtigen).toLowerCase() === "false") {
      missing.push(source.zaehler_id);
      return;
    }

    wert -= Number(row.verbrauch_jahr || 0);
    monate = Math.max(monate, Number(row.anzahl_monate_mit_verbrauch || 0));
    warnungen += Number(row.anzahl_warnungen || 0);
    used.push(source.zaehler_id);
  });

  if (used.length === 0) {
    return null;
  }

  return {
    jahr: jahr,
    objekt_id: "Ra-HS-29",
    bilanz_id: "BILANZ_STROM_BLACK_INN",
    label: "Strom · Black Inn",
    medium: "strom_ht_nt_kwh",
    einheit: "kWh",
    wert: wert,
    wert_monat_durchschnitt: monate > 0 ? wert / monate : "",
    anzahl_monate_mit_verbrauch: monate,
    source_zaehler_ids: used.join(", "),
    missing_source_zaehler_ids: missing.join(", "),
    formel_text: plusSources.map(source => source.label).join(" + ") +
      " - " + minusSources.map(source => source.label).join(" - "),
    plausibilitaet_status: missing.length > 0
      ? "QUELLWERTE_FEHLEN"
      : (warnungen > 0 ? "WARNUNGEN_IN_QUELLWERTEN" : "OK"),
    berechnet_am: options && options.berechnetAm ? options.berechnetAm : ""
  };
}

function buildVerbrauchBilanzJahrRows_(jahrRows, options) {
  const jahrLookup = buildVerbrauchJahrLookup_(jahrRows);
  const years = {};

  (jahrRows || []).forEach(row => {
    if (String(row.objekt_id) === "Ra-HS-29" && row.jahr !== "" && row.jahr !== null && row.jahr !== undefined) {
      years[String(row.jahr)] = Number(row.jahr);
    }
  });

  return Object.keys(years)
    .sort()
    .map(key => buildBlackInnStromBilanzRow_(years[key], jahrLookup, options))
    .filter(Boolean);
}

function writeViewSheet_(ss, sheetName, headers, rows) {
  let sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
  }

  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

  if (rows.length > 0) {
    const values = rowsToValues_(rows, headers).map(row => sheetDates.rowToCells(sheetName, headers, row));
    sheet.getRange(2, 1, rows.length, headers.length).setValues(values);
    applySheetDateFormats(sheet, sheetName, headers, 2, rows.length);
  }
}

function updateVerbrauchViews() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const berechnetAm = formatVerbrauchTimestamp_(new Date());
  const data = {
    Zaehler: getSheetData_(ss.getSheetByName("Zaehler")),
    Zaehlerstaende: getSheetData_(ss.getSheetByName("Zaehlerstaende")),
    Einheiten: getSheetData_(ss.getSheetByName("Einheiten")),
    _view_aktive_mieter: ss.getSheetByName("_view_aktive_mieter")
      ? getSheetData_(ss.getSheetByName("_view_aktive_mieter"))
      : []
  };
  const views = buildVerbrauchViewData_(data, {
    berechnetAm: berechnetAm
  });

  writeViewSheet_(ss, "_view_verbrauch_monat", VERBRAUCH_MONAT_HEADERS, views.monatRows);
  writeViewSheet_(ss, "_view_verbrauch_jahr", VERBRAUCH_JAHR_HEADERS, views.jahrRows);
  writeViewSheet_(ss, "_view_verbrauch_audit", VERBRAUCH_AUDIT_HEADERS, views.auditRows);
  writeViewSheet_(ss, "_view_verbrauch_bilanz_jahr", VERBRAUCH_BILANZ_JAHR_HEADERS, views.bilanzJahrRows);

  bumpDatenstandSafe(['VERBRAUCH']);

  Logger.log("Verbrauchsviews aktualisiert: " + JSON.stringify({
    monatRows: views.monatRows.length,
    jahrRows: views.jahrRows.length,
    auditRows: views.auditRows.length,
    bilanzJahrRows: views.bilanzJahrRows.length
  }));

  return {
    status: "success",
    monatRows: views.monatRows.length,
    jahrRows: views.jahrRows.length,
    auditRows: views.auditRows.length,
    bilanzJahrRows: views.bilanzJahrRows.length,
    berechnetAm: berechnetAm,
    message: "Verbrauchsviews aktualisiert"
  };
}
