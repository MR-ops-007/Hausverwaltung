const contractUiService = {
  selectedId: '',
  busy: false,
  renderVersion: 0,
  indexRequests: {},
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
  message(text, kind = 'info') {
    const element = document.getElementById('contract-message');
    if (!element) return;
    const seq = ++this.messageSeq;
    element.textContent = text;
    element.className = 'contract-status contract-status-' + kind;
    if (element.setAttribute) element.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    // Success and info fade out on their own; errors stay until clicked or replaced.
    if (kind !== 'error' && text) {
      setTimeout(() => {
        const current = document.getElementById('contract-message');
        if (current && this.messageSeq === seq) current.textContent = '';
      }, 6000);
    }
  },

  /** Feldmarkierung: gemeinsame Logik in form-feedback.js (UX-2). */
  markInvalid(element, text) { formFeedback.markInvalid(element, text); },

  clearInvalid(element) { formFeedback.clearInvalid(element); },

  /** Markiert alle Probleme und meldet sie; gibt false zurück, wenn etwas fehlt. */
  reportInvalid(problems) {
    if (!problems.length) return true;
    formFeedback.markAll(problems);
    this.message(problems.length === 1 ? problems[0].message || problems[0].text : 'Bitte die markierten Felder prüfen.', 'error');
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
    if (!this.field('token').value) {
      problems.push({ element: this.field('token'), text: 'Zugangsschlüssel eingeben, um zu speichern.',
        message: 'Bitte den Zugangsschlüssel unter „Administratorzugang“ eingeben.' });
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
    this.render();
    const editor = document.getElementById('contract-editor');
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
    this.render();
    this.focusContractEditor();
  },

  focusContractEditor() {
    const focus = () => {
      const anchor = document.getElementById('contract-editor');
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
    ['object-selector-section', 'unit-list-section', 'consumption-dashboard-section', 'payments-section'].forEach(id => {
      document.getElementById(id).style.display = 'none';
    });
    document.getElementById('contracts-section').style.display = 'block';
    uiService.setNavigationState('contracts');
    this.render();
  },

  render() {
    this.renderVersion++;
    const output = document.getElementById('contracts-output');
    const contracts = (dataService.state.vertraege || []).filter(row => row.vertrag_id !== '' && row.vertrag_id != null && row.einheit_id);
    if (!contracts.length) {
      output.innerHTML = '<p>Vertragsdaten noch nicht geladen. Bitte nach dem Laden erneut öffnen.</p>';
      return;
    }
    const contract = this.current() || contracts.find(row => this.objectId(row) === 'Ra-HS-29') || contracts[0];
    this.selectedId = String(contract.vertrag_id);
    const tenant = this.tenantLabel(contract);
    const objectId = this.objectId(contract);
    const objectIds = [...new Set(contracts.map(row => this.objectId(row)))];
    const objectContracts = contracts.filter(row => this.objectId(row) === objectId);
    const unitIds = [...new Set(objectContracts.map(row => String(row.einheit_id)))];
    const unitContracts = objectContracts.filter(row => String(row.einheit_id) === String(contract.einheit_id));
    const input = (name, label, type = 'text') => `<label>${label}<input id="contract-${name}" type="${type}" ${type === 'number' ? 'step="0.01" min="0"' : ''} value="${this.escape(contract[name] === undefined ? '' : contract[name])}"></label>`;
    const select = (name, label, options) => `<label>${label}<select id="contract-${name}">${[''].concat(options).map(option => `<option value="${this.escape(option)}" ${contract[name] === option ? 'selected' : ''}>${this.escape(option || 'Nicht hinterlegt')}</option>`).join('')}</select></label>`;
    const link = (name, label) => {
      try {
        const url = contractService.documentUrl(contract[name]);
        return url ? `<a href="${this.escape(url)}" target="_blank" rel="noopener noreferrer">${label}</a>` : '';
      } catch (error) { return `<span>${label}: ungültiger Link</span>`; }
    };
    const history = (dataService.state.mietanpassungen || []).filter(row => String(row.vertrag_id) === this.selectedId);
    const schemaReady = contractService.fields.every(field => Object.prototype.hasOwnProperty.call(contract, field));
    const standardSeries = typeof vpiService !== 'undefined' ? vpiService.seriesLabel : 'VPI Deutschland 2020=100';
    const deadlineType = contract.zahlungsziel_typ || 'WERKTAG';
    const deadlineValue = contract.zahlungsziel_wert || (deadlineType === 'WERKTAG' ? 3 : 1);
    this.loadedSnapshot = contractService.snapshot(contract);
    const rentIncreaseOverview = this.renderRentIncreaseOverview(objectContracts);
    output.innerHTML = `
      ${this.renderRentIncreaseGlobalReminder(contracts)}
      ${rentIncreaseOverview}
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
      ${typeof contractCreateUiService !== 'undefined' ? contractCreateUiService.renderSection(objectId, contract.einheit_id) : ''}
      ${!this.unit(contract) ? '<p role="status">Dieser Vertrag verweist auf eine nicht mehr vorhandene Einheit. Bitte die Zuordnung in den Stammdaten klären.</p>' : ''}
      <p><strong>${this.escape(tenant)}</strong> · ${contractService.isCurrentlyActive(contract) ? 'Aktiv' : 'Inaktiv'}</p>
      <div class="contract-documents">${link('vertragsdokument_url', 'Mietvertrag öffnen')} ${link('sondervereinbarungen_url', 'Sondervereinbarungen öffnen')}</div>
      ${!schemaReady ? '<p class="contract-notice">Speichern ist noch nicht freigeschaltet: Die Vertrags-Erweiterung muss zuerst im Backend eingerichtet werden. Die Indexvorschau kannst du bereits ausprobieren.</p>' : ''}
      <form id="contract-form" novalidate onsubmit="event.preventDefault(); contractUiService.save(false)">
        <div class="contract-fields">
          ${select('mietmodell', 'Mietmodell', ['Pauschal', 'Warmmiete', 'Kalt+NK'])}
          ${select('erhoehungs_typ', 'Erhöhungstyp', ['Normal', 'Staffel', 'Index'])}
          <label>Mieteingang spätestens am<select id="contract-zahlungsziel_typ">
            <option value="WERKTAG" ${deadlineType === 'WERKTAG' ? 'selected' : ''}>Werktag des Monats</option>
            <option value="KALENDERTAG" ${deadlineType === 'KALENDERTAG' ? 'selected' : ''}>Kalendertag des Monats</option>
          </select></label>
          <label><span id="contract-zahlungsziel_wert-label">${this.deadlineLabel(deadlineType)}</span><input id="contract-zahlungsziel_wert" type="number" min="1" max="${deadlineType === 'KALENDERTAG' ? 31 : 23}" step="1" value="${this.escape(deadlineValue)}"></label>
          <p class="contract-field-note">Wochenenden und bundesweite Feiertage werden bei Werktagen übersprungen. Für individuelle Vereinbarungen, zum Beispiel den 15. des Monats, Kalendertag auswählen.</p>
          ${input('soll_kaltmiete', 'Nettokaltmiete (EUR)', 'number')}
          ${input('soll_nebenkosten', 'Nebenkosten gesamt (EUR) *', 'number')}
          ${input('nk_betriebskosten', 'Davon Betriebskosten (optional)', 'number')}
          ${input('nk_heizung_warmwasser', 'Davon Heizung / Warmwasser (optional)', 'number')}
          ${input('vertragsdokument_url', 'Mietvertrag (HTTPS-Link)', 'url')}
          ${input('sondervereinbarungen_url', 'Sondervereinbarungen (HTTPS-Link)', 'url')}
          ${input('vertrag_hinweis', 'Vertragliche Besonderheiten')}
        </div>
        <section id="contract-index-agreement" ${contract.erhoehungs_typ !== 'Index' ? 'hidden' : ''}>
          <h3>Indexvereinbarung</h3>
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
        <details class="contract-access" ${!schemaReady ? 'hidden' : ''}><summary>Administratorzugang</summary>
          <label>Zugangsschlüssel für Vertragsänderungen<input id="contract-token" type="password" autocomplete="off"></label>
          <p class="contract-field-note">Zum Speichern geschützter Vertragsdaten erforderlich. Der Schlüssel wird nicht dauerhaft im Browser gespeichert.</p>
        </details>
        <button class="contract-button-primary" type="submit" ${!schemaReady ? 'disabled aria-describedby="contract-save-reason"' : ''}>Vertragsdaten speichern</button>
        ${!schemaReady ? '<p id="contract-save-reason" class="contract-field-note">Noch nicht eingerichtet – deshalb ist dieser Button deaktiviert.</p>' : ''}
      </form>
      <section id="contract-index-adjustment" class="contract-index" ${contract.erhoehungs_typ !== 'Index' ? 'hidden' : ''}>
        <h3>Indexanpassung</h3>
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
      </section>
      <div class="contract-status-box">
        <p id="contract-message" class="contract-status" role="status" onclick="this.textContent=''"></p>
        <button type="button" class="contract-status-close" aria-label="Meldung schließen" onclick="document.getElementById('contract-message').textContent=''">✕</button>
      </div>
      <section><h3>Änderungsverlauf</h3>${history.length ? history.map(row => {
        let before = {}, after = {};
        try { before = JSON.parse(row.vorher_json); after = JSON.parse(row.nachher_json); } catch (error) { /* Preserve legacy history display. */ }
        return `<details><summary>${this.escape(row.art)} · ${this.escape(row.wirksam_ab ? sheetDates.display(row.wirksam_ab, 'date') : sheetDates.display(row.erfasst_am, 'timestamp'))}</summary><p>Nettokaltmiete: ${this.escape(before.soll_kaltmiete)} → ${this.escape(after.soll_kaltmiete)} EUR</p><p>Nebenkosten: ${this.escape(after.soll_nebenkosten)} EUR · Gesamt: ${this.escape(after.soll_gesamt)} EUR</p></details>`;
      }).join('') : '<p>Noch keine dokumentierten Änderungen.</p>'}</section>`;
    ['soll_kaltmiete', 'soll_nebenkosten', 'nk_betriebskosten', 'nk_heizung_warmwasser'].forEach(name => {
      this.field(name).addEventListener('input', () => this.updateTotals());
    });
    this.updateTotals();
    this.field('erhoehungs_typ').addEventListener('change', () => this.updateIndexVisibility());
    if (typeof searchSelect !== 'undefined') searchSelect.attach('contract-search');
    this.field('zahlungsziel_typ').addEventListener('change', () => this.updateDeadlineField());
    ['basis', 'neu'].forEach(kind => {
      const monthField = kind === 'basis' ? 'index_basis_monat' : 'index_neu_monat';
      const valueField = kind === 'basis' ? 'index_basis_wert' : 'index_neu_wert';
      this.field(monthField).addEventListener('change', () => {
        this.field(valueField).value = '';
        this.loadIndexValue(kind, true);
      });
      this.field(valueField).addEventListener('input', () => {
        this.indexRequests[kind] = (this.indexRequests[kind] || 0) + 1;
        document.getElementById('contract-index-' + kind + '-source').textContent = 'Manuell eingetragener Wert – bitte gegen die Quelle prüfen.';
      });
    });
    if (contract.index_basis_wert !== '' && contract.index_basis_wert != null) {
      this.field('index_basis_monat').readOnly = true;
      this.field('index_basis_wert').readOnly = true;
    }
    if (contract.erhoehungs_typ === 'Index') this.initializeIndexBasis();
    if (typeof contractCreateUiService !== 'undefined') contractCreateUiService.afterRender();
  },

  updateIndexVisibility() {
    const hidden = this.field('erhoehungs_typ').value !== 'Index';
    document.getElementById('contract-index-agreement').hidden = hidden;
    document.getElementById('contract-index-adjustment').hidden = hidden;
    if (!hidden) this.initializeIndexBasis();
  },

  initializeIndexBasis() {
    if (typeof vpiService === 'undefined') return;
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
      if (this.field('index_reihe').value !== vpiService.seriesLabel) throw new Error('Automatischer Abruf ist nur für VPI Deutschland 2020=100 verfügbar.');
      if (kind === 'basis' && this.current().index_basis_wert !== '' && this.current().index_basis_wert != null) {
        throw new Error('Die gespeicherte Indexbasis bleibt erhalten. Eine Änderung benötigt eine dokumentierte Anpassung.');
      }
      status.textContent = 'Offizieller Indexwert wird geladen …';
      const result = await vpiService.load(month);
      if (!stillCurrent()) return;
      this.field(valueField).value = String(result.value);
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
      ['erhoehungs_typ', 'soll_kaltmiete', 'soll_nebenkosten', 'index_basis_monat', 'index_basis_wert', 'index_reihe'].forEach(key => {
        draft[key] = this.field(key).value;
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
        : ['soll_kaltmiete', 'soll_nebenkosten', 'nk_betriebskosten', 'nk_heizung_warmwasser', 'zahlungsziel_wert']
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
      const token = this.field('token').value;
      if (!token) throw new Error('Schreibfreigabe fehlt.');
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
      this.render();
      this.message(result.view_warning ? '✓ Gespeichert. Mieteransicht konnte noch nicht aktualisiert werden.' : '✓ Gespeichert und im Verlauf dokumentiert.', 'success');
    } catch (error) {
      formFeedback.fromError(error, field => this.fieldForError(field));
      this.message(error.message, 'error');
    }
    finally { this.busy = false; }
  }
};
