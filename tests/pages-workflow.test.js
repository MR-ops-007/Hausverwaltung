import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const workflow = readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8');
const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

const staticScripts = [...index.matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi)]
  .map((match) => match[1].split(/[?#]/, 1)[0])
  .filter((source) => source && !['runtime-config.js', 'runtime-secrets.js'].includes(source));

describe('GitHub-Pages-Build', () => {
  it('baut und veröffentlicht nur aus main', () => {
    expect(workflow).toContain('branches: [ main ]');
    expect(workflow).toContain('actions/upload-pages-artifact@v3');
    expect(workflow).toContain('actions/deploy-pages@v4');
  });

  it('veröffentlicht erst in einem eigenen Job nach abgeschlossenem Build', () => {
    expect(workflow).toMatch(/\n  build:\n    runs-on: ubuntu-latest\n/);
    expect(workflow).toMatch(/\n  deploy:\n    needs: build\n/);
    const buildJob = workflow.slice(workflow.indexOf('\n  build:'), workflow.indexOf('\n  deploy:'));
    const deployJob = workflow.slice(workflow.indexOf('\n  deploy:'));
    expect(buildJob).toContain('actions/upload-pages-artifact@v3');
    expect(buildJob).not.toContain('actions/deploy-pages');
    expect(deployJob).toContain('actions/deploy-pages@v4');
    expect(deployJob).toContain('name: github-pages');
  });

  it('benennt das Pages-Paket je Versuch, damit ein Neustart des Laufs veröffentlichen kann', () => {
    const artifactName = 'github-pages-${{ github.run_attempt }}';
    expect(workflow).toContain(`name: ${artifactName}`);
    expect(workflow).toContain(`artifact_name: ${artifactName}`);
  });

  it('kopiert alle synchron geladenen Frontend-Skripte ins Pages-Artefakt', () => {
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    const requiredScripts = [...html.matchAll(/<script src="([^"]+\.js)(?:\?[^" ]+)?"><\/script>/g)]
      .map(match => match[1])
      .filter(src => !['runtime-config.js', 'runtime-secrets.js', 'apps-script/ContractService.js'].includes(src));
    for (const script of requiredScripts) expect(workflow).toContain(script);
  });

  it('verlangt beide Umgebungsprofile und schreibt keine Zugangsschlüssel', () => {
    for (const variable of [
      'HV_TEST_API_URL', 'HV_TEST_SCRIPT_ID', 'HV_TEST_DEPLOYMENT_ID',
      'HV_PROD_API_URL', 'HV_PROD_SCRIPT_ID', 'HV_PROD_DEPLOYMENT_ID'
    ]) expect(workflow).toContain(variable);
    expect(workflow).not.toContain('APP_ACCESS_KEY');
    expect(workflow).not.toContain('CONTRACT_WRITE_TOKEN');
  });

  it('kopiert oder erzeugt keine lokalen Zugangsschlüssel im Pages-Artefakt', () => {
    expect(workflow).not.toContain('runtime-secrets.js');
    expect(workflow).not.toContain('HV_TEST_ACCESS_KEY');
    expect(workflow).not.toContain('HV_PROD_ACCESS_KEY');
  });

  it('kopiert jedes statische Script aus index.html in das Pages-Artefakt', () => {
    for (const source of staticScripts) {
      expect(workflow, `Pages-Workflow kopiert ${source} nicht`).toContain(source);
    }
    expect(workflow).toContain('node tools/check-frontend-assets.mjs --root=dist-site');
  });

  it('lädt die gemeinsame Zahlungsregelquelle vor der Zahlungsansicht', () => {
    const rulesIndex = index.indexOf('apps-script/PaymentRules.js');
    const paymentUiIndex = index.indexOf('payment-ui.js');

    expect(rulesIndex).toBeGreaterThan(-1);
    expect(paymentUiIndex).toBeGreaterThan(rulesIndex);
  });

  it('aktualisiert sichtbare Verträge und Mieteingänge nach dem Hintergrundladen', () => {
    const fullDataIndex = index.indexOf('dataService.setInitialData(fullData)');
    const refreshCallIndex = index.indexOf('renderVisibleDataViews();', fullDataIndex);
    const helper = index.slice(index.indexOf('function renderVisibleDataViews()'), index.indexOf('function setStatus('));

    expect(fullDataIndex).toBeGreaterThan(-1);
    expect(refreshCallIndex).toBeGreaterThan(fullDataIndex);
    expect(helper).toContain('contractUiService.refresh()');
    expect(helper).toContain('paymentUiService.render()');
    expect(index).toContain('FULL_DATA_EMPTY');
    expect(index).toContain('dataService.state.fullDataError = true');
  });
});
