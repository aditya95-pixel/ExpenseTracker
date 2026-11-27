import { test, expect } from '@playwright/test';
import { signUpViaApi } from './helpers';

// These only make sense against the single-origin server (API + built SPA in one process), which is how the app
// is deployed. Run with: npm run test:single-origin. In the normal dev-proxy mode they are skipped.
test.describe('single-origin deployment', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(!testInfo.project.metadata.singleOrigin, 'needs the single-origin server');
  });

  test('deep links load directly and survive a refresh', async ({ page }) => {
    await signUpViaApi(page);
    for (const [path, heading] of [['/expenses', 'Expenses'], ['/categories', 'Categories']] as const) {
      await page.goto(path); // a cold request for a client-side route: the server must fall back to index.html
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await page.reload();
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
  });

  test('every page works under the strict Content-Security-Policy (no violations)', async ({ page }) => {
    const problems: string[] = [];
    page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && problems.push(m.text()));
    page.on('pageerror', (e) => problems.push(e.message));

    await signUpViaApi(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.locator('.recharts-wrapper')).toBeVisible(); // charts render (inline styles allowed)
    await page.getByRole('link', { name: 'Expenses' }).click();
    await page.getByRole('button', { name: 'Add expense' }).first().click(); // opens the modal
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Categories' }).click();
    await expect(page.getByRole('heading', { name: 'Categories' })).toBeVisible();
    await page.getByRole('button', { name: /Switch to (dark|light) mode/ }).click(); // theme script + toggle

    expect(problems, problems.join('\n')).toEqual([]);
  });

  test('the app shell has strict security headers and is always revalidated', async ({ request }) => {
    const res = await request.get('/');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-security-policy']).toContain("script-src 'self'");
    expect(res.headers()['x-content-type-options']).toBe('nosniff');
    expect(res.headers()['cache-control']).toBe('no-cache');
    expect(await res.text()).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>[^<]/); // no inline scripts for the CSP to block
  });

  test('fingerprinted assets are cached immutably', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const assetPath = /src="(\/assets\/[^"]+\.js)"/.exec(html)?.[1];
    expect(assetPath, 'index.html should reference a hashed JS bundle').toBeTruthy();
    const asset = await request.get(assetPath!);
    expect(asset.status()).toBe(200);
    expect(asset.headers()['cache-control']).toContain('immutable');
  });

  test('unknown API routes return JSON, never the app shell', async ({ request }) => {
    const res = await request.get('/api/definitely-not-real');
    expect(res.status()).toBe(404);
    expect(res.headers()['content-type']).toContain('application/json');
    expect((await res.json()).error.code).toBe('NOT_FOUND');
  });

  test('readiness reports the database is reachable', async ({ request }) => {
    const res = await request.get('/api/health/ready');
    expect(res.status()).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });
});
