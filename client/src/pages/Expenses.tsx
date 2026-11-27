import { useState } from 'react';
import { Plus, Receipt } from 'lucide-react';
import { ACCENT } from '../lib/colors';
import { errorMessage, type Expense, type ExpenseFilters } from '../lib/api';
import { useCategories, useDeleteExpense, useExpenses } from '../lib/queries';
import { Button, Card, EmptyState, ErrorText, Field, Input, Modal, PageHeader, Select, Spinner } from '../components/ui';
import { ExpenseRow } from '../components/ExpenseRow';
import { ExpenseForm } from '../components/ExpenseForm';

export function Expenses() {
  const [filters, setFilters] = useState<ExpenseFilters>({});
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [deleteError, setDeleteError] = useState<string>();

  const categories = useCategories();
  const expenses = useExpenses(filters);
  const del = useDeleteExpense();

  const items = expenses.data?.pages.flatMap((p) => p.items) ?? [];
  const hasFilters = Boolean(filters.categoryId || filters.from || filters.to);
  const set = (patch: Partial<ExpenseFilters>) => setFilters((f) => ({ ...f, ...patch }));

  const remove = async (e: Expense) => {
    if (!window.confirm(`Delete "${e.note || e.category.name}"? This can't be undone.`)) return;
    setDeleteError(undefined);
    try {
      await del.mutateAsync(e.id);
    } catch (err) {
      setDeleteError(errorMessage(err));
    }
  };

  return (
    <>
      <PageHeader
        accent={ACCENT.blue}
        icon={<Receipt />}
        title="Expenses"
        subtitle="Every transaction, newest first"
        action={
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />
            Add expense
          </Button>
        }
      />

      <Card className="mb-5 p-5 sm:p-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <Field label="Category">
            <Select value={filters.categoryId ?? ''} onChange={(e) => set({ categoryId: e.target.value || undefined })}>
              <option value="">All categories</option>
              {(categories.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="From">
            <Input type="date" value={filters.from ?? ''} max={filters.to} onChange={(e) => set({ from: e.target.value || undefined })} />
          </Field>
          <Field label="To">
            <Input type="date" value={filters.to ?? ''} min={filters.from} onChange={(e) => set({ to: e.target.value || undefined })} />
          </Field>
          <Button variant="ghost" disabled={!hasFilters} onClick={() => setFilters({})}>
            Clear filters
          </Button>
        </div>
      </Card>

      <ErrorText>{deleteError}</ErrorText>

      <Card className="mt-5">
        {expenses.isLoading ? (
          <div className="grid place-items-center py-16">
            <Spinner />
          </div>
        ) : expenses.isError ? (
          <EmptyState title="Couldn't load expenses" hint={errorMessage(expenses.error)} action={<Button onClick={() => void expenses.refetch()}>Retry</Button>} />
        ) : items.length === 0 ? (
          <EmptyState
            title={hasFilters ? 'No expenses match these filters' : 'No expenses yet'}
            hint={hasFilters ? 'Try widening the date range or clearing the category.' : 'Add your first expense to get started.'}
            action={!hasFilters ? <Button onClick={() => setEditing('new')}>Add expense</Button> : undefined}
          />
        ) : (
          <>
            <ul className="divide-y divide-line py-2">
              {items.map((e) => (
                <ExpenseRow key={e.id} expense={e} onEdit={() => setEditing(e)} onDelete={() => void remove(e)} />
              ))}
            </ul>
            {expenses.hasNextPage && (
              <div className="border-t border-line p-4 text-center">
                <Button variant="ghost" loading={expenses.isFetchingNextPage} onClick={() => void expenses.fetchNextPage()}>
                  Load more
                </Button>
              </div>
            )}
          </>
        )}
      </Card>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? 'Add expense' : 'Edit expense'}>
        {editing !== null && categories.isLoading && (
          <div className="grid place-items-center py-10">
            <Spinner />
          </div>
        )}
        {editing !== null && !categories.isLoading && (
          <ExpenseForm
            key={editing === 'new' ? 'new' : editing.id}
            expense={editing === 'new' ? undefined : editing}
            categories={categories.data ?? []}
            onDone={() => setEditing(null)}
          />
        )}
      </Modal>
    </>
  );
}
