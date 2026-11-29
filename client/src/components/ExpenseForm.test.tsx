import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import type { Category } from '../lib/api';
import { ExpenseForm } from './ExpenseForm';

const mutateAsync = vi.fn().mockResolvedValue({});
vi.mock('../lib/queries', () => ({ useSaveExpense: () => ({ mutateAsync, isPending: false }) }));

const food: Category = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Food',
  color: '#f43f5e',
  subcategories: [
    { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Groceries' },
    { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Dining out' },
  ],
};
const travel: Category = { id: '22222222-2222-4222-8222-222222222222', name: 'Travel', color: '#3b82f6', subcategories: [] };

const ui = (categories: Category[]) => (
  <MemoryRouter>
    <ExpenseForm categories={categories} onDone={() => {}} />
  </MemoryRouter>
);

beforeEach(() => mutateAsync.mockClear());

describe('ExpenseForm', () => {
  // Regression: the form mounted before categories loaded, so its state stayed '' while the <select> displayed
  // the first option, and submitting sent an empty categoryId ("Invalid UUID" from the API).
  it('submits the displayed category even if the form mounted before categories loaded', async () => {
    const { rerender } = render(ui([]));
    expect(screen.getByText(/at least one category/i)).toBeInTheDocument();

    rerender(ui([food, travel])); // categories arrive after mount
    await userEvent.type(screen.getByLabelText(/amount/i), '250');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(mutateAsync).toHaveBeenCalledOnce();
    expect(mutateAsync.mock.calls[0][0]).toMatchObject({ amountCents: 25000, categoryId: food.id });
  });

  it('submits the category the user picked', async () => {
    render(ui([food, travel]));
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'Travel');
    await userEvent.type(screen.getByLabelText(/amount/i), '99.5');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(mutateAsync.mock.calls[0][0]).toMatchObject({ amountCents: 9950, categoryId: travel.id });
  });

  it('does not submit an invalid amount', async () => {
    render(ui([food]));
    await userEvent.type(screen.getByLabelText(/amount/i), '1.234');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));

    expect(mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByText(/up to 2 decimals/i)).toBeInTheDocument();
  });

  it('shows a dependent subcategory dropdown, optional, reset when the category changes', async () => {
    render(ui([food, travel]));
    // Food has subcategories; pick one.
    await userEvent.selectOptions(screen.getByLabelText(/subcategory/i), 'Groceries');
    await userEvent.type(screen.getByLabelText(/amount/i), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(mutateAsync.mock.calls[0][0]).toMatchObject({ categoryId: food.id, subcategoryId: food.subcategories[0].id });

    // Travel has none: the dropdown disappears and no stale subcategory is sent.
    mutateAsync.mockClear();
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'Travel');
    expect(screen.queryByLabelText(/subcategory/i)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(mutateAsync.mock.calls[0][0]).toMatchObject({ categoryId: travel.id, subcategoryId: null });
  });

  it('sends a null subcategory when none is chosen', async () => {
    render(ui([food]));
    await userEvent.type(screen.getByLabelText(/amount/i), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Add expense' }));
    expect(mutateAsync.mock.calls[0][0]).toMatchObject({ categoryId: food.id, subcategoryId: null });
  });
});
