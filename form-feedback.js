/**
 * Gemeinsame Rückmeldung zu Formularfeldern (UX-2).
 *
 * - markInvalid: rote Umrandung, Hinweis direkt unter dem Feld, aria-invalid/aria-describedby;
 *   ein eingeklappter Bereich (<details>) wird geöffnet. Die Markierung verschwindet bei der
 *   nächsten Eingabe in diesem Feld.
 * - markAll: mehrere Probleme markieren, zum ersten Feld scrollen und es fokussieren.
 * - fromError: Fehler mit Feldbezug (`error.field`, aus ContractService oder vom Backend ab 4.8.23)
 *   auf ein Element abbilden und markieren.
 *
 * Wo die Gesamtmeldung erscheint (Toast, Dialog), entscheidet das jeweilige Formular.
 */
const formFeedback = {
  doc() { return typeof document !== 'undefined' ? document : null; },

  markInvalid(element, text) {
    const doc = this.doc();
    if (!element || !doc) return;
    const details = typeof element.closest === 'function' ? element.closest('details') : null;
    if (details) details.open = true;
    if (element.classList) element.classList.add('field-invalid');
    if (typeof element.setAttribute === 'function') element.setAttribute('aria-invalid', 'true');
    const hintId = (element.id || 'field') + '-error';
    let hint = typeof doc.getElementById === 'function' ? doc.getElementById(hintId) : null;
    if (!hint && typeof doc.createElement === 'function') {
      hint = doc.createElement('span');
      hint.id = hintId;
      hint.className = 'field-error';
      if (typeof element.insertAdjacentElement === 'function') element.insertAdjacentElement('afterend', hint);
    }
    if (hint) hint.textContent = text;
    if (typeof element.setAttribute === 'function') element.setAttribute('aria-describedby', hintId);
    if (typeof element.addEventListener === 'function') {
      const clear = () => this.clearInvalid(element);
      element.addEventListener('input', clear, { once: true });
      element.addEventListener('change', clear, { once: true });
    }
  },

  clearInvalid(element) {
    const doc = this.doc();
    if (!element) return;
    if (element.classList) element.classList.remove('field-invalid');
    if (typeof element.removeAttribute === 'function') {
      element.removeAttribute('aria-invalid');
      element.removeAttribute('aria-describedby');
    }
    const hint = doc && typeof doc.getElementById === 'function' ? doc.getElementById((element.id || 'field') + '-error') : null;
    if (hint && typeof hint.remove === 'function') hint.remove();
  },

  /**
   * Zahlenfelder, in die etwas Unlesbares getippt wurde: Der Browser liefert dann value === ''
   * und validity.badInput === true. Ohne diese Prüfung hieße es fälschlich „fehlt“.
   * `items` = [{ element, label }].
   */
  unreadableNumbers(items) {
    return (items || [])
      .filter(item => item && item.element && item.element.validity && item.element.validity.badInput)
      .map(item => ({ element: item.element, text: item.label + ': Bitte eine Zahl eingeben.' }));
  },

  /** Markiert alle Probleme ({ element, text }) und fokussiert das erste. Gibt die Anzahl zurück. */
  markAll(problems) {
    const marked = (problems || []).filter(problem => problem && problem.element);
    marked.forEach(problem => this.markInvalid(problem.element, problem.text));
    const first = marked.length ? marked[0].element : null;
    if (first && typeof first.scrollIntoView === 'function') first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (first && typeof first.focus === 'function') first.focus({ preventScroll: true });
    return marked.length;
  },

  /**
   * Markiert das Feld eines Fehlers. `resolve(field)` liefert das Element zum Feldnamen
   * (z. B. `contract-` + Feldname). Gibt true zurück, wenn ein Feld markiert wurde.
   */
  fromError(error, resolve) {
    const field = error && error.field ? String(error.field) : '';
    if (!field || typeof resolve !== 'function') return false;
    const element = resolve(field);
    if (!element) return false;
    return this.markAll([{ element, text: String(error.message || error) }]) > 0;
  }
};

/**
 * Zahlenfelder nicht durch Scrollen verändern: Der Browser ändert den Wert eines fokussierten
 * Zahlenfelds beim Scrollen (Mausrad, Trackpad) in Cent-Schritten. Beim Scrollen verliert das Feld
 * daher den Fokus; die Seite scrollt normal weiter, der Wert bleibt.
 */
formFeedback.blurNumberOnWheel = function (event, doc) {
  const target = event && event.target;
  if (target && target.type === 'number' && doc && doc.activeElement === target && typeof target.blur === 'function') {
    target.blur();
    return true;
  }
  return false;
};
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('wheel', event => formFeedback.blurNumberOnWheel(event, document), { passive: true });
}
