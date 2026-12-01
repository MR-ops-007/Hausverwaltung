/**
 * Suchfeld mit Vorschlägen (UX-3) statt langer Auswahllisten.
 *
 * Aufbau (render): sichtbares Textfeld `<id>-search` (role="combobox"), verstecktes Feld `<id>`
 * mit dem gewählten Wert (damit bestehender Code wie `field('hauptmieter').value` weiter
 * funktioniert) und die Trefferliste `<id>-list` (role="listbox").
 *
 * - Tippen filtert; alle Wörter müssen vorkommen, Groß-/Kleinschreibung und Akzente egal.
 * - Pfeiltasten wählen in der Liste, Enter übernimmt, Escape schließt.
 * - Antippen übernimmt (große Trefferzeilen fürs iPhone).
 * - Ändert man den Text nach einer Auswahl, wird die Auswahl aufgehoben.
 *
 * options: [{ value, label, detail?, group?, keywords? }]. onSelect(value, option) wird nach einer
 * Auswahl aufgerufen (auch mit '' beim Aufheben).
 */
const searchSelect = {
  MAX_RESULTS: 30,
  registry: {},

  normalize(text) {
    return String(text === undefined || text === null ? '' : text)
      .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').trim();
  },

  /** Treffer für eine Eingabe; leere Eingabe zeigt die ersten Einträge. */
  filter(options, query, limit = this.MAX_RESULTS) {
    const words = this.normalize(query).split(/\s+/).filter(Boolean);
    const matches = (options || []).filter(option => {
      if (!words.length) return true;
      const haystack = this.normalize([option.label, option.detail, option.keywords, option.value].filter(Boolean).join(' '));
      return words.every(word => haystack.includes(word));
    });
    return { items: matches.slice(0, limit), more: Math.max(0, matches.length - limit) };
  },

  /** Nächster aktiver Index für Pfeiltasten (zyklisch); -1 = keiner. */
  move(index, count, key) {
    if (!count) return -1;
    if (key === 'ArrowDown') return index < 0 || index >= count - 1 ? 0 : index + 1;
    if (key === 'ArrowUp') return index <= 0 ? count - 1 : index - 1;
    return index;
  },

  escape(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  },

  /**
   * HTML des Bausteins. `config`: { id, label, placeholder, options, value, onSelect, hint }.
   * Danach `attach(id)` aufrufen, sobald das HTML im Dokument steht.
   */
  render(config) {
    const id = config.id;
    this.registry[id] = { options: config.options || [], onSelect: config.onSelect || null, active: -1, items: [] };
    const selected = (config.options || []).find(option => String(option.value) === String(config.value || ''));
    return `<div class="search-select" data-search-select="${this.escape(id)}">
        <label for="${this.escape(id)}-search">${config.label}</label>
        <input id="${this.escape(id)}-search" type="text" role="combobox" aria-autocomplete="list" aria-expanded="false"
          aria-controls="${this.escape(id)}-list" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="${this.escape(config.placeholder || 'Name eingeben …')}" value="${this.escape(selected ? selected.label : '')}">
        <input id="${this.escape(id)}" type="hidden" value="${this.escape(selected ? selected.value : '')}">
        <ul id="${this.escape(id)}-list" class="search-select-list" role="listbox" hidden></ul>
        ${config.hint ? `<p class="contract-field-note">${config.hint}</p>` : ''}
      </div>`;
  },

  attach(id, doc = typeof document !== 'undefined' ? document : null) {
    if (!doc || !this.registry[id]) return;
    const input = doc.getElementById(id + '-search');
    if (!input || input.dataset && input.dataset.searchSelectAttached) return;
    if (input.dataset) input.dataset.searchSelectAttached = '1';
    input.addEventListener('input', () => this.onInput(id, doc));
    input.addEventListener('focus', () => this.open(id, doc));
    input.addEventListener('keydown', event => this.onKeydown(id, event, doc));
    input.addEventListener('blur', () => setTimeout(() => this.close(id, doc), 150));
  },

  onInput(id, doc) {
    const state = this.registry[id];
    const hidden = doc.getElementById(id);
    // Text geändert: bisherige Auswahl gilt nicht mehr.
    if (hidden && hidden.value) {
      hidden.value = '';
      if (state && typeof state.onSelect === 'function') state.onSelect('', null);
    }
    this.open(id, doc);
  },

  open(id, doc) {
    const state = this.registry[id];
    const input = doc.getElementById(id + '-search');
    const list = doc.getElementById(id + '-list');
    if (!state || !input || !list) return;
    const { items, more } = this.filter(state.options, input.value);
    state.items = items;
    state.active = items.length ? 0 : -1;
    let lastGroup = null;
    const rows = [];
    items.forEach((option, index) => {
      if (option.group && option.group !== lastGroup) {
        rows.push(`<li class="search-select-group" role="presentation">${this.escape(option.group)}</li>`);
        lastGroup = option.group;
      }
      rows.push(`<li id="${this.escape(id)}-option-${index}" class="search-select-option${index === state.active ? ' is-active' : ''}" role="option"
        aria-selected="${index === state.active ? 'true' : 'false'}" data-index="${index}">
        <span>${this.escape(option.label)}</span>${option.detail ? `<small>${this.escape(option.detail)}</small>` : ''}</li>`);
    });
    if (!items.length) rows.push('<li class="search-select-empty" role="presentation">Keine Treffer. Bitte anders schreiben oder weniger eingeben.</li>');
    if (more) rows.push(`<li class="search-select-more" role="presentation">… und ${more} weitere. Bitte genauer suchen.</li>`);
    list.innerHTML = rows.join('');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (state.active >= 0) input.setAttribute('aria-activedescendant', id + '-option-' + state.active);
    else input.removeAttribute('aria-activedescendant');
    // Antippen: mousedown statt click, damit das Feld vorher nicht den Fokus verliert.
    Array.prototype.forEach.call(list.querySelectorAll('[data-index]'), row => {
      row.addEventListener('mousedown', event => {
        event.preventDefault();
        this.choose(id, Number(row.getAttribute('data-index')), doc);
      });
    });
  },

  close(id, doc) {
    const input = doc.getElementById(id + '-search');
    const list = doc.getElementById(id + '-list');
    if (list) list.hidden = true;
    if (input) {
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
  },

  onKeydown(id, event, doc) {
    const state = this.registry[id];
    const list = doc.getElementById(id + '-list');
    if (!state) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!list || list.hidden) { this.open(id, doc); return; }
      this.highlight(id, this.move(state.active, state.items.length, event.key), doc);
    } else if (event.key === 'Enter') {
      if (list && !list.hidden && state.active >= 0) {
        event.preventDefault();
        this.choose(id, state.active, doc);
      }
    } else if (event.key === 'Escape') {
      this.close(id, doc);
    }
  },

  highlight(id, index, doc) {
    const state = this.registry[id];
    const input = doc.getElementById(id + '-search');
    state.active = index;
    state.items.forEach((option, i) => {
      const row = doc.getElementById(id + '-option-' + i);
      if (!row) return;
      row.classList.toggle('is-active', i === index);
      row.setAttribute('aria-selected', i === index ? 'true' : 'false');
      if (i === index && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
    });
    if (input && index >= 0) input.setAttribute('aria-activedescendant', id + '-option-' + index);
  },

  /** Übernimmt einen Treffer (Index in der aktuellen Trefferliste). */
  choose(id, index, doc = typeof document !== 'undefined' ? document : null) {
    const state = this.registry[id];
    const option = state && state.items[index];
    if (!option || !doc) return;
    this.setValue(id, option.value, doc);
    this.close(id, doc);
    if (typeof state.onSelect === 'function') state.onSelect(String(option.value), option);
  },

  /** Setzt Wert und Anzeigetext von außen (z. B. „Neue Person anlegen“). */
  setValue(id, value, doc = typeof document !== 'undefined' ? document : null, label) {
    const state = this.registry[id];
    const input = doc && doc.getElementById(id + '-search');
    const hidden = doc && doc.getElementById(id);
    const option = state && state.options.find(item => String(item.value) === String(value));
    if (hidden) hidden.value = value === undefined || value === null ? '' : String(value);
    if (input) input.value = label !== undefined ? label : option ? option.label : '';
  }
};
