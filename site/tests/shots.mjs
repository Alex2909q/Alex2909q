// Скриншоти ключових сторінок: node tests/shots.mjs [baseUrl]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2] || 'http://localhost:8788';
const out = new URL('./output/', import.meta.url).pathname;
const browser = await chromium.launch();
const errors = [];
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
  const page = await browser.newPage({ viewport: vp });
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}${name}-home.png`, fullPage: true });
  await page.goto(base + '/product.html?slug=ecoflow-delta-2', { waitUntil: 'networkidle' });
  await page.screenshot({ path: `${out}${name}-product.png`, fullPage: true });
  await page.click('.chat-fab');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}${name}-chat.png` });
  await page.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors');
