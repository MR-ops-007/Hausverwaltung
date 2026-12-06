/**
 * PAYMENT-UI
 * Manuelle Mieteingänge und CSV-Vorschläge.
 *
 * Die fachliche Wahrheit für Mietverträge und Zahlungen bleibt im Backend.
 * Dieses Modul berechnet nur die Anzeige und sendet bestätigte append-only
 * Zahlungsbuchungen über den bestehenden ZAHLUNG-Schreibweg.
 */
const paymentUiService = {
  selectedObject: '',
  selectedYear: '',
  busy: false,
  importRows: [],
  importHiddenRows: [],
  lastIgnoredKey: '',
  importSummary: '',
  importNotice: '',
  retryingFullData: false,
  actionSequence: 0,
  pendingPaymentIntent: null,
  DEFAULT_PAYMENT_DEADLINE_TYPE: 'WERKTAG',
  DEFAULT_PAYMENT_DEADLINE_VALUE: 3,
  MONTH_NAMES: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'],

  escape(value) {
    if (typeof uiService !== 'undefined' && typeof uiService.escapeHtml === 'function') {
      return uiService.escapeHtml(value);
    }
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  parseNumber(value) {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const text = String(value).trim().replace(/\s/g, '');
    if (!text) return null;
    const normalized = text.includes(',')
      ? text.replace(/\./g, '').replace(',', '.')
      : text;
    const number = Number(normalized);
    return Number.isFinite(number) ? number : null;
  },

  parseDate(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return new Date(value.getTime());
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const text = String(value).trim();
    // Google Sheets kann ein als Datum interpretiertes mietmonat als ISO-Zeitstempel
    // liefern. Den Offset muss die Laufzeit berücksichtigen, sonst wird z. B.
    // 2026-08-31T22:00:00Z fälschlich als August statt als September gelesen.
    if (/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:?\d{2})$/.test(text)) {
      const timestamp = new Date(text);
      if (!Number.isNaN(timestamp.getTime())) return timestamp;
    }
    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?/);
    if (match) return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4] || 0), Number(match[5] || 0), Number(match[6] || 0));
    match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), Number(match[4] || 0), Number(match[5] || 0));
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  },

  monthKey(value) {
    const date = this.parseDate(value);
    if (!date) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  },

  extractPaymentMonth(text, bookingDate = '') {
    return this.detectPaymentMonth(text, bookingDate).month;
  },

  MONTH_WORDS: {
    januar: 1, jänner: 1, jaenner: 1, jan: 1, februar: 2, feb: 2, märz: 3, maerz: 3, mrz: 3, mär: 3,
    april: 4, apr: 4, mai: 5, juni: 6, jun: 6, juli: 7, jul: 7, august: 8, aug: 8,
    september: 9, sept: 9, sep: 9, oktober: 10, okt: 10, november: 11, nov: 11, dezember: 12, dez: 12
  },

  /**
   * Erkennt den Mietmonat im Verwendungszweck: „2026-02“, „02/2026“, „02.2026“, „Februar 2026“,
   * „Feb. 26“ oder „Februar“ (Jahr dann aus dem Buchungsdatum, nächstliegend). Vollständige Daten
   * wie „03.12.2026“ oder „2026-12-03“ gelten nicht als Mietmonat. Liefert { month, text }.
   */
  detectPaymentMonth(text, bookingDate = '') {
    const value = String(text || '');
    const found = [];
    const add = (match, year, month) => {
      if (month >= 1 && month <= 12 && year >= 2000 && year <= 2099) found.push({ index: match.index, text: match[0].trim(), month: `${year}-${String(month).padStart(2, '0')}` });
    };
    let match;
    const isoMonth = /(?<![\d./-])(20\d{2})\s*[-/.]\s*(0?[1-9]|1[0-2])(?![\d]|[-/.]\d)/g;
    while ((match = isoMonth.exec(value))) add(match, Number(match[1]), Number(match[2]));
    const germanMonth = /(?<![\d./-])(0?[1-9]|1[0-2])\s*[-/.]\s*(20\d{2})(?![\d]|[-/.]\d)/g;
    while ((match = germanMonth.exec(value))) add(match, Number(match[2]), Number(match[1]));
    const names = Object.keys(this.MONTH_WORDS).sort((a, b) => b.length - a.length).join('|');
    const named = new RegExp(`(?<![a-zäöüß])(${names})(?![a-zäöüß])\\.?(?:\\s*[/.-]?\\s*(20\\d{2}|\\d{2})(?![\\d.]))?`, 'gi');
    const booking = this.parseDate(this.csvDate(bookingDate) || bookingDate);
    while ((match = named.exec(value))) {
      const month = this.MONTH_WORDS[match[1].toLowerCase()];
      let year = match[2] ? Number(match[2].length === 2 ? `20${match[2]}` : match[2]) : null;
      if (!year) {
        if (!booking) continue;
        // Ohne Jahr: das Jahr, in dem der Monat dem Buchungsdatum am nächsten liegt.
        const base = booking.getFullYear() * 12 + booking.getMonth();
        year = [booking.getFullYear() - 1, booking.getFullYear(), booking.getFullYear() + 1]
          .sort((a, b) => Math.abs(a * 12 + month - 1 - base) - Math.abs(b * 12 + month - 1 - base))[0];
      }
      add(match, year, month);
    }
    found.sort((a, b) => a.index - b.index);
    return found[0] ? { month: found[0].month, text: found[0].text } : { month: '', text: '' };
  },

  todayInput(now = new Date()) {
    const date = this.parseDate(now) || new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  paymentDeadlineConfig(contract) {
    const type = String(contract && contract.zahlungsziel_typ || this.DEFAULT_PAYMENT_DEADLINE_TYPE).trim().toUpperCase();
    const normalizedType = ['WERKTAG', 'KALENDERTAG'].includes(type) ? type : this.DEFAULT_PAYMENT_DEADLINE_TYPE;
    const fallback = normalizedType === 'WERKTAG' ? this.DEFAULT_PAYMENT_DEADLINE_VALUE : 1;
    const value = Number(contract && contract.zahlungsziel_wert || fallback);
    return { type: normalizedType, value: Number.isInteger(value) && value > 0 ? value : fallback };
  },

  easterSunday(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4);
    const e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  },

  germanHolidays(year) {
    const easter = this.easterSunday(year);
    const offset = (days) => new Date(year, easter.getMonth(), easter.getDate() + days);
    return new Set([
      `${year}-01-01`, `${year}-05-01`, `${year}-10-03`, `${year}-12-25`, `${year}-12-26`,
      this.todayInput(offset(-2)), this.todayInput(offset(1)), this.todayInput(offset(39)), this.todayInput(offset(50))
    ]);
  },

  isWorkingDay(date) {
    const day = date.getDay();
    return day !== 0 && day !== 6 && !this.germanHolidays(date.getFullYear()).has(this.todayInput(date));
  },

  nthWorkingDay(year, monthIndex, occurrence) {
    const date = new Date(year, monthIndex, 1);
    let count = 0;
    while (date.getMonth() === monthIndex) {
      if (this.isWorkingDay(date) && ++count === occurrence) return new Date(date.getTime());
      date.setDate(date.getDate() + 1);
    }
    return new Date(year, monthIndex + 1, 0);
  },

  contractPeriodStatus(contract, month) {
    const start = this.parseDate(contract && contract.start_datum);
    const end = this.parseDate(contract && contract.end_datum);
    const startMonth = start ? this.monthKey(start) : '';
    const endMonth = end ? this.monthKey(end) : '';
    if (startMonth && month < startMonth) return 'vor_mietbeginn';
    if (endMonth && month > endMonth) return 'nach_mietende';
    return '';
  },

  paymentDeadlineDate(contract, month) {
    const [year, monthNumber] = String(month).split('-').map(Number);
    if (!year || !monthNumber) return null;
    const config = this.paymentDeadlineConfig(contract);
    let date = config.type === 'WERKTAG'
      ? this.nthWorkingDay(year, monthNumber - 1, config.value)
      : new Date(year, monthNumber - 1, Math.min(config.value, new Date(year, monthNumber, 0).getDate()));
    if (config.type === 'KALENDERTAG') {
      while (!this.isWorkingDay(date)) date.setDate(date.getDate() + 1);
    }
    const start = this.parseDate(contract && contract.start_datum);
    if (start && this.monthKey(start) === month && start > date) return start;
    return date;
  },

  formatDate(value) {
    const date = this.parseDate(value);
    return date ? `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}` : '-';
  },

  startOfDay(value) {
    const date = this.parseDate(value);
    return date ? new Date(date.getFullYear(), date.getMonth(), date.getDate()) : null;
  },

  paymentDeadlineLabel(contract, month) {
    const date = this.paymentDeadlineDate(contract, month);
    if (!date) return 'Frist unbekannt';
    const config = this.paymentDeadlineConfig(contract);
    const rule = config.type === 'WERKTAG' ? `${config.value}. Werktag` : `${config.value}. Kalendertag, nächster Werktag falls nötig`;
    return `Mieteingang spätestens am ${this.formatDate(date)} (${rule})`;
  },

  isActive(value) {
    return !([false, 0, '0', 'false', 'FALSE', 'nein', 'NEIN', 'falsch', 'FALSCH'].includes(value));
  },

  isCurrentlyActive(contract, now = new Date()) {
    return typeof contractService !== 'undefined' && typeof contractService.isCurrentlyActive === 'function'
      ? contractService.isCurrentlyActive(contract, now)
      : this.isActive(contract && contract.aktiv);
  },

  isVacancyPlaceholder(contract) {
    return typeof contractService !== 'undefined'
      && typeof contractService.isVacancyPlaceholder === 'function'
      && contractService.isVacancyPlaceholder(contract);
  },

  objectId(contract) {
    const unit = (dataService.state.einheiten || []).find(row => String(row.einheit_id) === String(contract.einheit_id));
    if (unit && unit.objekt_id) return String(unit.objekt_id);
    if (contract && contract.objekt_id) return String(contract.objekt_id);
    const unitId = String(contract.einheit_id || '');
    const object = (dataService.state.objekte || []).find(row => unitId.startsWith(String(row.objekt_id) + '_'));
    return object ? String(object.objekt_id) : '';
  },

  tenantName(contract) {
    const people = dataService.state.personen || [];
    const personName = id => {
      const person = people.find(row => String(row.person_id) === String(id));
      return person ? [person.vorname, person.name].filter(Boolean).join(' ').trim() : '';
    };
    const parties = (dataService.state.vertragsparteien || [])
      .filter(row => String(row.vertrag_id) === String(contract.vertrag_id))
      .filter(row => String(row.rolle || '').toLowerCase() === 'hauptmieter')
      .sort((a, b) => Number(a.ordnet || 0) - Number(b.ordnet || 0))
      .map(row => personName(row.person_id))
      .filter(Boolean);
    return parties.join(' / ') || personName(contract.hauptperson_id) || 'Leerstand';
  },

  unitName(contract) {
    const unit = (dataService.state.einheiten || []).find(row => String(row.einheit_id) === String(contract.einheit_id));
    return unit ? (unit.nummer || unit.bezeichnung || unit.einheit_id) : (contract.einheit_id || 'Einheit unbekannt');
  },

  unitNameFromRecord(unit) {
    return unit ? (unit.nummer || unit.bezeichnung || unit.einheit_id || 'Einheit unbekannt') : 'Einheit unbekannt';
  },

  sortUnitRecords(a, b) {
    return this.unitNameFromRecord(a).localeCompare(this.unitNameFromRecord(b), 'de', { numeric: true, sensitivity: 'base' })
      || String(a && a.einheit_id || '').localeCompare(String(b && b.einheit_id || ''), 'de', { numeric: true, sensitivity: 'base' });
  },

  objectName(objectId) {
    const object = (dataService.state.objekte || []).find(row => String(row.objekt_id) === String(objectId));
    return object ? (object.bezeichnung || object.objekt_id) : objectId;
  },

  getContracts(objectId = '', includeHistorical = false) {
    return (dataService.state.vertraege || [])
      .filter(contract => contract.vertrag_id !== '' && contract.vertrag_id !== null)
      .filter(contract => !this.isVacancyPlaceholder(contract))
      .filter(contract => includeHistorical || this.isCurrentlyActive(contract))
      .filter(contract => !objectId || this.objectId(contract) === String(objectId))
      .sort((a, b) => this.unitName(a).localeCompare(this.unitName(b), 'de', { numeric: true, sensitivity: 'base' })
        || this.monthKey(a.start_datum).localeCompare(this.monthKey(b.start_datum)));
  },

  contractIntersectsYear(contract, year) {
    const normalizedYear = String(year || '').slice(0, 4);
    if (!/^\d{4}$/.test(normalizedYear)) return true;
    const yearStart = `${normalizedYear}-01`;
    const yearEnd = `${normalizedYear}-12`;
    const startMonth = this.monthKey(contract && contract.start_datum);
    const endMonth = this.monthKey(contract && contract.end_datum);
    return (!startMonth || startMonth <= yearEnd) && (!endMonth || endMonth >= yearStart);
  },

  contractsAreAdjacent(previousContract, nextContract) {
    const previousEnd = this.startOfDay(previousContract && previousContract.end_datum);
    const nextStart = this.startOfDay(nextContract && nextContract.start_datum);
    if (!previousEnd || !nextStart) return false;
    const expectedStart = new Date(previousEnd.getTime());
    expectedStart.setDate(expectedStart.getDate() + 1);
    return nextStart.getTime() === expectedStart.getTime();
  },

  getContractsForYear(objectId = '', year = this.selectedYear) {
    const candidates = this.getContracts(objectId, true)
      .filter(contract => this.contractIntersectsYear(contract, year));
    return candidates
      .sort((a, b) => this.unitName(a).localeCompare(this.unitName(b), 'de', { numeric: true, sensitivity: 'base' })
        || (this.monthKey(a.start_datum) || '').localeCompare(this.monthKey(b.start_datum) || ''));
  },

  isRentRelevantUnit(unit) {
    if (!unit) return false;
    const explicit = unit.mietrelevant ?? unit.miet_relevant;
    if (explicit !== undefined && explicit !== null && String(explicit).trim() !== '') {
      return [true, 1, '1', 'true', 'ja', 'yes'].includes(typeof explicit === 'string' ? explicit.trim().toLowerCase() : explicit);
    }
    const type = String(unit.typ || '').trim().toLowerCase();
    return !type || ['wohnung', 'gewerbe'].includes(type);
  },

  getUnits(objectId = '', year = '') {
    const allUnits = dataService.state.einheiten || [];
    const contractUnitIds = new Set((dataService.state.vertraege || [])
      .filter(contract => !this.isVacancyPlaceholder(contract))
      .filter(contract => !objectId || this.objectId(contract) === String(objectId))
      .filter(contract => !year || this.contractIntersectsYear(contract, year))
      .map(contract => String(contract.einheit_id || '')));
    return allUnits
      .filter(unit => !objectId || String(unit.objekt_id || '') === String(objectId))
      .filter(unit => this.isRentRelevantUnit(unit) || contractUnitIds.has(String(unit.einheit_id || '')))
      .sort((a, b) => this.sortUnitRecords(a, b));
  },

  buildUnitRows(units = [], contracts = [], year = this.selectedYear, allUnits = null) {
    const normalizedUnits = Array.isArray(units) ? units : [];
    const visibleUnits = Array.isArray(allUnits) ? allUnits : normalizedUnits;
    const candidates = (Array.isArray(contracts) ? contracts : [])
      .filter(contract => !this.isVacancyPlaceholder(contract))
      .filter(contract => this.contractIntersectsYear(contract, year));
    const knownUnits = new Map([
      ...(dataService.state.einheiten || []),
      ...visibleUnits
    ].map(unit => [String(unit.einheit_id || ''), unit]));
    const knownUnitIds = new Set(knownUnits.keys());
    const rows = [];
    const rowUnitIds = new Set();

    visibleUnits.forEach(unit => {
      const unitId = String(unit.einheit_id || '');
      rowUnitIds.add(unitId);
      const unitContracts = candidates
        .filter(contract => String(contract.einheit_id || '') === unitId)
        .sort((a, b) => (this.monthKey(a.start_datum) || '').localeCompare(this.monthKey(b.start_datum) || '')
          || String(a.vertrag_id || '').localeCompare(String(b.vertrag_id || ''), 'de', { numeric: true }));
      if (!unitContracts.length) {
        rows.push({ rowType: 'leerstand', unit, unitId, contract: null });
        return;
      }
      unitContracts.forEach(contract => rows.push({ rowType: 'vertrag', unit, unitId, contract }));
    });

    // A caller may pass a deliberately filtered unit list. Known units with a
    // matching contract must still remain visible instead of disappearing.
    // The filters are evaluated for the complete candidate list before the
    // loop starts, so multiple contract periods for one unit remain visible.
    candidates
      .filter(contract => knownUnitIds.has(String(contract.einheit_id || '')))
      .filter(contract => !rowUnitIds.has(String(contract.einheit_id || '')))
      .forEach(contract => {
        const unitId = String(contract.einheit_id || '');
        const unit = knownUnits.get(unitId);
        rowUnitIds.add(unitId);
        rows.push({ rowType: 'vertrag', unit, unitId, contract });
      });

    candidates
      .filter(contract => !knownUnitIds.has(String(contract.einheit_id || '')))
      .forEach(contract => rows.push({
        rowType: 'vertrag_warnung',
        unit: { einheit_id: contract.einheit_id || '', objekt_id: contract.objekt_id || this.objectId(contract), nummer: `Einheit unbekannt (${contract.einheit_id || 'keine ID'})` },
        unitId: String(contract.einheit_id || ''),
        contract,
        warning: `Vertrag ${contract.vertrag_id} verweist auf die unbekannte Einheit ${contract.einheit_id || 'ohne ID'}.`
      }));

    return rows.sort((a, b) => (a.rowType === 'vertrag_warnung' ? 1 : 0) - (b.rowType === 'vertrag_warnung' ? 1 : 0)
      || this.sortUnitRecords(a.unit, b.unit)
      || (a.rowType === 'leerstand' ? 1 : b.rowType === 'leerstand' ? -1 : 0)
      || (this.monthKey(a.contract && a.contract.start_datum) || '').localeCompare(this.monthKey(b.contract && b.contract.start_datum) || '')
      || String(a.contract && a.contract.vertrag_id || '').localeCompare(String(b.contract && b.contract.vertrag_id || ''), 'de', { numeric: true }));
  },

  buildContractWarnings(units = [], contracts = [], year = this.selectedYear, rows = null) {
    const unitRows = rows || this.buildUnitRows(units, contracts, year);
    const knownUnits = new Map([
      ...(dataService.state.einheiten || []),
      ...(Array.isArray(units) ? units : [])
    ].map(unit => [String(unit.einheit_id || ''), unit]));
    const warnings = [];
    const push = (entry) => {
      const normalized = typeof entry === 'string'
        ? { severity: 'error', code: 'DATA_WARNING', message: entry }
        : { severity: entry.severity || 'warning', code: entry.code || 'DATA_WARNING', message: entry.message || 'Datenprüfung erforderlich.', ...entry };
      const key = [normalized.severity, normalized.code, normalized.unitId || '', normalized.vertragId || '', normalized.previousVertragId || '', normalized.message].join('|');
      if (!warnings.some(item => item._key === key)) warnings.push({ ...normalized, _key: key });
    };

    unitRows.filter(row => row.rowType === 'vertrag_warnung').forEach(row => push({
      severity: 'error', code: 'UNKNOWN_UNIT', unitId: row.unitId, vertragId: row.contract && row.contract.vertrag_id,
      message: row.warning
    }));

    (Array.isArray(contracts) ? contracts : []).forEach(contract => {
      const unitId = String(contract.einheit_id || '');
      const unit = knownUnits.get(unitId);
      if (unit && this.contractIntersectsYear(contract, year) && contract.objekt_id && unit.objekt_id && String(contract.objekt_id) !== String(unit.objekt_id)) {
        push({
          severity: 'error', code: 'OBJECT_ID_CONFLICT', unitId, vertragId: contract.vertrag_id,
          message: `Vertrag ${contract.vertrag_id} verweist auf Objekt ${contract.objekt_id}, die Einheit gehört aber zu ${unit.objekt_id}.`
        });
      }
    });

    if (typeof contractService === 'undefined' || typeof contractService.validateContractPeriods !== 'function') {
      push({ severity: 'error', code: 'CONTRACT_RULES_UNAVAILABLE', message: 'Die zentrale Vertragszeitraumprüfung ist nicht verfügbar.' });
    } else {
      const validationContracts = (Array.isArray(contracts) ? contracts : [])
        .filter(contract => !this.isVacancyPlaceholder(contract));
      const validation = contractService.validateContractPeriods(validationContracts);
      (validation.errors || []).filter(error => this.periodWarningAffectsYear(error, year)).forEach(error => push({ severity: 'error', ...error }));
      // Eine Lücke zwischen zwei Verträgen ist zulässiger Leerstand, kein Datenfehler: Sie bleibt im
      // Ergebnis der Prüfung, erscheint aber nicht unter „Datenprüfung erforderlich“. Aktueller
      // Leerstand wird stattdessen als Hinweis gezeigt (buildVacancyNotices).
      (validation.warnings || []).filter(warning => warning.code !== 'PERIOD_GAP')
        .filter(warning => this.periodWarningAffectsYear(warning, year)).forEach(warning => push({ severity: 'warning', ...warning }));
    }
    return warnings.map(({ _key, ...warning }) => warning);
  },

  VACANCY_DISMISS_KEY: 'hv_leerstand_ausgeblendet',
  VACANCY_DISMISS_MONTHS: 12,

  /**
   * Aktueller Leerstand je Einheit als neutraler Hinweis: Einheit ohne laufenden und ohne künftigen
   * Vertrag. Ist sie wieder vermietet (auch mit späterem Beginn), verschwindet der Hinweis.
   * `since` = Tag nach dem letzten Vertragsende (leer, wenn nie vermietet).
   */
  buildVacancyNotices(units = [], contracts = [], now = new Date()) {
    const today = this.todayInput(now);
    const real = (Array.isArray(contracts) ? contracts : []).filter(contract => !this.isVacancyPlaceholder(contract));
    const iso = value => { try { return contractService.iso(contractService.date(value)); } catch (error) { return ''; } };
    const nextDay = value => {
      const date = new Date(value + 'T00:00:00Z');
      date.setUTCDate(date.getUTCDate() + 1);
      return date.toISOString().slice(0, 10);
    };
    return (Array.isArray(units) ? units : []).map(unit => {
      const unitId = String(unit.einheit_id || '');
      const unitContracts = real.filter(contract => String(contract.einheit_id || '') === unitId);
      const occupied = unitContracts.some(contract => {
        const start = iso(contract.start_datum);
        const end = contract.end_datum ? iso(contract.end_datum) : '';
        return start && (!end || end >= today);
      });
      if (occupied) return null;
      const lastEnd = unitContracts.map(contract => iso(contract.end_datum)).filter(Boolean).sort().pop() || '';
      const since = lastEnd ? nextDay(lastEnd) : '';
      return { unit, unitId, since, key: unitId + '|' + (since || 'nie') };
    }).filter(Boolean).filter(notice => !this.isVacancyDismissed(notice.key, now));
  },

  vacancyDismissals() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(this.VACANCY_DISMISS_KEY) : null;
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (error) { return {}; }
  },

  /** Ausgeblendet gilt bis zum selben Tag 12 Kalendermonate später; danach erscheint der Hinweis wieder. */
  isVacancyDismissed(key, now = new Date()) {
    const at = new Date(this.vacancyDismissals()[key] || '');
    if (Number.isNaN(at.getTime()) || at.getTime() > now.getTime()) return false;
    const until = new Date(at.getTime());
    until.setUTCMonth(until.getUTCMonth() + this.VACANCY_DISMISS_MONTHS);
    return now.getTime() < until.getTime();
  },

  /** „Bewusster Leerstand“: Hinweis für diese Leerstandsphase auf diesem Gerät ausblenden. */
  dismissVacancy(key, now = new Date()) {
    const all = this.vacancyDismissals();
    all[key] = now.toISOString();
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(this.VACANCY_DISMISS_KEY, JSON.stringify(all)); } catch (error) { /* Gerät ohne Speicher: Hinweis bleibt. */ }
    this.render();
  },

  periodWarningAffectsYear(warning, year) {
    const normalizedYear = String(year || '').slice(0, 4);
    if (!/^\d{4}$/.test(normalizedYear)) return true;
    if (warning && warning.month) return String(warning.month).startsWith(`${normalizedYear}-`);
    const periodIntersects = (start, end) => this.contractIntersectsYear({ start_datum: start, end_datum: end }, normalizedYear);
    if (warning && (warning.previousStart || warning.previousEnd) && periodIntersects(warning.previousStart, warning.previousEnd)) return true;
    if (warning && (warning.start || warning.end) && periodIntersects(warning.start, warning.end)) return true;
    if (warning && warning.from && warning.to) return periodIntersects(warning.from, warning.to);
    return true;
  },

  contractPeriodLabel(contract) {
    const start = this.formatDate(contract && contract.start_datum);
    const end = contract && contract.end_datum ? this.formatDate(contract.end_datum) : 'offen';
    return `${start} – ${end}`;
  },

  getPaymentMonth(payment) {
    return this.normalizePaymentMonth(payment && payment.mietmonat);
  },

  normalizePaymentMonth(value) {
    return paymentRules.normalizeMonth(value);
  },

  isExplicitCredit(payment) {
    return paymentRules.explicitCredit(payment);
  },

  getEffectivePaymentMonth(payment) {
    return paymentRules.effectiveMonth(payment);
  },

  getReceiptMonth(payment) {
    return paymentRules.receiptMonth(payment);
  },

  paymentArt(payment) {
    return paymentRules.paymentArt(payment).toLowerCase();
  },

  isDepositPayment(payment) {
    return paymentRules.isDeposit(payment);
  },

  isRentSettlementPayment(payment) {
    return paymentRules.isRentSettlement(payment);
  },

  isRefundPayment(payment) {
    return paymentRules.isRefund(payment);
  },

  /** Separat vereinbarte Stromkosten: werden gespeichert und angezeigt, zählen aber nicht zur Miete. */
  isElectricityPayment(payment) {
    return paymentRules.isElectricity(payment);
  },

  getElectricityPayments(contractId, month = '') {
    return (dataService.state.zahlungen || [])
      .filter(payment => String(payment.vertrag_id) === String(contractId) && this.isElectricityPayment(payment))
      .filter(payment => !month || (this.getPaymentMonth(payment) || this.getReceiptMonth(payment)) === month);
  },

  electricityYearTotal(contractId, year) {
    return Math.round(this.getElectricityPayments(contractId)
      .filter(payment => String(this.getPaymentMonth(payment) || this.getReceiptMonth(payment)).slice(0, 4) === String(year))
      .reduce((sum, payment) => sum + (this.parseNumber(payment.betrag) || 0), 0) * 100) / 100;
  },

  getPaymentsFor(contractId, month) {
    return (dataService.state.zahlungen || [])
      .filter(payment => String(payment.vertrag_id) === String(contractId)
        && this.isRentSettlementPayment(payment)
        && this.getEffectivePaymentMonth(payment) === month);
  },

  getRefundPayments(contractId, month) {
    return (dataService.state.zahlungen || [])
      .filter(payment => String(payment.vertrag_id) === String(contractId)
        && this.isRefundPayment(payment)
        && this.getEffectivePaymentMonth(payment) === month);
  },

  getPaymentsEnteredInMonth(contractId, month) {
    return (dataService.state.zahlungen || [])
      .filter(payment => String(payment.vertrag_id) === String(contractId))
      .filter(payment => this.isRentSettlementPayment(payment) || this.isRefundPayment(payment))
      .filter(payment => this.getReceiptMonth(payment) === month);
  },

  normalizePaymentDate(value) {
    return paymentRules.normalizeDate(value);
  },

  paymentDuplicateKey(payment) {
    const contractId = String(payment && payment.vertrag_id || '').trim();
    const receiptDate = this.normalizePaymentDate(payment && (payment.datum || payment.buchungsdatum || payment.zahlungsdatum));
    const amount = this.parseNumber(payment && payment.betrag);
    const art = this.paymentArt(payment);
    const month = art === 'kaution'
      ? ''
      : this.getPaymentMonth(payment) || this.getEffectivePaymentMonth(payment);
    if (!contractId || !receiptDate || amount === null) return '';
    return [contractId, receiptDate, Math.round(amount * 100), art, month].join('|');
  },

  findPossibleDuplicatePayments(payment) {
    const key = this.paymentDuplicateKey(payment);
    if (!key) return [];
    const paymentId = String(payment && payment.zahlung_id || '').trim();
    return (dataService.state.zahlungen || []).filter(existing => {
      const existingId = String(existing && existing.zahlung_id || '').trim();
      if (paymentId && existingId === paymentId) return false;
      if (this.paymentArt(existing) === 'storno') return false;
      if (existingId && this.isPaymentReversed(existingId)) return false;
      return this.paymentDuplicateKey(existing) === key;
    });
  },

  duplicateWarningText(payment, duplicates) {
    const existing = duplicates[0];
    const month = this.paymentArt(existing) === 'kaution'
      ? ''
      : this.getPaymentMonth(existing) || this.getEffectivePaymentMonth(existing);
    const monthText = month ? ` für ${month}` : '';
    return `Mögliche Doppelbuchung: Am ${this.formatDate(existing.datum)} wurden bereits ${this.formatMoney(existing.betrag)} EUR als ${existing.art || 'Zahlung'}${monthText} für diesen Vertrag erfasst. Bitte prüfen, ob der Eingang schon gespeichert ist.`;
  },

  confirmPossibleDuplicate(payment, duplicates = this.findPossibleDuplicatePayments(payment)) {
    if (!duplicates.length) return Promise.resolve(true);
    return pageDialog.confirm(`${this.duplicateWarningText(payment, duplicates)}\n\nTrotzdem speichern?`, {
      title: 'Mögliche Doppelbuchung',
      yes: 'Ja, trotzdem speichern',
      no: 'Nicht speichern'
    });
  },

  getDepositPayments(contractId) {
    return (dataService.state.zahlungen || [])
      .filter(payment => String(payment.vertrag_id) === String(contractId) && this.isDepositPayment(payment));
  },

  parseHistorySnapshot(value) {
    if (!value || typeof value !== 'string') return null;
    try {
      const parsed = JSON.parse(value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (error) { return null; }
  },

  monthlyDueSnapshot(contract) {
    contract = contract || {};
    const total = this.parseNumber(contract.soll_gesamt);
    if (total !== null) return total;
    const coldRent = this.parseNumber(contract.soll_kaltmiete);
    const serviceCharges = this.parseNumber(contract.soll_nebenkosten);
    if (coldRent === null && serviceCharges === null) return null;
    return (coldRent || 0) + (serviceCharges || 0);
  },

  historyStatus(row) {
    const status = String(row && row.status || '').trim().toUpperCase();
    return status || 'WIRKSAM';
  },

  /**
   * Erster Soll-Monat einer Änderung: Mit `wirksam_ab` am Monatsersten derselbe Monat, an einem
   * anderen Tag der Folgemonat (P6.8a, keine anteilige Miete). Geschätzte Daten bleiben beim Monat.
   */
  historyEffectiveMonth(value, fromEffectiveDate) {
    const date = this.parseDate(value);
    if (!date) return '';
    if (!fromEffectiveDate || date.getDate() === 1) return this.monthKey(date);
    return this.monthKey(new Date(date.getFullYear(), date.getMonth() + 1, 1));
  },

  rentHistoryEntries(contract) {
    const contractId = String(contract && contract.vertrag_id || '');
    const rows = (dataService.state.mietanpassungen || [])
      .filter(row => String(row.vertrag_id) === contractId && this.historyStatus(row) !== 'STORNIERT');
    const recordedKey = row => row.erfasst_am instanceof Date ? row.erfasst_am.toISOString() : String(row.erfasst_am || '');
    // Korrekturen ersetzen den Betrag der korrigierten Stufe (leere korrigiert_id = Miete seit Mietbeginn).
    // Mehrere Korrekturen derselben Stufe: die zuletzt erfasste gilt.
    const corrections = {};
    rows.filter(row => String(row.art || '').trim().toUpperCase() === 'KORREKTUR')
      .sort((a, b) => recordedKey(a).localeCompare(recordedKey(b)))
      .forEach(row => {
        const after = this.parseHistorySnapshot(row.nachher_json);
        if (after) corrections[String(row.korrigiert_id || '').trim()] = { row, after };
      });
    const entries = rows
      .filter(row => String(row.art || '').trim().toUpperCase() !== 'KORREKTUR')
      .map(row => {
        const before = this.parseHistorySnapshot(row.vorher_json);
        const correction = corrections[String(row.anpassung_id || '').trim()];
        const after = correction && row.anpassung_id ? correction.after : this.parseHistorySnapshot(row.nachher_json);
        const amount = after ? this.monthlyDueSnapshot(after) : null;
        const previousAmount = before ? this.monthlyDueSnapshot(before) : null;
        const effectiveCandidates = [
          { value: row.wirksam_ab, basis: 'wirksam_ab', estimated: false },
          { value: after && after.letzte_anpassung, basis: 'letzte_anpassung', estimated: true },
          { value: row.erfasst_am, basis: 'erfasst_am', estimated: true }
        ];
        const effective = effectiveCandidates
          .map(candidate => ({ ...candidate, month: this.historyEffectiveMonth(candidate.value, candidate.basis === 'wirksam_ab') }))
          .find(candidate => candidate.month);
        if (!after || amount === null || !effective) return null;
        // Contract history also records non-rent changes. They must not make an
        // unchanged rent look like a historical Soll transition in the matrix.
        if (previousAmount !== null && Math.abs(previousAmount - amount) < 0.005) return null;
        return {
          row, before, after, amount,
          status: this.historyStatus(row),
          corrected: Boolean(correction && row.anpassung_id),
          effectiveMonth: effective.month,
          effectiveBasis: effective.basis,
          estimated: effective.estimated
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth)
        || recordedKey(a.row).localeCompare(recordedKey(b.row)));
    // Korrektur der Miete seit Mietbeginn: gilt als Betrag vor der ersten Stufe.
    const baseCorrection = corrections[''];
    if (baseCorrection && entries.length) entries[0] = { ...entries[0], before: baseCorrection.after, baseCorrected: true };
    return entries;
  },

  rentDueForMonth(contract, month, asOf = new Date()) {
    const currentAmount = this.monthlyDueSnapshot(contract);
    if (!month || currentAmount === null) return { amount: currentAmount === null ? 0 : currentAmount, historical: false, estimated: false, incomplete: false, inconsistent: false, missing: false, source: null };
    const entries = this.rentHistoryEntries(contract);
    const contractAdjustmentMonth = this.monthKey(contract && contract.letzte_anpassung);
    if (!entries.length) {
      return {
        amount: currentAmount,
        historical: false,
        estimated: false,
        incomplete: false,
        inconsistent: false,
        missing: Boolean(contractAdjustmentMonth && month >= contractAdjustmentMonth),
        source: null
      };
    }

    let amount = currentAmount;
    let source = null;
    const firstBefore = entries[0].before ? this.monthlyDueSnapshot(entries[0].before) : null;
    if (firstBefore !== null) {
      amount = firstBefore;
      source = { ...entries[0], phase: 'before' };
    }
    entries.forEach(entry => {
      if (entry.effectiveMonth <= month) {
        amount = entry.amount;
        source = { ...entry, phase: 'after' };
      }
    });
    // Geplante Stufen (P6.8a) stehen noch nicht in Vertraege; sie gelten ab ihrem Monat.
    const applied = entries.filter(entry => entry.status !== 'GEPLANT');
    const latest = applied.length ? applied[applied.length - 1] : null;
    const firstPlanned = entries.find(entry => entry.status === 'GEPLANT' && (!latest || entry.effectiveMonth > latest.effectiveMonth));
    const asOfMonth = this.monthKey(asOf);
    const incomplete = firstBefore === null && month < entries[0].effectiveMonth;
    const missing = Boolean(
      contractAdjustmentMonth
      && month >= contractAdjustmentMonth
      && (!latest || contractAdjustmentMonth > latest.effectiveMonth)
    );
    const estimatedEntry = entries.find((entry, index) => {
      if (!entry.estimated) return false;
      const previousMonth = entries[index - 1]?.effectiveMonth
        || this.monthKey(contract && contract.start_datum);
      return (!previousMonth || month >= previousMonth) && month <= entry.effectiveMonth;
    });
    const estimated = Boolean(estimatedEntry);
    let inconsistent = false;
    // Once an effective date is in the past, the current contract row is the
    // source of truth for the present and all later months, up to the next
    // planned stage. A future-dated history entry remains applicable to its future months.
    if (latest && latest.effectiveMonth <= asOfMonth && month >= latest.effectiveMonth
        && !(firstPlanned && month >= firstPlanned.effectiveMonth)) {
      inconsistent = Math.abs(currentAmount - latest.amount) >= 0.005;
      amount = currentAmount;
      source = { ...latest, phase: 'current' };
    }
    return {
      amount,
      historical: Boolean(source),
      estimated,
      incomplete,
      inconsistent,
      missing,
      source
    };
  },

  monthlyDue(contract, month = '', asOf = new Date()) {
    return this.rentDueForMonth(contract, month, asOf).amount;
  },

  depositDue(contract) {
    return this.parseNumber(contract.kaution_soll) || 0;
  },

  summarizeDeposit(contract) {
    const payments = this.getDepositPayments(contract.vertrag_id);
    const paid = payments.reduce((sum, payment) => sum + (this.parseNumber(payment.betrag) || 0), 0);
    const due = this.depositDue(contract);
    const remaining = Math.max(due - paid, 0);
    const status = due <= 0 ? 'nicht_vereinbart' : paid >= due - 0.009 ? 'vollständig' : paid > 0 ? 'teilweise' : 'offen';
    return { due, paid, remaining, status, payments };
  },

  settledDate(payments, due) {
    if (due <= 0) return null;
    let total = 0;
    return payments
      .filter(payment => (this.parseNumber(payment.betrag) || 0) > 0 && this.parseDate(payment.datum))
      .sort((a, b) => this.parseDate(a.datum) - this.parseDate(b.datum))
      .find(payment => {
        total += this.parseNumber(payment.betrag) || 0;
        return total >= due - 0.009;
      })?.datum || null;
  },

  summarizeMonth(contract, month, now = new Date()) {
    const payments = this.getPaymentsFor(contract.vertrag_id, month);
    const refunds = this.getRefundPayments(contract.vertrag_id, month);
    const paid = payments.reduce((sum, payment) => sum + (this.parseNumber(payment.betrag) || 0), 0);
    const outsidePeriod = this.contractPeriodStatus(contract, month);
    const dueInfo = outsidePeriod
      ? { amount: 0, historical: false, estimated: false, incomplete: false, inconsistent: false, source: null }
      : this.rentDueForMonth(contract, month, now);
    const due = dueInfo.amount;
    const dueDate = this.paymentDeadlineDate(contract, month);
    const current = this.parseDate(now) || new Date();
    const currentDay = this.startOfDay(current);
    const dueDay = this.startOfDay(dueDate);
    const settled = this.settledDate(payments, due);
    const statusResult = paymentRules.paymentStatus({ outsidePeriod, due, paid, dueDate: dueDay, currentDate: currentDay, settledDate: settled });
    const status = statusResult.status;
    const verspaetet = statusResult.verspaetet;
    return {
      month,
      paid,
      due,
      remaining: Math.max(due - paid, 0),
      credit: Math.max(paid - due, 0),
      status,
      verspaetet,
      settledDate: settled,
      dueDate,
      deadlineLabel: this.paymentDeadlineLabel(contract, month),
      dueFromHistory: dueInfo.historical,
      dueHistoryEstimated: dueInfo.estimated,
      dueHistoryIncomplete: dueInfo.incomplete,
      dueHistoryInconsistent: dueInfo.inconsistent,
      dueHistoryMissing: dueInfo.missing,
      dueHistorySource: dueInfo.source,
      payments,
      refunds
    };
  },

  buildMatrix({ units = [], contracts = [], rows = null, payments = [], year, now = new Date() } = {}) {
    const previous = dataService.state.zahlungen;
    dataService.state.zahlungen = payments;
    try {
      const sourceRows = rows || this.buildUnitRows(units, contracts, year);
      return sourceRows.map(row => {
        if (!row.contract) {
          return {
            ...row,
            objectId: String(row.unit && row.unit.objekt_id || ''),
            tenant: 'Leerstand',
            unit: this.unitNameFromRecord(row.unit),
            due: 0,
            deposit: { due: 0, paid: 0, remaining: 0, status: 'nicht_vereinbart' },
            months: Array.from({ length: 12 }, (_, index) => ({
              month: `${year}-${String(index + 1).padStart(2, '0')}`,
              due: 0,
              paid: 0,
              remaining: 0,
              credit: 0,
              status: 'leerstand',
              verspaetet: false,
              deadlineLabel: ''
            }))
          };
        }
        const contract = row.contract;
        return {
          ...row,
          objectId: this.objectId(contract),
          tenant: this.tenantName(contract),
          unit: this.unitName(contract),
          due: this.monthlyDue(contract),
          deposit: this.summarizeDeposit(contract),
          months: Array.from({ length: 12 }, (_, index) => this.summarizeMonth(contract, `${year}-${String(index + 1).padStart(2, '0')}`, now))
        };
      });
    } finally {
      dataService.state.zahlungen = previous;
    }
  },

  summarizeOverview(matrix, year, now = new Date()) {
    const current = this.parseDate(now) || new Date();
    const currentMonth = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}`;
    const visibleMonths = matrix.flatMap(item => item.months)
      .filter(month => String(year) < String(current.getFullYear()) || month.month <= currentMonth);
    const openAmount = visibleMonths.reduce((sum, month) => sum + month.remaining, 0);
    const monthlyCredit = visibleMonths.reduce((sum, month) => sum + month.credit, 0);
    const contractItems = matrix.filter(item => item.rowType !== 'leerstand' && item.contract);
    const contractIds = new Set(contractItems.map(item => String(item.contract.vertrag_id)));
    const unassignedCredit = (dataService.state.zahlungen || [])
      .filter(payment => contractIds.has(String(payment.vertrag_id)))
      .filter(payment => this.isRentSettlementPayment(payment))
      .filter(payment => !this.getEffectivePaymentMonth(payment))
      .filter(payment => this.getReceiptMonth(payment).slice(0, 4) === String(year))
      .reduce((sum, payment) => {
        const amount = this.parseNumber(payment.betrag) || 0;
        return sum + (amount > 0 ? amount : 0);
      }, 0);
    const creditAmount = monthlyCredit + unassignedCredit;
    const overdueMonths = visibleMonths.filter(month => month.status === 'überfällig').length;
    const lateMonths = visibleMonths.filter(month => month.verspaetet).length;
    const repeatedDelay = contractItems.filter(item => item.months.filter(month => month.verspaetet).length >= 2).length;
    const depositDue = contractItems.reduce((sum, item) => sum + item.deposit.due, 0);
    const depositPaid = contractItems.reduce((sum, item) => sum + item.deposit.paid, 0);
    const depositOpenContracts = contractItems.filter(item => item.deposit.status === 'offen' || item.deposit.status === 'teilweise').length;
    return {
      contractCount: contractItems.length,
      unitCount: new Set(matrix.filter(item => item.rowType !== 'vertrag_warnung').map(item => String(item.unitId || item.unit))).size,
      vacantUnits: matrix.filter(item => item.rowType === 'leerstand').length,
      dataWarningCount: matrix.filter(item => item.rowType === 'vertrag_warnung').length,
      openAmount,
      creditAmount,
      unassignedCredit,
      overdueMonths,
      lateMonths,
      repeatedDelay,
      depositDue,
      depositPaid,
      depositRemaining: Math.max(depositDue - depositPaid, 0),
      depositOpenContracts
    };
  },

  formatMoney(value) {
    const number = this.parseNumber(value);
    return number === null ? '-' : number.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  },

  depositStatusHtml(deposit) {
    if (deposit.status === 'vollständig') {
      return '<span class="payment-deposit-summary payment-deposit-vollstaendig" title="Die vereinbarte Kaution ist vollständig eingegangen">✓ Kaution vollständig hinterlegt</span>';
    }
    if (deposit.status === 'nicht_vereinbart') {
      return '<span class="payment-deposit-summary payment-deposit-nicht_vereinbart" title="Für diesen Vertrag ist keine Kaution hinterlegt">Keine Kaution vereinbart</span>';
    }
    return '<span class="payment-deposit-summary payment-deposit-' + deposit.status + '" title="Die Kaution ist noch nicht vollständig eingegangen">Kaution: ' + this.formatMoney(deposit.paid) + ' / ' + this.formatMoney(deposit.due) + ' EUR · ' + this.formatMoney(deposit.remaining) + ' EUR offen</span>';
  },

  statusLabel(status) {
    return { bezahlt: 'Bezahlt', teilbezahlt: 'Teilbezahlt', offen: 'Offen', überfällig: 'Überfällig', zukünftig: 'Zukünftig', leerstand: 'Leerstand', vor_mietbeginn: 'Vor Mietbeginn', nach_mietende: 'Nach Mietende' }[status] || status;
  },

  statusTitle(month) {
    const deadline = month.deadlineLabel || 'Frist unbekannt';
    const descriptions = {
      bezahlt: 'Grün: Der Sollbetrag ist vollständig erreicht.',
      teilbezahlt: 'Gelb: Ein Teilbetrag ist eingegangen; der Rest ist noch offen.',
      offen: `Grau: Noch keine Zahlung. ${deadline} ist noch nicht überschritten.`,
      überfällig: `Rot: Der Sollbetrag ist nicht vollständig erreicht. ${deadline} ist überschritten.`,
      zukünftig: `Blau: Dieser Mietmonat liegt noch vor der Frist. ${deadline}.`,
      leerstand: 'Weiß: Leerstand ohne vereinbarte Sollmiete.',
      vor_mietbeginn: 'Neutral: Der Mietvertrag begann in diesem Monat noch nicht.',
      nach_mietende: 'Neutral: Der Mietvertrag war in diesem Monat bereits beendet.'
    };
    const notes = [];
    if (month.dueFromHistory) notes.push('Historischer Sollbetrag aus dem dokumentierten Änderungsverlauf.');
    if (month.dueHistoryEstimated) notes.push('Der Wirksamkeitsmonat ist geschätzt, weil kein explizites Wirksamkeitsdatum dokumentiert ist.');
    if (month.dueHistoryIncomplete) notes.push('Die Sollhistorie ist unvollständig, weil der vorherige Sollbetrag fehlt.');
    if (month.dueHistoryInconsistent) notes.push('Der aktuelle Vertragssollbetrag weicht vom letzten Historieneintrag ab. Bitte Historie prüfen.');
    if (month.dueHistoryMissing) notes.push('Eine Anpassung ist am Vertrag dokumentiert, aber kein Historieneintrag vorhanden.');
    const base = descriptions[month.status] || 'Status des Mietmonats.';
    return [base, ...notes].join(' ');
  },

  legendHtml() {
    const items = [
      ['bezahlt', 'Bezahlt', 'Grün: Sollbetrag vollständig erreicht.'],
      ['teilbezahlt', 'Teilbezahlt', 'Gelb: Teilbetrag eingegangen; Rest offen.'],
      ['offen', 'Offen', 'Grau: Noch keine Zahlung; die individuelle Frist ist noch nicht überschritten.'],
      ['überfällig', 'Überfällig', 'Rot: Frist überschritten und Sollbetrag nicht vollständig erreicht.'],
      ['zukünftig', 'Zukünftig', 'Blau: Mietmonat liegt vor seiner individuellen Frist.'],
      ['leerstand', 'Leerstand', 'Weiß: Keine Vertragsperiode mit Sollmiete für diese Einheit.']
    ];
    return '<div class="payment-legend" aria-label="Farblegende für Mietstatus">' + items.map(([status, label, detail]) =>
      `<button type="button" class="payment-legend-item ${this.statusClass(status)}" aria-expanded="false" onclick="paymentUiService.toggleLegend(this)"><span>${label}</span><small>${detail}</small></button>`).join('') + '</div>';
  },

  toggleLegend(button) {
    if (!button) return;
    const open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!open));
    button.classList.toggle('is-open', !open);
  },

  statusClass(status) {
    return `payment-status-${status.replace('ä', 'ae').replace('ü', 'ue')}`;
  },

  getYears() {
    // Das Folgejahr steht immer zur Auswahl: Vorauszahlungen und geplante Mietänderungen
    // zum Jahreswechsel müssen schon im Dezember erfasst und geprüft werden können.
    const currentYear = new Date().getFullYear();
    const years = new Set([String(currentYear), String(currentYear + 1)]);
    const observedYears = [];
    (dataService.state.vertraege || []).forEach(contract => {
      [contract.start_datum, contract.end_datum].forEach(value => {
        const date = this.parseDate(value);
        if (date) {
          const year = date.getFullYear();
          years.add(String(year));
          observedYears.push(year);
        }
      });
    });
    (dataService.state.zahlungen || []).forEach(payment => {
      const paymentDate = this.parseDate(payment.datum);
      const month = String(payment.mietmonat || '').trim();
      if (month) years.add(month.slice(0, 4));
      else if (paymentDate) years.add(String(paymentDate.getFullYear()));
    });
    if (observedYears.length > 1) {
      const firstYear = Math.min(...observedYears);
      const lastYear = Math.max(...observedYears, new Date().getFullYear());
      for (let year = firstYear; year <= lastYear; year += 1) years.add(String(year));
    }
    return Array.from(years).sort((a, b) => Number(b) - Number(a));
  },

  /**
   * Standardjahr der Übersicht: das aktuelle Jahr. Verträge mit Enddatum in der
   * Zukunft erweitern die Jahresliste, sollen die Ansicht aber nicht in ein
   * künftiges Jahr ohne Zahlungen öffnen.
   */
  defaultYear(years = this.getYears()) {
    const current = String(new Date().getFullYear());
    return years.includes(current) ? current : years[0];
  },

  /** options (UX-7a, Startseite): { objectId, year } öffnet direkt dieses Haus und Jahr. */
  show(options = {}) {
    ['object-selector-section', 'unit-list-section', 'consumption-dashboard-section', 'contracts-section', 'start-section'].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.style.display = 'none';
    });
    const section = document.getElementById('payments-section');
    if (section) section.style.display = 'block';
    if (typeof uiService !== 'undefined' && typeof uiService.setNavigationState === 'function') uiService.setNavigationState('payments');
    const currentObject = typeof uiService !== 'undefined' ? String(uiService.currentSelection || '') : '';
    if (options && options.objectId) this.selectedObject = String(options.objectId);
    else if (currentObject) this.selectedObject = currentObject;
    // Nur ein ausdrücklich gewünschtes Jahr übernehmen; sonst bleibt die bisherige Wahl (Standard: aktuelles Jahr).
    if (options && options.year) this.selectedYear = String(options.year);
    if (!this.isPaymentDataReady()) {
      this.renderLoadingState();
      return;
    }
    this.render();
  },

  isPaymentDataReady() {
    return dataService.state.fullDataLoaded === true;
  },

  renderLoadingState() {
    const output = document.getElementById('payments-output');
    if (output) {
      const accessHint = dataService.state.fullDataErrorCode === 'UNAUTHORIZED'
        ? '<span>Bitte den Zugangsschlüssel prüfen und anschließend erneut laden.</span>'
        : '<span>Die Zahlungserfassung ist deshalb gesperrt.</span>';
      output.innerHTML = dataService.state.fullDataError
        ? `<div class="payment-loading payment-loading-error" role="alert"><strong>Zahlungsdaten konnten nicht vollständig geladen werden.</strong>${accessHint}<button class="btn-primary" type="button" onclick="paymentUiService.retryFullDataLoad()">Erneut laden</button></div>`
        : '<div class="payment-loading" role="status">Zahlungsdaten werden noch vollständig geladen. Die Erfassung wird gleich freigeschaltet.</div>';
    }
  },

  async retryFullDataLoad() {
    if (this.retryingFullData) return null;
    this.retryingFullData = true;
    dataService.state.fullDataError = false;
    dataService.state.fullDataErrorCode = '';
    this.renderLoadingState();
    try {
      if (typeof initApp === 'function') return await initApp();
      return null;
    } finally {
      this.retryingFullData = false;
    }
  },

  render() {
    const output = document.getElementById('payments-output');
    if (!output) return;
    if (!this.isPaymentDataReady()) {
      this.renderLoadingState();
      return;
    }
    const years = this.getYears();
    if (!this.selectedYear || !years.includes(String(this.selectedYear))) this.selectedYear = this.defaultYear(years);
    const objectIds = Array.from(new Set([
      ...(dataService.state.objekte || []).map(object => String(object.objekt_id || '')).filter(Boolean),
      ...this.getUnits().map(unit => String(unit.objekt_id || '')).filter(Boolean)
    ])).sort((a, b) => this.objectName(a).localeCompare(this.objectName(b), 'de', { numeric: true, sensitivity: 'base' }));
    const currentObject = typeof uiService !== 'undefined' ? String(uiService.currentSelection || '') : '';
    if (!this.selectedObject || !objectIds.includes(this.selectedObject)) {
      this.selectedObject = objectIds.includes(currentObject) ? currentObject : (objectIds[0] || '');
    }
    const units = this.getUnits(this.selectedObject, this.selectedYear);
    const allContracts = this.getContracts(this.selectedObject, true);
    const contracts = allContracts.filter(contract => this.contractIntersectsYear(contract, this.selectedYear));
    const unitRows = this.buildUnitRows(units, contracts, this.selectedYear);
    const matrix = this.buildMatrix({ rows: unitRows, payments: dataService.state.zahlungen || [], year: this.selectedYear });
    const overviewMatrix = matrix;
    const dataWarnings = this.buildContractWarnings(units, allContracts, this.selectedYear, unitRows);
    const overview = this.summarizeOverview(overviewMatrix, this.selectedYear);
    const depositSummary = overview.depositRemaining > 0
      ? `⚠ ${this.formatMoney(overview.depositRemaining)} EUR Kaution offen`
      : '✓ Kautionen vollständig hinterlegt oder nicht vereinbart';
    const contractSummary = overviewMatrix.filter(item => item.contract).map(item => '<div class="payment-contract-summary-item' + (this.isCurrentlyActive(item.contract) ? '' : ' payment-contract-summary-item-historical') + (item.rowType === 'vertrag_warnung' ? ' payment-contract-summary-item-warning' : '') + '"><strong>' + this.escape(item.unit) + ' · ' + this.escape(item.tenant) + '</strong><span>' + (this.isCurrentlyActive(item.contract) ? 'Aktueller Vertrag' : 'Historischer Vertrag') + ' · ' + this.escape(this.contractPeriodLabel(item.contract)) + '</span><span>' + this.formatMoney(item.due) + ' EUR / Monat · ' + (this.isCurrentlyActive(item.contract) ? 'aktuell' : 'historisch') + '</span>' + this.depositStatusHtml(item.deposit) + '</div>').join('');
    const monthHeaders = this.MONTH_NAMES.map((name, index) => `<th scope="col">${name}<span class="payment-month-number">${index + 1}</span></th>`).join('');
    const rowGroupKey = (item, index) => {
      if (item.rowType === 'vertrag_warnung' || !item.unitId) {
        return `contract:${String(item.contract && item.contract.vertrag_id || index)}`;
      }
      return `unit:${String(item.unitId)}`;
    };
    const rowGroupKeys = matrix.map(rowGroupKey);
    const unitRowCounts = new Map();
    rowGroupKeys.forEach(key => unitRowCounts.set(key, (unitRowCounts.get(key) || 0) + 1));
    let previousGroupKey = null;
    const rows = matrix.map((item, index) => {
      const groupKey = rowGroupKeys[index];
      const newUnit = groupKey !== previousGroupKey;
      previousGroupKey = groupKey;
      const groupedUnit = (unitRowCounts.get(groupKey) || 0) > 1;
      const hasContract = Boolean(item.contract);
      const historical = hasContract && !this.isCurrentlyActive(item.contract);
      const rowClass = item.rowType === 'leerstand'
        ? ' payment-row-vacancy'
        : historical ? ' payment-row-historical' : '';
      const groupedFirst = groupedUnit && newUnit;
      const rowSpan = groupedFirst ? ` rowspan="${unitRowCounts.get(groupKey)}"` : '';
      const warningBadge = item.rowType === 'vertrag_warnung' ? '<span class="payment-data-warning-badge" title="Vertrag verweist auf eine unbekannte Einheit">Daten prüfen</span>' : '';
      const contractInfo = hasContract
        ? `<span>${historical ? 'Historischer Vertrag' : 'Aktueller Vertrag'} · ${this.escape(this.contractPeriodLabel(item.contract))}</span><small>${this.formatMoney(item.due)} EUR / Monat · ${historical ? 'historisch' : 'aktuell'}</small><span class="payment-deposit payment-deposit-${item.deposit.status}">${item.deposit.due > 0 ? 'Kaution: ' + this.formatMoney(item.deposit.paid) + ' / ' + this.formatMoney(item.deposit.due) + ' EUR' : 'Keine Kaution vereinbart'}</span>${item.deposit.due > 0 && item.deposit.status !== 'vollständig' ? `<button class="payment-deposit-action" type="button" onclick="paymentUiService.openPaymentDialog('${this.escape(item.contract.vertrag_id)}','','Kaution')">Kaution erfassen</button>` : ''}`
        : '<small>Keine Vertragsperiode im ausgewählten Jahr</small><small>Einheit bleibt im Bestand sichtbar.</small>';
      const electricity = hasContract ? this.electricityYearTotal(item.contract.vertrag_id, this.selectedYear) : 0;
      const electricityInfo = electricity ? `<small class="payment-electricity" title="Separat vereinbarte Stromkosten, zählen nicht zur Miete">Strom ${this.escape(this.selectedYear)}: ${this.formatMoney(electricity)} EUR</small>` : '';
      const monthCells = item.months.map(month => {
        const actionable = hasContract && !['vor_mietbeginn', 'nach_mietende', 'leerstand'].includes(month.status);
        const action = actionable ? `paymentUiService.openPaymentDialog('${this.escape(item.contract.vertrag_id)}','${month.month}')` : '';
        const disabled = actionable ? '' : ' disabled';
        return `<td><button class="payment-cell ${this.statusClass(month.status)}${month.verspaetet ? ' payment-cell-late' : ''}" type="button"${action ? ` onclick="${action}"` : ''}${disabled} title="${this.escape(this.statusTitle(month) + (month.verspaetet ? ' Zusätzlich verspätet beglichen oder aktuell überfällig.' : ''))}"><strong>${this.escape(this.statusLabel(month.status))}${month.verspaetet ? '<small>verspätet</small>' : ''}</strong><span>${this.formatMoney(month.paid)} / ${this.formatMoney(month.due)} EUR</span></button></td>`;
      }).join('');
      const unitCell = groupedFirst || !groupedUnit
        ? `<th scope="rowgroup"${rowSpan} class="payment-unit-cell${groupedUnit ? ' payment-unit-cell-grouped' : ''}${groupedFirst ? ' payment-unit-cell-grouped-first' : ''}">${this.escape(item.unit)}</th>`
        : '';
      const previousItem = index > 0 ? matrix[index - 1] : null;
      const isContractTransition = previousItem
        && previousItem.rowType === 'vertrag'
        && item.rowType === 'vertrag'
        && String(previousItem.unitId || '') === String(item.unitId || '')
        && this.contractsAreAdjacent(previousItem.contract, item.contract);
      const changeMarker = isContractTransition
        ? `<span class="payment-change-marker">Mieterwechsel · ${this.escape(this.formatDate(item.contract.start_datum))}</span>`
        : '';
      return `<tr class="${rowClass}${groupedUnit && !groupedFirst ? ' payment-row-after-change' : ''}">${unitCell}<th scope="row" class="payment-tenant-cell${historical ? ' payment-tenant-cell-historical' : ''}${item.rowType === 'vertrag_warnung' ? ' payment-tenant-cell-warning' : ''}"><strong class="payment-tenant-name">${this.escape(item.tenant)}</strong>${changeMarker}${warningBadge}${contractInfo}${electricityInfo}</th>${monthCells}</tr>`;
    }).join('');
    const warningLines = dataWarnings.map(warning => {
      const unit = warning.unitId
        ? (dataService.state.einheiten || []).find(row => String(row.einheit_id) === String(warning.unitId))
        : null;
      const unitLabel = warning.unitId
        ? `${unit ? this.unitNameFromRecord(unit) : 'Einheit unbekannt'}${unit && unit.einheit_id ? ` (${unit.einheit_id})` : warning.unitId ? ` (${warning.unitId})` : ''}`
        : '';
      const context = [unitLabel, warning.vertragId ? `Vertrag ${warning.vertragId}` : ''].filter(Boolean).join(' · ');
      return `<span class="payment-data-warning-${warning.severity}"><b>${this.escape(warning.code)}</b> ${context ? `<strong>${this.escape(context)}:</strong> ` : ''}${this.escape(warning.message)}</span>`;
    }).join('');
    // Leerstand nur im laufenden Jahr als Hinweis zeigen: Er beschreibt den heutigen Zustand.
    const vacancies = String(this.selectedYear) === this.todayInput().slice(0, 4) ? this.buildVacancyNotices(units, allContracts) : [];
    const vacancyHtml = vacancies.length
      ? `<div class="payment-vacancy-notes" role="status"><strong>Leerstand</strong>${vacancies.map(notice => {
        const name = `${this.unitNameFromRecord(notice.unit)} (${notice.unitId})`;
        const since = notice.since ? `leer seit ${this.formatDate(notice.since)}` : 'bisher kein Vertrag hinterlegt';
        return `<span>${this.escape(name)}: ${this.escape(since)}. <button type="button" class="payment-vacancy-dismiss"
          onclick="paymentUiService.dismissVacancy('${this.escape(notice.key)}')">Ausblenden (bewusster Leerstand)</button></span>`;
      }).join('')}<small>Ausgeblendete Hinweise erscheinen spätestens nach 12 Monaten wieder. Sobald die Einheit neu vermietet ist, verschwindet der Hinweis.</small></div>`
      : '';
    const warningHtml = dataWarnings.length
      ? `<div class="payment-data-warnings" role="${dataWarnings.some(warning => warning.severity === 'error') ? 'alert' : 'status'}"><strong>Datenprüfung erforderlich</strong>${warningLines}</div>`
      : '';
    output.innerHTML = `
      <div class="payment-page-heading"><div><h2>Mieteingänge</h2><p>Monatliche Zahlungseingänge für ${this.escape(this.selectedYear)}. Alle Einheiten des Objekts bleiben sichtbar; je Vertragszeitraum wird eine eigene Zeile angezeigt. Offene Posten ehemaliger Verträge fließen bereits in die Übersicht ein.</p></div></div>
      <div class="payments-toolbar">
        <label>Objekt<select id="payment-object-select" onchange="paymentUiService.selectedObject=this.value; paymentUiService.render()"><option value="">Alle Objekte</option>${objectIds.map(id => `<option value="${this.escape(id)}" ${id === this.selectedObject ? 'selected' : ''}>${this.escape(this.objectName(id))}</option>`).join('')}</select></label>
        <label>Jahr<select id="payment-year-select" onchange="paymentUiService.selectedYear=this.value; paymentUiService.render()">${years.map(year => `<option value="${year}" ${year === String(this.selectedYear) ? 'selected' : ''}>${year}</option>`).join('')}</select></label>
      </div>
      <div class="payment-overview" aria-label="Zusammenfassung der Mieteingänge"><div><strong>Einheiten</strong><b>${overview.unitCount}</b><small>${overview.vacantUnits} ohne Vertrag im Jahr</small></div><div><strong>Verträge</strong><b>${overview.contractCount}</b><small>inklusive historischer Zeiträume</small></div><div><strong>Offene Miete</strong><b>${this.formatMoney(overview.openAmount)} EUR</b><small>bis zum aktuellen Monat</small></div><div><strong>Überfällige Monate</strong><b>${overview.overdueMonths}</b><small>${overview.lateMonths} verspätete oder offene Monate</small></div><div><strong>Guthaben / Überzahlungen</strong><b>${this.formatMoney(overview.creditAmount)} EUR</b><small>inklusive nicht zugeordneter Reste</small></div><div><strong>Kaution</strong><b>${this.formatMoney(overview.depositPaid)} / ${this.formatMoney(overview.depositDue)} EUR</b><small>${this.formatMoney(overview.depositRemaining)} EUR offen</small></div></div>
      <details class="payment-contract-summary"><summary><strong>Vertragsstatus</strong><span class="payment-contract-summary-overall">${depositSummary}</span></summary><div class="payment-contract-summary-grid">${contractSummary}</div></details>
      <p class="payment-help"><strong>So wird zugeordnet:</strong> Das Eingangsdatum dokumentiert den tatsächlichen Geldfluss. Der ausgewählte Mietmonat bestimmt die fachliche Zuordnung. <strong>Miete</strong> ist der reguläre Monatsbetrag; eine <strong>Nachzahlung</strong> gleicht einen zusätzlich offenen Betrag für den zugeordneten Monat aus. Eine <strong>Erstattung</strong> wird als negative Rückzahlung geführt und verändert den Zahlungsstatus der Miete nicht. Die Frist wird je Vertrag als 3. Werktag oder individueller Kalendertag berechnet. Dokumentierte Mietanpassungen werden ab ihrem Wirksamkeitsmonat berücksichtigt; solche Monate sind als historisches Soll gekennzeichnet. Nach dem letzten vergangenen Historieneintrag gilt der aktuelle Vertragssatz. Abweichungen oder geschätzte Wirksamkeitsdaten werden als Prüfhinweis angezeigt.</p>
      ${this.legendHtml()}
      ${warningHtml}
      ${vacancyHtml}
      ${matrix.length ? `<div class="payment-table-wrap"><table class="payment-table"><colgroup><col class="payment-unit-col"><col class="payment-tenant-col">${this.MONTH_NAMES.map(() => '<col class="payment-month-col">').join('')}</colgroup><thead><tr><th scope="col" class="payment-unit-header">Einheit</th><th scope="col" class="payment-tenant-header">Mieter / Vertrag</th>${monthHeaders}</tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="payment-empty">Keine Verträge für diese Auswahl vorhanden.</p>'}
      <section class="payment-import-section"><div class="payment-section-heading"><div><h3>Kontoauszug als CSV</h3><p>Die Datei wird lokal gelesen. Buchungen werden erst nach deiner Zuordnung gespeichert.</p></div><label class="payment-file-button">CSV auswählen<input type="file" accept=".csv,text/csv,text/plain" onchange="paymentUiService.handleImportFile(this.files && this.files[0])"></label></div><div id="payment-import-output"></div></section>`;
    if (this.importRows.length || this.importHiddenRows.length || this.importNotice) this.renderImportRows();
  },

  openPaymentDialog(contractId, month, initialArt = 'Miete') {
    if (!this.isPaymentDataReady()) {
      this.renderLoadingState();
      return;
    }
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) return this.showMessage(staleBlock, 'info');
    const contract = (dataService.state.vertraege || []).find(row => String(row.vertrag_id) === String(contractId));
    if (!contract) return;
    this.pendingAllocation = null;
    this.pendingPaymentIntent = {
      id: this.makeActionId('zahlung'),
      contractId: String(contractId),
      month: initialArt === 'Kaution' ? '' : String(month || ''),
      art: initialArt
    };
    const isDeposit = initialArt === 'Kaution';
    const summary = isDeposit ? this.summarizeDeposit(contract) : this.summarizeMonth(contract, month);
    const remaining = summary.remaining;
    const modal = document.getElementById('modal-container');
    const body = document.getElementById('modal-body');
    if (!modal || !body) return;
    const historyMonth = isDeposit ? '' : month;
    const assignedPayments = summary.payments;
    const assignedIds = new Set(assignedPayments.map(payment => String(payment.zahlung_id)));
    const enteredPayments = isDeposit ? [] : this.getPaymentsEnteredInMonth(contractId, month)
      .filter(payment => !assignedIds.has(String(payment.zahlung_id)));
    const historyById = new Map();
    [...assignedPayments, ...(isDeposit ? [] : [...this.getRefundPayments(contractId, month), ...this.getElectricityPayments(contractId, month)]), ...enteredPayments]
      .forEach(payment => historyById.set(String(payment.zahlung_id), payment));
    const historyPayments = Array.from(historyById.values())
      .sort((a, b) => String(a.datum || '').localeCompare(String(b.datum || '')));
    const history = historyPayments.length ? `<div class="payment-history"><h3>Bereits erfasst</h3><p class="payment-history-note">Fachlich zugeordnete Zahlungen und Zahlungen, die in diesem Monat eingegangen sind.</p>${historyPayments.map(payment => {
      const originalArt = payment.gegen_art || payment.art || 'Miete';
      const assignedMonth = this.getPaymentMonth(payment) || (isDeposit ? '' : this.getEffectivePaymentMonth(payment));
      const reversed = this.isPaymentReversed(payment.zahlung_id);
      const undo = this.paymentArt(payment) === 'storno'
        ? ''
        : reversed
          ? '<span class="payment-reversed-label">storniert</span>'
          : `<button class="btn-link-danger" type="button" onclick="paymentUiService.saveStorno('${this.escape(contractId)}','${this.escape(historyMonth)}','${this.escape(payment.zahlung_id)}',${this.parseNumber(payment.betrag) || 0},'${this.escape(originalArt)}','${this.escape(assignedMonth)}')">Rückgängig</button>`;
      return `<div><span>${this.escape(this.formatDate(payment.datum))}${assignedMonth ? ` · Monat ${this.escape(assignedMonth)}` : ''} · ${this.formatMoney(payment.betrag)} EUR · ${this.escape(payment.art || 'Zahlung')}</span>${undo}</div>`;
    }).join('')}</div>` : '';
    const title = isDeposit ? 'Kaution erfassen' : 'Mieteingang erfassen';
    const context = isDeposit
      ? `Soll ${this.formatMoney(summary.due)} EUR · bisher ${this.formatMoney(summary.paid)} EUR`
      : `<strong>${this.escape(month)}</strong> · Soll ${this.formatMoney(summary.due)} EUR${summary.dueFromHistory ? ' · historisches Soll' : ''}${summary.dueHistoryEstimated ? ' · Wirksamkeit geschätzt' : ''}${summary.dueHistoryIncomplete ? ' · Sollhistorie unvollständig' : ''}${summary.dueHistoryInconsistent ? ' · Historie prüfen' : ''}${summary.dueHistoryMissing ? ' · Historie fehlt' : ''} · bisher ${this.formatMoney(summary.paid)} EUR · ${this.escape(this.paymentDeadlineLabel(contract, month))}`;
    const monthField = isDeposit ? '' : `<label>Fachlicher Mietmonat<input id="payment-month" type="month" value="${this.escape(month)}" readonly aria-label="Fachlicher Mietmonat aus der angeklickten Spalte"></label>`;
    const dialogHint = isDeposit
      ? 'Die Kaution wird separat vom Mietmonat geführt. Das Eingangsdatum dokumentiert den tatsächlichen Geldfluss.'
      : 'Eingangsdatum und fachlicher Mietmonat werden getrennt gespeichert. Für einen anderen Mietmonat bitte die entsprechende Monatsspalte öffnen.';
    body.innerHTML = `<div class="payment-dialog"><div class="payment-dialog-heading"><div><h2>${title}</h2><p>${this.escape(this.unitName(contract))} · ${this.escape(this.tenantName(contract))}</p></div><button type="button" class="payment-dialog-close" onclick="uiService.closeModal()" aria-label="Schließen">×</button></div><p class="payment-dialog-context">${context}</p><form novalidate onsubmit="event.preventDefault(); paymentUiService.savePayment('${this.escape(contractId)}','${this.escape(month)}')"><label>Betrag (EUR)<input id="payment-amount" type="number" min="-1000000" step="0.01" value="${this.escape(remaining.toFixed(2))}" required></label><label>Eingangsdatum<input id="payment-date" type="date" value="${this.todayInput()}" required></label>${monthField}<label>Art<select id="payment-art"><option value="Miete" ${initialArt === 'Miete' ? 'selected' : ''}>Miete</option><option value="Kaution" ${initialArt === 'Kaution' ? 'selected' : ''}>Kaution</option><option value="Nachzahlung" ${initialArt === 'Nachzahlung' ? 'selected' : ''}>Nachzahlung</option><option value="Erstattung" ${initialArt === 'Erstattung' ? 'selected' : ''}>Erstattung (wird negativ gespeichert)</option><option value="Strom" ${initialArt === 'Strom' ? 'selected' : ''}>Strom (separat, zählt nicht zur Miete)</option></select></label><p class="payment-dialog-hint">${dialogHint}</p><p class="payment-art-hint">Miete = regulärer Monatsbetrag · Nachzahlung = zusätzlicher Betrag für den ausgewählten Mietmonat · Erstattung = Rückzahlung an den Mieter und keine offene Miete · Strom = separat vereinbarte Stromkosten, nicht in Miete oder Nebenkosten enthalten.</p><p data-payment-dialog-message class="payment-message payment-message-error" role="alert" hidden></p><div class="payment-dialog-actions"><button class="btn-primary" type="submit">Zahlung speichern</button><button class="btn-secondary" type="button" onclick="uiService.closeModal()">Abbrechen</button></div></form>${history}</div>`;
    modal.style.display = 'flex';
  },

  makePaymentId(contractId, month, suffix = '', art = 'Miete') {
    const prefix = art === 'Miete' ? 'Miete' : String(art || 'Zahlung').replace(/[^a-zA-Z0-9_-]/g, '_');
    const assignment = month || 'ohne_monat';
    return `${prefix}_${contractId}_${assignment}_${suffix || this.makeActionId('zahlung')}`;
  },

  makeActionId(prefix = 'aktion') {
    this.actionSequence += 1;
    const randomId = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now()}_${this.actionSequence}_${Math.random().toString(36).slice(2, 10)}`;
    return `${prefix}_${randomId}`;
  },

  clearPaymentIntent() {
    this.pendingPaymentIntent = null;
  },

  getPaymentIntent(contractId, month, art) {
    const expectedMonth = art === 'Kaution' ? '' : String(month || '');
    if (!this.pendingPaymentIntent
      || this.pendingPaymentIntent.contractId !== String(contractId)
      || this.pendingPaymentIntent.month !== expectedMonth) {
      this.pendingPaymentIntent = {
        id: this.makeActionId('zahlung'),
        contractId: String(contractId),
        month: expectedMonth,
        art
      };
    }
    return this.pendingPaymentIntent;
  },

  makeStornoId(paymentId) {
    return `Storno_${paymentId}`;
  },

  isPaymentReversed(paymentId) {
    return (dataService.state.zahlungen || []).some(payment => this.paymentArt(payment) === 'storno'
      && String(payment.storno_von || '') === String(paymentId));
  },

  getAllocationCandidates(contractId, selectedMonth, year = String(selectedMonth || '').slice(0, 4), now = new Date()) {
    const contract = (dataService.state.vertraege || []).find(row => String(row.vertrag_id) === String(contractId));
    if (!contract || !/^\d{4}$/.test(String(year))) return [];
    const months = Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`)
      .map(month => this.summarizeMonth(contract, month, now))
      .filter(summary => summary.due > 0 && summary.remaining > 0);
    return months
      .sort((a, b) => {
        if (a.month === selectedMonth) return -1;
        if (b.month === selectedMonth) return 1;
        return a.month.localeCompare(b.month);
      })
      .map(summary => ({
        month: summary.month,
        due: summary.due,
        paid: summary.paid,
        remaining: summary.remaining,
        status: summary.status,
        verspaetet: summary.verspaetet,
        deadlineLabel: summary.deadlineLabel
      }));
  },

  planPaymentAllocation(contractId, selectedMonth, amount, art = 'Miete', now = new Date()) {
    const numericAmount = this.parseNumber(amount) || 0;
    const candidates = this.getAllocationCandidates(contractId, selectedMonth, String(selectedMonth || '').slice(0, 4), now);
    let remaining = Math.max(numericAmount, 0);
    const allocations = candidates.map(candidate => {
      const allocated = Math.min(remaining, candidate.remaining);
      remaining = Math.max(remaining - allocated, 0);
      return { ...candidate, amount: Math.round(allocated * 100) / 100 };
    });
    return {
      contractId: String(contractId),
      selectedMonth: String(selectedMonth || ''),
      amount: Math.round(numericAmount * 100) / 100,
      art,
      allocations,
      unassigned: Math.round(remaining * 100) / 100
    };
  },

  makePaymentGroupId(contractId, date, amount, art, allocations, intentId = '') {
    return `ZG_${contractId}_${intentId || this.makeActionId('gruppe')}`;
  },

  buildAllocationRows(plan, date, intentId = '') {
    const rows = plan.allocations
      .filter(item => Number(item.amount) > 0)
      .map(item => ({ month: item.month, amount: Number(item.amount) }));
    if (Number(plan.unassigned) > 0) rows.push({ month: '', amount: Number(plan.unassigned) });
    const groupId = this.makePaymentGroupId(plan.contractId, date, plan.amount, plan.art, rows, intentId);
    return rows.map((item, index) => ({
      zahlung_id: this.makePaymentId(plan.contractId, item.month || date, `gruppe_${groupId}_${index + 1}`, plan.art),
      vertrag_id: plan.contractId,
      datum: date,
      mietmonat: item.month,
      betrag: Math.round(item.amount * 100) / 100,
      art: plan.art,
      zahlungsgruppe_id: groupId
    }));
  },

  showAllocationDialog(pending) {
    const modal = document.getElementById('modal-container');
    const body = document.getElementById('modal-body');
    if (!modal || !body) return;
    this.pendingAllocation = pending;
    const rows = pending.plan.allocations.map(item => `<label class="payment-allocation-row"><span><strong>${this.escape(item.month)}</strong><small>${this.formatMoney(item.remaining)} EUR offen${item.verspaetet ? ' · überfällig' : ''}</small></span><input type="number" min="0" step="0.01" data-payment-allocation-month="${this.escape(item.month)}" value="${this.escape(item.amount.toFixed(2))}"></label>`).join('');
    body.innerHTML = `<div class="payment-dialog payment-allocation-dialog"><div class="payment-dialog-heading"><div><h2>Zahlung verteilen</h2><p>${this.escape(this.unitName(pending.contract))} · ${this.escape(this.tenantName(pending.contract))}</p></div><button type="button" class="payment-dialog-close" onclick="uiService.closeModal()" aria-label="Schließen">×</button></div><p class="payment-dialog-context">${this.formatMoney(pending.plan.amount)} EUR Eingang für ${this.escape(pending.plan.selectedMonth)}. Der angeklickte Monat wird zuerst vorgeschlagen, danach die ältesten offenen Monate.</p><div class="payment-allocation-list">${rows || '<p class="payment-dialog-hint">Für diesen Vertrag sind keine weiteren offenen Mietmonate vorhanden.</p>'}<label class="payment-allocation-row payment-allocation-credit"><span><strong>Als Guthaben stehen lassen</strong><small>Wird keinem Mietmonat zugeordnet und später in der Übersicht als Guthaben gezeigt.</small></span><input type="number" min="0" step="0.01" data-payment-allocation-month="" value="${this.escape(pending.plan.unassigned.toFixed(2))}"></label></div><p class="payment-allocation-total">Verteilt: <strong data-payment-allocation-total>0,00 EUR</strong> · Eingang: <strong>${this.formatMoney(pending.plan.amount)} EUR</strong></p><p class="payment-allocation-message" data-payment-allocation-message role="status" aria-live="polite" hidden></p><p data-payment-dialog-message class="payment-message payment-message-error" role="alert" hidden></p><p class="payment-dialog-hint">Die Summe muss exakt dem Zahlungseingang entsprechen. Es wird nichts automatisch in einen anderen Monat verschoben.</p><div class="payment-dialog-actions"><button class="btn-primary" type="button" data-payment-allocation-save onclick="paymentUiService.confirmPaymentAllocation()">Verteilung speichern</button><button class="btn-secondary" type="button" onclick="uiService.closeModal()">Abbrechen</button></div></div>`;
    modal.style.display = 'flex';
    const inputs = body.querySelectorAll('[data-payment-allocation-month]');
    const updateTotal = () => {
      const total = Array.from(inputs).reduce((sum, input) => sum + (this.parseNumber(input.value) || 0), 0);
      const output = body.querySelector('[data-payment-allocation-total]');
      if (output) output.textContent = `${this.formatMoney(total)} EUR`;
      const message = body.querySelector('[data-payment-allocation-message]');
      const save = body.querySelector('[data-payment-allocation-save]');
      const matches = Math.abs(total - pending.plan.amount) <= 0.009;
      if (message) {
        message.textContent = matches ? '' : `Bitte Summe prüfen: verteilt sind ${this.formatMoney(total)} EUR, der Zahlungseingang beträgt ${this.formatMoney(pending.plan.amount)} EUR.`;
        message.hidden = matches;
      }
      if (save) save.disabled = !matches;
    };
    inputs.forEach(input => input.addEventListener('input', updateTotal));
    updateTotal();
  },

  async confirmPaymentAllocation() {
    const pending = this.pendingAllocation;
    const body = document.getElementById('modal-body');
    if (!pending || !body) return null;
    const inputs = Array.from(body.querySelectorAll('[data-payment-allocation-month]'));
    const rows = inputs.map(input => ({ month: input.getAttribute('data-payment-allocation-month') || '', amount: this.parseNumber(input.value) || 0 }));
    if (rows.some(row => row.amount < 0)) return this.setAllocationMessage('Bitte Summe prüfen: Teilbeträge dürfen nicht negativ sein.', 'error');
    const total = rows.reduce((sum, row) => sum + row.amount, 0);
    if (Math.abs(total - pending.plan.amount) > 0.009) return this.setAllocationMessage(`Bitte Summe prüfen: verteilt sind ${this.formatMoney(total)} EUR, der Zahlungseingang beträgt ${this.formatMoney(pending.plan.amount)} EUR.`, 'error');
    const plan = { ...pending.plan, allocations: rows.filter(row => row.month), unassigned: rows.find(row => !row.month)?.amount || 0 };
    const payments = this.buildAllocationRows(plan, pending.date, pending.intentId);
    if (!payments.length) return this.showMessage('Bitte mindestens einen Teilbetrag verteilen oder als Guthaben stehen lassen.', 'error');
    const result = await this.persistPayment(payments, 'Zahlung verteilt und gespeichert.');
    if (result) {
      this.pendingAllocation = null;
      this.clearPaymentIntent();
    }
    return result;
  },

  setAllocationMessage(message, kind = 'error') {
    const output = document.getElementById('modal-body')?.querySelector('[data-payment-allocation-message]');
    if (output) {
      output.textContent = message;
      output.hidden = !message;
      output.className = `payment-allocation-message payment-message-${kind}`;
      return;
    }
    this.showMessage(message, kind);
  },

  async savePayment(contractId, month) {
    this.clearMessage();
    const rawAmount = this.parseNumber(document.getElementById('payment-amount')?.value);
    const date = document.getElementById('payment-date')?.value || this.todayInput();
    const art = document.getElementById('payment-art')?.value || 'Miete';
    const amount = art === 'Erstattung' && rawAmount !== null ? -Math.abs(rawAmount) : rawAmount;
    const amountField = document.getElementById('payment-amount');
    if (amountField && amountField.validity && amountField.validity.badInput) return this.fieldError('payment-amount', 'Betrag: Bitte eine Zahl eingeben.');
    if (amount === null || amount === 0 || (art !== 'Erstattung' && amount < 0)) {
      return this.fieldError('payment-amount', amount === 0 ? 'Der Betrag darf nicht 0 sein.' : 'Bitte einen Betrag größer als 0 eingeben. Für eine Rückzahlung die Art „Erstattung“ wählen.');
    }
    if (!this.isValidDateInput(document.getElementById('payment-date')?.value)) {
      return this.fieldError('payment-date', 'Bitte das Eingangsdatum eintragen (TT.MM.JJJJ).');
    }
    const assignedMonth = art === 'Kaution' ? '' : String(month || '').trim();
    if (art !== 'Kaution' && !/^\d{4}-\d{2}$/.test(assignedMonth)) {
      return this.fieldError('payment-month', 'Für diese Buchung fehlt der Mietmonat. Bitte den Dialog schließen und die Monatsspalte in der Übersicht anklicken.');
    }
    const contract = (dataService.state.vertraege || []).find(row => String(row.vertrag_id) === String(contractId));
    const candidate = { vertrag_id: contractId, datum: date, mietmonat: assignedMonth, betrag: amount, art };
    const duplicates = this.findPossibleDuplicatePayments(candidate);
    if (duplicates.length && !(await this.confirmPossibleDuplicate(candidate, duplicates))) return null;
    const remaining = contract ? (art === 'Kaution' ? this.summarizeDeposit(contract).remaining : this.summarizeMonth(contract, assignedMonth).remaining) : Math.abs(amount);
    if (contract && ['Miete', 'Nachzahlung'].includes(art) && amount > remaining + 0.009) {
      const plan = this.planPaymentAllocation(contractId, assignedMonth, amount, art);
      const intent = this.getPaymentIntent(contractId, assignedMonth, art);
      return this.showAllocationDialog({ contract, date, plan, intentId: intent.id });
    }
    const intent = this.getPaymentIntent(contractId, assignedMonth, art);
    const suffix = `${intent.id}_${amount >= remaining - 0.009 ? 'voll' : 'teil'}`;
    const id = this.makePaymentId(contractId, assignedMonth || date, suffix, art);
    const result = await this.persistPayment({ zahlung_id: id, vertrag_id: contractId, datum: date, mietmonat: assignedMonth, betrag: amount, art });
    if (result) this.clearPaymentIntent();
    return result;
  },

  async saveStorno(contractId, month, paymentId, amount, originalArt = 'Miete', assignedMonth = '') {
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) return this.showMessage(staleBlock, 'info');
    const confirmed = await pageDialog.confirm(
      `Zahlung ${this.formatMoney(amount)} EUR wirklich stornieren? Es wird eine Gegenbuchung angelegt.`,
      { title: 'Zahlung stornieren?', yes: 'Ja, stornieren', danger: true }
    );
    if (!confirmed) return;
    const stornoAmount = amount >= 0 ? -Math.abs(amount) : Math.abs(amount);
    const original = (dataService.state.zahlungen || []).find(payment => String(payment.zahlung_id) === String(paymentId));
    const metadata = paymentRules.stornoMetadata(original || {
      art: originalArt,
      mietmonat: originalArt === 'Kaution' ? '' : assignedMonth || month,
      datum: this.todayInput()
    });
    const payload = { zahlung_id: this.makeStornoId(paymentId), vertrag_id: contractId, datum: this.todayInput(), ...metadata, betrag: stornoAmount, art: 'Storno', storno_von: paymentId };
    await this.persistPayment(payload);
  },

  async persistPayment(paymentOrPayments, successMessage = '') {
    if (this.busy) return null;
    this.busy = true;
    const payments = Array.isArray(paymentOrPayments) ? paymentOrPayments : [paymentOrPayments];
    this.clearMessage();
    // Sperre ab sofort, nicht erst beim Schreiben: Die Rechteprüfung davor dauert einige Sekunden.
    const indicator = typeof busyIndicator !== 'undefined' && busyIndicator ? busyIndicator : null;
    const hold = indicator ? indicator.hold('Zahlung wird gespeichert …') : null;
    let saved = false;
    try {
      if (typeof cloudService.loadPaymentCapabilities === 'function'
        && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
          await cloudService.loadPaymentCapabilities();
        } catch (error) {
          // Bei einem vorübergehenden Netzfehler muss der eigentliche Schreibweg
          // weiterlaufen, damit saveTransaction die Zahlung in die Offline-Queue
          // legen kann. Schema- und Berechtigungsfehler bleiben blockierend.
          if (typeof cloudService.isTransient !== 'function' || !cloudService.isTransient(error)) throw error;
        }
      }
      const result = await cloudService.saveTransaction({ typ: 'ZAHLUNG', data: payments });
      if (!result || result.status !== 'success') {
        const failure = new Error(result && result.message || 'Zahlung wurde nicht bestätigt.');
        if (result && result.field) failure.field = result.field;
        throw failure;
      }
      // Vorgemerkt ist nicht gespeichert: dann kein Erfolgsstempel.
      saved = result.queued !== true;
      if (result.queued === true) {
        if (typeof uiService !== 'undefined' && typeof uiService.closeModal === 'function') uiService.closeModal();
        this.render();
        this.showMessage('Zahlung vorgemerkt. Sie wird übertragen, sobald die Verbindung wieder verfügbar ist.', 'info');
        return result;
      }
      const existing = dataService.state.zahlungen || (dataService.state.zahlungen = []);
      payments.forEach(payment => {
        if (!existing.some(row => String(row.zahlung_id) === String(payment.zahlung_id))) existing.push(payment);
      });
      if (typeof uiService !== 'undefined' && typeof uiService.closeModal === 'function') uiService.closeModal();
      this.render();
      const message = result.bereits_vorhanden && !result.angelegt
        ? 'Diese Zahlung war bereits gespeichert.'
        : successMessage || (payments.length > 1 ? 'Zahlung verteilt und gespeichert.' : 'Zahlung gespeichert.');
      this.showMessage(message, 'success');
      return result;
    } catch (error) {
      if (typeof formFeedback !== 'undefined') formFeedback.fromError(error, field => this.fieldElement(field));
      this.showMessage(error.message || String(error), 'error');
      return null;
    } finally {
      this.busy = false;
      if (indicator) indicator.end(hold, { ok: saved });
    }
  },

  /** Element im Zahlungsdialog zu einem Feldnamen des Backends (Spalten von Zahlungen). */
  fieldElement(field) {
    const ids = { betrag: 'payment-amount', datum: 'payment-date', mietmonat: 'payment-month', art: 'payment-art' };
    const id = ids[field];
    return id && typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById(id) : null;
  },

  /** Markiert ein Feld im Zahlungsdialog und zeigt die Meldung im Dialog (UX-2). Gibt null zurück. */
  fieldError(id, message) {
    const element = typeof document !== 'undefined' && typeof document.getElementById === 'function' ? document.getElementById(id) : null;
    if (element && typeof formFeedback !== 'undefined') formFeedback.markAll([{ element, text: message }]);
    this.showMessage(message, 'error');
    return null;
  },

  /** Leeres Datumsfeld zählt als „heute“ (bisheriges Verhalten); nur unlesbare Werte sind Fehler. */
  isValidDateInput(value) {
    const text = String(value === undefined || value === null ? '' : value).trim();
    if (!text) return true;
    const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) return false;
    const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
    return date.getUTCMonth() === Number(match[2]) - 1 && date.getUTCDate() === Number(match[3]);
  },

  /** Entfernt eine alte Meldung im Zahlungsdialog, bevor ein neuer Versuch startet. */
  clearMessage() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const output = document.getElementById('modal-body')?.querySelector('[data-payment-dialog-message]');
    if (!output) return;
    output.textContent = '';
    output.hidden = true;
  },

  showMessage(message, kind = 'info') {
    const modal = document.getElementById('modal-container');
    const modalOutput = document.getElementById('modal-body')?.querySelector('[data-payment-dialog-message]');
    if (modal && modal.style && modal.style.display !== 'none' && modalOutput) {
      modalOutput.textContent = message;
      modalOutput.className = `payment-message payment-message-${kind}`;
      modalOutput.hidden = !message;
      return;
    }
    const output = document.getElementById('payment-import-output');
    if (output) output.innerHTML = `<p class="payment-message payment-message-${kind}" role="status">${this.escape(message)}</p>`;
  },

  /** Liest die Datei als UTF-8; Sparkassen-Exporte sind meist Windows-1252 (ANSI). */
  decodeCsvBytes(buffer) {
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch (error) {
      return new TextDecoder('windows-1252').decode(bytes);
    }
  },

  splitCsv(source, delimiter) {
    const rows = [];
    let row = [], cell = '', quoted = false;
    for (let index = 0; index < source.length; index++) {
      const char = source[index];
      if (char === '"' && quoted && source[index + 1] === '"') { cell += '"'; index++; continue; }
      if (char === '"') { quoted = !quoted; continue; }
      if (!quoted && char === delimiter) { row.push(cell.trim()); cell = ''; continue; }
      if (!quoted && (char === '\n' || char === '\r')) {
        if (char === '\r' && source[index + 1] === '\n') index++;
        row.push(cell.trim()); cell = '';
        if (row.some(value => value !== '')) rows.push(row);
        row = [];
        continue;
      }
      cell += char;
    }
    if (cell || row.length) { row.push(cell.trim()); if (row.some(value => value !== '')) rows.push(row); }
    return rows;
  },

  // Spaltennamen in Vorrangfolge; zuerst exakte Treffer, dann Teilwörter.
  CSV_COLUMNS: {
    datum: ['buchungstag', 'buchungsdatum', 'buchung', 'datum', 'valutadatum', 'valuta', 'wertstellung', 'date'],
    betrag: ['betrag', 'betrageur', 'umsatz', 'amount'],
    verwendungszweck: ['verwendungszweck', 'zweck', 'purpose', 'buchungstext', 'text'],
    name: ['beguenstigterzahlungspflichtiger', 'begünstigterzahlungspflichtiger', 'zahlungspflichtiger',
      'auftraggeberempfänger', 'auftraggeber', 'zahlungsbeteiligter', 'empfaenger', 'empfänger', 'name', 'absender', 'payer'],
    buchungstext: ['buchungstext'],
    info: ['info']
  },
  CSV_EXCLUDE: { betrag: ['ursprungsbetrag', 'saldo', 'auslagenersatz'], name: ['kontoname'] },

  csvHeaderColumns(cells) {
    const headers = cells.map(value => String(value).toLowerCase().replace(/[^a-z0-9äöüß]/g, ''));
    const find = (names, exclude = [], taken = []) => {
      const free = index => index >= 0 && !taken.includes(index);
      for (const name of names) { const index = headers.indexOf(name); if (free(index)) return index; }
      for (const name of names) {
        const index = headers.findIndex((header, position) => header.includes(name) && !exclude.some(word => header.includes(word)) && !taken.includes(position));
        if (index >= 0) return index;
      }
      return -1;
    };
    const columns = {};
    columns.datum = find(this.CSV_COLUMNS.datum);
    columns.betrag = find(this.CSV_COLUMNS.betrag, this.CSV_EXCLUDE.betrag, [columns.datum]);
    columns.verwendungszweck = find(this.CSV_COLUMNS.verwendungszweck, [], [columns.datum, columns.betrag]);
    columns.name = find(this.CSV_COLUMNS.name, this.CSV_EXCLUDE.name, [columns.datum, columns.betrag, columns.verwendungszweck]);
    columns.buchungstext = find(this.CSV_COLUMNS.buchungstext, [], [columns.verwendungszweck]);
    columns.info = headers.indexOf('info');
    columns.umbuchung = headers.indexOf('umbuchung');
    const bank = headers.includes('auftragskonto') && headers.some(header => header.includes('zahlungspflichtiger')) ? 'Sparkasse' : '';
    return { columns, bank, valid: cells.length >= 3 && columns.datum >= 0 && columns.betrag >= 0 };
  },

  /** „03.12.26“, „3.12.2026“ oder „2026-12-03“ → „2026-12-03“; sonst leer. */
  csvDate(value) {
    const text = String(value || '').trim();
    let match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/);
    let year, month, day;
    if (match) { day = Number(match[1]); month = Number(match[2]); year = Number(match[3].length === 2 ? `20${match[3]}` : match[3]); }
    else if ((match = text.match(/^(\d{4})-(\d{2})-(\d{2})/))) { year = Number(match[1]); month = Number(match[2]); day = Number(match[3]); }
    else return '';
    const date = new Date(year, month - 1, day);
    if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return '';
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  },

  /**
   * Liest einen Kontoauszug als CSV. Erkennt Trennzeichen und Kopfzeile auch nach einem Vorspann
   * (Konto, Zeitraum), nimmt nur Eingänge (Betrag > 0) und meldet, was ausgelassen wurde.
   */
  parseCsvDetailed(text) {
    const source = String(text || '').replace(/^﻿/, '');
    for (const delimiter of [';', '\t', ',']) {
      const rows = this.splitCsv(source, delimiter);
      const headerIndex = rows.slice(0, 40).findIndex(cells => this.csvHeaderColumns(cells).valid);
      if (headerIndex < 0) continue;
      const { columns, bank } = this.csvHeaderColumns(rows[headerIndex]);
      const cell = (values, index) => (index >= 0 ? String(values[index] || '').trim() : '');
      let outgoing = 0, invalid = 0, transfers = 0;
      const parsed = [];
      rows.slice(headerIndex + 1).forEach(values => {
        const datumText = cell(values, columns.datum);
        const datum = this.csvDate(datumText);
        const betrag = this.parseNumber(cell(values, columns.betrag).replace(/€|EUR/gi, ''));
        if (!datum || betrag === null) { invalid++; return; }
        if (betrag <= 0) { outgoing++; return; }
        // Umbuchungen zwischen eigenen Konten sind keine Mieteingänge.
        if (/^(ja|true|wahr|1|x|yes)$/i.test(cell(values, columns.umbuchung))) { transfers++; return; }
        parsed.push({
          raw: values,
          datum,
          datumText,
          betrag,
          verwendungszweck: cell(values, columns.verwendungszweck),
          name: cell(values, columns.name),
          buchungstext: cell(values, columns.buchungstext),
          vorgemerkt: /vorgemerkt|nicht gebucht/i.test(cell(values, columns.info)),
          vertrag_id: '',
          matchReason: ''
        });
      });
      return { rows: parsed, bank, outgoing, invalid, transfers, found: true };
    }
    return { rows: [], bank: '', outgoing: 0, invalid: 0, transfers: 0, found: false };
  },

  parseCsv(text) {
    return this.parseCsvDetailed(text).rows;
  },

  suggestImportRows(rows, contracts = this.getContracts(), asOf = new Date()) {
    return (rows || []).map(row => {
      const haystack = `${row.name} ${row.verwendungszweck}`.toLowerCase();
      const given = this.normalizePaymentMonth(row.mietmonat);
      const detected = given ? { month: given, text: '' } : this.detectPaymentMonth(row.verwendungszweck, row.datum);
      const detectedMonth = detected.month || this.monthKey(row.datum);
      const monthSource = given ? 'vorgegeben'
        : detected.month ? `erkannt aus „${detected.text}“`
          : 'aus dem Buchungsdatum';
      const scored = contracts.map(contract => {
        const tenant = this.tenantName(contract).toLowerCase();
        const parts = tenant.split(/\s+\/\s+|\s+/).filter(part => part.length >= 3);
        let score = 0;
        const reasons = [];
        if (haystack.includes(String(contract.vertrag_id).toLowerCase())) { score += 5; reasons.push('Vertragsnummer'); }
        if (tenant !== 'leerstand' && parts.length && parts.every(part => haystack.includes(part))) { score += 4; reasons.push('Name'); }
        if (Math.abs((this.parseNumber(row.betrag) || 0) - this.monthlyDue(contract, detectedMonth, asOf)) < 0.01) { score += 2; reasons.push('Betrag'); }
        return { contract, score, reasons };
      }).sort((a, b) => b.score - a.score);
      const best = scored[0];
      // Zwei gleich gute Verträge: lieber offen lassen als falsch zuordnen.
      const tied = Boolean(best && best.score >= 2 && scored[1] && scored[1].score === best.score);
      const accepted = best && best.score >= 2 && !tied;
      const reasonText = accepted ? best.reasons.join(' und ').replace(/ und ([^ ]+) und /, ', $1 und ') : '';
      return {
        ...row,
        art: row.art || (/kaution/i.test(row.verwendungszweck || '') ? 'Kaution' : /\bstrom/i.test(row.verwendungszweck || '') ? 'Strom' : 'Miete'),
        mietmonat: detectedMonth,
        monthSource,
        vertrag_id: accepted ? String(best.contract.vertrag_id) : '',
        matchReason: accepted
          ? `Vorschlag: ${this.tenantName(best.contract)} (${this.objectName(this.objectId(best.contract))}) – ${reasonText} ${best.reasons.length === 1 ? 'passt' : 'passen'}`
          : tied ? 'Mehrere Verträge passen gleich gut – bitte auswählen' : 'Keine eindeutige Zuordnung'
      };
    });
  },

  async handleImportFile(file) {
    if (!file) return;
    this.showMessage(`„${file.name}“ wird gelesen …`, 'info');
    try {
      const text = typeof file.arrayBuffer === 'function' ? this.decodeCsvBytes(await file.arrayBuffer()) : await file.text();
      const result = this.parseCsvDetailed(text);
      const ignored = this.loadIgnoredImportKeys();
      const suggested = this.suggestImportRows(result.rows);
      this.importRows = suggested.filter(row => !ignored.has(this.importRowKey(row)));
      this.importHiddenRows = suggested.filter(row => ignored.has(this.importRowKey(row)));
      result.ignored = this.importHiddenRows.length;
      this.importSummary = result.found ? this.importSummaryText(result, this.importRows) : '';
      this.importNotice = '';
      this.lastIgnoredKey = '';
      this.renderImportRows();
      if (!result.found) this.showMessage('In der Datei wurden keine Spalten für Datum und Betrag gefunden. Bitte im Online-Banking den Export „CSV-CAMT V2“ (Sparkasse) wählen.', 'error');
      else this.clearMessage();
    } catch (error) {
      this.showMessage(`CSV konnte nicht gelesen werden: ${error.message || error}`, 'error');
    }
  },

  IMPORT_ARTS: ['Miete', 'Kaution', 'Nachzahlung', 'Strom'],
  IMPORT_IGNORE_STORAGE: 'hv.csvImportIgnoriert',

  /** Fester Schlüssel einer Bankbuchung, damit „nicht relevant“ auch beim nächsten Import gilt. */
  importRowKey(row) {
    const amount = Math.round((this.parseNumber(row && row.betrag) || 0) * 100);
    return this.hash([row && row.datum, amount, String(row && row.name || '').trim().toLowerCase(), String(row && row.verwendungszweck || '').trim().toLowerCase()].join('|'));
  },

  importIgnoreStorageKey() {
    const environment = typeof CONFIG !== 'undefined' && CONFIG && CONFIG.ENVIRONMENT;
    return environment ? `${this.IMPORT_IGNORE_STORAGE}:${environment}` : this.IMPORT_IGNORE_STORAGE;
  },

  loadIgnoredImportKeys() {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.importIgnoreStorageKey()) || '[]');
      return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch (error) { return new Set(); }
  },

  saveIgnoredImportKeys(keys) {
    try {
      localStorage.setItem(this.importIgnoreStorageKey(), JSON.stringify([...keys].slice(-2000)));
      return true;
    } catch (error) { return false; }
  },

  ignoreImportRow(index) {
    const row = this.importRows[index];
    if (!row) return;
    const keys = this.loadIgnoredImportKeys();
    keys.add(this.importRowKey(row));
    const saved = this.saveIgnoredImportKeys(keys);
    this.importRows.splice(index, 1);
    this.importHiddenRows.push(row);
    this.importNotice = `Als nicht relevant ausgeblendet: ${this.formatDate(row.datum)} · ${this.formatMoney(row.betrag)} EUR${row.name ? ` von ${row.name}` : ''}.${saved ? '' : ' (Nur bis zum Neuladen – der Browser erlaubt kein Speichern.)'}`;
    this.lastIgnoredKey = this.importRowKey(row);
    this.renderImportRows();
  },

  restoreIgnoredImportRows(onlyLast = false) {
    const keys = this.loadIgnoredImportKeys();
    const restore = this.importHiddenRows.filter(row => !onlyLast || this.importRowKey(row) === this.lastIgnoredKey);
    restore.forEach(row => keys.delete(this.importRowKey(row)));
    this.saveIgnoredImportKeys(keys);
    this.importHiddenRows = this.importHiddenRows.filter(row => !restore.includes(row));
    this.importRows = [...this.importRows, ...restore].sort((a, b) => String(a.datum).localeCompare(String(b.datum)));
    this.lastIgnoredKey = '';
    this.importNotice = restore.length === 1 ? 'Buchung wieder in der Liste.' : `${restore.length} Buchungen wieder in der Liste.`;
    this.renderImportRows();
  },

  setImportArt(index, art) {
    const row = this.importRows[index];
    if (!row || !this.IMPORT_ARTS.includes(art)) return;
    row.art = art;
    if (art !== 'Kaution' && !row.mietmonat) row.mietmonat = this.monthKey(row.datum);
    this.renderImportRows();
  },

  importMonthText(month) {
    const [year, number] = String(month || '').split('-').map(Number);
    const names = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    return year && number ? `${names[number - 1]} ${year}` : String(month || '');
  },

  importSummaryText(result, rows) {
    const parts = [`${rows.length} ${rows.length === 1 ? 'Eingang' : 'Eingänge'}`];
    const assigned = rows.filter(row => row.vertrag_id).length;
    if (rows.length) parts.push(`${assigned} davon mit Vorschlag`);
    if (result.outgoing) parts.push(`${result.outgoing} ${result.outgoing === 1 ? 'Abbuchung' : 'Abbuchungen'} ausgelassen`);
    if (result.transfers) parts.push(`${result.transfers} ${result.transfers === 1 ? 'Umbuchung' : 'Umbuchungen'} ausgelassen`);
    if (result.ignored) parts.push(`${result.ignored} als nicht relevant ausgeblendet`);
    if (result.invalid) parts.push(`${result.invalid} ${result.invalid === 1 ? 'Zeile' : 'Zeilen'} ohne Datum oder Betrag`);
    return `${result.bank ? `${result.bank}-Export erkannt: ` : ''}${parts.join(' · ')}`;
  },

  renderImportRows() {
    const output = document.getElementById('payment-import-output');
    if (!output) return;
    const contracts = this.getContracts();
    const undo = this.lastIgnoredKey ? ' <button class="payment-import-link" type="button" onclick="paymentUiService.restoreIgnoredImportRows(true)">Rückgängig</button>' : '';
    const notice = this.importNotice ? `<p class="payment-message payment-message-success" role="status">✓ ${this.escape(this.importNotice)}${undo}</p>` : '';
    const hidden = this.importHiddenRows.length
      ? `<p class="payment-import-hidden">${this.importHiddenRows.length} als nicht relevant ausgeblendet · <button class="payment-import-link" type="button" onclick="paymentUiService.restoreIgnoredImportRows()">wieder anzeigen</button></p>`
      : '';
    const summary = `${notice}${this.importSummary ? `<p class="payment-message payment-message-info">${this.escape(this.importSummary)}</p>` : ''}`;
    if (!this.importRows.length) { output.innerHTML = (summary || '<p class="payment-message payment-message-info">Keine verwertbaren CSV-Zeilen gefunden.</p>') + hidden; return; }
    const houses = new Set(contracts.map(contract => this.objectId(contract)));
    const contractLabel = contract => `${houses.size > 1 ? `${this.objectName(this.objectId(contract))} · ` : ''}${this.unitName(contract)} · ${this.tenantName(contract)}`;
    output.innerHTML = `${summary}<div class="payment-import-actions"><strong>${this.importRows.length} ${this.importRows.length === 1 ? 'Eingang' : 'Eingänge'} zum Prüfen</strong><span>Bitte Vertrag, Art und Monat prüfen, dann jede Buchung einzeln übernehmen. Was nicht zur Vermietung gehört, mit „Nicht relevant“ ausblenden.</span></div>${hidden}<div class="payment-import-list">${this.importRows.map((row, index) => {
      const art = row.art || 'Miete';
      const deposit = art === 'Kaution';
      const candidate = { vertrag_id: row.vertrag_id, datum: row.datum, mietmonat: deposit ? '' : row.mietmonat, betrag: row.betrag, art };
      const duplicates = row.vertrag_id && (deposit || row.mietmonat) ? this.findPossibleDuplicatePayments(candidate) : [];
      const duplicateHint = duplicates.length ? `<small class="payment-import-duplicate-warning">${this.escape(this.duplicateWarningText(candidate, duplicates))}</small>` : '';
      const pendingHint = row.vorgemerkt ? '<small class="payment-import-duplicate-warning">Bei der Bank erst vorgemerkt, noch nicht gebucht.</small>' : '';
      const purpose = row.verwendungszweck && row.verwendungszweck !== row.name ? `<span>${this.escape(row.verwendungszweck)}</span>` : '';
      const artSelect = `<label class="payment-import-month">Art<select aria-label="Zahlungsart für diese Buchung" onchange="paymentUiService.setImportArt(${index}, this.value)">${this.IMPORT_ARTS.map(option => `<option value="${option}" ${option === art ? 'selected' : ''}>${option}</option>`).join('')}</select></label>`;
      const monthField = deposit
        ? '<label class="payment-import-month">Monat<small>Kaution ohne Mietmonat</small></label>'
        : `<label class="payment-import-month">${art === 'Nachzahlung' ? 'Für Mietmonat' : art === 'Strom' ? 'Für Monat' : 'Mietmonat'}<input type="month" value="${this.escape(row.mietmonat || '')}" onchange="paymentUiService.importRows[${index}].mietmonat=this.value; paymentUiService.importRows[${index}].monthSource='von Hand geändert'; paymentUiService.renderImportRows()"><small>${this.escape(row.monthSource || '')}</small></label>`;
      const ready = row.vertrag_id && (deposit || row.mietmonat);
      return `<div class="payment-import-row"><div><strong>${this.escape(this.formatDate(row.datum))} · ${this.formatMoney(row.betrag)} EUR</strong><span>${this.escape(row.name || row.buchungstext || 'Ohne Absender')}</span>${purpose}<small>${this.escape(row.matchReason)}</small>${pendingHint}${duplicateHint}</div><div class="payment-import-fields"><select aria-label="Vertrag für diese Buchung" onchange="paymentUiService.importRows[${index}].vertrag_id=this.value; paymentUiService.importRows[${index}].matchReason=this.value ? 'Manuell zugeordnet' : 'Keine Zuordnung'; paymentUiService.renderImportRows()"><option value="">Nicht zugeordnet</option>${contracts.map(contract => `<option value="${this.escape(contract.vertrag_id)}" ${String(contract.vertrag_id) === String(row.vertrag_id) ? 'selected' : ''}>${this.escape(contractLabel(contract))}</option>`).join('')}</select><div class="payment-import-subfields">${artSelect}${monthField}</div></div><div class="payment-import-buttons"><button class="btn-primary" type="button" ${ready ? '' : 'disabled'} onclick="paymentUiService.importPayment(${index})">Übernehmen</button><button class="btn-secondary" type="button" onclick="paymentUiService.ignoreImportRow(${index})">Nicht relevant</button></div></div>`;
    }).join('')}</div>`;
  },

  async importPayment(index) {
    const row = this.importRows[index];
    if (!row || !row.vertrag_id) return;
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.showMessage(staleBlock, 'info'); return null; }
    const art = this.IMPORT_ARTS.includes(row.art) ? row.art : 'Miete';
    const month = art === 'Kaution' ? '' : row.mietmonat || this.monthKey(row.datum);
    const id = row.zahlung_id || (row.zahlung_id = this.makeActionId('Import'));
    const candidate = { zahlung_id: id, vertrag_id: row.vertrag_id, datum: row.datum, mietmonat: month, betrag: row.betrag, art };
    const duplicates = this.findPossibleDuplicatePayments(candidate);
    if (duplicates.length && !(await this.confirmPossibleDuplicate(candidate, duplicates))) return null;
    const result = await this.persistPayment(candidate);
    if (result && result.queued !== true) {
      this.importRows.splice(index, 1);
      const contract = this.getContracts('', true).find(item => String(item.vertrag_id) === String(row.vertrag_id));
      this.lastIgnoredKey = '';
      this.importNotice = `Gespeichert: ${this.formatDate(row.datum)} · ${this.formatMoney(row.betrag)} EUR${contract ? ` von ${this.tenantName(contract)}` : ''} ${art === 'Kaution' ? 'als Kaution' : `${art === 'Miete' ? '' : `als ${art} `}für ${this.importMonthText(month)}`}.`;
      this.renderImportRows();
      this.render();
    } else if (result && result.queued === true) {
      this.showMessage('Buchung vorgemerkt. Sie bleibt in der Importliste, bis die Übertragung bestätigt ist.', 'info');
    }
  },

  hash(value) {
    let hash = 2166136261;
    for (let index = 0; index < String(value).length; index++) {
      hash ^= String(value).charCodeAt(index);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(16);
  }
};
