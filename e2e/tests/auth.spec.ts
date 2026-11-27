import { test, expect } from '@playwright/test';
import { PASSWORD, signUpViaApi, uniqueEmail } from './helpers';

test.describe('authentication', () => {
  test('sign up, land on the dashboard, log out, log back in', async ({ page }) => {
    const email = uniqueEmail();

    await page.goto('/register');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign up' }).click();

    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Log in' }).click();
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('the session survives a page reload', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/expenses');
    await expect(page.getByRole('heading', { name: 'Expenses' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Expenses' })).toBeVisible();
  });

  test('logged-out visitors are redirected to the login page', async ({ page }) => {
    for (const path of ['/', '/expenses', '/categories']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    }
  });

  test('logged-in users are bounced away from the login page', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });

  test('shows client-side validation errors without calling the server', async ({ page }) => {
    let apiCalls = 0;
    page.on('request', (r) => r.url().includes('/api/auth/register') && apiCalls++);

    await page.goto('/register');
    await page.getByLabel('Email').fill('not-an-email');
    await page.getByLabel('Password').fill('short');
    await page.getByRole('button', { name: 'Sign up' }).click();

    await expect(page.getByText('Enter a valid email')).toBeVisible();
    await expect(page.getByText('Use at least 8 characters')).toBeVisible();
    expect(apiCalls).toBe(0);
  });

  test('wrong password shows a generic error', async ({ page, request }) => {
    const email = uniqueEmail();
    await request.post('/api/auth/register', { data: { email, password: PASSWORD } });

    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('definitely-wrong-1');
    await page.getByRole('button', { name: 'Log in' }).click();

    await expect(page.getByRole('alert')).toHaveText('Invalid email or password');
    await expect(page).toHaveURL(/\/login$/);
  });

  test('registering an existing email shows an error', async ({ page, request }) => {
    const email = uniqueEmail();
    await request.post('/api/auth/register', { data: { email, password: PASSWORD } });

    await page.goto('/register');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign up' }).click();

    await expect(page.getByRole('alert')).toHaveText('Email already registered');
  });
});
