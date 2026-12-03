/**
 * PAGE-DIALOG (UX-4): Meldungen und Rückfragen direkt in der Seite statt Browser-Dialogen.
 *
 * Browser-Dialoge (alert/confirm/prompt) werden in eingebetteten Browsern teils unterdrückt:
 * Dann passiert nach dem Klick nichts, und die App wirkt kaputt. Deshalb kommen alle
 * Meldungen und Rückfragen von hier:
 *
 * - notify(text, { kind })      Meldung oben auf der Seite (info, success, warning, error).
 *                               Info und Erfolg verschwinden nach einigen Sekunden, Warnungen
 *                               und Fehler bleiben, bis sie mit ✕ geschlossen werden. Eine neue
 *                               Meldung ersetzt die vorige: Es steht nie ein veralteter Hinweis da.
 * - clearNotify()               Entfernt alle Meldungen (z. B. beim nächsten Speicherversuch).
 * - confirm(text, options)      Rückfrage mit „Ja, …“ / „Abbrechen“ → Promise<boolean>
 * - ask(text, options)          Pflichtangabe mit Eingabefeld → Promise<string|null>
 * - choose(options)             Rückfrage mit mehreren Antworten → Promise<{ action, value }>
 * - showText(title, text)       Text zum Kopieren anzeigen → Promise<void>
 *
 * Immer nur ein Dialog ist offen; weitere warten, bis der vorherige beantwortet ist.
 */
const pageDialog = {
  NOTIFY_VISIBLE_MS: 8000,
  KIND_ICONS: { info: 'ℹ️', success: '✅', warning: '⚠️', error: '❌' },

  chain: Promise.resolve(),
  openCount: 0,

  doc() {
    return typeof document !== 'undefined' ? document : null;
  },

  escape(value) {
    return String(value === null || value === undefined ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  // --- Meldungen ------------------------------------------------------------

  notifyRegion() {
    const doc = this.doc();
    if (!doc || !doc.body) return null;
    let region = doc.getElementById('page-notify');
    if (!region) {
      region = doc.createElement('div');
      region.id = 'page-notify';
      region.className = 'page-notify';
      doc.body.appendChild(region);
    }
    return region;
  },

  clearNotify() {
    const doc = this.doc();
    const region = doc && typeof doc.getElementById === 'function' ? doc.getElementById('page-notify') : null;
    if (!region || !region.children) return;
    Array.from(region.children).forEach(item => {
      if (item.timer) clearTimeout(item.timer);
      item.remove();
    });
  },

  /** Zeigt eine Meldung (ersetzt die vorige); liefert das Element (oder null ohne Dokument). */
  notify(text, { kind = 'info', durationMs } = {}) {
    const region = this.notifyRegion();
    if (!region) return null;
    this.clearNotify();
    const safeKind = this.KIND_ICONS[kind] ? kind : 'info';
    const doc = this.doc();
    const item = doc.createElement('div');
    item.className = `page-notify-item page-notify-${safeKind}`;
    item.setAttribute('role', safeKind === 'error' || safeKind === 'warning' ? 'alert' : 'status');
    item.innerHTML = `
      <span class="page-notify-icon" aria-hidden="true">${this.KIND_ICONS[safeKind]}</span>
      <span class="page-notify-text">${this.escape(text)}</span>
      <button type="button" class="page-notify-close" aria-label="Meldung schließen">✕</button>`;
    const close = () => {
      if (item.timer) clearTimeout(item.timer);
      item.remove();
    };
    item.querySelector('.page-notify-close').addEventListener('click', close);
    region.appendChild(item);

    const stays = safeKind === 'error' || safeKind === 'warning';
    const duration = durationMs !== undefined ? Number(durationMs) : (stays ? 0 : this.NOTIFY_VISIBLE_MS);
    if (Number.isFinite(duration) && duration > 0) item.timer = setTimeout(close, duration);
    return item;
  },

  // --- Rückfragen -----------------------------------------------------------

  confirm(text, { title = 'Bitte bestätigen', yes = 'Ja', no = 'Abbrechen', danger = false, details = [] } = {}) {
    return this.choose({
      title,
      message: text,
      details,
      actions: [
        { id: 'no', label: no, kind: 'secondary', cancel: true },
        { id: 'yes', label: yes, kind: danger ? 'danger' : 'primary' }
      ],
      focus: danger ? 'no' : 'yes'
    }).then(result => result.action === 'yes');
  },

  ask(text, { title = 'Angabe nötig', label = 'Eingabe', yes = 'Weiter', no = 'Abbrechen', minLength = 1, requiredMessage, details = [], secret = false } = {}) {
    return this.choose({
      title,
      message: text,
      details,
      input: { label, minLength, requiredMessage, secret },
      actions: [
        { id: 'no', label: no, kind: 'secondary', cancel: true },
        { id: 'yes', label: yes, kind: 'primary', needsInput: true }
      ]
    }).then(result => (result.action === 'yes' ? result.value : null));
  },

  showText(title, text) {
    return this.choose({
      title,
      message: 'Der Text ist unten markiert. Mit „Kopieren“ landet er in der Zwischenablage.',
      copyText: text,
      actions: [{ id: 'close', label: 'Schließen', kind: 'primary', cancel: true }]
    }).then(() => undefined);
  },

  /**
   * Allgemeine Rückfrage. actions: [{ id, label, kind: primary|secondary|danger, cancel, needsInput }].
   * Liefert { action, value }; Escape und der Hintergrund lösen die cancel-Aktion aus.
   */
  choose(options) {
    const run = () => new Promise(resolve => this.open(options, resolve));
    const result = this.chain.then(run, run);
    this.chain = result.then(() => undefined, () => undefined);
    return result;
  },

  open({ title = '', message = '', details = [], input = null, copyText = null, actions = [], focus } = {}, resolve) {
    const doc = this.doc();
    const cancelAction = actions.find(action => action.cancel) || actions[0] || { id: 'cancel' };
    if (!doc || !doc.body) {
      resolve({ action: cancelAction.id, value: null });
      return;
    }

    // Auf iOS bekommen Schaltflächen beim Tippen keinen Fokus: dann den zuletzt getippten Knopf nehmen.
    const recentTap = typeof busyIndicator !== 'undefined' && busyIndicator && busyIndicator.activator
      && Date.now() - Number(busyIndicator.activatorAt || 0) < 5000 ? busyIndicator.activator : null;
    const opener = recentTap || doc.activeElement;
    const overlay = doc.createElement('div');
    overlay.className = 'page-dialog-overlay';
    const detailList = Array.isArray(details) && details.length > 0
      ? `<ul class="page-dialog-details">${details.map(line => `<li>${this.escape(line)}</li>`).join('')}</ul>`
      : '';
    const inputHtml = input
      ? `<label class="page-dialog-label" for="page-dialog-input">${this.escape(input.label || 'Eingabe')}</label>
         <input id="page-dialog-input" class="page-dialog-input" type="${input.secret ? 'password' : 'text'}" autocomplete="off">
         <p class="page-dialog-error" role="alert" hidden></p>`
      : '';
    const copyHtml = copyText !== null && copyText !== undefined
      ? `<textarea class="page-dialog-copy" readonly rows="8">${this.escape(copyText)}</textarea>
         <button type="button" class="page-dialog-copy-button">Kopieren</button>
         <p class="page-dialog-copy-state" role="status"></p>`
      : '';
    overlay.innerHTML = `
      <div class="page-dialog" role="alertdialog" aria-modal="true" aria-labelledby="page-dialog-title" aria-describedby="page-dialog-message">
        <h2 id="page-dialog-title">${this.escape(title)}</h2>
        <p id="page-dialog-message" class="page-dialog-message">${this.escape(message)}</p>
        ${detailList}
        ${inputHtml}
        ${copyHtml}
        <div class="page-dialog-actions">
          ${actions.map(action => `<button type="button" class="page-dialog-button page-dialog-${this.escape(action.kind || 'secondary')}" data-action="${this.escape(action.id)}">${this.escape(action.label)}</button>`).join('')}
        </div>
      </div>`;

    const field = overlay.querySelector('.page-dialog-input');
    const error = overlay.querySelector('.page-dialog-error');
    const showError = text => {
      if (!error) return;
      error.textContent = text;
      error.hidden = false;
      if (field) {
        field.setAttribute('aria-invalid', 'true');
        field.focus();
      }
    };

    let done = false;
    const finish = (action, value) => {
      if (done) return;
      done = true;
      doc.removeEventListener('keydown', onKeydown, true);
      overlay.remove();
      this.openCount = Math.max(0, this.openCount - 1);
      // Wie früher nach confirm(): Die anschließende Anfrage gehört zum ursprünglichen Tipp,
      // damit dessen Schaltfläche den Spinner zeigt.
      if (!action.cancel) this.handOverToBusyIndicator(opener);
      if (opener && typeof opener.focus === 'function' && opener.isConnected !== false) {
        try { opener.focus(); } catch (ignored) { /* Fokus ist nur eine Hilfe */ }
      }
      resolve({ action: action.id, value });
    };

    const trigger = action => {
      if (action.needsInput && input) {
        const value = field ? String(field.value || '').trim() : '';
        const min = Number(input.minLength) || 1;
        if (value.length < min) {
          showError(input.requiredMessage || (min > 1
            ? `Bitte mindestens ${min} Zeichen eingeben.`
            : 'Bitte etwas eingeben.'));
          return;
        }
        finish(action, value);
        return;
      }
      finish(action, field ? String(field.value || '').trim() : null);
    };

    overlay.querySelectorAll('.page-dialog-button').forEach(button => {
      const action = actions.find(candidate => String(candidate.id) === button.getAttribute('data-action'));
      button.addEventListener('click', () => trigger(action));
    });
    overlay.addEventListener('click', event => {
      if (event.target === overlay) trigger(cancelAction);
    });
    if (field) {
      field.addEventListener('input', () => {
        if (error) error.hidden = true;
        field.removeAttribute('aria-invalid');
      });
      field.addEventListener('keydown', event => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        const primary = actions.find(action => action.needsInput) || actions.find(action => !action.cancel);
        if (primary) trigger(primary);
      });
    }
    const copyButton = overlay.querySelector('.page-dialog-copy-button');
    if (copyButton) {
      const area = overlay.querySelector('.page-dialog-copy');
      const state = overlay.querySelector('.page-dialog-copy-state');
      copyButton.addEventListener('click', async () => {
        area.focus();
        area.select();
        try {
          await navigator.clipboard.writeText(area.value);
          state.textContent = '✓ In die Zwischenablage kopiert.';
        } catch (ignored) {
          state.textContent = 'Der Text ist markiert. Bitte mit „Kopieren“ aus dem Menü übernehmen.';
        }
      });
    }

    const onKeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        trigger(cancelAction);
        return;
      }
      if (event.key === 'Tab') {
        // Fokus bleibt im Dialog.
        const focusable = Array.from(overlay.querySelectorAll('button, input, textarea'));
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && doc.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && doc.activeElement === last) {
          event.preventDefault();
          first.focus();
        } else if (!overlay.contains(doc.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    doc.addEventListener('keydown', onKeydown, true);

    // Ältere Meldungen sind jetzt überholt und würden den Dialog verdecken.
    this.clearNotify();
    doc.body.appendChild(overlay);
    this.openCount += 1;

    const area = overlay.querySelector('.page-dialog-copy');
    const focusTarget = (focus ? overlay.querySelector(`.page-dialog-button[data-action="${focus}"]`) : null)
      || field
      || overlay.querySelector('.page-dialog-primary, .page-dialog-danger')
      || overlay.querySelector('.page-dialog-button');
    if (area) area.select();
    // Ohne Scrollen: Die Überschrift bleibt oben sichtbar, auch bei langen Rückfragen.
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  },

  handOverToBusyIndicator(opener) {
    if (typeof busyIndicator === 'undefined' || !busyIndicator || !opener) return;
    if (opener.isConnected === false || typeof busyIndicator.activatorFor !== 'function') return;
    const element = busyIndicator.activatorFor(opener);
    if (!element) return;
    busyIndicator.activator = element;
    busyIndicator.activatorAt = typeof busyIndicator.now === 'function' ? busyIndicator.now() : Date.now();
  },

  isOpen() {
    return this.openCount > 0;
  }
};

if (typeof window !== 'undefined') window.pageDialog = pageDialog;
