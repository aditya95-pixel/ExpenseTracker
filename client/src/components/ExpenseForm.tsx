import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage, type Category, type Expense } from '../lib/api';
import { centsToInput, parseAmountToCents, toDateInput } from '../lib/money';
import { useSaveExpense } from '../lib/queries';
import { Button, ErrorText, Field, Input, Select } from './ui';

type Props = { expense?: Expense; categories: Category[]; onDone: () => void };

export function ExpenseForm({ expense, categories, onDone }: Props) {
  const save = useSaveExpense(expense?.id);
  const [amount, setAmount] = useState(expense ? centsToInput(expense.amountCents) : '');
  const [categoryId, setCategoryId] = useState(expense?.category.id ?? categories[0]?.id ?? '');
  const [subcategoryId, setSubcategoryId] = useState(expense?.subcategory?.id ?? '');
  const [date, setDate] = useState(expense ? toDateInput(expense.date) : new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState(expense?.note ?? '');
  const [amountError, setAmountError] = useState<string>();
  const [error, setError] = useState<string>();

  if (categories.length === 0) {
    return (
      <p className="text-sm text-muted">
        You need at least one category first.{' '}
        <Link to="/categories" className="font-semibold text-fg underline" onClick={onDone}>
          Create one
        </Link>
      </p>
    );
  }

  // What the <select> shows must be what gets submitted. If the stored id isn't a real option (e.g. the form
  // mounted before categories loaded), a native select silently displays the first option while state stays
  // empty, so derive the effective id instead of trusting state.
  const selectedCategoryId = categories.some((c) => c.id === categoryId) ? categoryId : categories[0].id;

  // Same derivation for the dependent dropdown: only offer (and submit) subcategories of the selected category.
  const subcategories = categories.find((c) => c.id === selectedCategoryId)?.subcategories ?? [];
  const selectedSubcategoryId = subcategories.some((s) => s.id === subcategoryId) ? subcategoryId : '';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(undefined);
    const amountCents = parseAmountToCents(amount);
    if (amountCents === null) return setAmountError('Enter an amount greater than 0, up to 2 decimals');
    setAmountError(undefined);
    try {
      await save.mutateAsync({ amountCents, categoryId: selectedCategoryId, subcategoryId: selectedSubcategoryId || null, date, note: note.trim() || undefined });
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <Field label="Amount (₹)" error={amountError}>
        <Input autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="Category">
        <Select value={selectedCategoryId} onChange={(e) => {
            setCategoryId(e.target.value);
            setSubcategoryId('');
          }}>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
      </Field>
      {subcategories.length > 0 && (
        <Field label="Subcategory (optional)">
          <Select value={selectedSubcategoryId} onChange={(e) => setSubcategoryId(e.target.value)}>
            <option value="">None</option>
            {subcategories.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Date">
        <Input type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      <Field label="Note (optional)">
        <Input maxLength={500} placeholder="e.g. Lunch with team" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-end gap-2 pt-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {expense ? 'Save changes' : 'Add expense'}
        </Button>
      </div>
    </form>
  );
}
