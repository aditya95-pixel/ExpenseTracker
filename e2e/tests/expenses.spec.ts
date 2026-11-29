import { test, expect } from '@playwright/test';
import { createCategory, createExpense, signUpViaApi, today } from './helpers';

test.describe('expenses', () => {
  test('full lifecycle: category, add, dashboard total, edit, delete', async ({ page }) => {
    await signUpViaApi(page);
    // The category is API setup on purpose: creating one in the UI also invalidates analytics, which would
    // mask a missing invalidation on the expense mutations that this test is meant to catch.
    await createCategory(page, 'Groceries');

    // Load the dashboard FIRST so its (empty) numbers are cached. From here on we navigate with in-app links
    // only (page.goto would reload and wipe the cache), so the final dashboard check proves that mutations
    // invalidate cached analytics instead of showing stale totals.
    await page.goto('/');
    const summary = page.getByRole('region', { name: 'Summary' });
    await expect(summary).toContainText('₹0');

    // Add an expense through the modal.
    await page.getByRole('link', { name: 'Expenses' }).click();
    await expect(page.getByText('No expenses yet').first()).toBeVisible();
    await page.getByRole('button', { name: 'Add expense' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount (₹)').fill('1234.56');
    await dialog.getByLabel('Note (optional)').fill('Weekly shop');
    await dialog.getByRole('button', { name: 'Add expense' }).click();

    const row = page.getByRole('listitem').filter({ hasText: 'Weekly shop' });
    await expect(row).toContainText('₹1,234.56');
    await expect(row).toContainText('Groceries');

    // The dashboard reflects it (cache invalidation after the mutation).
    await page.getByRole('link', { name: 'Dashboard' }).click();
    await expect(summary).toContainText('₹1,234.56');
    await expect(summary).toContainText('Groceries'); // top category

    // Edit the amount.
    await page.getByRole('link', { name: 'Expenses' }).click();
    await page.getByRole('button', { name: 'Edit Weekly shop' }).click();
    await page.getByRole('dialog').getByLabel('Amount (₹)').fill('100');
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await expect(row).toContainText('₹100');

    // Delete it (the app asks for confirmation).
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete Weekly shop' }).click();
    await expect(page.getByText('No expenses yet').first()).toBeVisible();
  });

  test('categories: create, rename and delete through the UI', async ({ page }) => {
    await signUpViaApi(page);
    await page.goto('/categories');
    await expect(page.getByText('No categories yet')).toBeVisible();

    await page.getByLabel('New category name').fill('Groceries');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText('Groceries', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Rename Groceries' }).click();
    await page.getByLabel('Rename Groceries').fill('Food & Drink');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Food & Drink', { exact: true })).toBeVisible();
    await expect(page.getByText('Groceries', { exact: true })).toBeHidden();

    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete Food & Drink' }).click();
    await expect(page.getByText('No categories yet')).toBeVisible();
  });

  test('rejects duplicate category names', async ({ page }) => {
    await signUpViaApi(page);
    await createCategory(page, 'Travel');
    await page.goto('/categories');
    await expect(page.getByText('Travel', { exact: true })).toBeVisible(); // list loaded, so every button is on the page
    await page.getByLabel('New category name').fill('Travel');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('Category name already exists');
  });

  test('rejects an invalid amount in the form', async ({ page }) => {
    await signUpViaApi(page);
    await createCategory(page, 'Food');
    await page.goto('/expenses');
    await page.getByRole('button', { name: 'Add expense' }).first().click();

    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Amount (₹)').fill('12.345');
    await dialog.getByRole('button', { name: 'Add expense' }).click();

    await expect(dialog.getByText('Enter an amount greater than 0, up to 2 decimals')).toBeVisible();
    await expect(dialog).toBeVisible(); // stays open
  });

  test('filters by category', async ({ page }) => {
    await signUpViaApi(page);
    const food = await createCategory(page, 'Food');
    const travel = await createCategory(page, 'Travel');
    await createExpense(page, { categoryId: food, amountCents: 5000, date: today(), note: 'Pizza' });
    await createExpense(page, { categoryId: travel, amountCents: 90000, date: today(), note: 'Train ticket' });

    await page.goto('/expenses');
    await expect(page.getByText('Pizza')).toBeVisible();
    await expect(page.getByText('Train ticket')).toBeVisible();

    await page.getByLabel('Category').selectOption({ label: 'Travel' });
    await expect(page.getByText('Train ticket')).toBeVisible();
    await expect(page.getByText('Pizza')).toBeHidden();

    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(page.getByText('Pizza')).toBeVisible();
  });

  test('pages through a long history with "Load more"', async ({ page }) => {
    await signUpViaApi(page);
    const cat = await createCategory(page, 'Bulk');
    // 25 expenses on distinct days (so ordering is deterministic): the page size is 20.
    for (let i = 1; i <= 25; i++) {
      const date = new Date(Date.UTC(2026, 0, i)).toISOString().slice(0, 10);
      await createExpense(page, { categoryId: cat, amountCents: 100 * i, date, note: `Item ${i}` });
    }

    await page.goto('/expenses');
    const items = page.getByRole('listitem');
    await expect(items).toHaveCount(20);
    await expect(items.first()).toContainText('Item 25'); // newest first
    await expect(page.getByText('Item 5', { exact: true })).toBeHidden(); // beyond the first page

    await page.getByRole('button', { name: 'Load more' }).click();
    await expect(items).toHaveCount(25);
    await expect(items.last()).toContainText('Item 1');
    await expect(page.getByRole('button', { name: 'Load more' })).toBeHidden();
  });

  test('a category that still has expenses cannot be deleted', async ({ page }) => {
    await signUpViaApi(page);
    const cat = await createCategory(page, 'Rent');
    await createExpense(page, { categoryId: cat, amountCents: 1000000, date: today(), note: 'Monthly rent' });

    await page.goto('/categories');
    page.once('dialog', (d) => void d.accept());
    await page.getByRole('button', { name: 'Delete Rent' }).click();

    await expect(page.getByRole('alert')).toHaveText('Category still has expenses');
    await expect(page.getByText('Rent', { exact: true })).toBeVisible();
  });

  test("one user never sees another user's data", async ({ page, browser }, testInfo) => {
    await signUpViaApi(page);
    const cat = await createCategory(page, 'Secret');
    await createExpense(page, { categoryId: cat, amountCents: 99900, date: today(), note: 'Private purchase' });
    await page.goto('/expenses');
    await expect(page.getByText('Private purchase')).toBeVisible();

    // A second, separate browser session with its own account.
    const other = await browser.newContext({ baseURL: testInfo.project.use.baseURL });
    const otherPage = await other.newPage();
    await signUpViaApi(otherPage);
    await otherPage.goto('/expenses');
    await expect(otherPage.getByText('No expenses yet').first()).toBeVisible();
    await expect(otherPage.getByText('Private purchase')).toBeHidden();
    await otherPage.goto('/categories');
    await expect(otherPage.getByText('Secret')).toBeHidden();
    await other.close();
  });
});
