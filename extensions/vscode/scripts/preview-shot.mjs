import { chromium } from 'playwright';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const previewUrl = `file://${path.join(__dirname, '..', 'webview', 'preview.html')}`;
const outDir = path.join(__dirname, '..', 'webview', 'shots');
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage({ viewport: { width: 1100, height: 850 } });
page.on('console', (m) => {
  if (m.text().startsWith('[webview')) console.log(m.text());
});
await page.goto(previewUrl);
await page.waitForTimeout(900);
await page.screenshot({ path: path.join(outDir, 'panel.png') });
await browser.close();
console.log('screenshot saved');
