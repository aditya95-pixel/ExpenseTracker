import { test, expect } from '@playwright/test';
import { signUpViaApi } from './helpers';

test.describe('theme', () => {
  test.describe('light OS preference', () => {
    test.use({ colorScheme: 'light' });

    test('starts light, toggles to dark, and remembers the choice across reloads', async ({ page }) => {
      await page.goto('/login');
      await expect(page.locator('html')).not.toHaveClass(/dark/);

      await page.getByRole('button', { name: 'Switch to dark mode' }).click();
      await expect(page.locator('html')).toHaveClass(/dark/);
      expect(await page.evaluate(() => localStorage.getItem('theme'))).toBe('dark');

      await page.reload();
      await expect(page.locator('html')).toHaveClass(/dark/);
      await expect(page.getByRole('button', { name: 'Switch to light mode' })).toBeVisible();
    });
  });

  test.describe('dark OS preference', () => {
    test.use({ colorScheme: 'dark' });

    test('follows the OS when nothing is saved', async ({ page }) => {
      await page.goto('/login');
      await expect(page.locator('html')).toHaveClass(/dark/);
    });

    test('a saved choice beats the OS preference', async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem('theme', 'light'));
      await page.goto('/login');
      await expect(page.locator('html')).not.toHaveClass(/dark/);
    });
  });

  test('the theme actually changes the rendered colours', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/login');
    const bg = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const light = await bg();
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect.poll(bg).not.toBe(light);
  });
});

test.describe('responsive layout', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('no horizontal scrolling on a phone-sized screen', async ({ page }) => {
    await signUpViaApi(page);
    for (const path of ['/', '/expenses', '/categories']) {
      await page.goto(path);
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path}`).toBe(0);
    }
  });
});
