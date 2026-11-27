// Dev helper: screenshots the Swagger UI page and reports browser console errors (e.g. CSP violations).
// Usage (API running on :4000): node tools/docs-screenshot.mjs
import { chromium } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const URL_ = process.env.DOCS_URL ?? 'http://localhost:4000/api/docs/';
const OUT = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 1000 }, colorScheme: 'light' });
const problems = [];
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(`${m.type()}: ${m.text()}`));
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

await page.goto(URL_);
await page.waitForSelector('.swagger-ui .opblock', { timeout: 15000 });
console.log('title      :', await page.title());
console.log('operations :', await page.locator('.opblock').count());
console.log('tags       :', (await page.locator('.opblock-tag').allInnerTexts()).map((t) => t.split('\n')[0]).join(', '));

// Overview first (title, description, all operations), then one expanded operation.
await page.screenshot({ path: `${OUT}api-docs.png`, fullPage: false });
await page.locator('#operations-Expenses-post_api_expenses .opblock-summary').click();
await page.waitForSelector('#operations-Expenses-post_api_expenses .opblock-body');
await page.screenshot({ path: `${OUT}api-docs-expanded.png`, fullPage: false });

console.log('console problems:', problems.length ? '\n  ' + problems.join('\n  ') : 'none');
await browser.close();
