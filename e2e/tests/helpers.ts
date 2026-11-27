import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'correct-horse-1';

// The `e2e-` prefix is what global-teardown uses to find and delete test accounts.
export const uniqueEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;

// Setup goes through the API (fast, and not what's under test); the UI is exercised in the tests themselves.
// page.request shares cookies with the page, so registering here also signs the browser in.
export async function signUpViaApi(page: Page) {
  const email = uniqueEmail();
  const res = await page.request.post('/api/auth/register', { data: { email, password: PASSWORD } });
  expect(res.status()).toBe(201);
  return email;
}

export async function createCategory(page: Page, name: string) {
  const res = await page.request.post('/api/categories', { data: { name } });
  expect(res.status()).toBe(201);
  return (await res.json()).category.id as string;
}

export async function createExpense(
  page: Page,
  body: { categoryId: string; amountCents: number; date: string; note?: string },
) {
  const res = await page.request.post('/api/expenses', { data: body });
  expect(res.status()).toBe(201);
}

export const today = () => new Date().toISOString().slice(0, 10);
