/**
 * Vertragsanlage in der Oberfläche (P6.7c, Backend ab 4.8.20).
 *
 * Eine Maske für beide Fälle: Hat die gewählte Einheit einen laufenden Vertrag, wird ein
 * Mieterwechsel gespeichert (MIETERWECHSEL_ANLEGEN, der Vorgänger endet am Vortag des
 * Mietbeginns); sonst eine Neuvermietung (NEUVERMIETUNG_ANLEGEN). Neue Personen werden mit
 * Vor- und Nachname im selben Schreibvorgang angelegt. Vertrags- und Personen-IDs werden
 * einmal je Entwurf vergeben, damit eine Wiederholung nach einem Netzfehler nichts doppelt
 * anlegt; das Backend erkennt sie am Fingerabdruck.
 */
const contractCreateUiService = {
  NEW_PERSON: '__neu__',
  NO_PERSON: '',
  draft: null,
  busy: false,

  escape(value) { return uiService.escapeHtml(value); },
  field(name) { return document.getElementById('contract-create-' + name); },
  state() { return dataService.state; },

  /** Laufender echter Vertrag der Einheit (ohne Leerstands-Platzhalter) oder null. */
  runningContract(unitId, now = new Date()) {
    return contractService.unitContracts(this.state().vertraege || [], unitId)
      .filter(contract => contractService.isCurrentlyActive(contract, now))
      .sort((a, b) => String(b.start_datum).localeCompare(String(a.start_datum)))[0] || null;
  },

  /** Frühester bereits angelegter Vertrag der Einheit, der erst künftig beginnt, oder null. */
  upcomingContract(unitId, now = new Date()) {
    const today = contractService.iso(contractService.date(now));
    return contractService.unitContracts(this.state().vertraege || [], unitId)
      .filter(contract => {
        try { return contractService.iso(contractService.date(contract.start_datum)) > today; } catch (error) { return false; }
      })
      .sort((a, b) => String(a.start_datum).localeCompare(String(b.start_datum)))[0] || null;
  },

  modeFor(unitId, now = new Date()) {
    const predecessor = unitId ? this.runningContract(unitId, now) : null;
    return { mode: predecessor ? 'MIETERWECHSEL' : 'NEUVERMIETUNG', predecessor };
  },

  personLabel(person) {
    const name = [person.name, person.vorname].filter(value => !contractService.blank(value)).join(', ');
    return `${name || 'Ohne Namen'} (${person.person_id})`;
  },

  unitsOf(objectId) {
    return (this.state().einheiten || [])
      // Allgemeinflächen werden nicht vermietet.
      .filter(unit => String(unit.objekt_id) === String(objectId) && String(unit.typ || '').toLowerCase() !== 'allgemein')
      .sort((a, b) => String(a.nummer || a.einheit_id).localeCompare(String(b.nummer || b.einheit_id), 'de', { numeric: true }));
  },

  unitOptionLabel(unit) {
    const label = String(unit.nummer || unit.bezeichnung || unit.einheit_id).replace(/^WE\s+0*(\d+)/i, 'Wohnung $1');
    const running = this.runningContract(unit.einheit_id);
    const upcoming = this.upcomingContract(unit.einheit_id);
    const base = running ? `${label} · vermietet an ${contractUiService.tenantLabel(running)}` : `${label} · leer`;
    return upcoming ? `${base} · Folgevertrag ab ${contractUiService.startLabel(upcoming)}` : base;
  },

  /** IDs für diesen Entwurf; bleiben bis zum erfolgreichen Speichern gleich. */
  ensureDraftIds() {
    if (this.draft) return this.draft;
    const contractId = contractService.nextSequentialId((this.state().vertraege || []).map(row => row.vertrag_id), 'V');
    const firstPerson = contractService.nextSequentialId((this.state().personen || []).map(row => row.person_id), 'P');
    const secondPerson = contractService.nextSequentialId((this.state().personen || []).map(row => row.person_id).concat([firstPerson]), 'P');
    this.draft = { vertrag_id: contractId, person_ids: [firstPerson, secondPerson] };
    return this.draft;
  },

  resetDraft() { this.draft = null; },

  /**
   * Baut aus den Formularwerten die Anfrage ans Backend und prüft sie mit denselben Regeln
   * wie das Backend. Wirft einen Fehler mit verständlicher Meldung.
   */
  buildRequest(values, ids, now = new Date()) {
    const unitId = String(values.einheit_id || '').trim();
    if (!unitId) throw contractService.fail('Bitte eine Einheit wählen.', 'einheit_id');
    const { mode, predecessor } = this.modeFor(unitId, now);
    const newPersons = [];
    // Fehler einer neuen Person gehören zum Namensfeld der jeweiligen Rolle (z. B. hauptmieter-name).
    const resolvePerson = (choice, newValues, index, label, role) => {
      if (choice === this.NEW_PERSON) {
        let person;
        try {
          person = contractService.prepareNewPerson({ person_id: ids.person_ids[index], ...newValues });
        } catch (error) {
          error.message = label + ': ' + error.message;
          error.field = error.field && error.field !== 'person_id' ? role + '-' + error.field : role;
          throw error;
        }
        newPersons.push(person);
        return person.person_id;
      }
      if (contractService.blank(choice)) throw contractService.fail('Bitte einen ' + label + ' auswählen oder neu anlegen.', role);
      return String(choice);
    };
    const mainPerson = resolvePerson(values.hauptmieter, values.hauptmieter_neu, 0, 'Hauptmieter', 'hauptmieter');
    const parties = [{ person_id: mainPerson, rolle: 'Hauptmieter', ordnet: 1, vollmacht: false }];
    if (!contractService.blank(values.mitmieter)) {
      const second = resolvePerson(values.mitmieter, values.mitmieter_neu, 1, 'Mitmieter', 'mitmieter');
      if (second === mainPerson) throw contractService.fail('Hauptmieter und Mitmieter müssen verschiedene Personen sein.', 'mitmieter');
      parties.push({ person_id: second, rolle: 'Mitmieter', ordnet: 2, vollmacht: false });
    }
    const isIndex = values.erhoehungs_typ === 'Index';
    // Alle Felder ausdrücklich, damit beim Mieterwechsel nichts vom Vorgänger übernommen wird.
    const data = {
      vertrag_id: ids.vertrag_id,
      einheit_id: unitId,
      hauptperson_id: mainPerson,
      start_datum: values.start_datum || '',
      end_datum: values.end_datum || '',
      mietmodell: values.mietmodell || '',
      erhoehungs_typ: values.erhoehungs_typ || '',
      letzte_anpassung: '',
      soll_kaltmiete: values.soll_kaltmiete,
      soll_nebenkosten: values.soll_nebenkosten,
      kaution_soll: contractService.blank(values.kaution_soll) ? 0 : values.kaution_soll,
      zahlungsziel_typ: values.zahlungsziel_typ || 'WERKTAG',
      zahlungsziel_wert: values.zahlungsziel_wert,
      vertragsdokument_url: values.vertragsdokument_url || '',
      sondervereinbarungen_url: '',
      vertrag_hinweis: values.vertrag_hinweis || '',
      nk_betriebskosten: '',
      nk_heizung_warmwasser: '',
      index_basis_monat: isIndex ? values.index_basis_monat || '' : '',
      index_basis_wert: isIndex ? values.index_basis_wert || '' : '',
      index_reihe: isIndex ? (typeof vpiService !== 'undefined' ? vpiService.seriesLabel : 'VPI Deutschland 2020=100') : ''
    };
    if (contractService.blank(data.start_datum)) throw new Error('Mietbeginn fehlt.');
    let prepared;
    if (mode === 'MIETERWECHSEL') {
      prepared = contractService.prepareTenantChange(predecessor, data);
      const previousStart = contractService.iso(contractService.date(predecessor.start_datum));
      if (prepared.start_datum <= previousStart) {
        throw new Error('Der Mietbeginn muss nach dem Beginn des bisherigen Vertrags liegen.');
      }
    } else {
      prepared = contractService.prepareNewLease(data);
    }
    const payload = mode === 'MIETERWECHSEL'
      ? { typ: 'MIETERWECHSEL_ANLEGEN', vertrag_id: predecessor.vertrag_id, erwarteter_stand: contractService.snapshot(predecessor), data, parteien: parties }
      : { typ: 'NEUVERMIETUNG_ANLEGEN', data, parteien: parties };
    if (newPersons.length) payload.neue_personen = newPersons;
    return { mode, predecessor, payload, prepared };
  },

  readValues() {
    const value = name => (this.field(name) || {}).value || '';
    return {
      einheit_id: value('einheit'),
      start_datum: value('start_datum'),
      end_datum: value('end_datum'),
      hauptmieter: value('hauptmieter'),
      hauptmieter_neu: { vorname: value('hauptmieter-vorname'), name: value('hauptmieter-name') },
      mitmieter: value('mitmieter'),
      mitmieter_neu: { vorname: value('mitmieter-vorname'), name: value('mitmieter-name') },
      mietmodell: value('mietmodell'),
      erhoehungs_typ: value('erhoehungs_typ'),
      soll_kaltmiete: value('soll_kaltmiete'),
      soll_nebenkosten: value('soll_nebenkosten'),
      kaution_soll: value('kaution_soll'),
      zahlungsziel_typ: value('zahlungsziel_typ'),
      zahlungsziel_wert: value('zahlungsziel_wert'),
      vertragsdokument_url: value('vertragsdokument_url'),
      vertrag_hinweis: value('vertrag_hinweis'),
      index_basis_monat: value('index_basis_monat'),
      index_basis_wert: value('index_basis_wert')
    };
  },

  dateLabel(iso) { return iso ? String(iso).split('-').reverse().join('.') : ''; },

  /** Text unter der Einheitenauswahl: was beim Speichern passiert. */
  modeText(unitId, startDate) {
    if (!unitId) return '';
    const { mode, predecessor } = this.modeFor(unitId);
    const upcoming = this.upcomingContract(unitId);
    const warning = upcoming
      ? ` Achtung: Für diese Einheit ist bereits ein Vertrag mit ${contractUiService.tenantLabel(upcoming)} ab ${contractUiService.startLabel(upcoming)} angelegt; ein weiterer Vertrag darf sich damit nicht überschneiden.`
      : '';
    if (mode === 'NEUVERMIETUNG') return 'Neuvermietung: Die Einheit hat derzeit keinen laufenden Vertrag.' + warning;
    let end = 'am Tag vor dem Mietbeginn';
    try {
      if (startDate) {
        const day = contractService.date(startDate);
        end = 'am ' + this.dateLabel(contractService.iso(new Date(day.getTime() - 24 * 60 * 60 * 1000)));
      }
    } catch (error) { /* Datum noch unvollständig */ }
    return `Mieterwechsel: Der laufende Vertrag von ${contractUiService.tenantLabel(predecessor)} (ab ${contractUiService.startLabel(predecessor)}) endet ${end}. Er bleibt als Historie erhalten.` + warning;
  },

  updateDynamicParts() {
    const unitId = (this.field('einheit') || {}).value || '';
    const mode = this.field('mode');
    if (mode) mode.textContent = this.modeText(unitId, (this.field('start_datum') || {}).value || '');
    ['hauptmieter', 'mitmieter'].forEach(role => {
      const box = this.field(role + '-neu');
      if (box) box.hidden = (this.field(role) || {}).value !== this.NEW_PERSON;
    });
    const index = this.field('index');
    if (index) index.hidden = (this.field('erhoehungs_typ') || {}).value !== 'Index';
    contractUiService.applyDeadlineType((this.field('zahlungsziel_typ') || {}).value || 'WERKTAG',
      this.field('zahlungsziel_wert'), this.field('zahlungsziel_wert-label'));
    const total = this.field('total');
    if (total) {
      try {
        const cold = contractService.number(this.field('soll_kaltmiete').value, 'Kaltmiete');
        const costs = contractService.number(this.field('soll_nebenkosten').value, 'Nebenkosten');
        total.textContent = uiService.formatDashboardNumber(contractService.money(cold + costs)) + ' EUR';
      } catch (error) { total.textContent = 'Unvollständig'; }
    }
  },

  renderSection(objectId, selectedUnitId) {
    const people = (this.state().personen || []).filter(person => !contractService.blank(person.person_id))
      .slice().sort((a, b) => this.personLabel(a).localeCompare(this.personLabel(b), 'de'));
    const units = this.unitsOf(objectId);
    if (!units.length) return '';
    const unitId = units.some(unit => String(unit.einheit_id) === String(selectedUnitId)) ? String(selectedUnitId) : String(units[0].einheit_id);
    // UX-3: Suchfeld mit Vorschlägen statt langer Auswahlliste; „Neue Person anlegen“ als eigene Schaltfläche.
    const personOptions = people.map(person => ({ value: String(person.person_id), label: this.personLabel(person), keywords: person.person_id }));
    const personPicker = (role, label, hint) => `<div class="contract-person-picker">
        ${searchSelect.render({ id: 'contract-create-' + role, label, placeholder: 'Name eingeben …', options: personOptions,
          onSelect: () => this.updateDynamicParts(), hint })}
        <button type="button" class="contract-button-secondary" id="contract-create-${role}-neu-button"
          onclick="contractCreateUiService.startNewPerson('${role}')">Neue Person anlegen</button>
      </div>`;
    const newPerson = role => `<div id="contract-create-${role}-neu" class="contract-fields" hidden>
        <p class="contract-field-note">Neue Person als ${role === 'hauptmieter' ? 'Hauptmieter' : 'Mitmieter'}:</p>
        <label>Vorname<input id="contract-create-${role}-vorname" type="text" maxlength="100" autocomplete="off"></label>
        <label>Nachname<input id="contract-create-${role}-name" type="text" maxlength="100" autocomplete="off"></label>
      </div>`;
    return `
      <details id="contract-create" class="contract-create">
        <summary>Neuen Vertrag anlegen (Neuvermietung oder Mieterwechsel)</summary>
        <form id="contract-create-form" novalidate onsubmit="event.preventDefault(); contractCreateUiService.save()">
          <div class="contract-fields">
            <label>Einheit<select id="contract-create-einheit" onchange="contractCreateUiService.updateDynamicParts()">${units.map(unit =>
              `<option value="${this.escape(unit.einheit_id)}" ${String(unit.einheit_id) === unitId ? 'selected' : ''}>${this.escape(this.unitOptionLabel(unit))}</option>`
            ).join('')}</select></label>
            <label>Mietbeginn *<input id="contract-create-start_datum" type="date" required oninput="contractCreateUiService.updateDynamicParts()"></label>
            <label>Mietende (nur bei befristeten Verträgen)<input id="contract-create-end_datum" type="date"></label>
          </div>
          <p id="contract-create-mode" class="contract-field-note" aria-live="polite"></p>
          <div class="contract-fields">
            ${personPicker('hauptmieter', 'Hauptmieter *')}
          </div>
          ${newPerson('hauptmieter')}
          <div class="contract-fields">
            ${personPicker('mitmieter', 'Mitmieter (optional)', 'Leer lassen, wenn es keinen Mitmieter gibt.')}
          </div>
          ${newPerson('mitmieter')}
          <p class="contract-field-note">Neue Personen werden nur mit Vor- und Nachname angelegt. Kontaktdaten bitte weiterhin in der Tabelle pflegen.</p>
          <div class="contract-fields">
            <label>Mietmodell *<select id="contract-create-mietmodell">${['', 'Kalt+NK', 'Pauschal', 'Warmmiete'].map(option =>
              `<option value="${option}">${option || 'Bitte wählen'}</option>`).join('')}</select></label>
            <label>Erhöhungstyp *<select id="contract-create-erhoehungs_typ" onchange="contractCreateUiService.updateDynamicParts()">${['', 'Normal', 'Staffel', 'Index'].map(option =>
              `<option value="${option}">${option || 'Bitte wählen'}</option>`).join('')}</select></label>
            <label>Nettokaltmiete (EUR) *<input id="contract-create-soll_kaltmiete" type="number" step="0.01" min="0" oninput="contractCreateUiService.updateDynamicParts()"></label>
            <label>Nebenkosten gesamt (EUR) *<input id="contract-create-soll_nebenkosten" type="number" step="0.01" min="0" oninput="contractCreateUiService.updateDynamicParts()"></label>
            <label>Kaution Soll (EUR)<input id="contract-create-kaution_soll" type="number" step="0.01" min="0"></label>
            <label>Mieteingang spätestens am<select id="contract-create-zahlungsziel_typ" onchange="contractCreateUiService.updateDynamicParts()">
              <option value="WERKTAG">Werktag des Monats</option>
              <option value="KALENDERTAG">Kalendertag des Monats</option>
            </select></label>
            <label><span id="contract-create-zahlungsziel_wert-label">${contractUiService.deadlineLabel('WERKTAG')}</span><input id="contract-create-zahlungsziel_wert" type="number" min="1" max="23" step="1" value="3"></label>
            <label>Mietvertrag (HTTPS-Link)<input id="contract-create-vertragsdokument_url" type="url"></label>
            <label>Vertragliche Besonderheiten<input id="contract-create-vertrag_hinweis" type="text"></label>
          </div>
          <div id="contract-create-index" class="contract-fields" hidden>
            <label>Bezugsmonat der Indexmiete<input id="contract-create-index_basis_monat" type="month"></label>
            <label>Verbraucherpreisindex im Bezugsmonat<input id="contract-create-index_basis_wert" type="number" min="0" step="0.01"></label>
          </div>
          <p>Gesamtmiete: <strong id="contract-create-total">Unvollständig</strong></p>
          ${contractUiService.hasDeviceUnlock && contractUiService.hasDeviceUnlock() ? '' : '<label>Zugangsschlüssel für Vertragsänderungen<input id="contract-create-token" type="password" autocomplete="off" data-contract-token></label>'}
          <p class="contract-field-note">Die bisherige Kaution wird nicht übernommen; die gezahlte Kaution ergibt sich aus den Zahlungen.</p>
          <button class="contract-button-primary" type="submit">Vertrag anlegen</button>
        </form>
      </details>`;
  },

  /** Element zu einem Feldnamen aus einem Fehler (ContractService oder Backend). */
  fieldForError(field) {
    // Personenauswahl: markiert wird das sichtbare Suchfeld, nicht der versteckte Wert.
    const ids = { einheit_id: 'einheit', hauptperson_id: 'hauptmieter-search', hauptmieter: 'hauptmieter-search', mitmieter: 'mitmieter-search' };
    return this.field(ids[field] || field);
  },

  /** „Neue Person anlegen“: Auswahl leeren, Namensfelder zeigen und den Vornamen fokussieren. */
  startNewPerson(role) {
    searchSelect.setValue('contract-create-' + role, this.NEW_PERSON, document, '');
    const search = this.field(role + '-search');
    if (search) search.placeholder = 'Neue Person – Namen unten eintragen';
    this.updateDynamicParts();
    const first = this.field(role + '-vorname');
    if (first && typeof first.focus === 'function') first.focus();
  },

  /** Nach dem Einfügen ins DOM: Hinweise und Summen setzen. */
  afterRender() {
    if (typeof searchSelect !== 'undefined') ['hauptmieter', 'mitmieter'].forEach(role => searchSelect.attach('contract-create-' + role));
    if (this.field('form')) this.updateDynamicParts();
  },

  /** Übernimmt das Ergebnis in den geladenen Stand, ohne neu zu laden. */
  applyResult(result, payload) {
    const state = this.state();
    if (result.vertrag_alt) {
      const index = (state.vertraege || []).findIndex(row => String(row.vertrag_id) === String(result.vertrag_alt.vertrag_id));
      if (index >= 0) state.vertraege[index] = result.vertrag_alt;
    }
    if (!result.bereits_vorhanden) {
      if (result.vertrag_neu && !(state.vertraege || []).some(row => String(row.vertrag_id) === String(result.vertrag_neu.vertrag_id))) {
        state.vertraege.push(result.vertrag_neu);
      }
      (result.neue_personen || []).forEach(person => {
        if (!(state.personen || []).some(row => String(row.person_id) === String(person.person_id))) state.personen.push(person);
      });
      (result.parteien || []).forEach(party => { (state.vertragsparteien || (state.vertragsparteien = [])).push(party); });
    }
    return result.vertrag_neu ? String(result.vertrag_neu.vertrag_id) : String(payload.data.vertrag_id);
  },

  async save() {
    if (this.busy) return;
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { contractUiService.message(staleBlock, 'info'); return; }
    try {
      // Nur aktive Felder prüfen: Die Indexbasis zählt nur beim Erhöhungstyp „Index“.
      const indexActive = (this.field('erhoehungs_typ') || {}).value === 'Index';
      const numberKeys = ['soll_kaltmiete', 'soll_nebenkosten', 'kaution_soll', 'zahlungsziel_wert'].concat(indexActive ? ['index_basis_wert'] : []);
      const problems = typeof formFeedback !== 'undefined'
        ? formFeedback.unreadableNumbers(numberKeys.map(key => ({ element: this.field(key), label: contractService.fieldLabels[key] || key })))
        : [];
      const deadline = contractUiService.deadlineProblem((this.field('zahlungsziel_typ') || {}).value || 'WERKTAG', this.field('zahlungsziel_wert'));
      if (deadline) problems.push(deadline);
      const deviceUnlock = contractUiService.hasDeviceUnlock && contractUiService.hasDeviceUnlock();
      if (!deviceUnlock && !((this.field('token') || {}).value || '')) {
        problems.push({ element: this.field('token'), text: 'Zugangsschlüssel eingeben, um den Vertrag anzulegen.',
          message: 'Bitte den Zugangsschlüssel für Vertragsänderungen eingeben (unten im Formular).' });
      }
      if (problems.length) { contractUiService.reportInvalid(problems); return; }
      const { mode, payload } = this.buildRequest(this.readValues(), this.ensureDraftIds());
      const pendingKey = deviceUnlock ? contractUiService.writeKey('contract') : this.field('token').value;
      const token = typeof pendingKey === 'string' ? pendingKey : await pendingKey;
      if (!token) { contractUiService.notUnlockedMessage(); return; }
      this.busy = true;
      contractUiService.message(mode === 'MIETERWECHSEL' ? 'Mieterwechsel wird gespeichert …' : 'Neuvermietung wird gespeichert …', 'info');
      const result = await cloudService.saveNewContract({ ...payload, token });
      const newId = this.applyResult(result, payload);
      this.resetDraft();
      contractUiService.selectedId = newId;
      contractUiService.render();
      contractUiService.message(result.bereits_vorhanden
        ? '✓ Dieser Vertrag war bereits gespeichert.'
        : mode === 'MIETERWECHSEL'
          ? '✓ Mieterwechsel gespeichert. Der bisherige Vertrag bleibt als Historie erhalten.'
          : '✓ Neuvermietung gespeichert.', 'success');
    } catch (error) {
      if (contractUiService.keyRejected && contractUiService.keyRejected(error)) return;
      // Vergebene IDs: beim nächsten Versuch neue vergeben (nach dem Neuladen der Daten).
      if (error && /_ID_CONFLICT$|_PERSON_CONFLICT$/.test(String(error.code || ''))) this.resetDraft();
      if (typeof formFeedback !== 'undefined') formFeedback.fromError(error, field => this.fieldForError(field));
      contractUiService.message(error && error.message || 'Vertrag konnte nicht angelegt werden.', 'error');
    } finally {
      this.busy = false;
    }
  }
};
