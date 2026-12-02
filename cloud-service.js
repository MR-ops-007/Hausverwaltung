/**
 * CLOUD-SERVICE (v3.0 - Zugangsschlüssel, Lesen per POST)
 *
 * Alle Backend-Aufrufe laufen über post(): Der Zugangsschlüssel wird angehängt, bei
 * UNAUTHORIZED wird einmal nachgefragt und die Anfrage wiederholt.
 */
const cloudService = {
    scriptUrl: CONFIG.API_URL,
    ENABLE_OFFLINE_SYNC: true,
    ACCESS_KEY_STORAGE: 'hv_access_key',
    LEGACY_ACCESS_KEY_STORAGE: 'hv_access_key',
    QUEUE_KEY: 'offline_queue',
    LEGACY_FAILED_QUEUE_KEY: 'offline_queue_failed',
    MAX_KEY_ATTEMPTS: 5,
    REQUEST_TIMEOUT_MS: 20000,   // Schreiben: bei schlechter Verbindung nicht ewig warten, sondern queuen
    READ_TIMEOUT_MS: 60000,      // Lesen großer Datenmengen darf länger dauern
    RETRY_DELAYS_MS: [30000, 120000, 300000], // begrenzte automatische Wiederholungen (danach nur noch Auslöser)
    processingQueue: false,
    retryAttempt: 0,
    retryTimer: null,
    paymentCapabilitiesCache: null,
    rentReviewCapabilitiesCache: null,
    PAYMENT_CAPABILITIES_CACHE_MS: 5 * 60 * 1000,

    // --- Zugangsschlüssel -------------------------------------------------
    getAccessKeyStorage() {
        const environment = CONFIG && CONFIG.ENVIRONMENT;
        return environment ? `${this.ACCESS_KEY_STORAGE}:${environment}` : this.LEGACY_ACCESS_KEY_STORAGE;
    },

    getLocalConfiguredAccessKey() {
        const environment = CONFIG && CONFIG.ENVIRONMENT;
        // Lokale Schlüssel sind ausschließlich für die TEST-Abnahme zulässig.
        // Ein versehentlich befüllter Produktionswert darf niemals verwendet werden.
        if (environment !== 'test') return '';
        const keys = CONFIG && CONFIG.LOCAL_ACCESS_KEYS;
        if (!environment || !keys || typeof keys !== 'object') return '';
        return String(keys[environment] || '').trim();
    },

    getAccessKey() {
        try {
            const scopedKey = localStorage.getItem(this.getAccessKeyStorage()) || '';
            if (scopedKey || this.getAccessKeyStorage() === this.LEGACY_ACCESS_KEY_STORAGE) return scopedKey;

            // Ein vorhandener Schlüssel aus der Zeit vor dem Umgebungs-Switch wird
            // einmalig der aktuell aktiven Umgebung zugeordnet. Danach bleibt er getrennt.
            const legacyKey = localStorage.getItem(this.LEGACY_ACCESS_KEY_STORAGE) || '';
            if (legacyKey) {
                localStorage.setItem(this.getAccessKeyStorage(), legacyKey);
                localStorage.removeItem(this.LEGACY_ACCESS_KEY_STORAGE);
                return legacyKey;
            }
            const configuredKey = this.getLocalConfiguredAccessKey();
            if (configuredKey) {
                localStorage.setItem(this.getAccessKeyStorage(), configuredKey);
                return configuredKey;
            }
            return '';
        } catch (e) { return ''; }
    },

    setAccessKey(key) {
        try { localStorage.setItem(this.getAccessKeyStorage(), key); } catch (e) { /* Speicher nicht verfügbar */ }
    },

    clearAccessKey() {
        try { localStorage.removeItem(this.getAccessKeyStorage()); } catch (e) { /* Speicher nicht verfügbar */ }
        this.paymentCapabilitiesCache = null;
        this.rentReviewCapabilitiesCache = null;
    },

    accessError(message) {
        const error = new Error(message || 'Zugangsschlüssel erforderlich.');
        error.code = 'UNAUTHORIZED';
        return error;
    },

    // Netzwerkfehler und vorübergehende HTTP-Fehler dürfen gequeued werden, Ablehnungen des Backends nicht.
    isTransient(error) {
        return error instanceof TypeError || (error && error.transient === true);
    },

    // --- Anfragen ---------------------------------------------------------
    /** Eine Anfrage mit Zeitlimit. Ein hängender Abruf darf die Queue nicht dauerhaft blockieren. */
    async requestText(body, timeoutMs) {
        if (!this.scriptUrl) {
            const error = new Error('Keine Backend-URL konfiguriert. Bitte config.local.js für die gewünschte Umgebung anlegen.');
            error.code = 'CONFIGURATION_ERROR';
            throw error;
        }
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
        try {
            const response = await fetch(this.scriptUrl, controller
                ? { method: 'POST', body, signal: controller.signal }
                : { method: 'POST', body });
            if (!response.ok) {
                const error = new Error(`HTTP-Fehler! ${response.status}`);
                error.transient = response.status >= 500 || response.status === 429;
                throw error;
            }
            return await response.text();
        } catch (error) {
            if (error && error.name === 'AbortError') {
                const timeout = new Error('Zeitüberschreitung: keine Antwort vom Server.');
                timeout.transient = true;
                throw timeout;
            }
            throw error;
        } finally {
            if (timer) clearTimeout(timer);
        }
    },

    // --- Ladezeit-Diagnose ---------------------------------------------------
    // Protokolliert je Anfrage nur Art, Dauer und Antwortgröße, niemals Inhalte oder Schlüssel.
    REQUEST_LOG_LIMIT: 30,
    REQUEST_LOG_STORAGE: 'hv_request_log',
    requestLogCache: null,

    now() {
        return typeof performance !== 'undefined' && performance && typeof performance.now === 'function'
            ? performance.now()
            : Date.now();
    },

    requestLabel(payload) {
        if (!payload || typeof payload !== 'object') return 'UNBEKANNT';
        if (payload.typ === 'LESEN') return `LESEN ${payload.view || 'alle'}`;
        return String(payload.typ || 'UNBEKANNT');
    },

    byteSize(text) {
        if (!text) return 0;
        try {
            if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
        } catch (e) { /* Fallback unten */ }
        return String(text).length;
    },

    getRequestLogStorage() {
        const environment = CONFIG && CONFIG.ENVIRONMENT;
        return environment ? `${this.REQUEST_LOG_STORAGE}:${environment}` : this.REQUEST_LOG_STORAGE;
    },

    getRequestLog() {
        if (!this.requestLogCache) {
            let stored = [];
            try {
                const parsed = JSON.parse(localStorage.getItem(this.getRequestLogStorage()) || '[]');
                if (Array.isArray(parsed)) stored = parsed;
            } catch (e) { stored = []; }
            this.requestLogCache = stored.slice(-this.REQUEST_LOG_LIMIT);
        }
        return this.requestLogCache.slice();
    },

    recordRequest(entry) {
        const log = this.getRequestLog();
        log.push({
            label: String(entry.label || 'UNBEKANNT'),
            at: new Date().toISOString(),
            ms: Math.max(0, Math.round(entry.ms || 0)),
            parseMs: Math.max(0, Math.round(entry.parseMs || 0)),
            bytes: Math.max(0, Math.round(entry.bytes || 0)),
            ok: entry.ok !== false,
            error: entry.ok === false ? String(entry.error || 'Fehler').slice(0, 80) : ''
        });
        this.requestLogCache = log.slice(-this.REQUEST_LOG_LIMIT);
        try {
            localStorage.setItem(this.getRequestLogStorage(), JSON.stringify(this.requestLogCache));
        } catch (e) { /* Diagnose darf nie den eigentlichen Abruf stören */ }
        try {
            if (typeof document !== 'undefined' && document && typeof CustomEvent !== 'undefined') {
                document.dispatchEvent(new CustomEvent('hv-request-timing'));
            }
        } catch (e) { /* ignorieren */ }
    },

    // Sichtbarkeit der Ladezeit-Anzeige: auf TEST standardmäßig offen, sonst hinter dem
    // Info-Symbol. Die Wahl wird je Umgebung auf dem Gerät gemerkt.
    DIAGNOSTICS_VISIBLE_STORAGE: 'hv_diagnostics_visible',

    getDiagnosticsStorage() {
        const environment = CONFIG && CONFIG.ENVIRONMENT;
        return environment ? `${this.DIAGNOSTICS_VISIBLE_STORAGE}:${environment}` : this.DIAGNOSTICS_VISIBLE_STORAGE;
    },

    isDiagnosticsVisible() {
        let stored = null;
        try { stored = localStorage.getItem(this.getDiagnosticsStorage()); } catch (e) { stored = null; }
        if (stored === '1') return true;
        if (stored === '0') return false;
        return Boolean(CONFIG && CONFIG.ENVIRONMENT === 'test');
    },

    setDiagnosticsVisible(visible) {
        try { localStorage.setItem(this.getDiagnosticsStorage(), visible ? '1' : '0'); } catch (e) { /* ignorieren */ }
    },

    clearRequestLog() {
        this.requestLogCache = [];
        try { localStorage.removeItem(this.getRequestLogStorage()); } catch (e) { /* ignorieren */ }
    },

    formatDuration(ms) {
        if (ms < 1000) return `${Math.round(ms)} ms`;
        return `${(ms / 1000).toFixed(1).replace('.', ',')} s`;
    },

    formatBytes(bytes) {
        if (bytes < 1024) return `${bytes} B`;
        if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
    },

    /** Kurzfassung: letzter Lauf je Anfrageart, die langsamste zuerst. */
    requestSummary() {
        const latest = new Map();
        this.getRequestLog().forEach(entry => latest.set(entry.label, entry));
        return Array.from(latest.values())
            .sort((a, b) => (b.ms + b.parseMs) - (a.ms + a.parseMs))
            .map(entry => entry.ok
                ? `${entry.label}: ${this.formatDuration(entry.ms + entry.parseMs)} · ${this.formatBytes(entry.bytes)}`
                : `${entry.label}: Fehler nach ${this.formatDuration(entry.ms)}`)
            .join(' | ');
    },

    /** Sendet eine Anfrage und zeigt dabei Spinner/Hinweis (busy-indicator.js), falls geladen. */
    async post(payload, options = {}) {
        const indicator = typeof busyIndicator !== 'undefined' && busyIndicator ? busyIndicator : null;
        const token = indicator ? indicator.begin(payload) : null;
        let ok = false;
        try {
            const result = await this.postOnce(payload, options);
            // Leere Antwort (null) ist keine Bestätigung: niemals als gespeichert anzeigen.
            ok = result != null && result.status !== 'error';
            return result;
        } finally {
            if (indicator) indicator.end(token, { ok });
        }
    },

    async postOnce(payload, { allowPrompt = true, timeoutMs = this.REQUEST_TIMEOUT_MS } = {}) {
        const label = this.requestLabel(payload);
        for (let attempt = 0; attempt < this.MAX_KEY_ATTEMPTS; attempt++) {
            const startedAt = this.now();
            let text;
            try {
                text = await this.requestText(JSON.stringify({ ...payload, key: this.getAccessKey() }), timeoutMs);
            } catch (error) {
                this.recordRequest({ label, ms: this.now() - startedAt, ok: false, error: error && error.message });
                throw error;
            }
            const receivedAt = this.now();
            let result = null;
            if (text && text.trim() !== '') {
                try { result = JSON.parse(text); } catch (e) {
                    this.recordRequest({ label, ms: receivedAt - startedAt, bytes: this.byteSize(text), ok: false, error: 'Antwortformat nicht lesbar' });
                    const error = new Error('Antwortformat nicht lesbar.');
                    error.unclear = true;
                    throw error;
                }
            }
            this.recordRequest({
                label: result && result.code === 'UNAUTHORIZED' ? `${label} (abgelehnt)`
                    : result && result.unchanged === true ? `${label} (unverändert)` : label,
                ms: receivedAt - startedAt,
                parseMs: this.now() - receivedAt,
                bytes: this.byteSize(text)
            });
            if (!result || result.code !== 'UNAUTHORIZED') return result;

            if (!allowPrompt || typeof accessUi === 'undefined') throw this.accessError(result.message);
            const hadKey = Boolean(this.getAccessKey());
            this.clearAccessKey();
            const entered = await accessUi.prompt(hadKey
                ? 'Der gespeicherte Zugangsschlüssel wurde abgelehnt. Bitte erneut eingeben.'
                : 'Für den Zugriff auf die Daten wird der Zugangsschlüssel benötigt.');
            if (!entered) throw this.accessError('Zugangsschlüssel nicht eingegeben.');
            this.setAccessKey(entered);
        }
        throw this.accessError('Zugangsschlüssel wurde mehrfach abgelehnt.');
    },

    async read(view, extra = {}) {
        // data: [] schützt ein älteres Backend (< 4.8.0): Es würde die Anfrage sonst als Zählerstand anhängen.
        const result = await this.post({ typ: 'LESEN', view, data: [], ...extra }, { timeoutMs: this.READ_TIMEOUT_MS });
        if (!result || result.status === 'success' || result.status === 'error') {
            throw new Error((result && result.status === 'error' && result.message)
                || 'Das Backend unterstützt Lesen per POST nicht (Version 4.8.0 erforderlich).');
        }
        return result;
    },

    loadCapabilities() { return this.read('vertrag_capabilities'); },

    async loadPaymentCapabilities(force = false) {
        if (!force && this.paymentCapabilitiesCache
            && Date.now() - this.paymentCapabilitiesCache.loadedAt < this.PAYMENT_CAPABILITIES_CACHE_MS) {
            return this.paymentCapabilitiesCache.value;
        }
        const capabilities = await this.loadCapabilities();
        if (capabilities.payment_writes !== true || capabilities.payment_schema_ready !== true) {
            const missing = Array.isArray(capabilities.payment_schema_missing) && capabilities.payment_schema_missing.length
                ? ` Fehlende Spalten: ${capabilities.payment_schema_missing.join(', ')}.`
                : '';
            const error = new Error(`Der Zahlungsbereich ist im Backend noch nicht freigegeben.${missing}`);
            error.code = 'PAYMENT_SCHEMA_NOT_READY';
            throw error;
        }
        this.paymentCapabilitiesCache = { loadedAt: Date.now(), value: capabilities };
        return capabilities;
    },

    loadDashboardData() { return this.read('dashboard'); },
    /**
     * Mit bekanntem Datenstand (ab Backend 4.8.18) antwortet das Backend bei unveränderten
     * Daten nur mit `{ unchanged: true }`. Ältere Backends ignorieren den Parameter.
     */
    stampOptions(knownStamp) {
        return knownStamp ? { known_stamp: String(knownStamp) } : {};
    },

    loadConsumptionData(knownStamp = '') { return this.read('verbrauch', this.stampOptions(knownStamp)); },
    loadZaehlerstaende() { return this.read('zaehlerstaende'); },

    async refreshConsumptionViews() {
        const result = await this.post({ typ: 'VERBRAUCH_VIEWS_AKTUALISIEREN' });
        if (!result || result.status !== 'success') {
            throw new Error(result && result.message || 'Die Verbrauchsdaten konnten nicht aktualisiert werden.');
        }
        return result;
    },

    async loadBackgroundData(knownStamp = '') {
        // Erst offene Einträge senden, dann lesen: So zeigen die geladenen Daten den Stand der Datenbank
        // nach der Synchronisation und nicht davor.
        await this.processOfflineQueue();
        // Schlanker Startabruf ab Backend 4.8.17. Ältere Backends kennen die View nicht
        // und liefern dafür alle Blätter; das Frontend bleibt damit kompatibel.
        return this.read('stammdaten', this.stampOptions(knownStamp));
    },

    // --- Schutz vor Schreiben auf altem Datenstand -------------------------------
    // Zählerstände dürfen auch auf dem zwischengespeicherten Stand erfasst werden; sie
    // sind ohnehin offline-fähig. Alle anderen Schreibvorgänge hängen vom aktuellen
    // Stand ab (Dubletten, Vertragsstand, Prüfsignatur) und warten auf frische Daten.
    STALE_SAFE_WRITE_TYPES: ['ZAEHLERSTAND_NEU'],

    assertFreshData(typ) {
        const state = typeof dataService !== 'undefined' && dataService && dataService.state;
        if (!state || state.dataStale !== true) return;
        if (this.STALE_SAFE_WRITE_TYPES.includes(String(typ || ''))) return;
        const error = new Error('Die Daten werden gerade aktualisiert. Bitte warten, bis oben „System vollständig geladen“ steht, und dann erneut speichern.');
        error.code = 'DATA_STALE';
        throw error;
    },

    /**
     * Fehler aus einer Backend-Antwort: Text, Code und – ab Backend 4.8.23 – das betroffene
     * Formularfeld (`field`), damit die Oberfläche es markieren kann.
     */
    backendError(result, fallback) {
        const error = new Error(result && result.message || fallback);
        if (result && result.code) error.code = result.code;
        if (result && result.field) error.field = result.field;
        return error;
    },

    async saveContract(payload) {
        this.assertFreshData(payload && payload.typ);
        // Financial changes must receive an explicit server acknowledgement; never queue them.
        const capabilities = await this.loadCapabilities();
        if (capabilities.contract_writes !== true) throw new Error('Backend unterstützt Vertragsänderungen noch nicht.');
        const result = await this.post(payload);
        if (!result || result.status !== 'success' || !result.vertrag || !result.anpassung) {
            throw this.backendError(result, 'Die Vertragsänderung wurde vom Server nicht bestätigt. Bitte die App neu laden und prüfen, ob sie gespeichert ist.');
        }
        return result;
    },

    /**
     * Miete ändern (ab Backend 4.8.24): neue Miete ab, Korrektur oder Stornieren einer geplanten
     * Änderung. Wie alle Vertragsänderungen nie in die Offline-Queue.
     */
    async saveRentChange(payload) {
        if (!payload || payload.typ !== 'MIETE_AENDERN') throw new Error('Unbekannter Vertragsvorgang.');
        this.assertFreshData(payload.typ);
        const capabilities = await this.loadCapabilities();
        if (capabilities.rent_change_writes !== true) {
            throw new Error(capabilities.rent_change_writes === undefined
                ? 'Das Backend unterstützt „Miete ändern“ noch nicht (Version 4.8.24 erforderlich).'
                : '„Miete ändern“ ist für dieses Gerät nicht freigegeben.');
        }
        const result = await this.post(payload);
        if (!result || result.status !== 'success' || !result.vertrag || !result.anpassung) {
            throw this.backendError(result, 'Die Mietänderung wurde vom Server nicht bestätigt. Bitte die App neu laden und prüfen, ob sie gespeichert ist.');
        }
        return result;
    },

    /**
     * Neuer Vertrag: Mieterwechsel oder Neuvermietung (ab Backend 4.8.20). Wie alle
     * Vertragsänderungen nie in die Offline-Queue; nur eine ausdrückliche Bestätigung zählt.
     * Ein Fehler trägt den Code des Backends (z. B. NEW_LEASE_ID_CONFLICT).
     */
    async saveNewContract(payload) {
        const typ = payload && payload.typ;
        if (typ !== 'MIETERWECHSEL_ANLEGEN' && typ !== 'NEUVERMIETUNG_ANLEGEN') throw new Error('Unbekannter Vertragsvorgang.');
        this.assertFreshData(typ);
        const capabilities = await this.loadCapabilities();
        const allowed = typ === 'MIETERWECHSEL_ANLEGEN' ? capabilities.tenant_change_writes : capabilities.new_lease_writes;
        if (allowed !== true) {
            throw new Error(typ === 'NEUVERMIETUNG_ANLEGEN' && capabilities.new_lease_writes === undefined
                ? 'Das Backend unterstützt die Neuvermietung noch nicht (Version 4.8.20 erforderlich).'
                : 'Dieses Gerät darf keine Verträge anlegen.');
        }
        const result = await this.post(payload);
        if (!result || result.status !== 'success' || !result.vertrag_neu) {
            throw this.backendError(result, 'Die Vertragsanlage wurde vom Server nicht bestätigt. Bitte die App neu laden und prüfen, ob der Vertrag angelegt ist.');
        }
        return result;
    },

    /**
     * Prüft die Freigabe für Prüfabschlüsse. Eine positive Antwort wird wie beim
     * Zahlungsweg fünf Minuten wiederverwendet, damit nicht jeder Klick zwei
     * Backend-Anfragen braucht. Das Backend prüft Rolle und Schema beim Schreiben
     * ohnehin selbst.
     */
    async loadRentReviewCapabilities(force = false) {
        if (!force && this.rentReviewCapabilitiesCache
            && Date.now() - this.rentReviewCapabilitiesCache.loadedAt < this.PAYMENT_CAPABILITIES_CACHE_MS) {
            return this.rentReviewCapabilitiesCache.value;
        }
        const capabilities = await this.loadCapabilities();
        if (capabilities.rent_increase_review_writes !== true) {
            const error = new Error('Prüfabschlüsse für Mieterhöhungen sind im Backend noch nicht eingerichtet.');
            error.code = 'RENT_REVIEW_SCHEMA_NOT_READY';
            throw error;
        }
        this.rentReviewCapabilitiesCache = { loadedAt: Date.now(), value: capabilities };
        return capabilities;
    },

    async saveRentIncreaseReview(payload) {
        this.assertFreshData(payload && payload.typ);
        await this.loadRentReviewCapabilities();
        const result = await this.post(payload);
        if (!result || result.status !== 'success' || !result.review) {
            // Nach einer Ablehnung beim nächsten Versuch frisch prüfen.
            this.rentReviewCapabilitiesCache = null;
            throw new Error(result && result.message || 'Prüfstatus wurde nicht bestätigt.');
        }
        return result;
    },

    /** Legt den Eintrag in die Queue. Nur wenn er nachweislich gespeichert wurde, gilt er als offline gesichert. */
    queueForLater(transactionData, message) {
        if (!this.saveToOfflineQueue(transactionData)) {
            if (this.getQueueProblems().length > 0) {
                return {
                    status: 'error',
                    code: 'QUEUE_CORRUPT',
                    message: 'Die gespeicherte Offline-Queue ist beschädigt, deshalb kann nichts zwischengespeichert werden. ' +
                        'Bitte oben auf der Seite „Sichern und zurücksetzen“ wählen und danach erneut speichern.'
                };
            }
            return {
                status: 'error',
                code: 'QUEUE_WRITE_FAILED',
                message: 'Der Wert konnte nicht gesendet und auch nicht auf diesem Gerät zwischengespeichert werden. ' +
                    'Bitte die Eingabe nicht schließen und später erneut speichern (oder den Wert notieren).'
            };
        }
        this.scheduleRetry();
        return { status: 'success', queued: true, message };
    },

    async saveTransaction(transactionData) {
        this.assertFreshData(transactionData && transactionData.typ);
        if (this.ENABLE_OFFLINE_SYNC && !navigator.onLine) {
            return this.queueForLater(transactionData, 'Offline gespeichert');
        }
        try {
            const result = await this.post(transactionData);

            // Nur eine ausdrückliche Bestätigung des Backends gilt als gespeichert.
            if (result && result.status === 'success') {
                const confirmed = { status: 'success', message: result.message || 'Erfolgreich' };
                ['angelegt', 'bereits_vorhanden', 'ueberschrieben'].forEach(key => {
                    if (typeof result[key] === 'number') confirmed[key] = result[key];
                });
                return confirmed;
            }
            if (result && result.status === 'error') {
                if (this.ENABLE_OFFLINE_SYNC && result.transient === true) {
                    return this.queueForLater(transactionData, 'In Queue verschoben');
                }
                const failure = {
                    status: 'error',
                    code: result.code,
                    conflicts: result.conflicts,
                    message: result.message || 'Backend-Fehler'
                };
                // Ab Backend 4.8.23: betroffenes Feld, damit die Oberfläche es markieren kann.
                if (result.field) failure.field = result.field;
                // Zählerstände: welcher Zähler betroffen ist, damit sein Eingabefeld markiert wird.
                if (result.zaehler_id) failure.zaehler_id = result.zaehler_id;
                return failure;
            }
            return this.handleUnclearResponse(transactionData);
        } catch (error) {
            if (this.ENABLE_OFFLINE_SYNC && this.isTransient(error)) {
                return this.queueForLater(transactionData, 'In Queue verschoben');
            }
            if (error && error.unclear) {
                return this.handleUnclearResponse(transactionData);
            }
            // Ablehnungen (falscher Schlüssel, Validierung) werden gemeldet, nicht gequeued.
            return { status: 'error', code: error.code, message: error.message };
        }
    },

    /**
     * Leere oder nicht lesbare Antwort: Ob das Backend gespeichert hat, ist unklar. Zählerstände sind über
     * die stand_id idempotent und werden deshalb sicher erneut gesendet; alles andere gilt als nicht bestätigt.
     */
    handleUnclearResponse(transactionData) {
        if (this.ENABLE_OFFLINE_SYNC && transactionData && transactionData.typ === 'ZAEHLERSTAND_NEU') {
            return this.queueForLater(transactionData, 'Antwort unklar, wird erneut gesendet');
        }
        return { status: 'error', message: 'Das Backend hat das Speichern nicht eindeutig bestätigt.' };
    },

    // --- Offline-Queue ----------------------------------------------------
    // Eintrag: { id, payload, status: 'pending' | 'rejected', queued_at, code?, message?, conflicts? }
    // pending  = noch nicht bestätigt, wird erneut versucht.
    // rejected = vom Backend abgelehnt (z. B. CONFLICT); bleibt sichtbar, bis der Nutzer entscheidet.
    // Schlüssel, deren Inhalt nicht lesbar war. Solange ein Schlüssel hier steht, wird er nicht überschrieben.
    corruptKeys: {},

    readQueue(key) {
        let raw = null;
        try { raw = localStorage.getItem(key); } catch (e) {
            this.corruptKeys[key] = { unreadable: true };
            return [];
        }
        if (!raw) {
            delete this.corruptKeys[key];
            return [];
        }
        try {
            const queue = JSON.parse(raw);
            if (Array.isArray(queue)) {
                delete this.corruptKeys[key];
                return queue;
            }
        } catch (e) { /* defekt, siehe unten */ }
        // Defekte Daten nicht als leere Queue behandeln und nicht überschreiben: Sie bleiben unverändert
        // liegen, die Anzeige meldet den Fehler, bis der Nutzer sie bewusst sichert und zurücksetzt.
        this.corruptKeys[key] = { unreadable: false };
        return [];
    },

    /** Beschädigte Queue-Daten (leer, wenn alles lesbar ist). */
    getQueueProblems() {
        return Object.keys(this.corruptKeys).map(key => ({ key, ...this.corruptKeys[key] }));
    },

    /** Rohtext einer beschädigten Queue, zum Kopieren und für manuelle Rettung. */
    getCorruptRaw(key) {
        try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
    },

    /**
     * Sichert beschädigte Queue-Daten und setzt sie zurück, in zwei Phasen:
     * 1. Alle beschädigten Schlüssel werden unter eigenen Schlüsseln gesichert und durch Zurücklesen
     *    geprüft. Misslingt eine Sicherung, bleiben alle Originale unverändert (bereits angelegte
     *    Sicherungskopien sind harmlos und werden gemeldet).
     * 2. Erst danach werden die Originale entfernt. Misslingt das für einen Schlüssel, wird genau gemeldet,
     *    was bereits zurückgesetzt wurde und was noch beschädigt ist. Ein erneuter Aufruf schließt den Rest ab.
     * Die Meldung (message) beschreibt in jedem Fall den tatsächlichen Zustand.
     */
    resolveCorruptQueue() {
        this.readEntries(); // Zustand aktualisieren, bevor etwas gesichert wird
        const backups = [];
        const toRemove = [];

        for (const key of Object.keys(this.corruptKeys)) {
            let raw;
            try { raw = localStorage.getItem(key); } catch (e) {
                return { ok: false, backups, message: 'Der Speicher ist nicht lesbar. Die beschädigten Originale wurden nicht verändert.' };
            }
            if (!raw) { toRemove.push({ key, backupKey: null }); continue; }
            const backupKey = `${key}_defekt_${this.legacyEntryId(raw, 0, '')}`;
            try {
                localStorage.setItem(backupKey, raw);
                if (localStorage.getItem(backupKey) !== raw) throw new Error('nicht gespeichert');
            } catch (e) {
                const copies = backups.length > 0 ? ` Bereits angelegte Sicherungskopien: ${backups.join(', ')}.` : '';
                return {
                    ok: false,
                    backups,
                    message: `Die Sicherung von „${key}“ konnte nicht gespeichert werden. Die beschädigten Originale wurden nicht verändert.${copies}`
                };
            }
            backups.push(backupKey);
            toRemove.push({ key, backupKey });
        }

        const reset = [];
        for (const { key } of toRemove) {
            let removed = false;
            try {
                localStorage.removeItem(key);
                removed = localStorage.getItem(key) === null;
            } catch (e) { removed = false; }
            if (!removed) {
                const remaining = toRemove.map(item => item.key).filter(candidate => !reset.includes(candidate));
                this.notifyQueueChange();
                return {
                    ok: false,
                    partial: reset.length > 0,
                    backups,
                    reset,
                    remaining,
                    message: `Teilweise abgeschlossen. Gesichert unter: ${backups.join(', ') || '–'}. ` +
                        `Zurückgesetzt: ${reset.join(', ') || 'nichts'}. ` +
                        `Noch beschädigt und nicht zurückgesetzt: ${remaining.join(', ')}. ` +
                        'Bitte „Sichern und zurücksetzen“ erneut wählen.'
                };
            }
            delete this.corruptKeys[key];
            reset.push(key);
        }

        this.notifyQueueChange();
        return { ok: true, backups, reset, message: `Gesichert unter: ${backups.join(', ') || '(nichts zu sichern)'}` };
    },

    /** Schreibt die Queue und prüft durch Zurücklesen, ob sie wirklich gespeichert wurde. */
    writeQueue(key, queue) {
        if (this.corruptKeys[key]) return false; // beschädigte Daten niemals überschreiben
        try {
            if (queue.length === 0) {
                localStorage.removeItem(key);
                return true;
            }
            const text = JSON.stringify(queue);
            localStorage.setItem(key, text);
            return localStorage.getItem(key) === text;
        } catch (e) {
            return false;
        }
    },

    newEntryId() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
        return 'q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
    },

    /** Stabile ID für übernommene ältere Einträge, damit sie auch ohne erfolgreiches Speichern wiederzufinden sind. */
    legacyEntryId(raw, index, prefix) {
        const text = JSON.stringify(raw) || '';
        let hash = 5381;
        for (let i = 0; i < text.length; i++) hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
        return `${prefix}${hash.toString(36)}-${index}`;
    },

    isEntry(raw) {
        return Boolean(raw && typeof raw === 'object' && raw.id && raw.payload);
    },

    /**
     * Liest die Queue; ältere Formate (rohe Payloads, Liste offline_queue_failed) werden übernommen.
     * Die alte Liste wird erst entfernt, nachdem die übernommene Queue nachweislich gespeichert ist.
     */
    readEntries() {
        const stored = this.readQueue(this.QUEUE_KEY);
        const legacyFailed = this.readQueue(this.LEGACY_FAILED_QUEUE_KEY);
        let changed = legacyFailed.length > 0;

        const entries = stored.map((raw, index) => {
            if (this.isEntry(raw)) return raw;
            changed = true;
            return { id: this.legacyEntryId(raw, index, 'q'), payload: raw, status: 'pending', queued_at: null };
        });
        legacyFailed.forEach((raw, index) => {
            const entry = this.isEntry(raw) ? raw : {
                id: this.legacyEntryId(raw, index, 'f'),
                payload: raw,
                status: 'rejected',
                queued_at: null,
                message: 'Früher vom Backend abgelehnt (Grund nicht gespeichert).'
            };
            if (!entries.some(existing => existing.id === entry.id)) entries.push(entry);
        });

        if (changed) {
            const persisted = this.writeQueue(this.QUEUE_KEY, entries);
            if (persisted && legacyFailed.length > 0) this.writeQueue(this.LEGACY_FAILED_QUEUE_KEY, []);
        }
        return entries;
    },

    updateEntry(id, change) {
        return this.writeQueue(this.QUEUE_KEY, this.readEntries().map(entry => (entry.id === id ? change(entry) : entry)));
    },

    removeEntry(id) {
        return this.writeQueue(this.QUEUE_KEY, this.readEntries().filter(entry => entry.id !== id));
    },

    dispatch(eventName) {
        if (typeof document !== 'undefined' && typeof CustomEvent !== 'undefined') {
            document.dispatchEvent(new CustomEvent(eventName));
        }
    },

    notifyQueueChange() {
        this.dispatch('hv-queue-changed');
    },

    /** true nur, wenn der Eintrag nachweislich persistent gespeichert wurde. */
    saveToOfflineQueue(transaction) {
        const entries = this.readEntries();
        entries.push({
            id: this.newEntryId(),
            payload: transaction,
            status: 'pending',
            queued_at: new Date().toISOString()
        });
        const persisted = this.writeQueue(this.QUEUE_KEY, entries);
        if (persisted) this.notifyQueueChange();
        return persisted;
    },

    getQueueSummary() {
        const entries = this.readEntries();
        const countValues = list => list.reduce((sum, entry) => {
            const data = entry.payload && entry.payload.data;
            return sum + (Array.isArray(data) ? data.length : 1);
        }, 0);
        const pending = entries.filter(entry => entry.status !== 'rejected');
        const rejected = entries.filter(entry => entry.status === 'rejected');
        return {
            entries,
            pending: pending.length,
            rejected: rejected.length,
            values: countValues(entries),
            problems: this.getQueueProblems()
        };
    },

    discardQueueEntry(id) {
        this.removeEntry(id);
        this.notifyQueueChange();
    },

    resetEntry(id, payloadChange) {
        this.updateEntry(id, entry => ({
            ...entry,
            status: 'pending',
            code: undefined,
            message: undefined,
            conflicts: undefined,
            payload: payloadChange ? payloadChange(entry.payload) : entry.payload
        }));
        this.notifyQueueChange();
    },

    /** Abgelehnten Eintrag unverändert erneut versuchen (nicht für fachliche Konflikte gedacht). */
    retryEntry(id) {
        this.resetEntry(id);
    },

    /** Konflikt bewusst auflösen: vorhandenen Wert mit Grund überschreiben. */
    prepareOverwrite(id, grund) {
        this.resetEntry(id, payload => ({ ...payload, ueberschreiben: { grund } }));
    },

    /** Konflikt bewusst auflösen: Wert ausdrücklich als zusätzliche Ablesung speichern. */
    prepareNewReading(id) {
        this.resetEntry(id, payload => ({ ...payload, neueAblesung: true }));
    },

    hasPending() {
        return this.readEntries().some(entry => entry.status !== 'rejected');
    },

    // Begrenzte automatische Wiederholung (kein Dauer-Polling). Danach lösen nur noch App-Start,
    // online-Ereignis, Zurückkehren zur App und der Button eine Übertragung aus.
    scheduleRetry() {
        if (!this.ENABLE_OFFLINE_SYNC || this.retryTimer || typeof setTimeout !== 'function') return;
        if (this.retryAttempt >= this.RETRY_DELAYS_MS.length) return;
        const delay = this.RETRY_DELAYS_MS[this.retryAttempt];
        this.retryAttempt += 1;
        this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.processOfflineQueue({ scheduled: true });
        }, delay);
    },

    cancelRetry() {
        if (this.retryTimer) {
            clearTimeout(this.retryTimer);
            this.retryTimer = null;
        }
    },

    /**
     * Sendet offene (pending) Einträge der Reihe nach. Nur bestätigte Einträge verlassen die Queue.
     * Netz-, Zeitlimit-, Schlüssel-, unklare und vorübergehende Backend-Fehler lassen den Rest liegen
     * und planen eine begrenzte Wiederholung. Echte Ablehnungen werden mit Grund markiert und
     * bleiben sichtbar, bis der Nutzer sie auflöst oder verwirft; sie blockieren den Rest nicht.
     * force und zeitgesteuerte Wiederholungen (scheduled) ignorieren navigator.onLine (der Wert ist in
     * schlechten Netzen unzuverlässig).
     */
    async processOfflineQueue({ force = false, allowPrompt = false, scheduled = false } = {}) {
        if (!this.ENABLE_OFFLINE_SYNC || this.processingQueue) return this.getQueueSummary();
        if (!scheduled) {
            this.cancelRetry();
            this.retryAttempt = 0;
        }
        if (!this.hasPending()) return this.getQueueSummary();
        // Zeitgesteuerte Wiederholungen und ausdrückliche Auslöser entscheiden per Versuch, nicht per
        // navigator.onLine. Der Wert kann fälschlich false sein; die Versuche sind begrenzt.
        if (!force && !scheduled && !navigator.onLine) return this.getQueueSummary();

        this.processingQueue = true;
        let confirmed = 0;
        let interrupted = false;
        try {
            const ids = this.readEntries().filter(entry => entry.status !== 'rejected').map(entry => entry.id);
            for (const id of ids) {
                const entry = this.readEntries().find(candidate => candidate.id === id);
                if (!entry) continue;
                let result;
                try {
                    result = await this.post(entry.payload, { allowPrompt });
                } catch (error) {
                    interrupted = true; // Netzwerk, Zeitlimit, Schlüssel, unlesbare Antwort: später erneut
                    break;
                }
                if (result && result.status === 'success') {
                    this.removeEntry(id);
                    confirmed += 1;
                    continue;
                }
                if (result && result.status === 'error' && result.transient !== true) {
                    this.updateEntry(id, current => ({
                        ...current,
                        status: 'rejected',
                        code: result.code,
                        message: result.message,
                        conflicts: result.conflicts,
                        rejected_at: new Date().toISOString()
                    }));
                    console.warn('Queue-Eintrag vom Backend abgelehnt:', result.message);
                    continue;
                }
                interrupted = true; // leere/unklare Antwort oder vorübergehender Fehler: nicht als abgelehnt werten
                break;
            }
        } finally {
            this.processingQueue = false;
            if (confirmed > 0) this.dispatch('hv-queue-synced');
            this.notifyQueueChange();
        }
        if (this.hasPending()) {
            if (interrupted) this.scheduleRetry();
        } else {
            this.retryAttempt = 0;
        }
        return this.getQueueSummary();
    }
};
