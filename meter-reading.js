/**
 * UX-7b: Ablesen von Zählern (docs/ux-konzept.md 4.4).
 *
 * Reine Hilfsfunktionen ohne DOM:
 * - Fälligkeit nach Kalenderzeitraum aus `ablese_intervall_monate` (Haus, Zähler)
 * - Vorgabe der führenden Stellen aus dem letzten Stand
 * - Rückmeldung zum Verbrauch seit der letzten Messung
 * - Verlauf je Zähler
 * Zeitpunkte sind Millisekunden; Kalendertage gelten in der Zeitzone des Geräts (Europe/Berlin).
 */
const meterReading = {
  DUE_SOON_DAYS: 7,
  /** Spanne „wie zuvor“: ±10 % Tagesverbrauch gegenüber dem vorigen Abschnitt (Oracle Opower nutzt 6 %; Ablesungen sind ungenauer). */
  TREND_TOLERANCE: 0.1,
  TREND_TEXT: { up: '↗ mehr als zuvor', down: '↘ weniger als zuvor', same: '→ wie zuvor' },
  MONTH_NAMES: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  MONTH_SHORT: ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'],

  /**
   * Nur ganze Monate ≥ 1 gelten; „nie“ → 0 (wird nicht abgelesen).
   * Leer, `0` und Ungültiges (Dezimalzahl wie 1,5, negativ, Text) → null: Es gilt die nächste Stufe
   * (Zähler → Haus → monatlich). Nie runden, damit ein Tippfehler kein anderes Intervall erzeugt.
   */
  parseInterval(value) {
    if (value === null || value === undefined) return null;
    const text = String(value).trim().toLowerCase();
    if (!text) return null;
    if (['nie', 'nein', 'keine', 'nicht'].includes(text)) return 0;
    if (!/^\d+$/.test(text)) return null;
    const number = Number(text);
    return number >= 1 ? number : null;
  },

  /** Zähler vor Haus vor Standard (monatlich). */
  intervalFor(meter, object) {
    const own = this.parseInterval(meter && meter.ablese_intervall_monate);
    if (own !== null) return own;
    const house = this.parseInterval(object && object.ablese_intervall_monate);
    if (house !== null) return house;
    return 1;
  },

  /**
   * Kalenderzeitraum, in dem `now` liegt. Bei Teilern von 12 sind das Monat, Quartal, Halbjahr, Jahr;
   * andere Intervalle laufen in festen Blöcken ab Januar 2000.
   */
  periodFor(now, months) {
    const n = Math.max(1, months);
    const index = now.getFullYear() * 12 + now.getMonth();
    const base = 2000 * 12;
    const startIndex = base + Math.floor((index - base) / n) * n;
    const start = new Date(Math.floor(startIndex / 12), startIndex % 12, 1);
    const end = new Date(Math.floor((startIndex + n) / 12), (startIndex + n) % 12, 0); // letzter Tag
    return { start, end, months: n };
  },

  periodLabel(period) {
    const { start, end, months } = period;
    if (months === 1) return `${this.MONTH_NAMES[start.getMonth()]} ${start.getFullYear()}`;
    if (months === 12 && start.getMonth() === 0) return String(start.getFullYear());
    const from = this.MONTH_SHORT[start.getMonth()] + (start.getFullYear() !== end.getFullYear() ? ' ' + start.getFullYear() : '');
    return `${from}–${this.MONTH_SHORT[end.getMonth()]} ${end.getFullYear()}`;
  },

  startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  },

  /**
   * Fälligkeit eines Zählers. readingTimes: Zeitpunkte (ms) aller Stände dieses Zählers.
   * Ergebnis null = nicht fällig (abgelesen im Zeitraum oder Intervall 0).
   * daysLeft = Tage bis zum letzten Tag des Zeitraums (0 = letzter Tag). „Jetzt“ gilt in den letzten
   * 7 Kalendertagen einschließlich des letzten Tags, also bei daysLeft 0–6 (Dezember: ab 25.12.);
   * bei daysLeft 7 (24.12.) noch „Demnächst“.
   */
  dueStatus({ interval, readingTimes = [], now = new Date() }) {
    if (!interval) return null;
    const period = this.periodFor(now, interval);
    const done = readingTimes.some(time => time >= period.start.getTime() && time <= now.getTime() + 60000);
    if (done) return null;
    const daysLeft = Math.round((this.startOfDay(period.end) - this.startOfDay(now)) / 86400000);
    return { period, daysLeft, area: daysLeft < this.DUE_SOON_DAYS ? 'now' : 'soon', label: this.periodLabel(period) };
  },

  /** Anzahl Nachkommastellen, wie der Wert im Blatt steht (höchstens 4). */
  decimalsOf(value) {
    const text = String(value ?? '').trim().replace(',', '.');
    if (!/^-?\d+(\.\d+)?$/.test(text)) {
      const number = Number(value);
      if (!Number.isFinite(number)) return 0;
      const fixed = String(number);
      return fixed.includes('.') ? Math.min(4, fixed.split('.')[1].length) : 0;
    }
    return text.includes('.') ? Math.min(4, text.split('.')[1].length) : 0;
  },

  formatPlain(value, decimals) {
    return Number(value).toFixed(decimals).replace('.', ',');
  },

  /** Stände eines Zählers, älteste zuerst: [{ time, value }]. */
  sortedReadings(rows, parseTime) {
    return (rows || [])
      .map(row => ({ time: parseTime(row.zeitstempel), value: Number(String(row.wert).replace(',', '.')), row }))
      .filter(entry => entry.time && Number.isFinite(entry.value))
      .sort((a, b) => a.time - b.time);
  },

  /** Größter bisheriger Tagesverbrauch (nur steigende Abschnitte mit mindestens 12 Stunden Abstand). */
  maxDailyRate(readings) {
    let max = 0;
    for (let i = 1; i < readings.length; i++) {
      const days = (readings[i].time - readings[i - 1].time) / 86400000;
      const diff = readings[i].value - readings[i - 1].value;
      if (days >= 0.5 && diff > 0) max = Math.max(max, diff / days);
    }
    return max;
  },

  /**
   * Führende Stellen, die sich seit dem letzten Stand sicher nicht geändert haben.
   * Obergrenze = letzter Stand + größter bisheriger Tagesverbrauch × Tage × 2.
   * Ohne mindestens zwei steigende Stände keine Vorgabe. Gibt '' zurück, wenn nichts sicher ist.
   */
  leadingDigits({ readings, at }) {
    if (!Array.isArray(readings) || readings.length < 2) return { prefix: '', template: '' };
    const last = readings[readings.length - 1];
    const rate = this.maxDailyRate(readings);
    if (!(rate > 0)) return { prefix: '', template: '' };
    const days = Math.max(1, (at - last.time) / 86400000);
    const decimals = this.decimalsOf(last.row ? last.row.wert : last.value);
    const lower = this.formatPlain(last.value, decimals);
    const upper = this.formatPlain(last.value + rate * days * 2, decimals);
    if (lower.length !== upper.length) return { prefix: '', template: lower };
    let common = 0;
    while (common < lower.length && lower[common] === upper[common]) common++;
    let prefix = lower.slice(0, common);
    // Nie mit Komma enden lassen und nie den ganzen Wert vorgeben.
    if (prefix.endsWith(',')) prefix = prefix.slice(0, -1);
    if (prefix.length >= lower.length) prefix = '';
    return { prefix, template: lower };
  },

  /**
   * Tendenz des Tagesverbrauchs gegenüber dem vorigen Abschnitt: up | down | same, null ohne Vergleich.
   * Innerhalb von ±TREND_TOLERANCE gilt der Verbrauch als unverändert.
   */
  trend(before, current) {
    if (!before || !current || before.perDay === null || current.perDay === null) return null;
    if (before.days < 0.5 || current.days < 0.5 || before.perDay < 0 || current.perDay < 0) return null;
    if (before.perDay === 0) return current.perDay === 0 ? 'same' : 'up';
    const ratio = current.perDay / before.perDay;
    if (ratio > 1 + this.TREND_TOLERANCE) return 'up';
    if (ratio < 1 - this.TREND_TOLERANCE) return 'down';
    return 'same';
  },

  /** Verbrauch zwischen zwei Ständen. */
  delta(previous, next) {
    const days = (next.time - previous.time) / 86400000;
    const diff = next.value - previous.value;
    return { diff, days, perDay: days > 0 ? diff / days : null };
  },

  formatNumber(value, maxDecimals = 3) {
    return Number(value).toLocaleString('de-DE', { minimumFractionDigits: 0, maximumFractionDigits: maxDecimals });
  },

  daysText(days) {
    const rounded = Math.round(days);
    if (rounded <= 0) return 'heute';
    if (rounded === 1) return 'vor 1 Tag';
    return `vor ${rounded} Tagen`;
  },

  germanDate(time) {
    const date = new Date(time);
    return `${String(date.getDate()).padStart(2, '0')}.${String(date.getMonth() + 1).padStart(2, '0')}.${date.getFullYear()}`;
  },

  /**
   * Rückmeldung unter dem Eingabefeld. kind: info | warn; trend: up | down | same | null.
   * Bei Füllstandszählern (Öl) sinkt der Wert normal; dort nur der Abstand.
   */
  feedback({ readings, value, at, unit = '', falling = false }) {
    const number = Number(String(value ?? '').replace(',', '.'));
    if (value === '' || value === null || value === undefined || !Number.isFinite(number)) return null;
    const previous = readings && readings.length ? readings[readings.length - 1] : null;
    if (!previous) return { kind: 'info', text: 'Erste Ablesung für diesen Zähler.' };
    const now = { time: at, value: number };
    const d = this.delta(previous, now);
    const since = `Seit ${this.germanDate(previous.time)} (${this.daysText((at - previous.time) / 86400000)})`;
    const u = unit ? ' ' + unit : '';
    if (falling) {
      return { kind: 'info', trend: null, text: `${since}: ${this.formatNumber(d.diff)}${u}` };
    }
    if (d.diff < 0) {
      return { kind: 'warn', trend: null, text: `${since}: Der Wert ist niedriger als zuletzt (${this.formatNumber(previous.value)}${u}). Zählertausch oder Tippfehler?` };
    }
    const trend = readings.length >= 2 ? this.trend(this.delta(readings[readings.length - 2], previous), d) : null;
    const perDay = d.perDay !== null && d.days >= 0.5 ? `, ${this.formatNumber(d.perDay)}${u} je Tag` : '';
    return { kind: 'info', trend, text: `${since}: +${this.formatNumber(d.diff)}${u}${perDay}${trend ? ' ' + this.TREND_TEXT[trend] : ''}` };
  },

  /** Verlauf, neueste zuerst: [{ time, value, diff, days, perDay, trend }]. Trend nur bei steigenden Zählern sinnvoll. */
  history(readings, limit = 24, { falling = false } = {}) {
    const deltas = readings.map((entry, index) => (index > 0 ? this.delta(readings[index - 1], entry) : null));
    const list = readings.map((entry, index) => {
      const d = deltas[index];
      const trend = !falling && d && d.diff >= 0 && index > 1 ? this.trend(deltas[index - 1], d) : null;
      return { time: entry.time, value: entry.value, ...(d || { diff: null, days: null, perDay: null }), trend };
    });
    return list.reverse().slice(0, limit);
  }
};

if (typeof window !== 'undefined') window.meterReading = meterReading;
