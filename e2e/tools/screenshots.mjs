// Dev helper: seeds a throwaway account, screenshots every page in both themes and at mobile width.
// Usage (API on :4000 and client on :5173 running): node tools/screenshots.mjs
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const BASE = 'http://localhost:5173';
const OUT = fileURLToPath(new URL('../screenshots/', import.meta.url));
mkdirSync(OUT, { recursive: true });

const email = `shots-${Date.now()}@example.com`;
const password = 'correct-horse-1';
const browser = await chromium.launch();

async function shoot(theme, viewport, tag, run) {
  const ctx = await browser.newContext({ viewport, colorScheme: theme });
  await ctx.addInitScript((t) => localStorage.setItem('theme', t), theme);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[pageerror ${tag}]`, e.message));
  // The 401 from the logged-out /auth/me probe is expected, so it is not reported.
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && console.log(`[console ${tag}]`, m.text()));
  await run(page, ctx);
  await ctx.close();
}

// Seed through the API using a standalone request context.
const api = (await browser.newContext()).request;
const j = { headers: { 'content-type': 'application/json' } };
await api.post(`${BASE}/api/auth/register`, { ...j, data: { email, password } });
const cats = {};
for (const n of ['Food', 'Rent', 'Travel', 'Shopping', 'Bills']) {
  cats[n] = (await (await api.post(`${BASE}/api/categories`, { ...j, data: { name: n } })).json()).category.id;
}
const now = new Date();
const d = (m, day) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, day)).toISOString().slice(0, 10);
const rows = [
  ['Food', 45000, d(0, 2), 'Groceries'], ['Food', 32050, d(0, 5), 'Dinner with friends'], ['Travel', 120000, d(0, 8), 'Flight to Pune'],
  ['Shopping', 249900, d(0, 10), 'Headphones'], ['Bills', 89900, d(0, 12), 'Internet + phone'], ['Rent', 1800000, d(0, 1), 'November rent'],
  ['Food', 51000, d(1, 4), 'Groceries'], ['Rent', 1800000, d(1, 1), 'October rent'], ['Travel', 60000, d(1, 18), 'Cab rides'],
  ['Shopping', 99900, d(2, 9), 'Shoes'], ['Rent', 1800000, d(2, 1), 'September rent'], ['Bills', 75000, d(3, 6), 'Electricity'],
  ['Food', 64000, d(4, 11), 'Birthday dinner'], ['Travel', 340000, d(5, 20), 'Goa trip'],
];
for (const [c, amountCents, date, note] of rows) {
  await api.post(`${BASE}/api/expenses`, { ...j, data: { categoryId: cats[c], amountCents, date, note } });
}

async function login(page) {
  await page.goto(`${BASE}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.waitForURL(`${BASE}/`);
}

// Tall viewports instead of fullPage: a fullPage capture resizes the window, which restarts the chart's
// bar animation and would screenshot empty bars.
const desktop = { width: 1440, height: 1500 };
const mobile = { width: 390, height: 2700 };

async function settle(page) {
  await page.waitForSelector('.recharts-bar-rectangle');
  await page.waitForSelector('text=Groceries');
  await page.mouse.move(0, 0); // park the pointer so no tooltip/hover state is captured
  await page.waitForTimeout(2000); // chart animation is ~1.5s
}

for (const theme of ['dark', 'light']) {
  await shoot(theme, desktop, `${theme}-login`, async (page) => {
    await page.goto(`${BASE}/login`);
    await page.waitForSelector('form');
    await page.screenshot({ path: `${OUT}${theme}-login.png` });
  });
  await shoot(theme, desktop, `${theme}-app`, async (page) => {
    await login(page);
    await settle(page);
    await page.screenshot({ path: `${OUT}${theme}-dashboard.png` });
    await page.goto(`${BASE}/expenses`);
    await page.waitForSelector('text=Headphones');
    await page.screenshot({ path: `${OUT}${theme}-expenses.png` });
    await page.goto(`${BASE}/categories`);
    await page.waitForSelector('text=Shopping');
    await page.screenshot({ path: `${OUT}${theme}-categories.png` });
  });
}
await shoot('dark', mobile, 'mobile', async (page) => {
  await login(page);
  await settle(page);
  await page.screenshot({ path: `${OUT}mobile-dashboard.png` });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log('mobile horizontal overflow px:', overflow);
});

console.log('screenshots in', OUT);
await browser.close();
