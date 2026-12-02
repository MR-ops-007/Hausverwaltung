import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const pageDialogCode = readFileSync(new URL('page-dialog.js', root), 'utf8');

describe('UX-4: keine Browser-Dialoge im Frontend', () => {
  // Browser-Dialoge werden in eingebetteten Browsern teils unterdrückt: Dann passiert nach dem
  // Klick nichts. Meldungen und Rückfragen kommen deshalb aus pageDialog.
  const frontendFiles = () => [
    ...readdirSync(root).filter(name => name.endsWith('.js')),
    'apps-script/SheetDates.js',
    'apps-script/ContractService.js',
    'apps-script/PaymentRules.js'
  ];
  const stripComments = source => source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

  it('ruft weder alert, confirm noch prompt des Browsers auf', () => {
    const hits = [];
    frontendFiles().forEach(file => {
      const lines = stripComments(readFileSync(new URL(file, root), 'utf8')).split('\n');
      lines.forEach((line, index) => {
        // Methodendefinitionen (pageDialog.confirm(...) { … }, accessUi.prompt(...) { … }) sind erlaubt,
        // ebenso Aufrufe über ein Objekt (pageDialog.confirm(...)).
        if (/^\s*(async\s+)?(alert|confirm|prompt)\s*\(.*\)\s*\{\s*$/.test(line)) return;
        if (/(^|[^.\w$])(window\.)?(alert|confirm|prompt)\s*\(/.test(line)) hits.push(`${file}:${index + 1}: ${line.trim()}`);
      });
    });
    expect(hits).toEqual([]);
  });

  it('lädt page-dialog.js vor allen Ansichten, die es benutzen', () => {
    const html = readFileSync(new URL('index.html', root), 'utf8');
    const position = name => html.indexOf(`src="${name}?`);
    expect(position('page-dialog.js')).toBeGreaterThan(-1);
    ['environment-service.js', 'ui-service.js', 'payment-ui.js'].forEach(name => {
      expect(position('page-dialog.js')).toBeLessThan(position(name));
    });
  });
});

/** Kleines Schein-DOM: reicht für die Elemente, die pageDialog anlegt und abfragt. */
function fakeDom() {
  const docListeners = {};
  const makeNode = (props = {}) => {
    const listeners = {};
    const attributes = new Map();
    const node = {
      listeners, attributes, value: '', textContent: '', hidden: false, isConnected: true,
      className: '', children: [], innerHTML: '',
      addEventListener(type, handler) { (listeners[type] = listeners[type] || []).push(handler); },
      dispatch(type, event = {}) { (listeners[type] || []).forEach(handler => handler({ target: node, preventDefault() {}, stopPropagation() {}, ...event })); },
      click() { node.dispatch('click'); },
      focus: vi.fn(() => { doc.activeElement = node; }),
      select: vi.fn(),
      setAttribute(name, value) { attributes.set(name, String(value)); },
      getAttribute(name) { return attributes.has(name) ? attributes.get(name) : null; },
      removeAttribute(name) { attributes.delete(name); },
      appendChild(child) { node.children.push(child); child.parent = node; child.isConnected = true; return child; },
      remove: vi.fn(() => {
        node.isConnected = false;
        if (node.parent) node.parent.children = node.parent.children.filter(child => child !== node);
      }),
      contains(other) { return other === node || Object.values(node.parts || {}).includes(other) || (node.buttons || []).includes(other); },
      ...props
    };
    return node;
  };

  // Beim Setzen von innerHTML legt das Overlay die Teile an, die im HTML vorkommen.
  const makeContainer = () => {
    const container = makeNode();
    let html = '';
    Object.defineProperty(container, 'innerHTML', {
      get: () => html,
      set: value => {
        html = value;
        container.parts = {};
        container.buttons = [...value.matchAll(/data-action="([^"]+)"/g)].map(match => {
          const button = makeNode();
          button.setAttribute('data-action', match[1]);
          const cls = value.slice(0, match.index).match(/class="([^"]*)"[^<]*$/);
          button.className = cls ? cls[1] : '';
          return button;
        });
        ['page-dialog-input', 'page-dialog-error', 'page-dialog-copy', 'page-dialog-copy-button', 'page-dialog-copy-state', 'page-notify-close']
          .forEach(name => { if (value.includes(`class="${name}`)) container.parts[name] = makeNode(); });
      }
    });
    container.querySelector = selector => {
      const action = selector.match(/data-action="([^"]+)"/);
      if (action) return container.buttons.find(button => button.getAttribute('data-action') === action[1]) || null;
      if (selector.startsWith('.page-dialog-primary')) {
        return container.buttons.find(button => /page-dialog-(primary|danger)/.test(button.className)) || null;
      }
      if (selector === '.page-dialog-button') return container.buttons[0] || null;
      return container.parts[selector.slice(1)] || null;
    };
    container.querySelectorAll = selector => (selector === '.page-dialog-button'
      ? container.buttons
      : [...container.buttons, ...Object.values(container.parts)]);
    return container;
  };

  const body = makeNode();
  const doc = {
    body,
    activeElement: null,
    createElement: () => makeContainer(),
    getElementById: id => body.children.find(child => child.id === id) || null,
    addEventListener: (type, handler) => { (docListeners[type] = docListeners[type] || []).push(handler); },
    removeEventListener: (type, handler) => { docListeners[type] = (docListeners[type] || []).filter(item => item !== handler); },
    keydown: key => (docListeners.keydown || []).forEach(handler => handler({ key, preventDefault() {}, stopPropagation() {} }))
  };
  const pageDialog = new Function('document', `${pageDialogCode}; return pageDialog;`)(doc);
  const overlays = () => body.children.filter(child => child.className === 'page-dialog-overlay');
  const button = (overlay, id) => overlay.buttons.find(item => item.getAttribute('data-action') === id);
  return { pageDialog, doc, body, overlays, button, makeNode };
}

describe('pageDialog: Rückfragen in der Seite', () => {
  it('confirm zeigt die Frage in der Seite und liefert true bei „Ja“', async () => {
    const { pageDialog, overlays, button } = fakeDom();
    const answer = pageDialog.confirm('Zahlung wirklich stornieren?', { yes: 'Ja, stornieren', danger: true });
    await Promise.resolve();
    const [overlay] = overlays();
    expect(overlay.innerHTML).toContain('Zahlung wirklich stornieren?');
    expect(overlay.innerHTML).toContain('Ja, stornieren');
    expect(overlay.innerHTML).toContain('role="alertdialog"');
    // Bei gefährlichen Aktionen liegt der Fokus auf „Abbrechen“.
    expect(button(overlay, 'no').focus).toHaveBeenCalled();
    button(overlay, 'yes').click();
    expect(await answer).toBe(true);
    expect(overlays()).toHaveLength(0);
  });

  it('confirm liefert false bei „Abbrechen“ und bei Escape', async () => {
    const { pageDialog, overlays, button, doc } = fakeDom();
    const first = pageDialog.confirm('a');
    await Promise.resolve();
    button(overlays()[0], 'no').click();
    expect(await first).toBe(false);

    const second = pageDialog.confirm('b');
    await Promise.resolve();
    await Promise.resolve();
    doc.keydown('Escape');
    expect(await second).toBe(false);
  });

  it('escaped Text, damit keine Daten als HTML ausgeführt werden', async () => {
    const { pageDialog, overlays, button } = fakeDom();
    const answer = pageDialog.confirm('<img src=x onerror=1>', { details: ['<b>Z1</b>'] });
    await Promise.resolve();
    const [overlay] = overlays();
    expect(overlay.innerHTML).not.toContain('<img');
    expect(overlay.innerHTML).toContain('&lt;img src=x onerror=1&gt;');
    expect(overlay.innerHTML).toContain('&lt;b&gt;Z1&lt;/b&gt;');
    button(overlay, 'no').click();
    await answer;
  });

  it('ask verlangt die Pflichtangabe direkt im Dialog und bleibt offen, bis sie da ist', async () => {
    const { pageDialog, overlays, button } = fakeDom();
    const answer = pageDialog.ask('Grund?', { minLength: 3, requiredMessage: 'Bitte einen Grund eingeben.' });
    await Promise.resolve();
    const [overlay] = overlays();
    const input = overlay.parts['page-dialog-input'];
    const error = overlay.parts['page-dialog-error'];
    input.value = ' x ';
    button(overlay, 'yes').click();
    expect(overlays()).toHaveLength(1);
    expect(error.hidden).toBe(false);
    expect(error.textContent).toBe('Bitte einen Grund eingeben.');
    expect(input.getAttribute('aria-invalid')).toBe('true');

    input.value = '  Tippfehler ';
    input.dispatch('keydown', { key: 'Enter' });
    expect(await answer).toBe('Tippfehler');
  });

  it('choose liefert die gewählte Aktion; nur Aktionen mit needsInput prüfen das Feld', async () => {
    const { pageDialog, overlays, button } = fakeDom();
    const answer = pageDialog.choose({
      title: 'Konflikt',
      input: { label: 'Grund', minLength: 3 },
      actions: [
        { id: 'abbrechen', label: 'Abbrechen', cancel: true },
        { id: 'neue_ablesung', label: 'Als neue Ablesung' },
        { id: 'ueberschreiben', label: 'Überschreiben', needsInput: true }
      ]
    });
    await Promise.resolve();
    button(overlays()[0], 'neue_ablesung').click();
    expect(await answer).toEqual({ action: 'neue_ablesung', value: '' });
  });

  it('öffnet nie zwei Dialoge gleichzeitig: der zweite wartet auf die Antwort des ersten', async () => {
    const { pageDialog, overlays, button } = fakeDom();
    const first = pageDialog.confirm('erste');
    const second = pageDialog.confirm('zweite');
    await Promise.resolve();
    expect(overlays()).toHaveLength(1);
    expect(overlays()[0].innerHTML).toContain('erste');
    button(overlays()[0], 'yes').click();
    expect(await first).toBe(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(overlays()).toHaveLength(1);
    expect(overlays()[0].innerHTML).toContain('zweite');
    button(overlays()[0], 'no').click();
    expect(await second).toBe(false);
  });

  it('gibt nach „Ja“ den ursprünglichen Tipp an den Ladehinweis zurück (Spinner am richtigen Knopf)', async () => {
    const { pageDialog, overlays, button, makeNode } = fakeDom();
    const opener = makeNode();
    globalThis.busyIndicator = {
      activator: opener,
      activatorAt: Date.now(),
      now: () => 4242,
      activatorFor: element => element
    };
    try {
      const answer = pageDialog.confirm('Stornieren?');
      await Promise.resolve();
      // Der Tipp auf „Ja“ wäre sonst der letzte Tipp – und der Knopf verschwindet mit dem Dialog.
      globalThis.busyIndicator.activator = button(overlays()[0], 'yes');
      button(overlays()[0], 'yes').click();
      expect(await answer).toBe(true);
      expect(globalThis.busyIndicator.activator).toBe(opener);
      expect(globalThis.busyIndicator.activatorAt).toBe(4242);
    } finally {
      delete globalThis.busyIndicator;
    }
  });
});

describe('pageDialog: Meldungen', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('zeigt Erfolg sichtbar an und blendet ihn nach einigen Sekunden aus', () => {
    const { pageDialog, doc } = fakeDom();
    const item = pageDialog.notify('Alle Werte wurden gespeichert.', { kind: 'success' });
    const region = doc.getElementById('page-notify');
    expect(region.children).toEqual([item]);
    expect(item.innerHTML).toContain('Alle Werte wurden gespeichert.');
    expect(item.getAttribute('role')).toBe('status');
    vi.advanceTimersByTime(pageDialog.NOTIFY_VISIBLE_MS);
    expect(item.remove).toHaveBeenCalled();
  });

  it('lässt Fehler und Warnungen stehen, bis sie mit ✕ geschlossen werden', () => {
    const { pageDialog } = fakeDom();
    const item = pageDialog.notify('Fehler: kaputt', { kind: 'error' });
    expect(item.getAttribute('role')).toBe('alert');
    vi.advanceTimersByTime(60000);
    expect(item.remove).not.toHaveBeenCalled();
    item.parts['page-notify-close'].click();
    expect(item.remove).toHaveBeenCalled();
  });

  it('ersetzt eine ältere Meldung, damit kein veralteter Hinweis stehen bleibt', () => {
    const { pageDialog, doc } = fakeDom();
    const old = pageDialog.notify('Keine Werte eingetragen.', { kind: 'warning' });
    const fresh = pageDialog.notify('Erfolgreich gespeichert!', { kind: 'success' });
    expect(old.remove).toHaveBeenCalled();
    expect(doc.getElementById('page-notify').children).toEqual([fresh]);
    pageDialog.clearNotify();
    expect(doc.getElementById('page-notify').children).toEqual([]);
  });

  it('style.css: großes ✕ ohne transform und Dialogknöpfe mit mindestens 52 px Höhe', () => {
    const css = readFileSync(new URL('style.css', root), 'utf8');
    expect(css).toMatch(/\.page-notify-close \{[^}]*width: 56px;[^}]*margin: 0 !important;/);
    expect(css).toMatch(/\.page-notify-close:active \{ transform: none; \}/);
    expect(css).toMatch(/\.page-dialog-button \{[^}]*min-height: 52px;/);
  });
});
