/**
 * UX-7a: Startseite „Was ist zu tun?“ (docs/ux-konzept.md, 4.2).
 *
 * Karten in drei Bereichen, jede Karte mit genau einem Knopf. Gleichartige Punkte werden je Haus
 * zusammengefasst, je Bereich höchstens MAX_PER_AREA Karten, darunter „Alle … ansehen“.
 * Gespeist nur aus Daten, die das Frontend ohnehin hat; kein eigener Backend-Abruf.
 * Eine Karte verschwindet, sobald ihre Ursache weg ist (kein Abhaken).
 */
const startUiService = {
  MAX_PER_AREA: 5,
  PLANNED_DAYS: 30,
  OVERDUE_MONTHS: 12,
  AREAS: [
    { id: 'now', title: 'Jetzt zu tun', empty: '' },
    { id: 'soon', title: 'Demnächst', empty: '' },
    { id: 'info', title: 'Zur Information', empty: '' }
  ],
  // Jede Art hat ein eigenes Symbol und Wort, damit nichts verwechselt wird.
  KINDS: {
    queue: { icon: '⇅', word: 'Offline' },
    queueProblem: { icon: '⚠', word: 'Nicht gespeichert' },
    meterDue: { icon: '◔', word: 'Zähler' },
    overdue: { icon: '€', word: 'Offene Miete' },
    dataError: { icon: '⚠', word: 'Datenfehler' },
    planned: { icon: '📅', word: 'Geplante Änderung' },
    review: { icon: '↗', word: 'Mieterhöhung' },
    vacancy: { icon: '○', word: 'Leerstand' }
  },
  expanded: {},
  lastRenderedAt: null,
  actions: [],

  escape(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  },

  /** Darf dieses Gerät Verträge ändern? Unbekannt (Rechte noch nicht geladen) zählt als ja, wie in UX-6b. */
  canManageContracts() {
    if (typeof contractUnlock === 'undefined' || !contractUnlock) return true;
    return !(contractUnlock.known && !contractUnlock.allowed);
  },

  /** Rolle `erfassen`: Knopf „Mieter“ ausblenden (docs/ux-konzept.md 4.1); Startseite neu zeichnen. */
  applyRights() {
    const button = typeof document !== 'undefined' && document.getElementById ? document.getElementById('nav-contracts') : null;
    if (button) button.hidden = !this.canManageContracts();
    this.refresh();
  },

  isVisible() {
    const section = typeof document !== 'undefined' && document.getElementById ? document.getElementById('start-section') : null;
    return Boolean(section && section.style && section.style.display === 'block');
  },

  isDataReady() {
    const state = typeof dataService !== 'undefined' && dataService.state ? dataService.state : null;
    return Boolean(state && (state.fullDataLoaded || state.dataStale));
  },

  iso(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  },

  german(isoDay) {
    const [y, m, d] = String(isoDay || '').slice(0, 10).split('-');
    return y && m && d ? `${d}.${m}.${y}` : '';
  },

  monthName(monthKey) {
    const names = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    const [year, month] = String(monthKey).split('-');
    return names[Number(month) - 1] ? `${names[Number(month) - 1]} ${year}` : String(monthKey);
  },

  money(value) {
    return Number(value || 0).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' EUR';
  },

  plural(count, one, many) {
    return `${count} ${count === 1 ? one : many}`;
  },

  objectIds() {
    const state = dataService.state;
    return Array.from(new Set([
      ...(state.objekte || []).map(object => String(object.objekt_id || '')),
      ...(state.einheiten || []).map(unit => String(unit.objekt_id || ''))
    ].filter(Boolean)));
  },

  objectName(objectId) {
    return typeof paymentUiService !== 'undefined' && paymentUiService.objectName
      ? paymentUiService.objectName(objectId) : String(objectId);
  },

  // ---------- Quellen: jede liefert einfache Einträge { kind, area, objectId, … } ----------

  collectQueue() {
    if (typeof cloudService === 'undefined' || typeof cloudService.getQueueSummary !== 'function') return [];
    const summary = cloudService.getQueueSummary();
    const items = [];
    if (summary.pending > 0) items.push({ kind: 'queue', area: 'now', count: summary.pending });
    const problems = (summary.problems && summary.problems.length) || summary.rejected || 0;
    if (problems > 0) items.push({ kind: 'queueProblem', area: 'now', count: problems });
    return items;
  },

  /** Überfällige Mieten der letzten 12 Monate, dazu Datenfehler und Leerstand je Haus. */
  collectPayments(now = new Date()) {
    if (typeof paymentUiService === 'undefined') return [];
    const pay = paymentUiService;
    const year = now.getFullYear();
    const currentMonth = `${year}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const earliest = new Date(now.getFullYear(), now.getMonth() - this.OVERDUE_MONTHS + 1, 1);
    const earliestMonth = `${earliest.getFullYear()}-${String(earliest.getMonth() + 1).padStart(2, '0')}`;
    const years = Array.from(new Set([earliest.getFullYear(), year])).map(String);
    const items = [];
    this.objectIds().forEach(objectId => {
      const allContracts = pay.getContracts(objectId, true);
      years.forEach(y => {
        const units = pay.getUnits(objectId, y);
        const contracts = allContracts.filter(contract => pay.contractIntersectsYear(contract, y));
        const rows = pay.buildUnitRows(units, contracts, y);
        const matrix = pay.buildMatrix({ rows, payments: dataService.state.zahlungen || [], year: y, now });
        matrix.filter(row => row.contract && row.rowType !== 'leerstand').forEach(row => {
          row.months
            .filter(month => month.month >= earliestMonth && month.month <= currentMonth)
            .filter(month => month.status === 'überfällig' || (month.status === 'teilbezahlt' && month.verspaetet))
            .forEach(month => items.push({
              kind: 'overdue', area: 'now', objectId, month: month.month, year: y,
              amount: month.remaining, unit: row.unit, tenant: row.tenant
            }));
        });
        if (y === String(year)) {
          pay.buildContractWarnings(units, allContracts, y, rows)
            .filter(warning => warning.severity === 'error')
            .forEach(warning => items.push({ kind: 'dataError', area: 'now', objectId, year: y, message: warning.message }));
        }
      });
      pay.buildVacancyNotices(pay.getUnits(objectId), allContracts, now).forEach(notice => items.push({
        kind: 'vacancy', area: 'info', objectId,
        unit: pay.unitNameFromRecord(notice.unit), since: notice.since
      }));
    });
    return items;
  },

  /**
   * UX-7b: Zähler ohne Stand im laufenden Kalenderzeitraum. Intervall nach meterReading.intervalFor:
   * Zähler vor Haus vor monatlich; leer, 0 oder ungültig = nächste Stufe; nur `nie` = nicht ablesen.
   * Gilt für beide Rollen.
   */
  collectMeters(now = new Date()) {
    if (typeof meterReading === 'undefined' || typeof uiService === 'undefined') return [];
    const state = dataService.state;
    const objects = new Map((state.objekte || []).map(object => [String(object.objekt_id), object]));
    const parse = value => uiService.parseGermanDate(value);
    const pending = typeof uiService.getPendingReadings === 'function' ? uiService.getPendingReadings() : [];
    const times = new Map();
    (state.zaehlerstaende || []).concat(pending).forEach(row => {
      const key = String(row.zaehler_id || '');
      const time = parse(row.zeitstempel);
      if (!key || !time) return;
      if (!times.has(key)) times.set(key, []);
      times.get(key).push(time);
    });
    return (state.zaehler || [])
      .filter(meter => uiService.isZaehlerManuellErfassbar(meter))
      .map(meter => {
        const objectId = String(meter.objekt_id || '');
        const interval = meterReading.intervalFor(meter, objects.get(objectId));
        const due = meterReading.dueStatus({ interval, readingTimes: times.get(String(meter.zaehler_id)) || [], now });
        if (!due) return null;
        return { kind: 'meterDue', area: due.area, objectId, label: due.label, end: due.period.end,
          unitId: String(meter.einheit_id || ''), meter: uiService.getZaehlerLabel(meter) };
      })
      .filter(Boolean);
  },

  /** Geplante Mietänderungen in den nächsten 30 Tagen (nur mit Vertragsrechten). */
  collectPlanned(now = new Date()) {
    if (typeof contractService === 'undefined') return [];
    const today = this.iso(now);
    const limitDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + this.PLANNED_DAYS);
    const limit = this.iso(limitDate);
    const contracts = dataService.state.vertraege || [];
    return (dataService.state.mietanpassungen || [])
      .filter(row => contractService.historyStatus(row) === 'GEPLANT')
      .map(row => ({ row, day: contractService.dayKey(row.wirksam_ab) }))
      .filter(entry => entry.day && entry.day >= today && entry.day <= limit)
      .map(entry => {
        const contract = contracts.find(candidate => String(candidate.vertrag_id) === String(entry.row.vertrag_id));
        if (!contract) return null;
        return {
          kind: 'planned', area: 'soon', objectId: this.contractObjectId(contract), contractId: String(contract.vertrag_id),
          day: entry.day, unit: this.contractUnit(contract), art: contractService.rentArtLabel(entry.row.art)
        };
      })
      .filter(Boolean);
  },

  /** Mögliche Mieterhöhungen: nie Pflicht, immer „Zur Information“ (nur mit Vertragsrechten). */
  collectReviews() {
    if (typeof contractUiService === 'undefined' || typeof contractUiService.rentIncreaseRows !== 'function') return [];
    return contractUiService.rentIncreaseRows(dataService.state.vertraege || [])
      .filter(row => ['DUE', 'REQUIRED'].includes(row.reminder.status))
      .filter(row => !contractUiService.rentIncreaseReviewState(row.contract, row.reminder).reviewedAt)
      .map(row => ({
        kind: 'review', area: 'info', objectId: this.contractObjectId(row.contract),
        contractId: String(row.contract.vertrag_id), unit: row.unit
      }));
  },

  contractObjectId(contract) {
    return typeof contractUiService !== 'undefined' && contractUiService.objectId
      ? String(contractUiService.objectId(contract) || '') : String(contract.objekt_id || '');
  },

  contractUnit(contract) {
    return typeof contractUiService !== 'undefined' && contractUiService.unitLabel
      ? contractUiService.unitLabel(contract) : String(contract.einheit_id || '');
  },

  collect(now = new Date()) {
    const items = [];
    const safely = (fn) => {
      try { items.push(...fn()); } catch (error) { console.warn('Startseite: Quelle übersprungen', error); }
    };
    safely(() => this.collectQueue());
    if (this.isDataReady()) {
      safely(() => this.collectPayments(now));
      safely(() => this.collectMeters(now));
      if (this.canManageContracts()) {
        safely(() => this.collectPlanned(now));
        safely(() => this.collectReviews());
      }
    }
    return items;
  },

  // ---------- Zusammenfassen: eine Karte je Art und Haus ----------

  buildCards(items) {
    const groups = new Map();
    items.forEach(item => {
      const key = `${item.area}|${item.kind}|${item.objectId || ''}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(item);
    });
    const cards = [];
    groups.forEach(group => cards.push(this.cardFor(group)));
    const order = Object.keys(this.KINDS);
    cards.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind)
      || String(a.sortKey || '').localeCompare(String(b.sortKey || ''))
      || String(a.house || '').localeCompare(String(b.house || ''), 'de', { numeric: true }));
    return cards;
  },

  cardFor(group) {
    const first = group[0];
    const house = first.objectId ? this.objectName(first.objectId) : '';
    const base = { kind: first.kind, area: first.area, house, objectId: first.objectId || '' };
    const count = group.length;
    switch (first.kind) {
      case 'queue':
        return { ...base, title: `Offline: ${this.plural(first.count, 'Eintrag wartet', 'Einträge warten')} auf Übertragung`,
          detail: 'Sie wurden auf diesem Gerät gespeichert und noch nicht an den Server gesendet.',
          action: { label: 'Jetzt senden', type: 'sendQueue' } };
      case 'queueProblem':
        return { ...base, title: `${this.plural(first.count, 'Eintrag wurde', 'Einträge wurden')} nicht gespeichert`,
          detail: 'Der Server hat sie abgelehnt. Bitte ansehen und entscheiden.',
          action: { label: 'Ansehen', type: 'showQueue' } };
      case 'meterDue': {
        const labels = Array.from(new Set(group.map(item => item.label)));
        const end = group.map(item => item.end).sort((a, b) => a - b)[0];
        const endText = end ? this.german(this.iso(end)) : '';
        const title = labels.length === 1
          ? `${this.plural(count, 'Zähler', 'Zähler')} für ${labels[0]} noch nicht abgelesen`
          : `${this.plural(count, 'Zähler', 'Zähler')} noch nicht abgelesen`;
        const names = Array.from(new Set(group.map(item => item.meter)));
        const shown = names.slice(0, 3).join(', ') + (names.length > 3 ? ` und ${names.length - 3} weitere` : '');
        return { ...base, title, sortKey: endText,
          detail: `${endText ? 'Bis ' + endText + ' · ' : ''}${shown}`,
          action: { label: 'Jetzt ablesen', type: 'meters', objectId: first.objectId } };
      }
      case 'overdue': {
        const months = Array.from(new Set(group.map(item => item.month))).sort();
        const total = group.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        const latest = months[months.length - 1];
        const title = months.length === 1
          ? `${this.plural(count, 'Mieteingang', 'Mieteingänge')} für ${this.monthName(latest)} ${count === 1 ? 'fehlt' : 'fehlen'}`
          : `${this.plural(count, 'Mieteingang fehlt', 'Mieteingänge fehlen')} (${this.monthName(months[0])} bis ${this.monthName(latest)})`;
        const allUnits = Array.from(new Set(group.map(item => item.unit).filter(Boolean)));
        const units = allUnits.slice(0, 3).join(', ') + (allUnits.length > 3 ? ` und ${allUnits.length - 3} weitere` : '');
        return { ...base, title, sortKey: months[0],
          detail: `Zusammen ${this.money(total)} offen${units ? ' · ' + units : ''}`,
          action: { label: 'Ansehen', type: 'payments', objectId: first.objectId, year: latest.slice(0, 4) } };
      }
      case 'dataError':
        return { ...base, title: count === 1 ? 'Datenfehler' : `${count} Datenfehler`,
          detail: first.message + (count > 1 ? ` (und ${count - 1} weitere)` : ''),
          action: { label: 'Ansehen', type: 'payments', objectId: first.objectId, year: first.year } };
      case 'planned': {
        const sorted = group.slice().sort((a, b) => a.day.localeCompare(b.day));
        const next = sorted[0];
        const title = count === 1
          ? `Ab ${this.german(next.day)}: ${next.art} ${next.unit}`
          : `${count} geplante Mietänderungen ab ${this.german(next.day)}`;
        return { ...base, title, sortKey: next.day,
          detail: count === 1 ? 'Wird an diesem Tag automatisch wirksam.' : sorted.map(item => `${item.unit} ab ${this.german(item.day)}`).join(', '),
          action: { label: 'Ansehen', type: 'contract', contractId: next.contractId } };
      }
      case 'review':
        return { ...base, title: count === 1 ? `Mieterhöhung prüfbar: ${first.unit}` : `${count} Mieterhöhungen prüfbar`,
          detail: count === 1 ? 'Keine Pflicht, nur eine Möglichkeit.' : group.map(item => item.unit).join(', '),
          action: { label: 'Prüfen', type: 'contract', contractId: first.contractId } };
      case 'vacancy':
        return { ...base, title: count === 1 ? `${first.unit} steht leer` : `${count} Einheiten stehen leer`,
          detail: count === 1
            ? (first.since ? `Seit ${this.german(first.since)}.` : 'Bisher nie vermietet.')
            : group.map(item => item.unit).join(', '),
          action: { label: 'Ansehen', type: 'payments', objectId: first.objectId } };
      default:
        return { ...base, title: String(first.kind), detail: '', action: null };
    }
  },

  // ---------- Anzeige ----------

  show() {
    ['object-selector-section', 'unit-list-section', 'consumption-dashboard-section', 'payments-section', 'contracts-section'].forEach(id => {
      const element = document.getElementById(id);
      if (element) element.style.display = 'none';
    });
    const section = document.getElementById('start-section');
    if (section) section.style.display = 'block';
    if (typeof uiService !== 'undefined' && typeof uiService.setNavigationState === 'function') uiService.setNavigationState('start');
    this.render();
  },

  /** Nur neu zeichnen, wenn die Startseite gerade sichtbar ist. */
  refresh() {
    if (this.isVisible()) this.render();
  },

  render(now = new Date()) {
    const output = document.getElementById('start-output');
    if (!output) return;
    const items = this.collect(now);
    const cards = this.buildCards(items);
    this.actions = [];
    const ready = this.isDataReady();
    this.lastRenderedAt = now;

    if (!ready && cards.length === 0) {
      output.innerHTML = '<p class="start-loading" role="status">Daten werden geladen …</p>';
      return;
    }
    if (cards.length === 0) {
      const time = now.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
      output.innerHTML = `<div class="start-empty" role="status"><strong>✓ Alles erledigt.</strong><span>Stand ${this.escape(this.german(this.iso(now)))}, ${this.escape(time)} Uhr</span></div>`;
      return;
    }

    const html = this.AREAS.map(area => {
      const areaCards = cards.filter(card => card.area === area.id);
      if (!areaCards.length) return '';
      const expanded = Boolean(this.expanded[area.id]);
      const visible = expanded ? areaCards : areaCards.slice(0, this.MAX_PER_AREA);
      const more = areaCards.length > this.MAX_PER_AREA
        ? `<button type="button" class="start-more" data-start-more="${area.id}">${expanded ? 'Weniger anzeigen' : `Alle ${areaCards.length} ansehen`}</button>`
        : '';
      return `<section class="start-area start-area-${area.id}" aria-labelledby="start-area-${area.id}">
        <h2 id="start-area-${area.id}">${this.escape(area.title)} <span class="start-count">${areaCards.length}</span></h2>
        <ul class="start-cards">${visible.map(card => this.renderCard(card)).join('')}</ul>
        ${more}
      </section>`;
    }).join('');
    const loadingNote = ready ? '' : '<p class="start-loading" role="status">Weitere Daten werden geladen …</p>';
    output.innerHTML = loadingNote + html;
    this.bind(output);
  },

  renderCard(card) {
    const kind = this.KINDS[card.kind] || { icon: '•', word: '' };
    const index = this.actions.push(card.action) - 1;
    const button = card.action
      ? `<button type="button" class="start-card-action" data-start-action="${index}">${this.escape(card.action.label)}</button>`
      : '';
    return `<li class="start-card start-card-${card.kind}">
      <div class="start-card-text">
        <span class="start-card-kind"><span aria-hidden="true">${kind.icon}</span> ${this.escape(kind.word)}${card.house ? ' · ' + this.escape(card.house) : ''}</span>
        <strong class="start-card-title">${this.escape(card.title)}</strong>
        ${card.detail ? `<span class="start-card-detail">${this.escape(card.detail)}</span>` : ''}
      </div>
      ${button}
    </li>`;
  },

  bind(output) {
    if (!output.querySelectorAll) return;
    output.querySelectorAll('[data-start-action]').forEach(button => {
      button.addEventListener('click', () => this.run(this.actions[Number(button.dataset.startAction)], button));
    });
    output.querySelectorAll('[data-start-more]').forEach(button => {
      button.addEventListener('click', () => {
        const id = button.dataset.startMore;
        this.expanded[id] = !this.expanded[id];
        this.render();
      });
    });
  },

  async run(action, button) {
    if (!action) return;
    if (action.type === 'payments') {
      if (typeof paymentUiService === 'undefined') return;
      paymentUiService.show({ objectId: action.objectId, year: action.year });
      this.scrollTop();
    } else if (action.type === 'contract') {
      if (typeof contractUiService === 'undefined') return;
      contractUiService.selectedId = String(action.contractId || '');
      contractUiService.show();
      this.scrollTop();
    } else if (action.type === 'meters') {
      if (typeof uiService === 'undefined') return;
      uiService.showMeterEntryView();
      if (action.objectId && typeof uiService.selectObject === 'function') uiService.selectObject(action.objectId);
      this.scrollTop();
    } else if (action.type === 'showQueue') {
      const status = document.getElementById('sync-queue-status');
      if (status && status.scrollIntoView) status.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (status && status.focus) status.focus({ preventScroll: true });
    } else if (action.type === 'sendQueue') {
      if (typeof cloudService === 'undefined') return;
      if (button) { button.disabled = true; button.textContent = 'Wird gesendet …'; }
      let summary = null;
      try {
        summary = await cloudService.processOfflineQueue({ force: true });
      } catch (error) {
        summary = null;
      }
      const left = summary && typeof summary.pending === 'number' ? summary.pending : null;
      if (typeof pageDialog !== 'undefined') {
        if (left === 0) pageDialog.notify('Alle Einträge wurden übertragen.', { kind: 'success' });
        else pageDialog.notify('Noch nicht alles übertragen. Die App versucht es weiter, sobald eine Verbindung besteht.', { kind: 'warning' });
      }
      this.render();
    }
  },

  scrollTop() {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try { window.scrollTo({ top: 0, behavior: 'auto' }); } catch (error) { /* ältere Browser */ }
    }
  }
};

if (typeof window !== 'undefined') window.startUiService = startUiService;
