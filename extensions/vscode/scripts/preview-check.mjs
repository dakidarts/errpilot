import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const previewUrl = `file://${path.join(__dirname, '..', 'webview', 'preview.html')}`;

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(previewUrl);
await page.waitForTimeout(900);

const report = await page.evaluate(() => {
  const out = {};
  const pick = (sel) => document.querySelector(sel);
  const styleOf = (sel, prop) => {
    const el = pick(sel);
    return el ? getComputedStyle(el)[prop] : `MISSING:${sel}`;
  };

  // 1. Gradient audit — every element's backgroundImage must not contain gradient
  const gradientEls = [];
  for (const el of document.querySelectorAll('*')) {
    const bi = getComputedStyle(el).backgroundImage;
    if (bi && bi !== 'none' && /gradient/i.test(bi)) {
      gradientEls.push(`${el.className || el.tagName} → ${bi.slice(0, 60)}`);
    }
  }
  out.gradientCount = gradientEls.length;
  out.gradients = gradientEls.slice(0, 5);

  out.header = {
    bg: styleOf('.header', 'backgroundColor'),
    border: styleOf('.header', 'borderBottomStyle') + ' ' + styleOf('.header', 'borderBottomColor'),
    sticky: styleOf('.header', 'position'),
  };
  out.title = {
    font: styleOf('.title', 'fontFamily').split(',')[0],
    text: pick('.title')?.textContent,
  };
  out.subtitle = pick('.subtitle')?.textContent;
  out.statusLed = {
    dotBg: styleOf('.status-dot', 'backgroundColor'),
    label: pick('.status-label')?.textContent,
    text: pick('.status-text')?.textContent,
  };
  out.nav = {
    items: document.querySelectorAll('.nav-item').length,
    firstIndex: pick('.nav-item .nav-index')?.textContent,
    activeBg: styleOf('.nav-item.active', 'backgroundColor'),
    activeBorder: styleOf('.nav-item.active', 'borderLeftColor'),
  };
  out.cards = {
    count: document.querySelectorAll('.card').length,
    radius: styleOf('.card', 'borderRadius'),
    border: styleOf('.card', 'borderColor'),
    hasCornerMarks: Boolean(pick('.card') && getComputedStyle(pick('.card'), '::before').content !== 'none'),
  };
  out.cardTitle = {
    text: pick('.card-title')?.textContent?.trim(),
    before: getComputedStyle(pick('.card-title'), '::before').width,
  };
  out.grid = {
    columns: styleOf('.panel-grid', 'gridTemplateColumns'),
  };
  out.buttons = {
    primaryBg: styleOf('button:not(.secondary)', 'backgroundColor'),
    primaryColor: styleOf('button:not(.secondary)', 'color'),
    secondaryBorder: styleOf('.secondary', 'borderColor'),
  };
  out.emptyState = {
    present: Boolean(pick('.empty-state')),
    border: styleOf('.empty-state', 'borderStyle'),
  };
  out.progress = {
    leds: document.querySelectorAll('.progress-led').length,
  };
  out.radiusToken = getComputedStyle(document.documentElement).getPropertyValue('--ep-radius').trim();
  out.accent = getComputedStyle(document.documentElement).getPropertyValue('--ep-accent').trim();

  // sidebar + main layout sanity
  const shell = pick('.workspace-shell');
  if (shell) {
    const nav = pick('.side-nav');
    const main = pick('.workspace-main');
    const rNav = nav.getBoundingClientRect();
    const rMain = main.getBoundingClientRect();
    out.layout = { navW: Math.round(rNav.width), mainW: Math.round(rMain.width), navLeftOfMain: rNav.right <= rMain.left + 1 };
  }
  return out;
});

console.log(JSON.stringify(report, null, 2));
console.log('JS errors:', errors.length ? errors : 'none');
await browser.close();
