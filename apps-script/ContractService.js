/** Shared contract rules for browser and Apps Script. No persistence or UI. */
const contractService = {
  fields: ['vertragsdokument_url', 'sondervereinbarungen_url', 'vertrag_hinweis',
    'nk_betriebskosten', 'nk_heizung_warmwasser', 'index_basis_monat', 'index_basis_wert', 'index_reihe',
    'zahlungsziel_typ', 'zahlungsziel_wert'],
  editable: ['mietmodell', 'erhoehungs_typ', 'soll_kaltmiete', 'soll_nebenkosten',
    'vertragsdokument_url', 'sondervereinbarungen_url', 'vertrag_hinweis',
    'nk_betriebskosten', 'nk_heizung_warmwasser', 'index_basis_monat', 'index_basis_wert', 'index_reihe',
    'zahlungsziel_typ', 'zahlungsziel_wert'],
  tenantChangeFields: ['vertrag_id', 'einheit_id', 'hauptperson_id', 'start_datum', 'end_datum', 'aktiv',
    'mietmodell', 'erhoehungs_typ', 'letzte_anpassung', 'soll_kaltmiete', 'soll_nebenkosten', 'soll_gesamt',
    'kaution_soll', 'kaution_ist', 'zahlungsziel_typ', 'zahlungsziel_wert',
    'vertragsdokument_url', 'sondervereinbarungen_url', 'vertrag_hinweis',
    'nk_betriebskosten', 'nk_heizung_warmwasser', 'index_basis_monat', 'index_basis_wert', 'index_reihe'],
  tenantChangeProtocolHeaders: ['mieterwechsel_id', 'vertrag_alt_id', 'vertrag_neu_id', 'request_fingerprint', 'erfasst_am'],
  rentIncreaseReviewHeaders: ['pruefung_id', 'vertrag_id', 'signatur', 'status', 'erledigt_am',
    'wiedervorlage_ab', 'erfasst_von', 'notiz', 'aktualisiert_am'],
  /** Spalten des Verlaufs bis Backend 4.8.23; reichen für „Vertragsdaten speichern“ und die Indexanpassung. */
  historyBaseHeaders: ['anpassung_id', 'vertrag_id', 'art', 'erfasst_am', 'wirksam_ab',
    'zugang_datum', 'erklaerung_url', 'index_neu_monat', 'index_neu_wert', 'index_reihe',
    'vorher_json', 'nachher_json'],
  /**
   * Alle Spalten des Verlaufs (ab 4.8.24, P6.8a): `status` (GEPLANT, WIRKSAM, STORNIERT; leer gilt als
   * WIRKSAM), `grund` (Korrektur), `korrigiert_id` (korrigierte Mietstufe) und `status_am` (Zeitpunkt
   * der Übernahme oder Stornierung).
   */
  historyHeaders: ['anpassung_id', 'vertrag_id', 'art', 'erfasst_am', 'wirksam_ab',
    'zugang_datum', 'erklaerung_url', 'index_neu_monat', 'index_neu_wert', 'index_reihe',
    'vorher_json', 'nachher_json', 'status', 'grund', 'korrigiert_id', 'status_am'],
  objectRuleFields: ['kappungsgrenze_prozent', 'kappungsgrenze_gueltig_ab',
    'kappungsgrenze_gueltig_bis', 'kappungsgrenze_quelle', 'kappungsgrenze_geprueft_am',
    'vergleichsmiete_monatlich', 'vergleichsmiete_pro_qm', 'gewerbe_pruefung_intervall_jahre'],

  /** Beschriftungen der Formularfelder; Fehler nennen das Feld so, wie es im Formular heißt. */
  fieldLabels: {
    mietmodell: 'Mietmodell', erhoehungs_typ: 'Erhöhungstyp', soll_kaltmiete: 'Nettokaltmiete',
    soll_nebenkosten: 'Nebenkosten gesamt', nk_betriebskosten: 'Betriebskosten',
    nk_heizung_warmwasser: 'Heizung / Warmwasser', kaution_soll: 'Kaution Soll',
    index_basis_monat: 'Bezugsmonat der bisherigen Miete', index_basis_wert: 'Verbraucherpreisindex im Bezugsmonat',
    index_reihe: 'Verbraucherpreisindex / Bezugsbasis', index_neu_monat: 'Neuer Indexmonat', index_neu_wert: 'Neuer Indexstand',
    zugang_datum: 'Zugang der Erklärung', wirksam_ab: 'Wirksam ab', erklaerung_url: 'Erklärung (HTTPS-Link)',
    vertragsdokument_url: 'Mietvertrag (HTTPS-Link)', sondervereinbarungen_url: 'Sondervereinbarungen (HTTPS-Link)',
    zahlungsziel_typ: 'Mieteingang spätestens am', zahlungsziel_wert: 'Werktag oder Kalendertag',
    start_datum: 'Mietbeginn', end_datum: 'Mietende', einheit_id: 'Einheit', hauptperson_id: 'Hauptmieter',
    vertrag_id: 'Vertrags-ID', grund: 'Grund'
  },

  /** Fehler mit Feldbezug: `field` ist der Feldname, damit die Oberfläche das Feld markieren kann. */
  fail(message, field) {
    const error = new Error(message);
    if (field) error.field = field;
    return error;
  },

  number(value, label, optional = false) {
    const field = Object.prototype.hasOwnProperty.call(this.fieldLabels, label) ? label : '';
    const name = field ? this.fieldLabels[field] : label;
    if (value === undefined || value === null || typeof value === 'string' && value.trim() === '') {
      if (optional) return '';
      throw this.fail(name + ' fehlt. Bitte einen Wert eingeben.', field);
    }
    if (typeof value !== 'number' && typeof value !== 'string') throw this.fail(name + ': Bitte eine Zahl eingeben.', field);
    const number = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
    if (!Number.isFinite(number) || number < 0) throw this.fail(name + ': Bitte eine Zahl ab 0 eingeben (Komma oder Punkt als Dezimaltrennzeichen).', field);
    return number;
  },

  money(value) {
    if (!Number.isFinite(value) || Math.abs(value * 100) > Number.MAX_SAFE_INTEGER) throw new Error('Der Betrag ist zu groß. Bitte die Eingabe prüfen.');
    return Math.round((value + Number.EPSILON) * 100) / 100;
  },

  date(value, field = '') {
    const text = value instanceof Date ? value.toISOString() : String(value || '').trim();
    if (/^\d{4}-\d{2}-\d{2}T/.test(text)) {
      const instant = new Date(text);
      if (!Number.isFinite(instant.getTime())) throw this.fail('Das Datum ist nicht lesbar. Bitte ein Datum im Format TT.MM.JJJJ eingeben.', field);
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
      const part = type => parts.find(item => item.type === type).value;
      return this.date(part('year') + '-' + part('month') + '-' + part('day'), field);
    }
    let match = text.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T)/);
    if (!match) {
      const german = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:$|\s)/);
      if (german) match = [text, german[3], german[2], german[1]];
    }
    if (!match) {
      const name = field && this.fieldLabels[field] ? this.fieldLabels[field] + ': ' : '';
      throw this.fail(name + (text ? 'Das Datum ist nicht lesbar. Bitte ein Datum im Format TT.MM.JJJJ eingeben.' : 'Bitte ein Datum eingeben.'), field);
    }
    const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    const result = new Date(Date.UTC(year, month - 1, day));
    if (result.getUTCFullYear() !== year || result.getUTCMonth() !== month - 1 || result.getUTCDate() !== day) {
      throw this.fail('Dieses Datum gibt es nicht (z. B. 31.04.). Bitte das Datum prüfen.', field);
    }
    return result;
  },

  iso(date) { return date.toISOString().slice(0, 10); },

  month(value, field = '') {
    const text = String(value || '').trim();
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(text)) {
      const name = field && this.fieldLabels[field] ? this.fieldLabels[field] : 'Monat';
      throw this.fail(name + ': Bitte einen Monat auswählen (JJJJ-MM).', field);
    }
    return text;
  },

  documentUrl(value, field = '') {
    const text = String(value || '').trim();
    if (text && !/^https:\/\/[^\s/]+(?:\/[^\s]*)?$/.test(text)) {
      const name = field && this.fieldLabels[field] ? this.fieldLabels[field] + ': ' : '';
      throw this.fail(name + 'Der Link muss mit https:// beginnen, z. B. ein Freigabelink aus Google Drive.', field);
    }
    return text;
  },

  blank(value) { return value === undefined || value === null || String(value).trim() === ''; },

  isActive(value) {
    return !([false, 0, '0', 'false', 'FALSE', 'nein', 'NEIN', 'falsch', 'FALSCH'].includes(value));
  },

  /**
   * Derives current activity from the contract period. Legacy rows without a
   * start date keep their explicit flag so they remain visible for repair.
   */
  isCurrentlyActive(contract, now = new Date()) {
    if (!contract) return false;
    if (this.blank(contract.start_datum)) return this.isActive(contract.aktiv);
    try {
      const today = this.iso(this.date(now));
      const start = this.iso(this.date(contract.start_datum));
      const end = this.blank(contract.end_datum) ? '' : this.iso(this.date(contract.end_datum));
      return start <= today && (!end || end >= today);
    } catch (error) {
      return false;
    }
  },

  isVacancyPlaceholder(contract) {
    if (!contract || !this.blank(contract.start_datum)) return false;
    const amountIsZero = value => {
      if (this.blank(value)) return true;
      const number = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
      return Number.isFinite(number) && Math.abs(number) < 0.005;
    };
    return this.blank(contract.hauptperson_id)
      && amountIsZero(contract.soll_gesamt)
      && amountIsZero(contract.kaution_soll)
      && amountIsZero(contract.kaution_ist);
  },

  paymentDeadlineType(value) {
    const type = this.blank(value) ? 'WERKTAG' : String(value).trim().toUpperCase();
    if (!['WERKTAG', 'KALENDERTAG'].includes(type)) throw this.fail('Bitte beim Zahlungsziel „Werktag“ oder „Kalendertag“ wählen.', 'zahlungsziel_typ');
    return type;
  },

  paymentDeadlineValue(value, type = 'WERKTAG') {
    if (this.blank(value)) return type === 'WERKTAG' ? 3 : 1;
    const number = Number(String(value).trim().replace(',', '.'));
    const maximum = type === 'WERKTAG' ? 23 : 31;
    if (!Number.isInteger(number) || number < 1 || number > maximum) {
      throw this.fail(type === 'WERKTAG' ? 'Bitte einen Werktag zwischen 1 und 23 eingeben.' : 'Bitte einen Kalendertag zwischen 1 und 31 eingeben.', 'zahlungsziel_wert');
    }
    return number;
  },

  /** Value equality for sheet values vs. form strings: '' == undefined, 600 == '600' == '600,00'. */
  same(a, b) {
    if (this.blank(a) || this.blank(b)) return this.blank(a) && this.blank(b);
    const numeric = value => typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'));
    const x = numeric(a), y = numeric(b);
    if (Number.isFinite(x) && Number.isFinite(y) && String(a).trim() !== '' && String(b).trim() !== '') return x === y;
    return String(a).trim() === String(b).trim();
  },

  /** Returns only the editable fields whose form value differs from the stored contract. */
  diff(current, values) {
    return this.editable.reduce((patch, key) => {
      if (Object.prototype.hasOwnProperty.call(values, key) && !this.same(current[key], values[key])) patch[key] = values[key];
      return patch;
    }, {});
  },

  /**
   * Builds and validates the new contract side of an atomic tenant change.
   * Identity and period fields are intentionally separate from preparePatch:
   * a tenant change creates a new historical record instead of mutating one.
   */
  prepareTenantChange(current, input) {
    if (!current || !input || typeof input !== 'object' || Array.isArray(input)) {
      throw new Error('Die Angaben zum neuen Mietvertrag fehlen. Bitte das Formular neu laden und erneut ausfüllen.');
    }
    Object.keys(input).forEach(key => {
      if (!this.tenantChangeFields.includes(key)) throw new Error('Interner Fehler: Das Feld „' + key + '“ kann beim Mieterwechsel nicht gesetzt werden. Bitte die App neu laden.');
    });
    if (this.blank(input.vertrag_id)) throw this.fail('Die neue Vertrags-ID fehlt. Bitte die App neu laden.', 'vertrag_id');
    if (this.blank(input.einheit_id) || String(input.einheit_id) !== String(current.einheit_id)) {
      throw this.fail('Beim Mieterwechsel muss der neue Vertrag dieselbe Einheit haben wie der bisherige. Bitte die Einheit prüfen.', 'einheit_id');
    }
    if (this.blank(input.hauptperson_id)) throw this.fail('Bitte einen Hauptmieter auswählen oder neu anlegen.', 'hauptperson_id');
    const start = this.iso(this.date(input.start_datum, 'start_datum'));
    const end = this.blank(input.end_datum) ? '' : this.iso(this.date(input.end_datum, 'end_datum'));
    if (end && end < start) throw this.fail('Das Mietende liegt vor dem Mietbeginn. Bitte die Daten prüfen.', 'end_datum');

    const source = Object.assign({}, current, input);
    if (!['Pauschal', 'Warmmiete', 'Kalt+NK'].includes(source.mietmodell)) throw this.fail('Bitte ein Mietmodell wählen (Pauschal, Warmmiete oder Kalt+NK).', 'mietmodell');
    if (!['Index', 'Staffel', 'Normal'].includes(source.erhoehungs_typ)) throw this.fail('Bitte einen Erhöhungstyp wählen (Normal, Staffel oder Index).', 'erhoehungs_typ');
    const cold = this.money(this.number(source.soll_kaltmiete, 'soll_kaltmiete'));
    const costs = this.money(this.number(source.soll_nebenkosten, 'soll_nebenkosten'));
    const depositSoll = Object.prototype.hasOwnProperty.call(input, 'kaution_soll') ? input.kaution_soll : source.kaution_soll;
    const result = Object.assign({}, source, {
      vertrag_id: String(input.vertrag_id).trim(),
      einheit_id: String(input.einheit_id).trim(),
      hauptperson_id: String(input.hauptperson_id).trim(),
      start_datum: start,
      end_datum: end,
      aktiv: this.isCurrentlyActive({ start_datum: start, end_datum: end, aktiv: true }),
      soll_kaltmiete: cold,
      soll_nebenkosten: costs,
      soll_gesamt: this.money(cold + costs),
      kaution_soll: this.number(this.blank(depositSoll) ? 0 : depositSoll, 'kaution_soll'),
      // The paid deposit is derived from payment rows, never trusted from the client.
      kaution_ist: 0
    });
    if (Object.prototype.hasOwnProperty.call(input, 'letzte_anpassung') && !this.blank(input.letzte_anpassung)) {
      result.letzte_anpassung = this.iso(this.date(input.letzte_anpassung, 'letzte_anpassung'));
    }
    if (Object.prototype.hasOwnProperty.call(input, 'zahlungsziel_typ') || Object.prototype.hasOwnProperty.call(input, 'zahlungsziel_wert')) {
      const type = this.paymentDeadlineType(source.zahlungsziel_typ);
      result.zahlungsziel_typ = type;
      result.zahlungsziel_wert = this.paymentDeadlineValue(source.zahlungsziel_wert, type);
    }
    ['vertragsdokument_url', 'sondervereinbarungen_url'].forEach(key => {
      if (Object.prototype.hasOwnProperty.call(input, key)) result[key] = this.documentUrl(input[key], key);
    });
    return result;
  },

  /**
   * Neuer Vertrag für eine leerstehende Einheit (P6.7c): gleiche Regeln wie der neue Vertrag
   * eines Mieterwechsels, aber ohne Vorgänger, von dem Werte übernommen würden. Ohne Angabe
   * gilt der 3. Werktag als Zahlungsziel.
   */
  prepareNewLease(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Die Angaben zum neuen Mietvertrag fehlen. Bitte das Formular neu laden und erneut ausfüllen.');
    if (this.blank(input.einheit_id)) throw this.fail('Bitte eine Einheit auswählen.', 'einheit_id');
    return this.prepareTenantChange({
      einheit_id: String(input.einheit_id).trim(), zahlungsziel_typ: 'WERKTAG', zahlungsziel_wert: 3
    }, input);
  },

  /** Echte Verträge einer Einheit, ohne Leerstands-Platzhalter. */
  unitContracts(contracts, unitId) {
    return (contracts || []).filter(contract => String(contract.einheit_id) === String(unitId) && !this.isVacancyPlaceholder(contract));
  },

  /**
   * Nächste ID im vorhandenen Schema: `37` → `38`, `P7` → `P8`. Maßgeblich ist das Präfix der
   * höchsten Nummer; ohne passende IDs `fallbackPrefix + 1`.
   */
  nextSequentialId(ids, fallbackPrefix = '') {
    let best = null;
    (ids || []).forEach(id => {
      const match = String(id === undefined || id === null ? '' : id).trim().match(/^([A-Za-z_]*)(\d+)$/);
      if (!match) return;
      const number = Number(match[2]);
      if (!best || number > best.number) best = { prefix: match[1], number };
    });
    return best ? best.prefix + (best.number + 1) : fallbackPrefix + '1';
  },

  /** Neue Person für einen Vertrag: nur ID, Vor- und Nachname. */
  prepareNewPerson(input) {
    const text = (value, label, field) => {
      const result = this.blank(value) ? '' : String(value).trim();
      if (!result) throw this.fail(label + ' fehlt. Bitte eingeben.', field);
      if (result.length > 100) throw this.fail(label + ' ist zu lang (höchstens 100 Zeichen).', field);
      if (/^[=+\-@]/.test(result)) throw this.fail(label + ' darf nicht mit =, +, - oder @ beginnen (wird sonst als Formel gelesen).', field);
      return result;
    };
    return {
      person_id: text(input && input.person_id, 'Personen-ID', 'person_id'),
      vorname: text(input && input.vorname, 'Vorname', 'vorname'),
      name: text(input && input.name, 'Nachname', 'name')
    };
  },

  /**
   * Validates historical contract periods per unit without changing data.
   * Overlaps are errors; gaps and mid-month changes are review warnings.
   */
  validateContractPeriods(contracts = []) {
    const errors = [];
    const warnings = [];
    const periods = [];
    const day = 24 * 60 * 60 * 1000;

    if (!Array.isArray(contracts)) {
      return { valid: false, errors: [{ code: 'PERIODS_NOT_ARRAY', message: 'Interner Fehler: Die Vertragszeiträume müssen als Liste übergeben werden.' }], warnings: [], periods: [] };
    }

    contracts.forEach((contract, index) => {
      if (!contract || this.blank(contract.vertrag_id) || this.blank(contract.einheit_id)) {
        errors.push({ code: 'PERIOD_IDENTITY_MISSING', index, message: 'Ein Vertrag ohne Vertrags-ID oder Einheit kann nicht geprüft werden. Bitte die Zeile im Blatt Vertraege ergänzen.' });
        return;
      }

      let start;
      let end = '';
      try {
        if (this.blank(contract.start_datum)) {
          // Empty rows represent vacancies, even if the sheet's activation
          // flag is blank or stale. A real active contract without a start
          // date remains a period data error.
          if (this.isVacancyPlaceholder(contract) || !this.isActive(contract.aktiv)) return;
          throw new Error('Startdatum fehlt.');
        }
        start = this.iso(this.date(contract.start_datum));
        if (!this.blank(contract.end_datum)) end = this.iso(this.date(contract.end_datum));
      } catch (error) {
        errors.push({
          code: 'PERIOD_DATE_INVALID', index, vertragId: String(contract.vertrag_id),
          unitId: String(contract.einheit_id), message: String(error.message || error)
        });
        return;
      }

      if (end && end < start) {
        errors.push({
          code: 'PERIOD_END_BEFORE_START', vertragId: String(contract.vertrag_id),
          unitId: String(contract.einheit_id), start, end,
          message: 'Das Vertragsende liegt vor dem Vertragsbeginn.'
        });
        return;
      }

      periods.push({
        vertragId: String(contract.vertrag_id),
        unitId: String(contract.einheit_id),
        start,
        end,
        startTime: this.date(start).getTime(),
        endTime: end ? this.date(end).getTime() : Infinity
      });
    });

    const grouped = periods.reduce((result, period) => {
      if (!result[period.unitId]) result[period.unitId] = [];
      result[period.unitId].push(period);
      return result;
    }, {});

    Object.keys(grouped).forEach(unitId => {
      const unitPeriods = grouped[unitId].sort((a, b) => a.startTime - b.startTime || a.vertragId.localeCompare(b.vertragId));
      let coverageEnd = -Infinity;
      let coveragePeriod = null;
      unitPeriods.forEach((period, index) => {
        if (coveragePeriod && period.startTime <= coverageEnd) {
          errors.push({
            code: 'PERIOD_OVERLAP', unitId, previousVertragId: coveragePeriod.vertragId, vertragId: period.vertragId,
            previousStart: coveragePeriod.start, previousEnd: coveragePeriod.end, start: period.start, end: period.end,
            message: 'Vertragszeiträume derselben Einheit überschneiden sich.'
          });
        } else if (coveragePeriod) {
          const previous = coveragePeriod;
          const gapStart = new Date(previous.endTime + day);
          const gapEnd = new Date(period.startTime - day);
          if (previous.end && gapStart.getTime() <= gapEnd.getTime()) {
            warnings.push({
              code: 'PERIOD_GAP', unitId, previousVertragId: previous.vertragId, vertragId: period.vertragId,
              from: this.iso(gapStart), to: this.iso(gapEnd),
              message: 'Zwischen den Vertragszeiträumen besteht eine Lücke.'
            });
          }

          const previousEnd = this.date(previous.end);
          const currentStart = this.date(period.start);
          if (previous.end && previous.end.slice(0, 7) === period.start.slice(0, 7) &&
              previousEnd.getUTCDate() !== new Date(Date.UTC(previousEnd.getUTCFullYear(), previousEnd.getUTCMonth() + 1, 0)).getUTCDate() &&
              currentStart.getUTCDate() !== 1) {
            warnings.push({
              code: 'MID_MONTH_CHANGE', unitId, previousVertragId: previous.vertragId, vertragId: period.vertragId,
              month: period.start.slice(0, 7), previousEnd: previous.end, start: period.start,
              message: 'Der Mieterwechsel erfolgt innerhalb eines Monats; eine anteilige Sollregel ist erforderlich.'
            });
          }
        }

        if (!coveragePeriod || period.endTime > coverageEnd) {
          coveragePeriod = period;
          coverageEnd = period.endTime;
        }
      });
    });

    return { valid: errors.length === 0, errors, warnings, periods };
  },

  rentIncreaseScope(contract, unit) {
    const raw = String(unit && unit.typ || contract && contract.mietrecht_bereich || '').trim().toLowerCase();
    if (!raw) return 'UNKNOWN';
    if (/wohnung|wohneinheit|wohnraum|apartment|^we(?:\s|[-_]|$)/.test(raw)) return 'WOHNRAUM';
    if (/gewerbe|büro|buero|laden|praxis|stellplatz|garage|keller/.test(raw)) return 'GEWERBE';
    return 'UNKNOWN';
  },

  rentIncreaseCap(object, asOf = new Date()) {
    const parseDate = value => {
      if (this.blank(value)) return null;
      try { return this.date(value); } catch (error) { return null; }
    };
    const today = this.date(asOf);
    const from = parseDate(object && object.kappungsgrenze_gueltig_ab);
    const until = parseDate(object && object.kappungsgrenze_gueltig_bis);
    const inPeriod = (!from || from.getTime() <= today.getTime()) && (!until || until.getTime() >= today.getTime());
    const raw = object && object.kappungsgrenze_prozent;
    const number = raw === undefined || raw === null || String(raw).trim() === '' ? NaN : Number(String(raw).replace(',', '.'));
    const configured = Number.isFinite(number) && number > 0 && number <= 100 && inPeriod;
    const percent = configured ? (number <= 1 ? number * 100 : number) : 20;
    return {
      percent,
      rate: percent / 100,
      configured,
      source: configured
        ? String(object && object.kappungsgrenze_quelle || 'Objektkonfiguration')
        : 'Standardwert 20 %; örtliche Prüfung ausstehend',
      gueltigAb: from ? this.iso(from) : '',
      gueltigBis: until ? this.iso(until) : '',
      geprueftAm: String(object && object.kappungsgrenze_geprueft_am || '')
    };
  },

  /**
   * Calculates a review reminder and its rule basis. It is an internal
   * reminder, not a legal entitlement or an automatic rent change.
   */
  rentIncreaseReminder(contract, adjustments = [], now = new Date(), context = {}) {
    const scope = context.scope || 'WOHNRAUM';
    const object = context.object || {};
    const typeRaw = String(contract && contract.erhoehungs_typ || '').trim();
    const type = typeRaw || 'Normal';
    const typeMissing = !typeRaw;
    const todayDate = this.date(now);
    const today = this.iso(todayDate);
    const parseDate = value => {
      if (this.blank(value)) return null;
      try { return this.date(value); } catch (error) { return null; }
    };
    const adjustmentArt = row => String(row && row.art || '').trim().toLowerCase();
    const relevantAdjustment = row => {
      const art = adjustmentArt(row);
      // Nur wirksame Mietstufen zählen; Korrekturen ändern das Datum der Stufe nicht (P6.8a).
      if (this.historyStatus(row) !== 'WIRKSAM' || art === 'korrektur') return false;
      if (art === 'mietaenderung' && !this.rentRowChangesCold(row)) return false;
      if (!art) return true;
      if (/betrieb|nebenkosten|heiz|modern/.test(art)) return false;
      if (scope === 'GEWERBE') return true;
      if (type === 'Index') return /index/.test(art);
      if (type === 'Staffel') return /staffel/.test(art);
      return !/index|staffel/.test(art);
    };
    const entries = (Array.isArray(adjustments) ? adjustments : [])
      .filter(row => String(row && row.vertrag_id || '') === String(contract && contract.vertrag_id || ''))
      .filter(relevantAdjustment)
      .map(row => {
        let after = {};
        try { after = row && row.nachher_json ? JSON.parse(row.nachher_json) : {}; } catch (error) { after = {}; }
        const effective = parseDate(row && row.wirksam_ab)
          || parseDate(after.letzte_anpassung)
          || parseDate(row && row.erfasst_am);
        return effective ? { date: effective, estimated: !row.wirksam_ab, source: row } : null;
      })
      .filter(Boolean)
      .sort((left, right) => left.date.getTime() - right.date.getTime());
    const contractDate = parseDate(contract && contract.letzte_anpassung);
    const historyDate = entries.length ? entries[entries.length - 1] : null;
    const last = contractDate && (!historyDate || contractDate.getTime() >= historyDate.date.getTime())
      ? { date: contractDate, estimated: !historyDate, source: 'Vertrag' }
      : historyDate;
    const start = parseDate(contract && contract.start_datum);
    const base = last ? last.date : start;
    const historyIncomplete = scope !== 'GEWERBE' && Boolean(contractDate && (!historyDate
      || contractDate.getTime() !== historyDate.date.getTime()));
    const dateLabel = date => date ? this.iso(date) : '';
    const addMonths = (date, months) => {
      if (!date) return null;
      const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
      const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
      return new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(date.getUTCDate(), lastDay)));
    };
    const firstOfMonth = date => date ? new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)) : null;
    const cap = scope === 'WOHNRAUM' ? this.rentIncreaseCap(object, todayDate) : null;
    const comparisonRent = object && object.vergleichsmiete_monatlich !== undefined
      ? object.vergleichsmiete_monatlich : contract && contract.vergleichsmiete_monatlich;
    const comparisonRentPerSqm = object && object.vergleichsmiete_pro_qm !== undefined
      ? object.vergleichsmiete_pro_qm : contract && contract.vergleichsmiete_pro_qm;
    const intervalYears = Math.max(1, Number(String(
      contract && contract.gewerbe_pruefung_intervall_jahre || object && object.gewerbe_pruefung_intervall_jahre || 5
    ).replace(',', '.')) || 5);
    const result = {
      vertragId: String(contract && contract.vertrag_id || ''),
      scope,
      type,
      typeMissing,
      typeLabel: scope === 'GEWERBE' ? 'Gewerbemietvertrag' : typeMissing ? 'Erhöhungstyp fehlt'
        : type === 'Index' ? 'Indexmiete' : type === 'Staffel' ? 'Staffelmiete' : 'Normale Mieterhöhung',
      lastAdjustment: last ? dateLabel(last.date) : '',
      lastAdjustmentEstimated: Boolean(last && last.estimated),
      historyIncomplete,
      reviewDueDate: '',
      earliestDemandDate: '',
      earliestEffectiveDate: '',
      earliestReview: '',
      reviewIntervalYears: scope === 'GEWERBE' ? intervalYears : '',
      kappungsgrenze: cap,
      vergleichsmieteMonatlich: comparisonRent === undefined ? '' : comparisonRent,
      vergleichsmieteProQm: comparisonRentPerSqm === undefined ? '' : comparisonRentPerSqm,
      status: 'NO_ADJUSTMENT',
      statusLabel: 'Keine Anpassung dokumentiert',
      reason: '',
      today,
      reviewBasis: {
        version: 'P6.6d-1', scope, type: typeRaw, legalRule: scope === 'GEWERBE' ? 'GEWERBE_5_JAHRE' : type,
        reviewIntervalYears: scope === 'GEWERBE' ? intervalYears : '',
        reviewDueDate: '', earliestDemandDate: '', earliestEffectiveDate: '',
        capPercent: cap ? cap.percent : '', capSource: cap ? cap.source : '',
        capGueltigAb: cap ? cap.gueltigAb : '', capGueltigBis: cap ? cap.gueltigBis : '',
        vergleichsmieteMonatlich: comparisonRent === undefined ? '' : comparisonRent,
        vergleichsmieteProQm: comparisonRentPerSqm === undefined ? '' : comparisonRentPerSqm,
        sollKaltmiete: contract && contract.soll_kaltmiete === undefined ? '' : contract && contract.soll_kaltmiete
      }
    };
    const required = (reason) => {
      result.status = 'REQUIRED'; result.statusLabel = 'Prüfung erforderlich'; result.reason = reason; return result;
    };
    if (!start) return required('Startdatum fehlt oder ist ungültig.');
    if (scope === 'UNKNOWN') return required('Wohn- oder Gewerbeart der Einheit ist nicht eindeutig hinterlegt.');
    if (typeMissing && scope !== 'GEWERBE') return required('Erhöhungstyp fehlt; bitte Normal, Index oder Staffel hinterlegen.');
    if (scope === 'WOHNRAUM' && type === 'Staffel') return required('Staffeltermine sind im Vertragsmodell noch nicht hinterlegt.');
    if (scope === 'WOHNRAUM' && type === 'Index' && (this.blank(contract.index_basis_monat)
      || this.blank(contract.index_basis_wert) || this.blank(contract.index_reihe))) {
      return required('Indexbasis ist unvollständig hinterlegt.');
    }
    if (!base) return required('Startdatum oder Anpassungsdatum fehlt.');
    const reviewDue = scope === 'GEWERBE'
      ? addMonths(base, Math.round(intervalYears * 12))
      : type === 'Index' ? firstOfMonth(addMonths(base, 11)) : addMonths(base, 11);
    const demand = scope === 'GEWERBE' ? null : type === 'Index' ? firstOfMonth(addMonths(base, 12)) : addMonths(base, 12);
    // Normal rent increases become effective at the start of the third
    // calendar month after the demand; index rent uses the second month.
    const effective = scope === 'GEWERBE' ? null
      : firstOfMonth(addMonths(demand, type === 'Index' ? 2 : 3));
    result.reviewDueDate = dateLabel(reviewDue);
    result.earliestDemandDate = dateLabel(demand);
    result.earliestEffectiveDate = dateLabel(effective);
    result.earliestReview = result.reviewDueDate;
    result.reviewBasis.reviewDueDate = result.reviewDueDate;
    result.reviewBasis.earliestDemandDate = result.earliestDemandDate;
    result.reviewBasis.earliestEffectiveDate = result.earliestEffectiveDate;
    const due = reviewDue && reviewDue.getTime() <= todayDate.getTime();
    if (!last) {
      result.status = due ? 'DUE' : 'NO_ADJUSTMENT';
      result.statusLabel = due ? (scope === 'GEWERBE' ? 'Gewerbeprüfung fällig' : 'Prüfung fällig') : 'Keine Anpassung dokumentiert';
    } else if (historyIncomplete) {
      return required(historyDate
        ? 'Anpassungsdatum am Vertrag stimmt nicht mit der letzten Historienzeile überein.'
        : 'Anpassungsdatum am Vertrag vorhanden, aber kein vollständiger Historieneintrag.');
    } else {
      result.status = due ? 'DUE' : 'PENDING';
      result.statusLabel = due ? (scope === 'GEWERBE' ? 'Gewerbeprüfung fällig' : 'Prüfung fällig') : 'Noch nicht möglich';
    }
    result.reason = scope === 'GEWERBE'
      ? `Gewerbeverträge werden spätestens alle ${intervalYears} Jahre intern geprüft.`
      : type === 'Index'
        ? 'Interne Prüfung elf Monate nach der letzten Indexanpassung; frühestes Verlangen und Wirksamkeit separat ausgewiesen.'
        : 'Interne Prüfung elf Monate nach Mietbeginn oder der letzten relevanten Mieterhöhung.';
    if (!last) result.reason = scope === 'GEWERBE'
      ? `Seit Vertragsbeginn ist keine Anpassung dokumentiert; interne Prüfung alle ${intervalYears} Jahre.`
      : 'Seit Vertragsbeginn ist keine Mieterhöhung dokumentiert.';
    if (result.lastAdjustmentEstimated) result.reason += ' Das letzte Anpassungsdatum ist geschätzt.';
    return result;
  },

  snapshot(contract) {
    return JSON.stringify(Object.keys(contract).sort().reduce((result, key) => {
      const value = contract[key];
      result[key] = value instanceof Date ? value.toISOString() : (value === undefined ? '' : value);
      return result;
    }, {}));
  },

  preparePatch(current, patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Keine Vertragsdaten zum Speichern übergeben. Bitte die App neu laden.');
    Object.keys(patch).forEach(key => {
      if (!this.editable.includes(key)) throw new Error('Interner Fehler: Das Feld „' + key + '“ kann hier nicht geändert werden. Bitte die App neu laden.');
    });
    const next = Object.assign({}, current, patch);
    if (!['Pauschal', 'Warmmiete', 'Kalt+NK'].includes(next.mietmodell)) throw this.fail('Bitte ein Mietmodell wählen (Pauschal, Warmmiete oder Kalt+NK).', 'mietmodell');
    if (!['Index', 'Staffel', 'Normal'].includes(next.erhoehungs_typ)) {
      throw this.fail('Bitte einen Erhöhungstyp wählen (Normal, Staffel oder Index). Ohne ihn kann der Vertrag nicht gespeichert werden.', 'erhoehungs_typ');
    }
    const result = Object.assign({}, patch);
    // Ab 4.8.24 (P6.8a) ändert sich die Miete nur über „Miete ändern“ mit „gilt ab“ oder als Korrektur.
    ['soll_kaltmiete', 'soll_nebenkosten'].forEach(key => {
      if (Object.prototype.hasOwnProperty.call(patch, key) && !this.same(patch[key], current[key])) {
        throw this.fail(this.fieldLabels[key] + ' lässt sich hier nicht ändern. Bitte den Bereich „Miete ändern“ verwenden: '
          + '„Neue Miete ab“ für eine Erhöhung oder Senkung, „Korrektur (Tippfehler)“ für einen falsch erfassten Betrag.', key);
      }
      if (this.blank(current[key])) {
        throw this.fail('Für diesen Vertrag ist noch keine vollständige Miete hinterlegt. Bitte sie zuerst unter „Miete ändern“ '
          + 'mit „Korrektur (Tippfehler)“ eintragen.', key);
      }
      result[key] = this.money(this.number(current[key], key));
    });
    ['nk_betriebskosten', 'nk_heizung_warmwasser', 'index_basis_wert'].forEach(key => {
      if (Object.prototype.hasOwnProperty.call(patch, key)) result[key] = this.number(patch[key], key, true);
    });
    ['vertragsdokument_url', 'sondervereinbarungen_url'].forEach(key => {
      if (Object.prototype.hasOwnProperty.call(patch, key)) result[key] = this.documentUrl(patch[key], key);
    });
    if (Object.prototype.hasOwnProperty.call(patch, 'zahlungsziel_typ') || Object.prototype.hasOwnProperty.call(patch, 'zahlungsziel_wert')) {
      const type = this.paymentDeadlineType(next.zahlungsziel_typ);
      result.zahlungsziel_typ = type;
      result.zahlungsziel_wert = this.paymentDeadlineValue(next.zahlungsziel_wert, type);
    }
    if (patch.index_basis_monat) result.index_basis_monat = this.month(patch.index_basis_monat, 'index_basis_monat');
    result.soll_gesamt = this.money(result.soll_kaltmiete + result.soll_nebenkosten);
    if (!this.blank(current.index_basis_wert)) {
      // Stored values are protected; empty companion fields (e.g. a missing series) may be completed.
      ['index_basis_wert', 'index_basis_monat', 'index_reihe'].forEach(key => {
        if (key in patch && !this.blank(current[key]) && !this.same(patch[key], current[key])) {
          throw this.fail('Die gespeicherte Indexbasis bleibt erhalten. Eine neue Basis entsteht nur über eine dokumentierte Indexanpassung.', key);
        }
      });
    }
    return result;
  },

  // ------------------------------------------------------------ Miete ändern (P6.8a, ab 4.8.24)

  /** Status einer Verlaufszeile; Bestandszeilen ohne Status gelten als wirksam. */
  historyStatus(row) {
    const status = String(row && row.status || '').trim().toUpperCase();
    return status || 'WIRKSAM';
  },

  parseSnapshot(value) {
    if (value && typeof value === 'object') return value;
    try {
      const parsed = JSON.parse(String(value || ''));
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch (error) { return null; }
  },

  /** Datum als `YYYY-MM-DD` oder '' (nicht lesbare Werte zählen nicht). */
  dayKey(value) {
    if (this.blank(value)) return '';
    try { return this.iso(this.date(value)); } catch (error) { return ''; }
  },

  german(iso) { return String(iso || '').split('-').reverse().join('.'); },

  /** Ab diesem Monat gilt eine Änderung in der Soll-Historie: Monatserster → derselbe Monat, sonst der Folgemonat. */
  rentEffectiveMonth(value) {
    const day = this.date(value);
    if (day.getUTCDate() === 1) return this.iso(day).slice(0, 7);
    return this.iso(new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth() + 1, 1))).slice(0, 7);
  },

  /** Vorschlag für „gilt ab“: der nächste Monatserste. */
  nextMonthStart(now = new Date()) {
    const today = this.date(now);
    return this.iso(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 1)));
  },

  rentRowChangesCold(row) {
    const before = this.parseSnapshot(row && row.vorher_json) || {};
    const after = this.parseSnapshot(row && row.nachher_json) || {};
    return !this.same(before.soll_kaltmiete, after.soll_kaltmiete);
  },

  rentRowChangesAmount(row) {
    const before = this.parseSnapshot(row && row.vorher_json);
    const after = this.parseSnapshot(row && row.nachher_json);
    if (!after) return false;
    if (!before) return true;
    return ['soll_kaltmiete', 'soll_nebenkosten', 'soll_gesamt'].some(key => !this.same(before[key], after[key]));
  },

  /**
   * Mietstufen eines Vertrags aus dem Verlauf, nach Datum sortiert: Einträge mit geändertem
   * Betrag, ohne Korrekturen und Stornierungen. `date` ist „gilt ab“ (bei alten Einträgen ohne
   * Datum der Erfassungstag).
   */
  rentStages(contract, history = []) {
    const id = String(contract && contract.vertrag_id || '');
    return (Array.isArray(history) ? history : [])
      .filter(row => row && String(row.vertrag_id) === id)
      .filter(row => String(row.art || '').trim().toUpperCase() !== 'KORREKTUR' && this.historyStatus(row) !== 'STORNIERT')
      .filter(row => this.rentRowChangesAmount(row))
      .map(row => ({
        row, id: String(row.anpassung_id || ''), status: this.historyStatus(row),
        date: this.dayKey(row.wirksam_ab) || this.dayKey(row.erfasst_am),
        recorded: row.erfasst_am instanceof Date ? row.erfasst_am.toISOString() : String(row.erfasst_am || ''),
        after: this.parseSnapshot(row.nachher_json) || {}
      }))
      .filter(stage => stage.date)
      .sort((a, b) => a.date.localeCompare(b.date) || a.recorded.localeCompare(b.recorded));
  },

  /** Die heute geltende, bereits wirksame Mietstufe oder null (dann gilt die Miete seit Mietbeginn). */
  currentRentStage(contract, history = [], now = new Date()) {
    const today = this.iso(this.date(now));
    const applied = this.rentStages(contract, history).filter(stage => stage.status === 'WIRKSAM' && stage.date <= today);
    return applied.length ? applied[applied.length - 1] : null;
  },

  rentAmounts(cold, costs) {
    return {
      soll_kaltmiete: this.money(this.number(cold, 'soll_kaltmiete')),
      soll_nebenkosten: this.money(this.number(costs, 'soll_nebenkosten'))
    };
  },

  /**
   * Monate, deren Soll sich durch eine Änderung ab `effective` bis heute rückwirkend ändert, und
   * die Differenz je Monat. Ohne vergangene Monate ist `months` leer.
   */
  rentChangeImpact(contract, amounts, effective, now = new Date()) {
    const currentMonth = this.iso(this.date(now)).slice(0, 7);
    const endMonth = this.dayKey(contract && contract.end_datum).slice(0, 7);
    const lastMonth = endMonth && endMonth < currentMonth ? endMonth : currentMonth;
    const months = [];
    let month = this.rentEffectiveMonth(effective);
    while (month <= lastMonth && months.length < 600) {
      months.push(month);
      const [year, number] = month.split('-').map(Number);
      month = this.iso(new Date(Date.UTC(year, number, 1))).slice(0, 7);
    }
    const oldTotal = this.money((Number(contract && contract.soll_kaltmiete) || 0) + (Number(contract && contract.soll_nebenkosten) || 0));
    const newTotal = this.money(amounts.soll_kaltmiete + amounts.soll_nebenkosten);
    const difference = this.money(newTotal - oldTotal);
    return { months, monthlyDifference: difference, totalDifference: this.money(difference * months.length), oldTotal, newTotal };
  },

  /** Optionaler oder Pflicht-Grund: höchstens 500 Zeichen, kein Formelanfang. */
  rentReason(value) {
    const reason = this.blank(value) ? '' : String(value).trim();
    if (reason.length > 500) throw this.fail('Der Grund ist zu lang (höchstens 500 Zeichen).', 'grund');
    if (/^[=+\-@]/.test(reason)) throw this.fail('Der Grund darf nicht mit =, +, - oder @ beginnen (wird sonst als Formel gelesen).', 'grund');
    return reason;
  },

  /** Anzeigename einer Verlaufsart. */
  rentArtLabel(art) {
    return ({ MIETAENDERUNG: 'Mietänderung', NEBENKOSTEN: 'Nebenkostenanpassung', KORREKTUR: 'Korrektur',
      INDEX: 'Indexanpassung', STAMMDATEN: 'Vertragsdaten' })[String(art || '').trim().toUpperCase()] || String(art || '');
  },

  /**
   * „Neue Miete ab“: prüft die Eingabe und liefert Status und neue Werte. Zukunft → GEPLANT
   * (Vertraege bleibt), heute oder früher → WIRKSAM. Rückwirkend nur mit Bestätigung.
   */
  prepareRentChange(contract, input, history = [], now = new Date()) {
    if (!contract || !input || typeof input !== 'object') throw new Error('Die Angaben zur Mietänderung fehlen. Bitte die App neu laden.');
    const today = this.iso(this.date(now));
    const amounts = this.rentAmounts(input.soll_kaltmiete, input.soll_nebenkosten);
    if (this.blank(input.wirksam_ab)) throw this.fail('Bitte eintragen, ab wann die neue Miete gilt (Vorschlag: der nächste Monatserste).', 'wirksam_ab');
    const effective = this.iso(this.date(input.wirksam_ab, 'wirksam_ab'));
    const start = this.dayKey(contract.start_datum);
    if (!start) throw this.fail('Beim Vertrag fehlt ein gültiger Mietbeginn. Bitte zuerst die Vertragsdaten im Blatt Vertraege prüfen.', 'wirksam_ab');
    if (effective <= start) {
      throw this.fail('Die neue Miete muss nach dem Mietbeginn (' + this.german(start) + ') gelten. Einen falsch erfassten Betrag ab Mietbeginn bitte mit „Korrektur (Tippfehler)“ berichtigen.', 'wirksam_ab');
    }
    const end = this.dayKey(contract.end_datum);
    if (end && effective > end) throw this.fail('Das Datum liegt nach dem Mietende (' + this.german(end) + '). Bitte ein Datum innerhalb der Vertragslaufzeit wählen.', 'wirksam_ab');
    const stages = this.rentStages(contract, history);
    const applied = stages.filter(stage => stage.status === 'WIRKSAM').map(stage => stage.date)
      .concat(this.dayKey(contract.letzte_anpassung)).filter(Boolean).sort();
    const latestApplied = applied.length ? applied[applied.length - 1] : '';
    if (latestApplied && effective <= latestApplied) {
      throw this.fail('Die neue Miete muss nach der zuletzt wirksamen Stufe (ab ' + this.german(latestApplied) + ') gelten. '
        + 'Um einen falschen Betrag dieser Stufe zu berichtigen, „Korrektur (Tippfehler)“ wählen.', 'wirksam_ab');
    }
    if (stages.some(stage => stage.status === 'GEPLANT' && stage.date === effective)) {
      throw this.fail('Für den ' + this.german(effective) + ' ist bereits eine Mietänderung geplant. Bitte diese zuerst im Änderungsverlauf stornieren oder ein anderes Datum wählen.', 'wirksam_ab');
    }
    // Vergleich mit der Miete, die unmittelbar vor dem Stichtag gilt (eine frühere geplante Stufe zählt mit).
    const plannedBefore = stages.filter(stage => stage.status === 'GEPLANT' && stage.date < effective);
    const base = plannedBefore.length ? plannedBefore[plannedBefore.length - 1].after : contract;
    if (this.same(amounts.soll_kaltmiete, base.soll_kaltmiete) && this.same(amounts.soll_nebenkosten, base.soll_nebenkosten)) {
      throw this.fail('Die Beträge entsprechen der bisherigen Miete. Bitte die neue Nettokaltmiete oder die neuen Nebenkosten eintragen.', 'soll_kaltmiete');
    }
    const coldChanged = !this.same(amounts.soll_kaltmiete, base.soll_kaltmiete);
    if (contract.erhoehungs_typ === 'Index' && coldChanged) {
      throw this.fail('Bei einer Indexmiete ändert sich die Nettokaltmiete nur über die Indexanpassung. Hier lassen sich nur die Nebenkosten ändern.', 'soll_kaltmiete');
    }
    const url = this.documentUrl(input.erklaerung_url, 'erklaerung_url');
    const reason = this.rentReason(input.grund);
    const access = this.blank(input.zugang_datum) ? '' : this.iso(this.date(input.zugang_datum, 'zugang_datum'));
    if (access && access > today) throw this.fail('Der Zugang beim Mieter liegt in der Zukunft. Bitte das Datum prüfen oder das Feld leer lassen.', 'zugang_datum');
    const retroactive = effective < today;
    if (retroactive && input.rueckwirkend_bestaetigt !== true) {
      throw this.fail('Die neue Miete gilt rückwirkend ab ' + this.german(effective) + '. Bitte die Auswirkung auf die vergangenen Monate prüfen und bestätigen.', 'rueckwirkend_bestaetigt');
    }
    const patch = Object.assign({}, amounts, { soll_gesamt: this.money(amounts.soll_kaltmiete + amounts.soll_nebenkosten) });
    if (coldChanged) patch.letzte_anpassung = effective;
    return {
      // Nur Nebenkosten geändert (z. B. Grundsteuer): eigene Art, letzte_anpassung bleibt (PO 2026-12-02).
      art: coldChanged ? 'MIETAENDERUNG' : 'NEBENKOSTEN', grund: reason,
      status: effective > today ? 'GEPLANT' : 'WIRKSAM', wirksam_ab: effective, zugang_datum: access,
      erklaerung_url: url, nachweis_offen: !url, rueckwirkend: retroactive,
      soll_monat: this.rentEffectiveMonth(effective), patch
    };
  },

  /**
   * „Korrektur (Tippfehler)“: berichtigt die geltende Mietstufe für denselben Zeitraum, ohne neues
   * Datum. Liefert die korrigierte Stufe (`korrigiert_id`, leer = seit Mietbeginn) und ihr „gilt ab“.
   */
  prepareRentCorrection(contract, input, history = [], now = new Date()) {
    if (!contract || !input || typeof input !== 'object') throw new Error('Die Angaben zur Korrektur fehlen. Bitte die App neu laden.');
    const reason = this.blank(input.grund) ? '' : String(input.grund).trim();
    if (!reason) throw this.fail('Bitte kurz angeben, was korrigiert wird (z. B. „Tippfehler bei der Erfassung“).', 'grund');
    this.rentReason(reason);
    const amounts = this.rentAmounts(input.soll_kaltmiete, input.soll_nebenkosten);
    if (this.same(amounts.soll_kaltmiete, contract.soll_kaltmiete) && this.same(amounts.soll_nebenkosten, contract.soll_nebenkosten)) {
      throw this.fail('Die Beträge entsprechen den gespeicherten. Bitte die richtigen Beträge eintragen.', 'soll_kaltmiete');
    }
    const stage = this.currentRentStage(contract, history, now);
    return {
      korrigiert_id: stage ? stage.id : '',
      gilt_ab: stage ? stage.date : this.dayKey(contract.start_datum),
      grund: reason,
      patch: Object.assign({}, amounts, { soll_gesamt: this.money(amounts.soll_kaltmiete + amounts.soll_nebenkosten) })
    };
  },

  /** Stornieren: nur eine geplante, noch nicht wirksame Änderung dieses Vertrags. */
  prepareRentCancel(contract, input, history = []) {
    const id = String(input && input.anpassung_id || '').trim();
    const row = (Array.isArray(history) ? history : []).find(item => item && String(item.anpassung_id) === id && id);
    if (!row || String(row.vertrag_id) !== String(contract && contract.vertrag_id)) {
      throw new Error('Die geplante Mietänderung ist nicht mehr vorhanden. Bitte die App neu laden.');
    }
    if (this.historyStatus(row) !== 'GEPLANT') {
      throw new Error('Nur geplante Mietänderungen lassen sich stornieren. Eine bereits wirksame Miete bitte mit „Neue Miete ab“ oder „Korrektur (Tippfehler)“ ändern.');
    }
    return row;
  },

  previewIndex(contract, input, unit, now = new Date()) {
    if (contract.erhoehungs_typ !== 'Index') throw this.fail('Die Indexanpassung gilt nur für Indexmietverträge. Bitte zuerst den Erhöhungstyp „Index“ speichern.', 'erhoehungs_typ');
    if (!unit || unit.typ !== 'Wohnung') throw new Error('Die Indexprüfung ist bisher nur für Wohnungen vorbereitet.');
    const base = this.number(contract.index_basis_wert, 'index_basis_wert');
    const target = this.number(input.index_neu_wert, 'index_neu_wert');
    if (base <= 0) throw this.fail('Der Verbraucherpreisindex im Bezugsmonat muss größer als 0 sein.', 'index_basis_wert');
    if (target <= 0) throw this.fail('Der neue Indexstand muss größer als 0 sein.', 'index_neu_wert');
    const baseMonth = this.month(contract.index_basis_monat, 'index_basis_monat');
    const targetMonth = this.month(input.index_neu_monat, 'index_neu_monat');
    if (targetMonth <= baseMonth) throw this.fail('Der neue Indexmonat muss nach dem Bezugsmonat der bisherigen Miete liegen.', 'index_neu_monat');
    if (!contract.index_reihe || input.index_reihe !== contract.index_reihe) {
      throw this.fail('Bisheriger und neuer Indexstand müssen aus derselben Indexreihe mit demselben Basisjahr stammen. Bitte die Indexreihe prüfen.', 'index_reihe');
    }
    const today = this.date(now);
    if (targetMonth > this.iso(today).slice(0, 7)) throw this.fail('Der neue Indexmonat liegt in der Zukunft. Bitte einen bereits veröffentlichten Monat wählen.', 'index_neu_monat');
    const cold = this.number(contract.soll_kaltmiete, 'soll_kaltmiete');
    const costs = this.number(contract.soll_nebenkosten, 'soll_nebenkosten');
    const previous = this.date(contract.letzte_anpassung || contract.start_datum);
    const anniversary = new Date(previous.getTime());
    anniversary.setUTCFullYear(anniversary.getUTCFullYear() + 1);
    const firstAnnualMonth = new Date(Date.UTC(anniversary.getUTCFullYear(), anniversary.getUTCMonth() + (anniversary.getUTCDate() === 1 ? 0 : 1), 1));
    const access = input.zugang_datum ? this.date(input.zugang_datum, 'zugang_datum') : null;
    if (access && targetMonth > this.iso(access).slice(0, 7)) {
      throw this.fail('Der neue Indexmonat liegt nach dem Zugang der Erklärung. Die Erklärung kann sich nur auf einen bereits veröffentlichten Index beziehen.', 'index_neu_monat');
    }
    const accessBasis = access || today;
    const afterAccess = new Date(Date.UTC(accessBasis.getUTCFullYear(), accessBasis.getUTCMonth() + 2, 1));
    const earliest = new Date(Math.max(firstAnnualMonth.getTime(), afterAccess.getTime()));
    const newCold = this.money(cold * target / base);
    return {
      prozent: (target / base - 1) * 100, kalt_alt: cold, kalt_neu: newCold,
      differenz: this.money(newCold - cold), nebenkosten: costs,
      gesamt_neu: this.money(newCold + costs), fruehestens_ab: this.iso(earliest),
      zugang_angenommen: !access,
      sperrfrist_bis: this.iso(anniversary), zugang_datum: access ? this.iso(access) : '',
      heute: this.iso(today)
    };
  },

  prepareIndex(contract, input, unit, now = new Date()) {
    const preview = this.previewIndex(contract, input, unit, now);
    if (!input.zugang_datum) throw this.fail('Bitte das Datum eintragen, an dem die Erklärung dem Mieter zugegangen ist.', 'zugang_datum');
    if (input.textform_bestaetigt !== true) throw this.fail('Bitte bestätigen, dass die Erklärung dem Mieter in Textform zugestellt wurde.', 'textform_bestaetigt');
    const url = this.documentUrl(input.erklaerung_url, 'erklaerung_url');
    if (!url) throw this.fail('Bitte den Link zur Erklärung eintragen (HTTPS-Link, z. B. aus Google Drive).', 'erklaerung_url');
    if (this.blank(input.wirksam_ab)) throw this.fail('Bitte eintragen, ab wann die neue Miete gilt.', 'wirksam_ab');
    const effective = this.iso(this.date(input.wirksam_ab, 'wirksam_ab'));
    const german = iso => iso.split('-').reverse().join('.');
    if (!effective.endsWith('-01')) throw this.fail('Die neue Miete gilt immer ab einem Monatsersten. Bitte den 1. eines Monats wählen.', 'wirksam_ab');
    if (effective < preview.fruehestens_ab) throw this.fail('Die neue Miete gilt frühestens ab ' + german(preview.fruehestens_ab) + '. Bitte ein Datum ab dann wählen.', 'wirksam_ab');
    if (preview.zugang_datum > preview.heute) throw this.fail('Der Zugang der Erklärung liegt in der Zukunft. Bitte das Datum prüfen.', 'zugang_datum');
    if (effective > preview.heute) {
      throw this.fail('Die Anpassung gilt erst ab ' + german(effective) + '. Bitte sie an diesem Tag übernehmen.', 'wirksam_ab');
    }
    if (contract.end_datum && effective > this.iso(this.date(contract.end_datum))) throw this.fail('Die Anpassung liegt nach dem Vertragsende. Bitte das Datum prüfen.', 'wirksam_ab');
    if (input.bestaetigt !== true) throw this.fail('Bitte die Übernahme der neuen Miete ab dem angegebenen Datum bestätigen.', 'bestaetigt');
    return {
      soll_kaltmiete: preview.kalt_neu, soll_nebenkosten: preview.nebenkosten,
      soll_gesamt: preview.gesamt_neu, letzte_anpassung: effective,
      index_basis_wert: this.number(input.index_neu_wert, 'index_neu_wert'),
      index_basis_monat: this.month(input.index_neu_monat, 'index_neu_monat'), index_reihe: input.index_reihe
    };
  }
};
