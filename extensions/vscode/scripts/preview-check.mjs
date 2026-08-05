import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const previewUrl = (view) => `file://${path.join(__dirname, '..', 'webview', 'preview.html')}${view ? `?view=${view}` : ''}`;

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });

async function check(view) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(previewUrl(view));
  await page.waitForTimeout(900);

  const out = await page.evaluate((view) => {
    const result = {};
    const pick = (sel) => document.querySelector(sel);
    const styleOf = (sel, prop) => {
      const el = pick(sel);
      return el ? getComputedStyle(el)[prop] : `MISSING:${sel}`;
    };

    // Gradient audit — zero gradients is part of the SIGNAL PANEL identity.
    let gradientCount = 0;
    for (const el of document.querySelectorAll('*')) {
      const bi = getComputedStyle(el).backgroundImage;
      if (bi && bi !== 'none' && /gradient/i.test(bi)) gradientCount += 1;
    }
    result.gradientCount = gradientCount;

    result.header = {
      sticky: styleOf('.header', 'position'),
      title: pick('.title')?.textContent,
      subtitle: pick('.subtitle')?.textContent,
      statusText: pick('.status-text')?.textContent,
    };
    result.nav = {
      items: document.querySelectorAll('.nav-item').length,
      activeBg: styleOf('.nav-item.active', 'backgroundColor'),
    };
    result.cards = {
      count: document.querySelectorAll('.card').length,
      radius: styleOf('.card', 'borderRadius'),
      cornerMarks: Boolean(pick('.card') && getComputedStyle(pick('.card'), '::before').content !== 'none'),
    };
    result.grid = { columns: styleOf('.panel-grid', 'gridTemplateColumns') };
    result.accent = getComputedStyle(document.documentElement).getPropertyValue('--ep-accent').trim();

    // Action rows must be laid out (regression: .actions had no CSS).
    result.actionsDisplay = pick('.actions') ? styleOf('.actions', 'display') : 'none';
    // Recent-run tone dots must map to real CSS tones.
    const firstDot = pick('.recent-item .recent-dot');
    result.recentDot = firstDot ? {
      cls: firstDot.className,
      bg: getComputedStyle(firstDot).backgroundColor,
    } : null;

    if (view === 'panel') {
      result.shell = (() => {
        const nav = pick('.side-nav');
        const main = pick('.workspace-main');
        if (!nav || !main) return null;
        return { navLeftOfMain: nav.getBoundingClientRect().right <= main.getBoundingClientRect().left + 1 };
      })();
      result.resultView = {
        lines: document.querySelectorAll('.rv-line').length,
        gutters: document.querySelectorAll('.rv-gutter').length,
      };
      result.diffMode = document.querySelectorAll('.mode-diff').length;
      result.sigChart = document.querySelectorAll('.sig-chart-row').length;
      result.terminalLive = Boolean(pick('.terminal-live'));
      result.toasts = document.querySelectorAll('.toast').length;
      result.progressLeds = document.querySelectorAll('.progress-led').length;
      result.safetyBar = Boolean(pick('.safety-bar-fill'));
    }
    if (view === 'settings') {
      result.settingsSearch = Boolean(pick('.settings-search'));
      result.settingsCards = document.querySelectorAll('.settings .card').length;
      result.toggles = document.querySelectorAll('.toggle-row input[type="checkbox"], .setting input[type="checkbox"]').length;
      result.profilePills = document.querySelectorAll('.profile-pill').length;
      result.sliders = document.querySelectorAll('input[type="range"]').length;
    }
    if (view === 'providers') {
      result.providerItems = document.querySelectorAll('.provider-item').length;
      result.capabilityBadges = document.querySelectorAll('.provider-capabilities .provider-badge').length;
      result.deprecatedBadge = Boolean(pick('.provider-item .provider-badge.fail'));
      result.sparkline = Boolean(pick('.provider-sparkline span'));
      result.autoItems = document.querySelectorAll('.provider-auto-item').length;
      result.modelsText = pick('.provider-output pre.mono')?.textContent?.includes('gpt-4.1') || false;
    }
    if (view === 'runtime') {
      result.clusters = document.querySelectorAll('.runtime-cluster').length;
      result.clusterActive = Boolean(pick('.runtime-cluster.active'));
      result.detailPre = Boolean(pick('.runtime-detail pre.mono'));
      result.settingsInputs = document.querySelectorAll('.runtime-controls input, .runtime-controls select').length;
    }
    if (view === 'diagnostics') {
      result.report = pick('pre.mono')?.textContent?.includes('# Health') || false;
      result.checkerStatus = pick('.provider-output-meta')?.textContent || '';
      result.searchBox = Boolean(pick('input[aria-label="Search diagnostics report"]'));
    }
    return result;
  }, view);

  console.log(`\n===== view: ${view} =====`);
  console.log(JSON.stringify(out, null, 2));
  console.log('JS errors:', errors.length ? errors : 'none');
  await page.close();
  return { view, errors, out };
}

const all = [];
for (const view of ['panel', 'settings', 'providers', 'runtime', 'diagnostics', 'prompts']) {
  all.push(await check(view));
}

await browser.close();

const failures = [];
for (const { view, errors, out } of all) {
  if (errors.length) failures.push(`${view}: console errors`);
  if (out.gradientCount !== 0) failures.push(`${view}: ${out.gradientCount} gradient(s)`);
  if (view === 'panel') {
    if (!out.shell?.navLeftOfMain) failures.push('panel: nav/main layout broken');
    if (out.resultView.lines === 0) failures.push('panel: result view empty');
  }
  if (view === 'providers' && out.capabilityBadges === 0) failures.push('providers: capability badges missing');
}
if (failures.length) {
  console.log('\nFAILURES:', failures.join('\n  - '));
  process.exit(1);
}
console.log('\nALL VIEWS OK');
