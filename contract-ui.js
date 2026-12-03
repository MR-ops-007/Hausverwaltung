const contractUiService = {
  selectedId: '',
  busy: false,
  renderVersion: 0,
  indexRequests: {},
  /** UX-6b: 'card' = Vertragsseite, sonst die offene Aufgabe (siehe TASKS). */
  view: 'card',
  cardScroll: 0,
  taskPushed: false,
  taskSnapshot: null,
  pendingMessage: null,
  escape(value) { return uiService.escapeHtml(value); },
  current() { return dataService.state.vertraege.find(row => String(row.vertrag_id) === this.selectedId); },
  unit(contract) { return dataService.state.einheiten.find(row => String(row.einheit_id) === String(contract.einheit_id)); },
  object(contract) {
    const objectId = this.objectId(contract);
    return (dataService.state.objekte || []).find(row => String(row.objekt_id) === objectId) || {};
  },
  rentIncreaseReminderFor(contract) {
    const unit = this.unit(contract);
    return contractService.rentIncreaseReminder(contract, dataService.state.mietanpassungen || [], new Date(), {
      scope: contractService.rentIncreaseScope(contract, unit),
      unit,
      object: this.object(contract)
    });
  },
  field(name) { return document.getElementById('contract-' + name); },
  messageSeq: 0,
  /** Shows a status toast (fixed at the bottom of the screen). kind: info | success | error. */
  message(text, kind = 'info', options = {}) {
    const element = document.getElementById('contract-message');
    if (!element) return;
    const seq = ++this.messageSeq;
    element.textContent = text;
    element.className = 'contract-status contract-status-' + kind;
    if (element.setAttribute) element.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    this.bindMessageEscape();
    // Erfolg und Info verschwinden nach 6 s. Fehler, die zusätzlich am Feld stehen, nach 10 s,
    // damit die Meldung nichts darunter verdeckt (z. B. „Stornieren“ im Verlauf).
    // Übrige Fehler bleiben, bis sie geschlossen (✕, Antippen, Escape) oder ersetzt werden.
    const delay = kind !== 'error' ? 6000 : options.fieldShown ? 10000 : 0;
    if (delay && text) {
      setTimeout(() => {
        const current = document.getElementById('contract-message');
        if (current && this.messageSeq === seq) current.textContent = '';
      }, delay);
    }
  },

  clearMessage() {
    const element = document.getElementById('contract-message');
    if (element) element.textContent = '';
  },

  bindMessageEscape() {
    if (this.messageEscapeBound || typeof document.addEventListener !== 'function') return;
    this.messageEscapeBound = true;
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.clearMessage(); });
  },

  /** Feldmarkierung: gemeinsame Logik in form-feedback.js (UX-2). */
  markInvalid(element, text) { formFeedback.markInvalid(element, text); },

  clearInvalid(element) { formFeedback.clearInvalid(element); },

  /** Markiert alle Probleme und meldet sie; gibt false zurück, wenn etwas fehlt. */
  reportInvalid(problems) {
    if (!problems.length) return true;
    formFeedback.markAll(problems);
    this.message(problems.length === 1 ? problems[0].message || problems[0].text : 'Bitte die markierten Felder prüfen.', 'error', { fieldShown: true });
    return false;
  },

  /** Element zu einem Feldnamen aus einem Fehler (ContractService oder Backend). */
  fieldForError(field) { return this.field(field); },

  /** Prüfungen vor dem Speichern, die ein bestimmtes Feld betreffen. */
  saveProblems(isIndex) {
    const problems = [];
    if (!isIndex) {
      if (!this.field('mietmodell').value) {
        problems.push({ element: this.field('mietmodell'), text: 'Bitte ein Mietmodell wählen.' });
      }
      if (!this.field('erhoehungs_typ').value) {
        problems.push({ element: this.field('erhoehungs_typ'),
          text: 'Bitte einen Erhöhungstyp wählen (Normal, Staffel oder Index). Ohne ihn kann der Vertrag nicht gespeichert werden.' });
      }
    }
    if (!isIndex && this.field('zahlungsziel_typ')) {
      const deadline = this.deadlineProblem(this.field('zahlungsziel_typ').value, this.field('zahlungsziel_wert'));
      if (deadline) problems.push(deadline);
    }
    return problems;
  },

  /** Standard-Zahlungsziel nicht als Änderung werten, solange im Vertrag nichts hinterlegt ist. */
  withDeadlineDefaults(current, values) {
    const result = { ...values };
    if (contractService.blank(current.zahlungsziel_typ) && result.zahlungsziel_typ === 'WERKTAG') result.zahlungsziel_typ = current.zahlungsziel_typ;
    const type = result.zahlungsziel_typ || 'WERKTAG';
    if (contractService.blank(current.zahlungsziel_wert) &&
        contractService.same(result.zahlungsziel_wert, contractService.paymentDeadlineValue('', type))) {
      result.zahlungsziel_wert = current.zahlungsziel_wert;
    }
    return result;
  },

  deadlineLabel(type) {
    return type === 'KALENDERTAG' ? 'Kalendertag (1–31)' : 'Werktag (1–23)';
  },

  deadlineMax(type) { return type === 'KALENDERTAG' ? 31 : 23; },

  /**
   * Beschriftung und Obergrenze an die Art des Zahlungsziels anpassen. Passt der bisherige Wert
   * nicht mehr (z. B. 31 nach Wechsel auf Werktag), wird er auf den Standard der Art gesetzt.
   * Gemeinsam für Vertragsbearbeitung und Vertragsanlage.
   */
  applyDeadlineType(type, valueField, label) {
    const effective = type || 'WERKTAG';
    const max = this.deadlineMax(effective);
    if (label) label.textContent = this.deadlineLabel(effective);
    if (!valueField) return;
    valueField.max = String(max);
    valueField.min = '1';
    valueField.step = '1';
    const number = Number(String(valueField.value || '').trim().replace(',', '.'));
    if (String(valueField.value || '').trim() !== '' && (!Number.isInteger(number) || number < 1 || number > max)) {
      valueField.value = String(contractService.paymentDeadlineValue('', effective));
    }
  },

  /** Feldbezogene Prüfung des Zahlungsziels; null, wenn der Wert passt. */
  deadlineProblem(type, valueField) {
    if (!valueField) return null;
    const effective = type || 'WERKTAG';
    try {
      contractService.paymentDeadlineValue(valueField.value, effective);
      return null;
    } catch (error) {
      return { element: valueField, text: effective === 'KALENDERTAG'
        ? 'Bitte einen Kalendertag zwischen 1 und 31 eingeben.'
        : 'Bitte einen Werktag zwischen 1 und 23 eingeben.' };
    }
  },

  updateDeadlineField() {
    this.applyDeadlineType(this.field('zahlungsziel_typ').value, this.field('zahlungsziel_wert'),
      document.getElementById('contract-zahlungsziel_wert-label'));
  },

  objectId(contract) {
    const unit = this.unit(contract);
    if (unit) return String(unit.objekt_id);
    const id = String(contract.einheit_id || '');
    const object = (dataService.state.objekte || []).find(row => id.startsWith(String(row.objekt_id) + '_'));
    return object ? String(object.objekt_id) : 'UNZUGEORDNET';
  },

  objectLabel(objectId) {
    const object = (dataService.state.objekte || []).find(row => String(row.objekt_id) === String(objectId));
    return String(objectId) === 'TEST' ? 'TEST · Testdaten' : object && object.bezeichnung || String(objectId || '');
  },

  /**
   * Vorschläge für „Vertrag suchen“ (UX-3): alle Verträge, Suche über Mieter, Einheit, Objekt
   * und Vertrags-ID. Laufende Verträge zuerst, frühere und künftige darunter.
   */
  contractSearchOptions(contracts) {
    const real = (contracts || []).filter(row => !contractService.isVacancyPlaceholder(row));
    const entries = real.map(row => {
      const active = contractService.isCurrentlyActive(row);
      const end = row.end_datum ? ' bis ' + this.startLabel({ start_datum: row.end_datum }) : '';
      return {
        value: String(row.vertrag_id),
        label: this.tenantLabel(row) + ' · ' + this.unitLabel(row),
        detail: this.objectLabel(this.objectId(row)) + ' · ab ' + this.startLabel(row) + end,
        group: active ? 'Laufende Verträge' : 'Frühere und künftige Verträge',
        keywords: [row.vertrag_id, row.einheit_id, this.objectId(row)].join(' '),
        active
      };
    });
    return entries.sort((a, b) => (a.active === b.active ? 0 : a.active ? -1 : 1) || a.label.localeCompare(b.label, 'de'));
  },

  /** Auswahl aus „Vertrag suchen“: springt zu Objekt, Einheit und Vertrag. */
  openContract(id) {
    if (!id) return;
    this.selectedId = String(id);
    this.view = 'card';
    this.render();
    const editor = document.getElementById('contract-card') || document.getElementById('contract-editor');
    if (editor && typeof editor.scrollIntoView === 'function') editor.scrollIntoView({ block: 'start' });
  },

  unitLabel(contract) {
    const unit = this.unit(contract);
    if (unit) return String(unit.nummer || unit.bezeichnung || unit.einheit_id).replace(/^WE\s+0*(\d+)/i, 'Wohnung $1');
    const match = String(contract.einheit_id || '').match(/_WE_0*(\d+)(?:_(\w+))?$/);
    const label = match ? `Wohnung ${match[1]}${match[2] ? ' ' + match[2] : ''}` : contract.einheit_id;
    return `${label} (alte Einheit, Zuordnung fehlt)`;
  },

  tenantLabel(contract) {
    const people = dataService.state.personen || [];
    const name = id => {
      const person = people.find(row => String(row.person_id) === String(id));
      return person ? [person.vorname, person.name].filter(Boolean).join(' ').trim() : '';
    };
    const parties = (dataService.state.vertragsparteien || [])
      .filter(row => String(row.vertrag_id) === String(contract.vertrag_id) && String(row.rolle).toLowerCase() === 'hauptmieter')
      .sort((a, b) => Number(a.ordnet || 0) - Number(b.ordnet || 0))
      .map(row => name(row.person_id)).filter(Boolean);
    return parties.length ? parties.join(' / ') : name(contract.hauptperson_id) || 'Keine Person zugeordnet';
  },

  selectContractFromOverview(id) {
    this.selectedId = String(id || '');
    this.view = 'card';
    this.render();
    this.focusContractEditor();
  },

  focusContractEditor() {
    const focus = () => {
      const anchor = document.getElementById('contract-card') || document.getElementById('contract-editor');
      if (!anchor) return;
      if (typeof anchor.scrollIntoView === 'function') {
        anchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      if (typeof anchor.focus === 'function') anchor.focus({ preventScroll: true });
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(focus);
    else if (typeof setTimeout === 'function') setTimeout(focus, 0);
    else focus();
  },

  rentIncreaseRows(contracts) {
    const adjustments = dataService.state.mietanpassungen || [];
    return (contracts || [])
      .filter(contract => contractService.isCurrentlyActive(contract))
      .map(contract => ({
        contract,
        tenant: this.tenantLabel(contract),
        unit: this.unitLabel(contract),
        unitRecord: this.unit(contract),
        objectRecord: this.object(contract),
        reminder: contractService.rentIncreaseReminder(contract, adjustments, new Date(), {
          scope: contractService.rentIncreaseScope(contract, this.unit(contract)),
          unit: this.unit(contract),
          object: this.object(contract)
        })
      }))
      .sort((left, right) => (
        String(left.unit).localeCompare(String(right.unit), 'de', { numeric: true })
        || String(left.tenant).localeCompare(String(right.tenant), 'de')
      ));
  },

  rentIncreaseReviewSignature(contract, reminder) {
    return JSON.stringify({
      vertrag_id: String(contract.vertrag_id),
      status: reminder.status,
      earliestReview: reminder.earliestReview || '',
      lastAdjustment: reminder.lastAdjustment || '',
      typeLabel: reminder.typeLabel || '',
      reason: reminder.reason || '',
      basis: reminder.reviewBasis || {},
      soll_nebenkosten: contract.soll_nebenkosten === undefined ? '' : contract.soll_nebenkosten,
      mietmodell: contract.mietmodell || ''
    });
  },

  rentIncreaseReviewRecord(contract) {
    return (dataService.state.mieterhoehungspruefungen || []).find(row =>
      String(row.vertrag_id) === String(contract && contract.vertrag_id)
    ) || null;
  },

  rentIncreaseReviewState(contract, reminder) {
    const record = this.rentIncreaseReviewRecord(contract);
    if (!record || String(record.status).toUpperCase() !== 'ERLEDIGT') {
      return { reviewedAt: '', dueAgain: false, record };
    }
    if (String(record.signatur || '') !== this.rentIncreaseReviewSignature(contract, reminder)) {
      return { reviewedAt: '', dueAgain: false, record };
    }
    // Datumsfelder kommen je nach Stand als Date-JSON (ISO mit Zone) oder als Text; Vergleich über den Kalendertag.
    const resurface = sheetDates.dateKey(record.wiedervorlage_ab);
    const dueAgain = Boolean(resurface && reminder.today && resurface <= String(reminder.today));
    return {
      reviewedAt: dueAgain ? '' : sheetDates.timestampKey(record.erledigt_am),
      dueAgain,
      record
    };
  },

  rentIncreaseReviewedAt(contract, reminder) {
    return this.rentIncreaseReviewState(contract, reminder).reviewedAt;
  },

  /**
   * Sperrt die Prüf-Schaltflächen eines Vertrags während des Speicherns und zeigt
   * sofort eine Rückmeldung. Das Speichern dauert je nach Netz mehrere Sekunden.
   */
  setRentIncreaseReviewBusy(id, busy) {
    if (typeof document === 'undefined' || !document || typeof document.querySelectorAll !== 'function') return;
    const selector = `button[data-review-action][data-vertrag-id="${String(id).replace(/["\\]/g, '\\$&')}"]`;
    document.querySelectorAll(selector).forEach(button => {
      if (busy) {
        if (!button.dataset.idleLabel) button.dataset.idleLabel = button.textContent;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        button.classList.add('is-busy');
        button.textContent = 'Speichert …';
      } else {
        button.disabled = false;
        button.removeAttribute('aria-busy');
        button.classList.remove('is-busy');
        if (button.dataset.idleLabel) button.textContent = button.dataset.idleLabel;
        delete button.dataset.idleLabel;
      }
    });
  },

  async completeRentIncreaseReview(id) {
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.message(staleBlock, 'info'); return; }
    const contract = (dataService.state.vertraege || []).find(row => String(row.vertrag_id) === String(id));
    if (!contract) return;
    const reminder = this.rentIncreaseReminderFor(contract);
    if (reminder.status !== 'DUE' || this.reviewBusy && this.reviewBusy[id]) return;
    this.reviewBusy = this.reviewBusy || {};
    this.reviewBusy[id] = true;
    this.setRentIncreaseReviewBusy(id, true);
    try {
      const result = await cloudService.saveRentIncreaseReview({
        typ: 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN',
        aktion: 'ABSCHLIESSEN',
        vertrag_id: contract.vertrag_id,
        signatur: this.rentIncreaseReviewSignature(contract, reminder),
        wiedervorlage_ab: (document.getElementById('rent-increase-resurface-' + id) || {}).value || '',
        notiz: (document.getElementById('rent-increase-note-' + id) || {}).value || ''
      });
      const rows = dataService.state.mieterhoehungspruefungen || (dataService.state.mieterhoehungspruefungen = []);
      const index = rows.findIndex(row => String(row.vertrag_id) === String(contract.vertrag_id));
      if (index >= 0) rows[index] = result.review;
      else rows.push(result.review);
      this.selectedId = String(id);
      this.render();
      this.message(result.review && result.review.wiedervorlage_ab
        ? `Prüfung gespeichert. Wiedervorlage ab ${sheetDates.display(result.review.wiedervorlage_ab, 'date')}.`
        : 'Prüfung gespeichert.', 'success');
    } catch (error) {
      this.message(error && error.message || 'Prüfstatus konnte nicht gespeichert werden.', 'error');
    } finally {
      this.reviewBusy[id] = false;
      // Nach erfolgreichem Speichern hat render() die Schaltflächen bereits ersetzt;
      // nach einem Fehler werden die vorhandenen wieder freigegeben.
      this.setRentIncreaseReviewBusy(id, false);
    }
  },

  async reopenRentIncreaseReview(id) {
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.message(staleBlock, 'info'); return; }
    const contract = (dataService.state.vertraege || []).find(row => String(row.vertrag_id) === String(id));
    if (!contract || this.reviewBusy && this.reviewBusy[id]) return;
    this.reviewBusy = this.reviewBusy || {};
    this.reviewBusy[id] = true;
    this.setRentIncreaseReviewBusy(id, true);
    try {
      const result = await cloudService.saveRentIncreaseReview({
        typ: 'MIETERHOEHUNG_PRUEFUNG_SPEICHERN',
        aktion: 'WIEDER_OEFFNEN',
        vertrag_id: contract.vertrag_id
      });
      const rows = dataService.state.mieterhoehungspruefungen || (dataService.state.mieterhoehungspruefungen = []);
      const index = rows.findIndex(row => String(row.vertrag_id) === String(contract.vertrag_id));
      if (index >= 0) rows[index] = result.review;
      else rows.push(result.review);
      this.selectedId = String(id);
      this.render();
      this.message('Prüfung wieder geöffnet.', 'info');
    } catch (error) {
      this.message(error && error.message || 'Prüfstatus konnte nicht zurückgesetzt werden.', 'error');
    } finally {
      this.reviewBusy[id] = false;
      // Nach erfolgreichem Speichern hat render() die Schaltflächen bereits ersetzt;
      // nach einem Fehler werden die vorhandenen wieder freigegeben.
      this.setRentIncreaseReviewBusy(id, false);
    }
  },

  renderRentIncreaseGlobalReminder(contracts) {
    const rows = this.rentIncreaseRows(contracts);
    const due = rows.filter(row => row.reminder.status === 'DUE' && !this.rentIncreaseReviewState(row.contract, row.reminder).reviewedAt);
    const required = rows.filter(row => row.reminder.status === 'REQUIRED');
    const open = due.concat(required);
    const objectCount = new Set(open.map(row => this.objectId(row.contract))).size;
    if (!open.length) {
      return `<aside class="rent-increase-global-reminder rent-increase-global-reminder-ok" role="status">
        <strong>Keine offenen Mieterhöhungsprüfungen</strong>
        <span>Fällige Prüfungen sind erledigt; weitere Verträge sind derzeit nicht fällig oder nur informativ.</span>
      </aside>`;
    }
    const parts = [];
    if (due.length) parts.push(`${due.length} ${due.length === 1 ? 'Prüfung fällig' : 'Prüfungen fällig'}`);
    if (required.length) parts.push(`${required.length} ${required.length === 1 ? 'Prüfung wegen Stammdaten offen' : 'Prüfungen wegen Stammdaten offen'}`);
    const first = open[0];
    return `<aside class="rent-increase-global-reminder rent-increase-global-reminder-open" role="status">
      <div><strong>${this.escape(parts.join(' · '))}</strong><span>${objectCount} ${objectCount === 1 ? 'Objekt ist' : 'Objekte sind'} betroffen. Die folgende Übersicht zeigt die Handlungsfälle des aktuell ausgewählten Objekts.</span></div>
      <button type="button" class="contract-button-secondary" data-vertrag-id="${this.escape(first.contract.vertrag_id)}" onclick="contractUiService.selectContractFromOverview(this.dataset.vertragId)">Erste offene Prüfung öffnen</button>
    </aside>`;
  },

  renderRentIncreaseItem(row, reviewState = {}) {
    const { contract, tenant, unit, reminder } = row;
    const reviewedAt = reviewState.reviewedAt || '';
    const reviewedLabel = reviewedAt ? sheetDates.display(reviewedAt, 'date') : '';
    const dateLabel = value => value ? this.escape(String(value).split('-').reverse().join('.')) : '';
    const amountLabel = value => value === '' || value === undefined || value === null ? '' : `${this.escape(String(value))} EUR`;
    const status = reviewedAt
      ? `<span class="rent-increase-status rent-increase-status-completed">Prüfung abgeschlossen${reviewedLabel ? `<small>am ${this.escape(reviewedLabel)}</small>` : ''}</span>`
      : reviewState.dueAgain
        ? '<span class="rent-increase-status rent-increase-status-due">Wiedervorlage fällig</span>'
      : `<span class="rent-increase-status">${this.escape(reminder.statusLabel)}</span>`;
    const actions = [
      `<button type="button" class="contract-button-secondary" data-vertrag-id="${this.escape(contract.vertrag_id)}" onclick="contractUiService.selectContractFromOverview(this.dataset.vertragId)">Vertrag anzeigen</button>`
    ];
    const busy = Boolean(this.reviewBusy && this.reviewBusy[contract.vertrag_id]);
    const reviewButton = (action, handler, label) => `<button type="button" class="contract-button-tertiary${busy ? ' is-busy' : ''}" data-review-action="${action}" data-vertrag-id="${this.escape(contract.vertrag_id)}"${busy ? ` disabled aria-busy="true" data-idle-label="${this.escape(label)}"` : ''} onclick="contractUiService.${handler}(this.dataset.vertragId)">${busy ? 'Speichert …' : label}</button>`;
    if (reviewedAt) {
      actions.push(reviewButton('reopen', 'reopenRentIncreaseReview', 'Prüfung wieder öffnen'));
    } else if (reminder.status === 'DUE') {
      actions.push(reviewButton('complete', 'completeRentIncreaseReview', 'Prüfung als erledigt markieren'));
    }
    return `<article id="rent-increase-contract-${this.escape(contract.vertrag_id)}" class="rent-increase-item rent-increase-status-${reminder.status.toLowerCase()}${reviewedAt ? ' is-completed' : ''}${String(contract.vertrag_id) === this.selectedId ? ' is-selected' : ''}">
      <div class="rent-increase-item-main">
        <strong>${this.escape(unit)} · ${this.escape(tenant)}</strong>
        <span>${this.escape(reminder.typeLabel)}</span>
      </div>
      ${status}
      <div class="rent-increase-item-meta">
        <span>${reminder.lastAdjustment
          ? `Letzte dokumentierte Anpassung: ${this.escape(reminder.lastAdjustment.split('-').reverse().join('.'))}`
          : 'Letzte Anpassung: keine dokumentiert'}</span>
        <span>${reminder.reviewDueDate
          ? `Interne Prüfung ab: ${dateLabel(reminder.reviewDueDate)}`
          : 'Termin nicht aus den Vertragsdaten ableitbar'}</span>
        ${reminder.earliestDemandDate ? `<span>Frühestes Erhöhungsverlangen: ${dateLabel(reminder.earliestDemandDate)}</span>` : ''}
        ${reminder.earliestEffectiveDate ? `<span>Früheste Wirksamkeit: ${dateLabel(reminder.earliestEffectiveDate)}</span>` : ''}
        ${reminder.scope === 'GEWERBE' ? `<span>Prüfintervall: spätestens alle ${this.escape(String(reminder.reviewIntervalYears))} Jahre</span>` : ''}
        ${reminder.kappungsgrenze ? `<span>Kappungsgrenze: ${this.escape(String(reminder.kappungsgrenze.percent))} % · ${this.escape(reminder.kappungsgrenze.source)}</span>` : ''}
        ${reminder.vergleichsmieteMonatlich !== '' ? `<span>Vergleichsmiete: ${amountLabel(reminder.vergleichsmieteMonatlich)} monatlich</span>` : ''}
        ${reminder.vergleichsmieteProQm !== '' ? `<span>Vergleichsmiete: ${amountLabel(reminder.vergleichsmieteProQm)} / m²</span>` : ''}
      </div>
      <p>${this.escape(reminder.reason)}</p>
      ${reviewState.record && reviewState.record.notiz ? `<p class="rent-increase-review-note"><strong>Notiz:</strong> ${this.escape(reviewState.record.notiz)}</p>` : ''}
      ${!reviewedAt && reminder.status === 'DUE' ? `<div class="rent-increase-review-fields">
        <label>Wiedervorlage ab (optional, Standard: 12 Monate)<input id="rent-increase-resurface-${this.escape(contract.vertrag_id)}" type="date"></label>
        <label>Notiz zur Prüfung (optional)<textarea id="rent-increase-note-${this.escape(contract.vertrag_id)}" rows="2" maxlength="500"></textarea></label>
      </div>` : ''}
      <div class="rent-increase-actions">${actions.join('')}</div>
    </article>`;
  },

  renderRentIncreaseOverview(contracts) {
    const rows = this.rentIncreaseRows(contracts);

    if (!rows.length) return '';
    const reviewedRows = rows.map(row => ({ ...row, reviewState: this.rentIncreaseReviewState(row.contract, row.reminder) }));
    const openRows = reviewedRows.filter(row => !row.reviewState.reviewedAt && ['DUE', 'REQUIRED'].includes(row.reminder.status));
    const completedRows = reviewedRows.filter(row => row.reviewState.reviewedAt);
    const informationalRows = reviewedRows.filter(row => !row.reviewState.reviewedAt && !['DUE', 'REQUIRED'].includes(row.reminder.status));
    return `
      <section class="rent-increase-overview" aria-labelledby="rent-increase-overview-title">
        <div class="rent-increase-overview-heading">
          <div>
            <h3 id="rent-increase-overview-title">Mieterhöhungsübersicht</h3>
            <p>Offene Prüfungen stehen oben. Weitere Verträge bleiben erreichbar, erzeugen aber derzeit keinen Handlungsbedarf.</p>
          </div>
          <span class="rent-increase-overview-note">Keine rechtliche Bewertung</span>
        </div>
        ${openRows.length ? `<div class="rent-increase-list">${openRows.map(row => this.renderRentIncreaseItem(row, row.reviewState)).join('')}</div>` : '<p class="rent-increase-empty">Für dieses Objekt sind aktuell keine offenen Prüfungen vorhanden.</p>'}
        ${informationalRows.length ? `<details class="rent-increase-secondary"><summary>Weitere Verträge anzeigen (${informationalRows.length})</summary><div class="rent-increase-list">${informationalRows.map(row => this.renderRentIncreaseItem(row, row.reviewState)).join('')}</div></details>` : ''}
        ${completedRows.length ? `<details class="rent-increase-secondary" open><summary>Prüfungen abgeschlossen (${completedRows.length})</summary><div class="rent-increase-list">${completedRows.map(row => this.renderRentIncreaseItem(row, row.reviewState)).join('')}</div></details>` : ''}
      </section>`;
  },

  startLabel(contract) {
    try { return contractService.iso(contractService.date(contract.start_datum)).split('-').reverse().join('.'); }
    catch (error) { return 'Mietbeginn fehlt'; }
  },

  selectObject(id) {
    const contract = dataService.state.vertraege.find(row => row.einheit_id && this.objectId(row) === id);
    this.selectedId = contract ? String(contract.vertrag_id) : '';
    this.render();
  },

  selectUnit(id) {
    const objectId = this.objectId(this.current());
    const contract = dataService.state.vertraege.find(row => this.objectId(row) === objectId && String(row.einheit_id) === id);
    this.selectedId = contract ? String(contract.vertrag_id) : '';
    this.render();
  },

  show() {
    ['object-selector-section', 'unit-list-section', 'consumption-dashboard-section', 'payments-section', 'start-section'].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.style.display = 'none';
    });
    document.getElementById('contracts-section').style.display = 'block';
    uiService.setNavigationState('contracts');
    // Über die Navigation kommt man immer auf die Vertragsseite, nie mitten in eine Aufgabe.
    this.view = 'card';
    this.taskPushed = false;
    this.taskSnapshot = null;
    this.render();
  },

  render() {
    const keep = this.captureView();
    this.renderInner();
    this.restoreView(keep);
  },

  /**
   * Vor dem Neuaufbau: fokussiertes Feld und seine Lage im Fenster merken. So springt die Seite beim
   * Wechsel von Objekt, Wohnung oder Mieter nicht, obwohl sich darüber die Kacheln ändern.
   */
  captureView() {
    if (typeof document === 'undefined' || !document.activeElement) return null;
    const active = document.activeElement;
    const output = document.getElementById('contracts-output');
    if (!active.id || !output || typeof output.contains !== 'function' || !output.contains(active)) return null;
    return { id: active.id, top: typeof active.getBoundingClientRect === 'function' ? active.getBoundingClientRect().top : null };
  },

  restoreView(keep) {
    if (!keep) return;
    const element = document.getElementById(keep.id);
    if (!element) return;
    if (keep.top !== null && typeof element.getBoundingClientRect === 'function' && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
      const shift = element.getBoundingClientRect().top - keep.top;
      if (shift) window.scrollBy(0, shift);
    }
    if (typeof element.focus === 'function') element.focus({ preventScroll: true });
  },

  /**
   * Schlüssel für einen Speichervorgang (UX-6a, contract-unlock.js); '' = Freischalten abgebrochen.
   * Ist schon freigeschaltet, kommt der Schlüssel sofort (ohne Warten), sonst als Promise
   * nach der Rückfrage in der Seite.
   */
  writeKey() {
    if (typeof contractUnlock === 'undefined' || !contractUnlock) return '';
    return contractUnlock.get() || contractUnlock.unlock({ reason: 'Zum Speichern bitte einmal freischalten.' });
  },

  /** Backend lehnt den gespeicherten Schlüssel ab: Freischaltung löschen, Eingaben bleiben. */
  keyRejected(error) {
    if (typeof contractUnlock === 'undefined' || !contractUnlock || !error
      || (error.field !== 'token' && error.code !== 'CONTRACT_WRITE_FORBIDDEN')) return false;
    contractUnlock.forget();
    this.message('Nicht gespeichert: Die Freischaltung auf diesem Gerät ist nicht mehr gültig. '
      + 'Bitte noch einmal speichern und dabei neu freischalten. Ihre Eingaben bleiben stehen.', 'error');
    return true;
  },

  notUnlockedMessage() {
    this.message('Nicht gespeichert: Vertragsänderungen sind auf diesem Gerät nicht freigeschaltet.', 'info');
  },

  // ------------------------------------------------------------ Vertragsseite und Aufgabenansichten (UX-6b)

  /** Aufgaben der Vertragsseite: Knopftext, kurze Erklärung, ob sie Vertragsrechte braucht. */
  TASKS: {
    rent: { label: 'Miete oder Nebenkosten ändern', hint: 'Neue Beträge ab einem Datum oder Korrektur eines Tippfehlers', write: true },
    index: { label: 'Indexanpassung', hint: 'Miete nach dem Verbraucherpreisindex anpassen', write: true },
    edit: { label: 'Vertragsdaten bearbeiten', hint: 'Mietmodell, Zahlungsziel, Dokumente, Besonderheiten', write: true },
    tenant: { label: 'Mieterwechsel / Neuvermietung', hint: 'Neuen Vertrag für diese oder eine andere Wohnung anlegen', write: true },
    history: { label: 'Änderungsverlauf', hint: 'Alle dokumentierten Änderungen dieses Vertrags', write: false }
  },

  /** Vertragsrechte laut Backend (Rolle admin)? Solange unbekannt, bleibt alles sichtbar; das Backend prüft ohnehin. */
  canWrite() {
    return !(typeof contractUnlock !== 'undefined' && contractUnlock && contractUnlock.known === true && contractUnlock.allowed !== true);
  },

  /** Darf diese Aufgabe für den Vertrag erscheinen? Ohne Vertragsrechte fehlen die Schreib-Aufgaben. */
  taskAvailable(task, contract) {
    const definition = this.TASKS[task];
    if (!definition || !contract) return false;
    if (task === 'index' && contract.erhoehungs_typ !== 'Index') return false;
    return !definition.write || this.canWrite();
  },

  hasHistoryApi() {
    return typeof window !== 'undefined' && window && window.history && typeof window.history.pushState === 'function';
  },

  sectionVisible() {
    const section = document.getElementById('contracts-section');
    return Boolean(section && section.style && section.style.display === 'block');
  },

  /** Einmalig: Browser-Zurück und Wischgeste führen aus einer Aufgabenansicht zur Vertragsseite. */
  bindHistory() {
    if (this.historyBound || typeof window === 'undefined' || !window || typeof window.addEventListener !== 'function') return;
    this.historyBound = true;
    window.addEventListener('popstate', event => this.onPopState(event));
  },

  scrollTop() {
    return typeof window !== 'undefined' && window && typeof window.scrollY === 'number' ? window.scrollY : 0;
  },

  scrollToY(y) {
    if (typeof window !== 'undefined' && window && typeof window.scrollTo === 'function') window.scrollTo(0, y);
  },

  /** Aufgabenansicht öffnen: Position der Vertragsseite merken, oben beginnen, Titel fokussieren. */
  openTask(task) {
    const contract = this.current();
    if (this.busy || !this.taskAvailable(task, contract)) return;
    if (this.view === 'card') this.cardScroll = this.scrollTop();
    this.view = task;
    this.bindHistory();
    if (this.hasHistoryApi()) {
      window.history.pushState({ contractTask: task, vertrag_id: this.selectedId }, '', '#vertrag-' + task);
      this.taskPushed = true;
    }
    this.render();
    this.enterTask();
  },

  /** Nach dem Aufbau einer Aufgabenansicht: an den Anfang, Fokus auf den Titel, Stand merken. */
  enterTask() {
    const section = document.getElementById('contracts-section');
    if (section && typeof section.scrollIntoView === 'function') section.scrollIntoView({ block: 'start' });
    const title = document.getElementById('contract-task-title');
    if (title && typeof title.focus === 'function') title.focus({ preventScroll: true });
    this.taskSnapshot = this.formState();
  },

  /** Alle Eingaben der offenen Aufgabenansicht als Text (für „ungespeicherte Änderungen“). */
  formState() {
    if (typeof document.querySelectorAll !== 'function') return '';
    const fields = document.querySelectorAll('#contract-task input, #contract-task select, #contract-task textarea');
    return Array.prototype.map.call(fields, field => `${field.id || field.name}=${field.type === 'checkbox' || field.type === 'radio' ? field.checked : field.value}`).join('\n');
  },

  isDirty() {
    return this.view !== 'card' && this.taskSnapshot !== null && this.taskSnapshot !== undefined && this.formState() !== this.taskSnapshot;
  },

  async confirmDiscard() {
    if (typeof pageDialog === 'undefined' || !pageDialog) return true;
    return pageDialog.confirm('Ihre Eingaben in dieser Ansicht sind noch nicht gespeichert und gehen verloren.', {
      title: 'Änderungen verwerfen?', yes: 'Verwerfen', no: 'Weiter bearbeiten', danger: true });
  },

  /** „Zurück“ in der Aufgabenansicht: bei ungespeicherten Eingaben erst nachfragen. */
  async back() {
    if (this.view === 'card') return;
    if (this.isDirty() && !(await this.confirmDiscard())) return;
    this.leaveTask();
  },

  /** Nach erfolgreichem Speichern: zurück zur Vertragsseite, dort die Erfolgsmeldung. */
  finishTask(text, kind = 'success') {
    this.leaveTask({ text, kind });
  },

  leaveTask(message = null) {
    this.pendingMessage = message;
    if (this.taskPushed && this.hasHistoryApi() && typeof window.history.back === 'function') {
      this.taskPushed = false;
      this.leaving = true;
      window.history.back();
      return;
    }
    this.showCard();
  },

  showCard() {
    this.view = 'card';
    this.taskSnapshot = null;
    this.leaving = false;
    this.render();
    this.scrollToY(this.cardScroll || 0);
    const message = this.pendingMessage;
    this.pendingMessage = null;
    if (message && message.text) this.message(message.text, message.kind);
  },

  /** Browser-Zurück/-Vor. Ungespeicherte Eingaben: Eintrag wiederherstellen und in der Seite fragen. */
  onPopState(event) {
    if (!this.sectionVisible()) return;
    const task = event && event.state && event.state.contractTask;
    if (this.view !== 'card' && !task) {
      if (!this.leaving && this.isDirty()) {
        const open = this.view;
        window.history.pushState({ contractTask: open, vertrag_id: this.selectedId }, '', '#vertrag-' + open);
        this.taskPushed = true;
        this.confirmDiscard().then(discard => { if (discard) this.leaveTask(); });
        return;
      }
      this.taskPushed = false;
      this.showCard();
      return;
    }
    if (task && this.view === 'card' && String(event.state.vertrag_id) === String(this.selectedId) && this.taskAvailable(task, this.current())) {
      this.cardScroll = this.scrollTop();
      this.view = task;
      this.taskPushed = true;
      this.render();
      this.enterTask();
    }
  },

  /**
   * Neu laden nach frischen Daten (index.html): In einer Aufgabenansicht mit Eingaben nichts
   * neu aufbauen, damit nichts verloren geht.
   */
  refresh() {
    if (this.isDirty()) return;
    this.render();
    if (this.view !== 'card') this.taskSnapshot = this.formState();
  },

  /** „bis zum 3. Werktag des Monats“ / „bis zum 15. des Monats“. */
  deadlineText(contract) {
    const type = contract.zahlungsziel_typ || 'WERKTAG';
    const value = contract.zahlungsziel_wert || (type === 'WERKTAG' ? 3 : 1);
    return type === 'KALENDERTAG' ? `bis zum ${value}. des Monats` : `bis zum ${value}. Werktag des Monats`;
  },

  /** Nächste geplante und zuletzt wirksame Änderung für die Vertragskarte. */
  changeSummary(history) {
    const rows = (history || []).filter(row => contractService.historyStatus(row) !== 'STORNIERT');
    const day = row => contractService.dayKey(row.wirksam_ab) || contractService.dayKey(row.erfasst_am);
    const planned = rows.filter(row => contractService.historyStatus(row) === 'GEPLANT')
      .sort((a, b) => day(a).localeCompare(day(b)))[0] || null;
    // „Letzte Mietänderung“: nur Einträge, die einen Betrag geändert haben (keine reinen Vertragsdaten).
    const effective = rows.filter(row => contractService.historyStatus(row) === 'WIRKSAM' && contractService.rentRowChangesAmount(row))
      .sort((a, b) => day(b).localeCompare(day(a)) || String(b.erfasst_am || '').localeCompare(String(a.erfasst_am || '')))[0] || null;
    const describe = row => {
      if (!row) return '';
      const after = contractService.parseSnapshot(row.nachher_json) || {};
      const amount = after.soll_gesamt !== undefined && after.soll_gesamt !== '' ? ` · Gesamtmiete ${this.euro(after.soll_gesamt)}` : '';
      return `${contractService.rentArtLabel(row.art)} ab ${contractService.german(day(row))}${amount}`;
    };
    return { planned: describe(planned), effective: describe(effective) };
  },

  periodLabel(contract) {
    const end = contractService.dayKey(contract.end_datum);
    return `Vertrag ab ${this.startLabel(contract)}${end ? ' bis ' + contractService.german(end) : ''}`;
  },

  renderCard(ctx) {
    const { contract, contracts, objectId, objectIds, objectContracts, unitIds, unitContracts, history, schemaReady, tenant } = ctx;
    const link = (name, label) => {
      try {
        const url = contractService.documentUrl(contract[name]);
        return url ? `<a href="${this.escape(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : '';
      } catch (error) { return `<span>${label}: ungültiger Link</span>`; }
    };
    const changes = this.changeSummary(history);
    const active = contractService.isCurrentlyActive(contract);
    const fact = (label, value) => value === '' || value === undefined || value === null ? ''
      : `<div><dt>${label}</dt><dd>${value}</dd></div>`;
    const kaution = contractService.blank(contract.kaution_soll) ? '' : this.escape(this.euro(contract.kaution_soll));
    const documents = [link('vertragsdokument_url', 'Mietvertrag öffnen'), link('sondervereinbarungen_url', 'Sondervereinbarungen öffnen')].filter(Boolean).join(' ');
    const tasks = Object.keys(this.TASKS).filter(task => this.taskAvailable(task, contract)).map(task => {
      const definition = this.TASKS[task];
      const count = task === 'history' && history.length ? ` (${history.length})` : '';
      const hint = task === 'rent' && contract.erhoehungs_typ === 'Index'
        ? 'Neue Nebenkosten ab einem Datum oder Korrektur eines Tippfehlers' : definition.hint;
      return `<button type="button" class="contract-task-button" data-task="${task}" onclick="contractUiService.openTask(this.dataset.task)">
          <span class="contract-task-label">${this.escape(definition.label + count)}</span>
          <span class="contract-task-hint">${this.escape(hint)}</span>
        </button>`;
    }).join('');
    return `
      ${this.renderRentIncreaseGlobalReminder(contracts)}
      <div id="contract-editor" class="contract-fields contract-editor-anchor" tabindex="-1">
        ${typeof searchSelect !== 'undefined' ? `<div class="contract-search">${searchSelect.render({
          id: 'contract-search', label: 'Vertrag suchen',
          placeholder: 'Mieter, Wohnung, Objekt oder Vertrags-ID …',
          options: this.contractSearchOptions(contracts),
          onSelect: value => this.openContract(value)
        })}</div>` : ''}
        <label>Objekt<select id="contract-object-selector" onchange="contractUiService.selectObject(this.value)">${objectIds.map(id => {
          const label = this.objectLabel(id);
          return `<option value="${this.escape(id)}" ${id === objectId ? 'selected' : ''}>${this.escape(label)}</option>`;
        }).join('')}</select></label>
        <label>Wohnung / Einheit<select id="contract-unit-selector" onchange="contractUiService.selectUnit(this.value)">${unitIds.map(id => {
          const row = objectContracts.find(item => String(item.einheit_id) === id);
          return `<option value="${this.escape(id)}" ${id === String(contract.einheit_id) ? 'selected' : ''}>${this.escape(this.unitLabel(row))}</option>`;
        }).join('')}</select></label>
        <label>Mieter · Vertrag ab<select id="contract-tenancy-selector" onchange="contractUiService.selectedId=this.value; contractUiService.render()">${unitContracts.map(row =>
          `<option value="${this.escape(row.vertrag_id)}" ${String(row.vertrag_id) === this.selectedId ? 'selected' : ''}>${this.escape(this.tenantLabel(row))} · ab ${this.escape(this.startLabel(row))}</option>`
        ).join('')}</select></label>
      </div>
      ${!this.unit(contract) ? '<p role="status">Dieser Vertrag verweist auf eine nicht mehr vorhandene Einheit. Bitte die Zuordnung in den Stammdaten klären.</p>' : ''}
      <article id="contract-card" class="contract-card" aria-labelledby="contract-card-title">
        <div class="contract-card-head">
          <h3 id="contract-card-title">${this.escape(tenant)}</h3>
          <span class="contract-card-state ${active ? 'is-active' : 'is-inactive'}">${active ? 'Läuft' : 'Beendet oder künftig'}</span>
        </div>
        <p class="contract-card-sub">${this.escape(this.objectLabel(objectId))} · ${this.escape(this.unitLabel(contract))} · ${this.escape(this.periodLabel(contract))}</p>
        <dl class="contract-card-facts">
          ${fact('Miete heute', `<strong>${this.escape(this.euro(contract.soll_gesamt))}</strong> <span class="contract-card-detail">${this.escape(this.euro(contract.soll_kaltmiete))} kalt + ${this.escape(this.euro(contract.soll_nebenkosten))} Nebenkosten</span>`)}
          ${fact('Nächste Änderung', changes.planned ? `<strong>${this.escape(changes.planned)}</strong>` : 'keine geplant')}
          ${fact('Letzte Mietänderung', changes.effective ? this.escape(changes.effective) : 'keine dokumentiert')}
          ${fact('Besonderheiten', contractService.blank(contract.vertrag_hinweis) ? '' : this.escape(contract.vertrag_hinweis))}
        </dl>
        <dl class="contract-card-facts contract-card-facts-small">
          ${fact('Mieteingang', this.escape(this.deadlineText(contract)))}
          ${fact('Mietmodell', this.escape(contract.mietmodell || 'nicht hinterlegt'))}
          ${fact('Erhöhung', this.escape(contract.erhoehungs_typ || 'nicht hinterlegt'))}
          ${fact('Kaution', kaution)}
        </dl>
        ${documents ? `<div class="contract-documents">${documents}</div>` : ''}
      </article>
      ${!schemaReady ? '<p class="contract-notice">Speichern ist noch nicht freigeschaltet: Die Vertrags-Erweiterung muss zuerst im Backend eingerichtet werden. Die Indexvorschau kannst du bereits ausprobieren.</p>' : ''}
      <div class="contract-tasks" role="group" aria-label="Aufgaben zu diesem Vertrag">${tasks}</div>
      ${ctx.rentIncreaseOverview}`;
  },

  /** Kopf jeder Aufgabenansicht: Zurück, Kontext im Titel, Mieter und Vertragsperiode darunter. */
  renderTaskHead(ctx) {
    const { contract, objectId, tenant } = ctx;
    return `<div class="contract-task-head">
        <button type="button" class="contract-back" onclick="contractUiService.back()" aria-label="Zurück zur Vertragsseite">‹ Zurück</button>
        <div>
          <h3 id="contract-task-title" tabindex="-1">${this.escape(this.objectLabel(objectId))} · ${this.escape(this.unitLabel(contract))} · ${this.escape(this.TASKS[this.view].label)}</h3>
          <p class="contract-task-context">${this.escape(tenant)} · ${this.escape(this.periodLabel(contract))}</p>
        </div>
      </div>`;
  },

  renderTask(ctx) {
    const { contract, objectId, history, schemaReady } = ctx;
    let body = '';
    if (this.view === 'edit') body = this.renderEditForm(ctx);
    else if (this.view === 'index') body = this.renderIndexAdjustment(contract, schemaReady);
    else if (this.view === 'rent') body = this.renderRentChangeSection(contract, schemaReady);
    else if (this.view === 'tenant') body = typeof contractCreateUiService !== 'undefined' ? contractCreateUiService.renderSection(objectId, contract.einheit_id) : '';
    else if (this.view === 'history') body = this.renderRentHistory(history);
    return `<section id="contract-task" class="contract-task contract-task-${this.view}" aria-labelledby="contract-task-title">
        ${this.renderTaskHead(ctx)}
        ${!schemaReady && this.view !== 'history' && this.view !== 'tenant' ? '<p class="contract-notice">Speichern ist noch nicht freigeschaltet: Die Vertrags-Erweiterung muss zuerst im Backend eingerichtet werden.</p>' : ''}
        ${body}
      </section>`;
  },

  renderEditForm(ctx) {
    const { contract, schemaReady } = ctx;
    const input = (name, label, type = 'text') => `<label>${label}<input id="contract-${name}" type="${type}" ${type === 'number' ? 'step="0.01" min="0"' : ''} value="${this.escape(contract[name] === undefined ? '' : contract[name])}"></label>`;
    const select = (name, label, options) => `<label>${label}<select id="contract-${name}">${[''].concat(options).map(option => `<option value="${this.escape(option)}" ${contract[name] === option ? 'selected' : ''}>${this.escape(option || 'Nicht hinterlegt')}</option>`).join('')}</select></label>`;
    const standardSeries = typeof vpiService !== 'undefined' ? vpiService.seriesLabel : 'VPI Deutschland 2020=100';
    const deadlineType = contract.zahlungsziel_typ || 'WERKTAG';
    const deadlineValue = contract.zahlungsziel_wert || (deadlineType === 'WERKTAG' ? 3 : 1);
    return `<form id="contract-form" novalidate onsubmit="event.preventDefault(); contractUiService.save(false)">
        <div class="contract-fields">
          ${select('mietmodell', 'Mietmodell', ['Pauschal', 'Warmmiete', 'Kalt+NK'])}
          ${select('erhoehungs_typ', 'Erhöhungstyp', ['Normal', 'Staffel', 'Index'])}
          <label>Mieteingang spätestens am<select id="contract-zahlungsziel_typ">
            <option value="WERKTAG" ${deadlineType === 'WERKTAG' ? 'selected' : ''}>Werktag des Monats</option>
            <option value="KALENDERTAG" ${deadlineType === 'KALENDERTAG' ? 'selected' : ''}>Kalendertag des Monats</option>
          </select></label>
          <label><span id="contract-zahlungsziel_wert-label">${this.deadlineLabel(deadlineType)}</span><input id="contract-zahlungsziel_wert" type="number" min="1" max="${deadlineType === 'KALENDERTAG' ? 31 : 23}" step="1" value="${this.escape(deadlineValue)}"></label>
          <p class="contract-field-note">Wochenenden und bundesweite Feiertage werden bei Werktagen übersprungen. Für individuelle Vereinbarungen, zum Beispiel den 15. des Monats, Kalendertag auswählen.</p>
          ${this.rentDisplayInputs(contract)}
          ${input('nk_betriebskosten', 'Davon Betriebskosten (optional)', 'number')}
          ${input('nk_heizung_warmwasser', 'Davon Heizung / Warmwasser (optional)', 'number')}
          ${input('vertragsdokument_url', 'Mietvertrag (HTTPS-Link)', 'url')}
          ${input('sondervereinbarungen_url', 'Sondervereinbarungen (HTTPS-Link)', 'url')}
          ${input('vertrag_hinweis', 'Vertragliche Besonderheiten')}
        </div>
        <section id="contract-index-agreement" ${contract.erhoehungs_typ !== 'Index' ? 'hidden' : ''}>
          <h4>Indexvereinbarung</h4>
          <p class="contract-field-note">Letzte Anpassung: ${contract.letzte_anpassung ? this.escape(this.startLabel({ start_datum: contract.letzte_anpassung })) : 'Keine dokumentiert'}</p>
          <div class="contract-fields">
            ${input('index_basis_monat', 'Bezugsmonat der bisherigen Miete', 'month')}
            ${input('index_basis_wert', 'Verbraucherpreisindex im Bezugsmonat', 'number')}
            ${select('index_reihe', 'Verbraucherpreisindex / Bezugsbasis', [...new Set([standardSeries, contract.index_reihe].filter(Boolean))])}
          </div>
          <p class="contract-field-note">Deutschland · Gesamtindex · unbereinigt · Basis 2020 = 100. Bei der ersten Anpassung zählt der Monat des Mietbeginns; danach die dokumentierte Indexbasis.</p>
          <button class="contract-button-secondary" type="button" onclick="contractUiService.loadIndexValue('basis', true)">Indexwert abrufen</button>
          <p id="contract-index-basis-source" class="contract-field-note" aria-live="polite"></p>
        </section>
        <p>Gesamtmiete: <strong id="contract-total">${uiService.formatDashboardNumber(contract.soll_gesamt)} EUR</strong><span id="contract-nk-hint"></span></p>
        <button class="contract-button-primary" type="submit" ${!schemaReady ? 'disabled aria-describedby="contract-save-reason"' : ''}>Vertragsdaten speichern</button>
        ${!schemaReady ? '<p id="contract-save-reason" class="contract-field-note">Noch nicht eingerichtet – deshalb ist dieser Button deaktiviert.</p>' : ''}
      </form>`;
  },

  renderIndexAdjustment(contract, schemaReady) {
    const basis = contractService.blank(contract.index_basis_wert)
      ? '<p class="contract-notice">Für diesen Vertrag ist noch keine Indexbasis hinterlegt. Bitte zuerst unter „Vertragsdaten bearbeiten“ die Indexvereinbarung eintragen.</p>'
      : `<p class="contract-field-note">Bisherige Indexbasis: ${this.escape(contract.index_basis_monat || '–')} · Indexstand ${this.escape(contract.index_basis_wert)} · ${this.escape(contract.index_reihe || '')}</p>`;
    return `<section id="contract-index-adjustment" class="contract-index">
        ${basis}
        <div class="contract-fields">
          <label>Neuer Indexmonat<input id="contract-index_neu_monat" type="month"></label>
          <label>Neuer Indexstand<input id="contract-index_neu_wert" type="number" min="0" step="0.01"></label>
          <label>Zugang der Erklärung<input id="contract-zugang_datum" type="date"></label>
          <label>Wirksam ab<input id="contract-wirksam_ab" type="date"></label>
          <label>Erklärung (HTTPS-Link)<input id="contract-erklaerung_url" type="url"></label>
        </div>
        <button class="contract-button-secondary" type="button" onclick="contractUiService.loadIndexValue('neu', true)">Neuen Indexwert abrufen</button>
        <p id="contract-index-neu-source" class="contract-field-note" aria-live="polite"></p>
        <button class="contract-button-primary" type="button" onclick="contractUiService.preview()">Indexvorschau berechnen</button>
        <p id="contract-index-preview" aria-live="polite"></p>
        <label class="contract-checkbox"><input id="contract-textform_bestaetigt" type="checkbox"> Die Erklärung mit Indexänderung und Mietbetrag wurde dem Mieter in Textform zugestellt.</label>
        <label class="contract-checkbox"><input id="contract-bestaetigt" type="checkbox"> Ich bestätige die Übernahme der neuen Miete ab dem angegebenen Wirksamkeitsdatum.</label>
        <p class="contract-field-note">Das Anhaken allein ändert keine Miete. Erst der folgende Button übernimmt und dokumentiert die Anpassung.</p>
        <button class="contract-button-primary" type="button" onclick="contractUiService.save(true)" ${!schemaReady ? 'disabled' : ''}>Dokumentierte Anpassung übernehmen</button>
      </section>`;
  },

  renderInner() {
    this.renderVersion++;
    const output = document.getElementById('contracts-output');
    const contracts = (dataService.state.vertraege || []).filter(row => row.vertrag_id !== '' && row.vertrag_id != null && row.einheit_id);
    if (!contracts.length) {
      output.innerHTML = '<p>Vertragsdaten noch nicht geladen. Bitte nach dem Laden erneut öffnen.</p>';
      return;
    }
    const contract = this.current() || contracts.find(row => this.objectId(row) === 'Ra-HS-29') || contracts[0];
    this.selectedId = String(contract.vertrag_id);
    if (!this.view || (this.view !== 'card' && !this.taskAvailable(this.view, contract))) this.view = 'card';
    const objectId = this.objectId(contract);
    const objectContracts = contracts.filter(row => this.objectId(row) === objectId);
    const ctx = {
      contract, contracts, objectId,
      tenant: this.tenantLabel(contract),
      objectIds: [...new Set(contracts.map(row => this.objectId(row)))],
      objectContracts,
      unitIds: [...new Set(objectContracts.map(row => String(row.einheit_id)))],
      unitContracts: objectContracts.filter(row => String(row.einheit_id) === String(contract.einheit_id)),
      history: (dataService.state.mietanpassungen || []).filter(row => String(row.vertrag_id) === this.selectedId),
      schemaReady: contractService.fields.every(field => Object.prototype.hasOwnProperty.call(contract, field)),
      rentIncreaseOverview: ''
    };
    this.loadedSnapshot = contractService.snapshot(contract);
    if (this.view === 'card') ctx.rentIncreaseOverview = this.renderRentIncreaseOverview(objectContracts);
    output.innerHTML = `
      ${this.view === 'card' ? this.renderCard(ctx) : this.renderTask(ctx)}
      <div class="contract-status-box">
        <p id="contract-message" class="contract-status" role="status" onclick="this.textContent=''"></p>
        <button type="button" class="contract-status-close" aria-label="Meldung schließen" onclick="document.getElementById('contract-message').textContent=''">✕</button>
      </div>`;
    if (this.view === 'card' && typeof searchSelect !== 'undefined') searchSelect.attach('contract-search');
    if (this.view === 'edit') this.afterEditRender(contract);
    if (this.view === 'index') this.afterIndexRender();
    if (this.view === 'rent') this.afterRentChangeRender();
    if (this.view === 'tenant' && typeof contractCreateUiService !== 'undefined') contractCreateUiService.afterRender();
  },

  afterEditRender(contract) {
    ['soll_kaltmiete', 'soll_nebenkosten', 'nk_betriebskosten', 'nk_heizung_warmwasser'].forEach(name => {
      this.field(name).addEventListener('input', () => this.updateTotals());
    });
    this.updateTotals();
    this.field('erhoehungs_typ').addEventListener('change', () => this.updateIndexVisibility());
    this.field('zahlungsziel_typ').addEventListener('change', () => this.updateDeadlineField());
    this.field('index_basis_monat').addEventListener('change', () => {
      this.field('index_basis_wert').value = '';
      this.loadIndexValue('basis', true);
    });
    this.field('index_basis_wert').addEventListener('input', () => {
      this.indexRequests.basis = (this.indexRequests.basis || 0) + 1;
      document.getElementById('contract-index-basis-source').textContent = 'Manuell eingetragener Wert – bitte gegen die Quelle prüfen.';
    });
    if (contract.index_basis_wert !== '' && contract.index_basis_wert != null) {
      this.field('index_basis_monat').readOnly = true;
      this.field('index_basis_wert').readOnly = true;
    }
    if (contract.erhoehungs_typ === 'Index') this.initializeIndexBasis();
  },

  afterIndexRender() {
    this.field('index_neu_monat').addEventListener('change', () => {
      this.field('index_neu_wert').value = '';
      this.loadIndexValue('neu', true);
    });
    this.field('index_neu_wert').addEventListener('input', () => {
      this.indexRequests.neu = (this.indexRequests.neu || 0) + 1;
      document.getElementById('contract-index-neu-source').textContent = 'Manuell eingetragener Wert – bitte gegen die Quelle prüfen.';
    });
  },

  updateIndexVisibility() {
    const hidden = this.field('erhoehungs_typ').value !== 'Index';
    const agreement = document.getElementById('contract-index-agreement');
    if (agreement) agreement.hidden = hidden;
    if (!hidden) this.initializeIndexBasis();
  },

  initializeIndexBasis() {
    if (typeof vpiService === 'undefined' || !this.field('index_reihe')) return;
    if (!this.field('index_reihe').value) this.field('index_reihe').value = vpiService.seriesLabel;
    if (!this.field('index_basis_monat').value && !this.field('index_basis_wert').value && !this.current().letzte_anpassung && this.current().start_datum) {
      try { this.field('index_basis_monat').value = contractService.iso(contractService.date(this.current().start_datum)).slice(0, 7); }
      catch (error) { return; }
    }
    if (!this.field('index_basis_wert').value && this.field('index_basis_monat').value) this.loadIndexValue('basis');
  },

  async loadIndexValue(kind, replace = false) {
    if (typeof vpiService === 'undefined') return;
    const monthField = kind === 'basis' ? 'index_basis_monat' : 'index_neu_monat';
    const valueField = kind === 'basis' ? 'index_basis_wert' : 'index_neu_wert';
    const status = document.getElementById('contract-index-' + kind + '-source');
    const month = this.field(monthField).value;
    const originalValue = this.field(valueField).value;
    const version = this.renderVersion;
    const request = (this.indexRequests[kind] || 0) + 1;
    this.indexRequests[kind] = request;
    if (!month || (!replace && originalValue)) return;
    const stillCurrent = () => this.renderVersion === version && this.indexRequests[kind] === request &&
      this.field(monthField).value === month && this.field(valueField).value === originalValue;
    try {
      const series = this.field('index_reihe') ? this.field('index_reihe').value : this.current().index_reihe;
      if (series && series !== vpiService.seriesLabel) throw new Error('Automatischer Abruf ist nur für VPI Deutschland 2020=100 verfügbar.');
      if (kind === 'basis' && this.current().index_basis_wert !== '' && this.current().index_basis_wert != null) {
        throw new Error('Die gespeicherte Indexbasis bleibt erhalten. Eine Änderung benötigt eine dokumentierte Anpassung.');
      }
      status.textContent = 'Offizieller Indexwert wird geladen …';
      const result = await vpiService.load(month);
      if (!stillCurrent()) return;
      this.field(valueField).value = String(result.value);
      // Automatisch nachgeladener Wert ist keine Eingabe: zählt nicht als „ungespeichert“.
      if (!replace && this.view !== 'card' && this.taskSnapshot !== null) this.taskSnapshot = this.formState();
      status.innerHTML = `Quelle: <a href="${this.escape(result.source)}" target="_blank" rel="noopener noreferrer">Bundesbank · Destatis-Daten · ${this.escape(result.month)}</a>`;
    } catch (error) {
      if (stillCurrent()) status.textContent = error.name === 'AbortError' ? 'Indexabruf hat zu lange gedauert. Bitte erneut versuchen.' : error.message;
    }
  },

  updateTotals() {
    try {
      const cold = contractService.number(this.field('soll_kaltmiete').value, 'Kaltmiete');
      const costs = contractService.number(this.field('soll_nebenkosten').value, 'Nebenkosten');
      document.getElementById('contract-total').textContent = uiService.formatDashboardNumber(contractService.money(cold + costs)) + ' EUR';
      const operating = this.field('nk_betriebskosten').value;
      const heating = this.field('nk_heizung_warmwasser').value;
      document.getElementById('contract-nk-hint').textContent = operating !== '' && heating !== '' &&
        Math.abs(Number(operating) + Number(heating) - costs) > 0.009 ? ' · Aufschlüsselung weicht von Nebenkosten gesamt ab.' : '';
    } catch (error) { document.getElementById('contract-total').textContent = 'Unvollständig'; }
  },

  indexInput() {
    return ['index_neu_monat', 'index_neu_wert', 'zugang_datum', 'wirksam_ab', 'erklaerung_url'].reduce((input, key) => {
      input[key] = this.field(key).value;
      return input;
    }, { index_reihe: this.current().index_reihe,
      textform_bestaetigt: this.field('textform_bestaetigt').checked, bestaetigt: this.field('bestaetigt').checked });
  },

  preview() {
    try {
      const draft = { ...this.current() };
      // Die Indexanpassung ist eine eigene Ansicht: Werte der Vereinbarung kommen dann aus dem Vertrag.
      ['erhoehungs_typ', 'soll_kaltmiete', 'soll_nebenkosten', 'index_basis_monat', 'index_basis_wert', 'index_reihe'].forEach(key => {
        const element = this.field(key);
        if (element) draft[key] = element.value;
      });
      const input = { ...this.indexInput(), index_reihe: draft.index_reihe };
      const result = contractService.previewIndex(draft, input, this.unit(this.current()));
      document.getElementById('contract-index-preview').textContent =
        `${uiService.formatDashboardNumber(result.prozent)} % · Nettokaltmiete ${uiService.formatDashboardNumber(result.kalt_neu)} EUR · Gesamt ${uiService.formatDashboardNumber(result.gesamt_neu)} EUR · frühestens ${result.fruehestens_ab}${result.zugang_angenommen ? ' (bei Zugang heute)' : ''}`;
    } catch (error) {
      formFeedback.fromError(error, field => this.fieldForError(field));
      document.getElementById('contract-index-preview').textContent = error.message;
    }
  },

  async save(isIndex) {
    if (this.busy) return;
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.message(staleBlock, 'info'); return; }
    try {
      const current = this.current();
      // Nur sichtbare, aktive Felder prüfen: Die Indexvereinbarung zählt nur beim Erhöhungstyp „Index“.
      const indexActive = (this.field('erhoehungs_typ') || {}).value === 'Index';
      const numberKeys = isIndex ? ['index_neu_wert']
        : ['nk_betriebskosten', 'nk_heizung_warmwasser', 'zahlungsziel_wert']
          .concat(indexActive ? ['index_basis_wert'] : []);
      const unreadable = formFeedback.unreadableNumbers(numberKeys.map(key => ({ element: this.field(key), label: contractService.fieldLabels[key] || key })));
      if (!this.reportInvalid(unreadable)) return;
      const data = isIndex ? this.indexInput() : contractService.diff(current, this.withDeadlineDefaults(current, contractService.editable.reduce((values, key) => {
        values[key] = this.field(key).value;
        return values;
      }, {})));
      if (!isIndex && !Object.keys(data).length) { this.message('Keine Änderungen zu speichern.', 'info'); return; }
      if (!this.reportInvalid(this.saveProblems(isIndex))) return;
      if (isIndex) contractService.prepareIndex(current, data, this.unit(current));
      else contractService.preparePatch(current, data);
      const pendingKey = this.writeKey();
      const token = typeof pendingKey === 'string' ? pendingKey : await pendingKey;
      if (!token) { this.notUnlockedMessage(); return; }
      this.busy = true;
      this.message('Wird gespeichert ...', 'info');
      const result = await cloudService.saveContract({ typ: isIndex ? 'INDEX_ANWENDEN' : 'VERTRAG_AKTUALISIEREN',
        vertrag_id: current.vertrag_id, erwarteter_stand: this.loadedSnapshot, data, token });
      const index = dataService.state.vertraege.findIndex(row => String(row.vertrag_id) === String(current.vertrag_id));
      dataService.state.vertraege[index] = result.vertrag;
      dataService.state.view_aktive_mieter.forEach(row => {
        if (String(row.vertrag_id) === String(current.vertrag_id)) row.soll_gesamt = result.vertrag.soll_gesamt;
      });
      dataService.state.mietanpassungen.push(result.anpassung);
      const done = isIndex ? 'Indexanpassung' : 'Vertragsdaten';
      this.finishTask(result.view_warning
        ? `✓ ${done} gespeichert. Mieteransicht konnte noch nicht aktualisiert werden.`
        : `✓ ${done} gespeichert und im Verlauf dokumentiert.`);
    } catch (error) {
      if (this.keyRejected(error)) return;
      const fieldShown = formFeedback.fromError(error, field => this.fieldForError(field));
      this.message(error.message, 'error', { fieldShown });
    }
    finally { this.busy = false; }
  },

  // ------------------------------------------------------------ Miete ändern (P6.8a)

  /** Nettokaltmiete und Nebenkosten nur anzeigen; geändert wird im Bereich „Miete ändern“. */
  rentDisplayInputs(contract) {
    const field = (name, label) => `<label>${label}<input id="contract-${name}" type="text" inputmode="decimal" readonly aria-describedby="contract-rent-readonly-note" value="${this.escape(contract[name] === undefined ? '' : contract[name])}"></label>`;
    return `${field('soll_kaltmiete', 'Nettokaltmiete (EUR)')}
          ${field('soll_nebenkosten', 'Nebenkosten gesamt (EUR)')}
          <p id="contract-rent-readonly-note" class="contract-field-note">Nettokaltmiete und Nebenkosten ändern sich nur über „Miete oder Nebenkosten ändern“ auf der Vertragsseite, mit Datum „gilt ab“ oder als Korrektur.</p>`;
  },

  rentField(name) { return document.getElementById('rent-' + name); },

  /** Feld zu einem Fehler aus „Miete ändern“ (rent-*). */
  rentFieldForError(field) { return this.rentField(field); },

  rentChangeMode() {
    const checked = typeof document.querySelector === 'function' ? document.querySelector('input[name="rent-change-mode"]:checked') : null;
    return checked && checked.value === 'KORREKTUR' ? 'KORREKTUR' : 'NEU';
  },

  euro(value) { return uiService.formatDashboardNumber(value) + ' EUR'; },

  renderRentChangeSection(contract, schemaReady) {
    const stage = contractService.currentRentStage(contract, dataService.state.mietanpassungen || []);
    const stageLabel = stage ? 'seit ' + contractService.german(stage.date) : 'seit Mietbeginn';
    const value = name => this.escape(contract[name] === undefined ? '' : contract[name]);
    // Indexmiete: Die Kaltmiete ändert sich nur über die Indexanpassung (Backend prüft das ebenso).
    const indexRent = contract.erhoehungs_typ === 'Index';
    return `<section id="contract-rent-change" class="contract-rent-change">
        <form id="rent-change-form" novalidate onsubmit="event.preventDefault(); contractUiService.saveRentChange()">
          <fieldset class="rent-change-mode">
            <legend>Art der Änderung</legend>
            <label class="contract-checkbox"><input type="radio" name="rent-change-mode" value="NEU" checked onchange="contractUiService.updateRentChangeMode()"> Neue Miete ab</label>
            <label class="contract-checkbox"><input type="radio" name="rent-change-mode" value="KORREKTUR" onchange="contractUiService.updateRentChangeMode()"> Korrektur (Tippfehler)</label>
          </fieldset>
          <p id="rent-change-mode-note" class="contract-field-note"></p>
          <div class="contract-fields">
            <label>Nettokaltmiete (EUR)<input id="rent-soll_kaltmiete" type="number" min="0" step="0.01" value="${value('soll_kaltmiete')}"${indexRent ? ' data-index-locked aria-describedby="rent-kalt-index-note"' : ''}>${indexRent ? '<span id="rent-kalt-index-note" class="contract-field-note" data-rent-mode="NEU">Bei einer Indexmiete ändert sich die Nettokaltmiete nur über „Indexanpassung“. Hier lassen sich die Nebenkosten ändern.</span>' : ''}</label>
            <label>Nebenkosten gesamt (EUR)<input id="rent-soll_nebenkosten" type="number" min="0" step="0.01" value="${value('soll_nebenkosten')}"></label>
            <label data-rent-mode="NEU">Gilt ab<input id="rent-wirksam_ab" type="date" value="${this.escape(contractService.nextMonthStart())}"></label>
            <label data-rent-mode="NEU">Erhöhungsschreiben (HTTPS-Link, optional)<input id="rent-erklaerung_url" type="url" placeholder="https://"></label>
            <label data-rent-mode="NEU">Zugang beim Mieter (optional)<input id="rent-zugang_datum" type="date"></label>
            <label><span id="rent-grund-label">Grund (optional)</span><input id="rent-grund" type="text" maxlength="500" placeholder="z. B. Grundsteuer 2027"></label>
          </div>
          <p class="contract-field-note">Geltende Miete ${this.escape(stageLabel)}: ${this.escape(this.euro(contract.soll_kaltmiete))} kalt + ${this.escape(this.euro(contract.soll_nebenkosten))} Nebenkosten.</p>
          <p id="rent-change-preview" class="rent-change-preview" aria-live="polite"></p>
          <label id="rent-rueckwirkend-row" class="contract-checkbox" hidden><input id="rent-rueckwirkend_bestaetigt" type="checkbox"> Ich habe die Auswirkung auf die vergangenen Monate geprüft und bestätige die rückwirkende Änderung.</label>
          <button class="contract-button-primary" type="submit" ${!schemaReady ? 'disabled' : ''}>Änderung speichern</button>
        </form>
      </section>`;
  },

  afterRentChangeRender() {
    if (!this.rentField('wirksam_ab')) return;
    ['soll_kaltmiete', 'soll_nebenkosten', 'wirksam_ab', 'grund'].forEach(name => {
      const element = this.rentField(name);
      if (element && typeof element.addEventListener === 'function') element.addEventListener('input', () => this.updateRentChangePreview());
      if (element && typeof element.addEventListener === 'function') element.addEventListener('change', () => this.updateRentChangePreview());
    });
    this.updateRentChangeMode();
  },

  /** Indexmiete: Kaltmiete bei „Neue Miete ab“ gesperrt und auf dem geltenden Wert; Korrektur bleibt möglich. */
  isIndexRentLocked(mode = this.rentChangeMode()) {
    const contract = this.current();
    return Boolean(contract && contract.erhoehungs_typ === 'Index' && mode !== 'KORREKTUR');
  },

  updateRentChangeMode() {
    const mode = this.rentChangeMode();
    const cold = this.rentField('soll_kaltmiete');
    if (cold && this.current() && this.current().erhoehungs_typ === 'Index') {
      const locked = this.isIndexRentLocked(mode);
      cold.readOnly = locked;
      if (locked) cold.value = String(this.current().soll_kaltmiete ?? '');
    }
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('[data-rent-mode]').forEach(element => { element.hidden = element.dataset.rentMode !== mode; });
    }
    const reasonLabel = document.getElementById('rent-grund-label');
    if (reasonLabel) reasonLabel.textContent = mode === 'KORREKTUR' ? 'Grund der Korrektur' : 'Grund (optional)';
    const reason = this.rentField('grund');
    if (reason) reason.placeholder = mode === 'KORREKTUR' ? 'z. B. Tippfehler bei der Erfassung' : 'z. B. Grundsteuer 2027';
    const note = document.getElementById('rent-change-mode-note');
    if (note) {
      note.textContent = mode === 'KORREKTUR'
        ? 'Für einen falsch erfassten Betrag: Der richtige Betrag gilt für denselben Zeitraum wie der falsche. Es entsteht kein neuer Mietwechsel; der Grund wird im Verlauf dokumentiert.'
        : 'Für eine Erhöhung oder Senkung der Miete oder nur der Nebenkosten (z. B. höhere Grundsteuer): Die neuen Beträge gelten ab dem eingetragenen Tag. Liegt er in der Zukunft, wird die Änderung geplant und an diesem Tag automatisch übernommen. Ein Tag mitten im Monat zählt in der Soll-Übersicht ab dem Folgemonat.';
    }
    this.updateRentChangePreview();
  },

  /** Eingaben des Bereichs „Miete ändern“. */
  rentChangeInput() {
    const value = name => (this.rentField(name) || {}).value || '';
    const mode = this.rentChangeMode();
    const input = { aktion: mode, soll_kaltmiete: value('soll_kaltmiete'), soll_nebenkosten: value('soll_nebenkosten'), grund: value('grund') };
    if (this.isIndexRentLocked(mode)) input.soll_kaltmiete = String(this.current().soll_kaltmiete ?? '');
    if (mode !== 'KORREKTUR') {
      input.wirksam_ab = value('wirksam_ab');
      input.erklaerung_url = value('erklaerung_url');
      input.zugang_datum = value('zugang_datum');
      input.rueckwirkend_bestaetigt = Boolean((this.rentField('rueckwirkend_bestaetigt') || {}).checked);
    }
    return input;
  },

  /** Vorschau: geplant, sofort oder rückwirkend mit betroffenen Monaten und Differenz. */
  updateRentChangePreview() {
    const preview = document.getElementById('rent-change-preview');
    const retroRow = document.getElementById('rent-rueckwirkend-row');
    if (!preview) return null;
    const contract = this.current();
    const input = this.rentChangeInput();
    let text = '';
    let retroactive = false;
    try {
      const amounts = contractService.rentAmounts(input.soll_kaltmiete, input.soll_nebenkosten);
      const total = this.euro(contractService.money(amounts.soll_kaltmiete + amounts.soll_nebenkosten));
      if (contractService.same(amounts.soll_kaltmiete, contract.soll_kaltmiete) && contractService.same(amounts.soll_nebenkosten, contract.soll_nebenkosten)) {
        text = 'Bitte die neuen Beträge eintragen.';
      } else if (input.aktion === 'KORREKTUR') {
        const stage = contractService.currentRentStage(contract, dataService.state.mietanpassungen || []);
        const from = stage ? stage.date : contractService.dayKey(contract.start_datum);
        text = `Korrektur: neue Gesamtmiete ${total}, gilt wie die bisherige Stufe ${from ? 'ab ' + contractService.german(from) : 'seit Mietbeginn'}.`;
      } else if (input.wirksam_ab) {
        // Dieselben Regeln wie beim Speichern; ein unzulässiger Stichtag erscheint schon hier.
        let prepared;
        try {
          prepared = contractService.prepareRentChange(contract, { ...input, rueckwirkend_bestaetigt: true }, dataService.state.mietanpassungen || []);
        } catch (error) {
          if (error && error.field === 'wirksam_ab') { preview.textContent = error.message; if (retroRow) retroRow.hidden = true; return { text: error.message, retroactive: false, blocked: true }; }
          throw error;
        }
        const effective = prepared.wirksam_ab;
        const today = contractService.iso(contractService.date(new Date()));
        const monthLabel = prepared.soll_monat.split('-').reverse().join('/');
        const costsOnly = prepared.art === 'NEBENKOSTEN';
        const kind = costsOnly ? 'Nebenkostenanpassung' : 'Mietänderung';
        const what = costsOnly ? `neue Nebenkosten ${this.euro(amounts.soll_nebenkosten)} (Gesamtmiete ${total})` : `neue Gesamtmiete ${total}`;
        const midMonth = !effective.endsWith('-01') ? ` Der ${contractService.german(effective)} liegt nicht am Monatsersten: In der Soll-Übersicht gilt die Änderung ab ${monthLabel}.` : '';
        if (effective > today) {
          text = `${kind} geplant: ${what} ab ${contractService.german(effective)}. Bis dahin bleibt der bisherige Betrag.${midMonth}`;
        } else {
          const impact = contractService.rentChangeImpact(contract, amounts, effective);
          retroactive = effective < today;
          text = retroactive
            ? `${kind} rückwirkend: ${impact.months.length} ${impact.months.length === 1 ? 'Monat ändert' : 'Monate ändern'} sich (${impact.months.map(item => item.split('-').reverse().join('/')).join(', ') || 'keiner'}), je ${this.euro(impact.monthlyDifference)}, zusammen ${this.euro(impact.totalDifference)}. Bitte unten bestätigen.${midMonth}`
            : `${kind} sofort wirksam: ${what} ab heute.${midMonth}`;
        }
        if (!input.erklaerung_url) text += ' Ohne Link zum Schreiben erscheint die Änderung als „Nachweis offen“.';
      }
    } catch (error) { text = ''; }
    preview.textContent = text;
    if (retroRow) retroRow.hidden = !retroactive;
    return { text, retroactive };
  },

  /** Ergebnis von MIETE_AENDERN in den lokalen Stand übernehmen. */
  applyRentChangeResult(contractId, result) {
    const index = dataService.state.vertraege.findIndex(row => String(row.vertrag_id) === String(contractId));
    if (index >= 0 && result.vertrag) dataService.state.vertraege[index] = result.vertrag;
    (dataService.state.view_aktive_mieter || []).forEach(row => {
      if (String(row.vertrag_id) === String(contractId) && result.vertrag) row.soll_gesamt = result.vertrag.soll_gesamt;
    });
    const rows = dataService.state.mietanpassungen || (dataService.state.mietanpassungen = []);
    const existing = rows.findIndex(row => String(row.anpassung_id) === String(result.anpassung.anpassung_id));
    if (existing >= 0) rows[existing] = result.anpassung;
    else rows.push(result.anpassung);
  },

  async saveRentChange() {
    if (this.busy) return;
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.message(staleBlock, 'info'); return; }
    const resolve = field => this.rentFieldForError(field);
    try {
      const current = this.current();
      const unreadable = formFeedback.unreadableNumbers(['soll_kaltmiete', 'soll_nebenkosten']
        .map(key => ({ element: this.rentField(key), label: contractService.fieldLabels[key] })));
      if (!this.reportInvalid(unreadable)) return;
      const data = this.rentChangeInput();
      this.updateRentChangePreview();
      if (data.aktion === 'KORREKTUR') contractService.prepareRentCorrection(current, data, dataService.state.mietanpassungen || []);
      else contractService.prepareRentChange(current, data, dataService.state.mietanpassungen || []);
      const pendingKey = this.writeKey();
      const token = typeof pendingKey === 'string' ? pendingKey : await pendingKey;
      if (!token) { this.notUnlockedMessage(); return; }
      this.busy = true;
      this.message('Wird gespeichert ...', 'info');
      const result = await cloudService.saveRentChange({ typ: 'MIETE_AENDERN', vertrag_id: current.vertrag_id,
        erwarteter_stand: this.loadedSnapshot, data, token });
      this.applyRentChangeResult(current.vertrag_id, result);
      this.finishTask((result.message ? '✓ ' + result.message : '✓ Gespeichert.') + (result.view_warning ? ' Mieteransicht konnte noch nicht aktualisiert werden.' : ''));
    } catch (error) {
      if (this.keyRejected(error)) return;
      const fieldShown = formFeedback.fromError(error, resolve);
      this.message(error.message, 'error', { fieldShown });
    } finally { this.busy = false; }
  },

  /**
   * Stornieren in zwei Schritten direkt in der Verlaufszeile (kein Browser-Dialog: confirm() wird
   * in eingebetteten Browsern teils unterdrückt und bricht dann still ab).
   */
  toggleRentCancel(button, open) {
    const box = button && typeof button.closest === 'function' ? button.closest('.rent-cancel') : null;
    if (!box) return;
    const ask = box.querySelector('.rent-cancel-ask');
    const confirmBox = box.querySelector('.rent-cancel-confirm');
    if (ask) ask.hidden = open;
    if (confirmBox) confirmBox.hidden = !open;
    const focusTarget = open ? box.querySelector('.rent-cancel-yes') : ask;
    if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
  },

  async cancelRentChange(id) {
    if (this.busy) return;
    const staleBlock = dataService.staleWriteBlock ? dataService.staleWriteBlock() : '';
    if (staleBlock) { this.message(staleBlock, 'info'); return; }
    const current = this.current();
    const row = (dataService.state.mietanpassungen || []).find(item => String(item.anpassung_id) === String(id));
    if (!row) return;
    const pendingKey = this.writeKey();
    const token = typeof pendingKey === 'string' ? pendingKey : await pendingKey;
    if (!token) { this.notUnlockedMessage(); return; }
    try {
      this.busy = true;
      this.message('Wird storniert ...', 'info');
      const result = await cloudService.saveRentChange({ typ: 'MIETE_AENDERN', vertrag_id: current.vertrag_id,
        erwarteter_stand: this.loadedSnapshot, data: { aktion: 'STORNO', anpassung_id: row.anpassung_id }, token });
      this.applyRentChangeResult(current.vertrag_id, result);
      this.render();
      this.message('✓ ' + (result.message || 'Storniert.'), 'success');
    } catch (error) {
      if (this.keyRejected(error)) return;
      formFeedback.fromError(error, field => this.rentFieldForError(field));
      this.message(error.message, 'error');
    } finally { this.busy = false; }
  },

  /** Verlauf: Status, „gilt ab“, Nachweis; geplante Änderungen mit „Stornieren“. */
  renderRentHistory(history) {
    if (!history.length) return '<section class="rent-history"><p>Noch keine dokumentierten Änderungen.</p></section>';
    const today = contractService.iso(contractService.date(new Date()));
    const statusLabels = { GEPLANT: 'geplant', WIRKSAM: 'wirksam', STORNIERT: 'storniert' };
    const sorted = history.slice().sort((a, b) => String(b.erfasst_am || '').localeCompare(String(a.erfasst_am || '')));
    const items = sorted.map(row => {
      const before = contractService.parseSnapshot(row.vorher_json) || {};
      const after = contractService.parseSnapshot(row.nachher_json) || {};
      const status = contractService.historyStatus(row);
      const art = String(row.art || '').trim().toUpperCase();
      const date = row.wirksam_ab ? sheetDates.display(row.wirksam_ab, 'date') : sheetDates.display(row.erfasst_am, 'timestamp');
      const due = status === 'GEPLANT' && contractService.dayKey(row.wirksam_ab) && contractService.dayKey(row.wirksam_ab) <= today;
      const proofOpen = ['MIETAENDERUNG', 'NEBENKOSTEN'].includes(art) && status !== 'STORNIERT' && !String(row.erklaerung_url || '').trim();
      const badges = [
        `<span class="rent-history-status rent-history-status-${status.toLowerCase()}">${this.escape(statusLabels[status] || status)}</span>`,
        proofOpen ? '<span class="rent-history-status rent-history-status-proof">Nachweis offen</span>' : ''
      ].join('');
      let link = '';
      try {
        const url = contractService.documentUrl(row.erklaerung_url);
        if (url) link = `<p><a href="${this.escape(url)}" target="_blank" rel="noopener noreferrer">Schreiben öffnen</a>${row.zugang_datum ? ` · zugegangen am ${this.escape(sheetDates.display(row.zugang_datum, 'date'))}` : ''}</p>`;
      } catch (error) { link = ''; }
      const reasonNote = art !== 'KORREKTUR' && String(row.grund || '').trim() ? `<p>Grund: ${this.escape(row.grund)}</p>` : '';
      const corrected = art === 'KORREKTUR' ? `<p>Grund: ${this.escape(row.grund || '–')} · gilt wie die korrigierte Stufe ${row.wirksam_ab ? 'ab ' + this.escape(sheetDates.display(row.wirksam_ab, 'date')) : 'seit Mietbeginn'}</p>` : '';
      const dueNote = due ? '<p class="contract-notice">Der Stichtag ist erreicht, die Änderung wurde aber noch nicht übernommen. Die tägliche Übernahme holt das nach; bitte sonst den Administrator informieren.</p>' : '';
      const cancel = status === 'GEPLANT' && this.canWrite()
        ? `<div class="rent-cancel">
            <button type="button" class="contract-button-tertiary rent-cancel-ask" onclick="contractUiService.toggleRentCancel(this, true)">Stornieren</button>
            <div class="rent-cancel-confirm" role="group" aria-label="Stornieren bestätigen" hidden>
              <p>Geplante Änderung ab ${this.escape(date)} stornieren? Die Zeile bleibt im Verlauf als „storniert“ erhalten.</p>
              <button type="button" class="contract-button-primary rent-cancel-yes" data-anpassung-id="${this.escape(row.anpassung_id)}" onclick="contractUiService.cancelRentChange(this.dataset.anpassungId)">Ja, stornieren</button>
              <button type="button" class="contract-button-secondary" onclick="contractUiService.toggleRentCancel(this, false)">Abbrechen</button>
            </div>
          </div>` : '';
      return `<details${status === 'GEPLANT' ? ' open' : ''}><summary>${this.escape(contractService.rentArtLabel(art))} · ${art === 'KORREKTUR' ? 'erfasst ' + this.escape(sheetDates.display(row.erfasst_am, 'timestamp')) : 'gilt ab ' + this.escape(date)} ${badges}</summary><p>Nettokaltmiete: ${this.escape(before.soll_kaltmiete)} → ${this.escape(after.soll_kaltmiete)} EUR</p><p>Nebenkosten: ${this.escape(before.soll_nebenkosten)} → ${this.escape(after.soll_nebenkosten)} EUR · Gesamt: ${this.escape(after.soll_gesamt)} EUR</p>${corrected}${reasonNote}${link}${dueNote}${cancel}</details>`;
    });
    return `<section class="rent-history">${items.join('')}</section>`;
  }
};
