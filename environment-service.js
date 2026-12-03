/**
 * Laufzeitumgebung: sichtbare Kennzeichnung und sicherer lokaler Wechsel.
 * Die Profile kommen ausschließlich aus der ignorierten config.local.js.
 */
const environmentService = {
    backendVersion: '',

    profiles() {
        return CONFIG.ENVIRONMENT_PROFILES || {};
    },

    render() {
        const banner = document.getElementById('environment-banner');
        const label = document.getElementById('environment-banner-label');
        const meta = document.getElementById('environment-banner-meta');
        const select = document.getElementById('environment-switch');
        if (!banner || !label || !meta || !select) return;

        const environment = CONFIG.ENVIRONMENT;
        const profile = this.profiles()[environment] || {};
        const name = profile.label || CONFIG.ENVIRONMENT_LABEL || environment;
        // UX-5: Im Alltag (PROD) kein Band; jede andere Umgebung trägt ein deutliches gelbes Band.
        banner.hidden = environment === 'production';
        banner.className = `environment-banner environment-banner-${environment}`;
        label.textContent = `${name} – keine echten Daten`;
        const info = document.getElementById('environment-info');
        if (info) info.textContent = `Umgebung: ${name}`;
        meta.textContent = this.backendVersion
            ? `Backend ${this.backendVersion}`
            : (CONFIG.API_CONFIGURED ? 'Backend wird geprüft' : 'Keine API konfiguriert');

        const environments = Object.keys(this.profiles());
        select.innerHTML = '';
        if (environments.length < 2) {
            select.hidden = true;
            return;
        }

        environments.forEach(name => {
            const option = document.createElement('option');
            option.value = name;
            option.textContent = this.profiles()[name].label || name;
            select.appendChild(option);
        });
        select.value = environment;
        select.hidden = false;
        select.onchange = () => this.switchTo(select.value);
    },

    setBackendVersion(version) {
        this.backendVersion = String(version || '').trim();
        this.render();
    },

    async switchTo(environment) {
        const target = String(environment || '').trim().toLowerCase();
        const profiles = this.profiles();
        if (!profiles[target] || target === CONFIG.ENVIRONMENT) {
            this.render();
            return false;
        }

        if (target === 'production' && !(await pageDialog.confirm(
            'Du wechselst auf PRODUKTION. Dort arbeitest Du mit echten Daten.',
            { title: 'Auf PRODUKTION wechseln?', yes: 'Ja, zu PRODUKTION wechseln' }))) {
            this.render();
            return false;
        }

        try {
            localStorage.setItem('hv_environment', target);
        } catch (error) {
            console.warn('Umgebung konnte nicht gespeichert werden:', error);
            this.render();
            return false;
        }
        location.reload();
        return true;
    }
};
