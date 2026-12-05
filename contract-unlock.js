/**
 * UX-6a: „Vertragsänderungen freischalten“, einmal je Gerät.
 *
 * Der Zugangsschlüssel für Vertragsänderungen wird – wie der Geräteschlüssel – je Umgebung auf
 * diesem Gerät gespeichert. Damit entfallen die Schlüsselfelder an den Vertragsformularen.
 * Das Backend prüft den Schlüssel weiterhin bei jedem Speichern; lehnt es ihn ab, wird die
 * Freischaltung gelöscht und die Eingaben im Formular bleiben stehen.
 *
 * Sichtbar ist der Zustand nur für Geräte, die Verträge ändern dürfen (Rolle admin).
 */
const contractUnlock = {
  STORAGE: 'hv_contract_unlock',
  allowed: false,

  storageKey() {
    const environment = typeof CONFIG !== 'undefined' && CONFIG && CONFIG.ENVIRONMENT;
    return environment ? `${this.STORAGE}:${environment}` : this.STORAGE;
  },

  get() {
    try { return localStorage.getItem(this.storageKey()) || ''; } catch (e) { return ''; }
  },

  isUnlocked() {
    return this.get() !== '';
  },

  store(key) {
    try {
      localStorage.setItem(this.storageKey(), key);
      return true;
    } catch (e) {
      return false;
    }
  },

  clear() {
    try { localStorage.removeItem(this.storageKey()); } catch (e) { /* Speicher nicht verfügbar */ }
  },

  /** Rolle aus den Fähigkeiten des Backends: nur mit Vertragsrechten erscheint das Schloss. */
  setAllowed(allowed) {
    this.allowed = allowed === true;
    this.known = true;
    this.render();
    // Rechte kommen oft erst nach den Stammdaten: sichtbare Vertragsseite neu zeichnen, damit
    // keine Knöpfe stehen bleiben, die dieses Gerät nicht benutzen darf (offene Eingaben bleiben).
    if (typeof contractUiService !== 'undefined' && contractUiService && typeof contractUiService.sectionVisible === 'function'
      && contractUiService.sectionVisible()) contractUiService.refresh();
    // UX-7a: Navigation „Mieter“ und Startseiten-Karten hängen an denselben Rechten.
    if (typeof startUiService !== 'undefined' && startUiService && typeof startUiService.applyRights === 'function') startUiService.applyRights();
  },

  notify(text, kind) {
    if (typeof pageDialog !== 'undefined' && pageDialog) pageDialog.notify(text, { kind });
  },

  /**
   * Fragt den Schlüssel in der Seite ab und speichert ihn. reason erklärt, warum gerade jetzt
   * gefragt wird (z. B. beim ersten Speichern). Liefert den Schlüssel oder '' bei Abbruch.
   */
  async unlock({ reason = '' } = {}) {
    if (typeof pageDialog === 'undefined' || !pageDialog) return '';
    const entered = await pageDialog.ask(
      (reason ? `${reason} ` : '') + 'Gilt nur für Vertragsdaten, Mietänderungen, Mieterwechsel und Neuvermietungen. Nach einmaligem Freischalten fragt dieses Gerät nicht mehr nach dem Schlüssel.',
      {
        title: 'Vertragsänderungen freischalten',
        label: 'Zugangsschlüssel für Vertragsänderungen',
        yes: 'Freischalten',
        no: 'Abbrechen',
        minLength: 1,
        requiredMessage: 'Bitte den Zugangsschlüssel eingeben.',
        secret: true
      });
    const key = String(entered || '').trim();
    if (!key) return '';
    if (!this.store(key)) {
      this.notify('Die Freischaltung konnte auf diesem Gerät nicht gespeichert werden.', 'error');
      return '';
    }
    this.render();
    this.notify('Vertragsänderungen sind auf diesem Gerät freigeschaltet.', 'success');
    return key;
  },

  async lock() {
    if (typeof pageDialog !== 'undefined' && pageDialog && !(await pageDialog.confirm(
      'Danach fragt die App beim nächsten Speichern einer Vertragsänderung wieder nach dem Schlüssel.',
      { title: 'Vertragsänderungen sperren?', yes: 'Ja, sperren', no: 'Abbrechen' }))) {
      return false;
    }
    this.clear();
    this.render();
    this.notify('Vertragsänderungen sind auf diesem Gerät gesperrt.', 'success');
    return true;
  },

  /** Freischaltung still löschen (die Meldung zeigt der Aufrufer am Ort der Aktion). */
  forget() {
    this.clear();
    this.render();
  },

  /** Das Backend hat den Schlüssel abgelehnt: Freischaltung löschen, Eingaben bleiben stehen. */
  rejected() {
    this.forget();
    this.notify('Die Freischaltung ist nicht mehr gültig. Bitte beim nächsten Speichern neu freischalten. Ihre Eingaben bleiben stehen.', 'error');
  },

  async toggle() {
    if (this.isUnlocked()) return this.lock();
    return Boolean(await this.unlock());
  },

  /** Schloss im Kopf und Abschnitt im Info-Bereich. */
  render() {
    if (typeof document === 'undefined' || !document || typeof document.getElementById !== 'function') return;
    const unlocked = this.isUnlocked();
    const chip = document.getElementById('unlock-status');
    if (chip) {
      chip.hidden = !this.allowed;
      chip.className = `unlock-status ${unlocked ? 'is-unlocked' : 'is-locked'}`;
      chip.textContent = unlocked ? '🔓 Vertragsänderungen freigeschaltet' : '🔒 Vertragsänderungen gesperrt';
      if (typeof chip.setAttribute === 'function') {
        chip.setAttribute('aria-label', unlocked
          ? 'Vertragsänderungen sind freigeschaltet. Tippen zum Sperren.'
          : 'Vertragsänderungen sind gesperrt. Tippen zum Freischalten.');
      }
    }
    const section = document.getElementById('unlock-section');
    if (section) section.hidden = !this.allowed;
    const text = document.getElementById('unlock-info');
    if (text) {
      text.textContent = unlocked
        ? 'Vertragsänderungen sind auf diesem Gerät freigeschaltet. Gilt nur für Vertragsdaten, Mietänderungen, Mieterwechsel und Neuvermietungen. Zahlungen, Kosten und alles andere gehen ohne Freischaltung.'
        : 'Vertragsänderungen sind gesperrt. Beim ersten Speichern fragt die App einmal nach dem Schlüssel. Gilt nur für Vertragsdaten, Mietänderungen, Mieterwechsel und Neuvermietungen. Zahlungen, Kosten und alles andere gehen ohne Freischaltung.';
    }
    const button = document.getElementById('unlock-toggle');
    if (button) button.textContent = unlocked ? 'Vertragsänderungen sperren' : 'Vertragsänderungen freischalten';
  }
};
