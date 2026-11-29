import { test, expect } from '@playwright/test';
import { createCategory, signUpViaApi } from './helpers';

test.describe('subcategories', () => {
  test('add subcategories on the Categories page, then use the dependent dropdown on an expense', async ({ page }) => {
    await signUpViaApi(page);
    await createCategory(page, 'Home');
    await createCategory(page, 'Travel'); // has no subcategories

    // Manage subcategories through the UI.
    await page.goto('/categories');
    await page.getByLabel('New subcategory for Home').fill('Electricity bill');
    await page.getByLabel('New subcategory for Home').press('Enter');
    await expect(page.getByRole('list', { name: 'Home subcategories' })).toContainText('Electricity bill');

    // Add an expense: the subcategory dropdown follows the selected category.
    await page.getByRole('link', { name: 'Expenses' }).click();
    await page.getByRole('button', { name: 'Add expense' }).first().click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox', { name: /^Category/ }).selectOption({ label: 'Home' });
    await dialog.getByLabel('Subcategory (optional)').selectOption({ label: 'Electricity bill' });
    await dialog.getByLabel('Amount (₹)').fill('1500');
    await dialog.getByLabel('Note (optional)').fill('November bill');
    await dialog.getByRole('button', { name: 'Add expense' }).click();

    const row = page.getByRole('listitem').filter({ hasText: 'November bill' });
    await expect(row).toContainText('Electricity bill');

    // Switching to a category without subcategories hides the dropdown.
    await page.getByRole('button', { name: 'Edit November bill' }).click();
    await page.getByRole('dialog').getByRole('combobox', { name: /^Category/ }).selectOption({ label: 'Travel' });
    await expect(page.getByRole('dialog').getByLabel('Subcategory (optional)')).toHaveCount(0);
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    await expect(row).not.toContainText('Electricity bill');
  });
});
