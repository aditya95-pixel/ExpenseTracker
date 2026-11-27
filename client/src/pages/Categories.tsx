import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Tags, Trash2, X } from 'lucide-react';
import { ACCENT } from '../lib/colors';
import { errorMessage, type Category } from '../lib/api';
import { useCategories, useCategoryMutations } from '../lib/queries';
import { Button, Card, EmptyState, ErrorText, Input, PageHeader, Spinner } from '../components/ui';

export function Categories() {
  const { data, isLoading } = useCategories();
  const { create, rename, remove } = useCategoryMutations();
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string>();

  // All three actions share one error banner; run() clears it before each attempt.
  const run = async (fn: () => Promise<unknown>) => {
    setError(undefined);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (await run(() => create.mutateAsync(name.trim()))) setName('');
  };

  const save = async (c: Category) => {
    if (!draft.trim() || draft.trim() === c.name) return setEditingId(null);
    if (await run(() => rename.mutateAsync({ id: c.id, name: draft.trim() }))) setEditingId(null);
  };

  const del = (c: Category) => {
    if (window.confirm(`Delete category "${c.name}"?`)) void run(() => remove.mutateAsync(c.id));
  };

  return (
    <>
      <PageHeader accent={ACCENT.violet} icon={<Tags />} title="Categories" subtitle="Organise how you group your spending" />

      <Card className="mb-5 p-5 sm:p-6">
        <form onSubmit={add} className="flex flex-wrap gap-3">
          <Input aria-label="New category name" placeholder="New category, e.g. Groceries" maxLength={50} value={name} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1" />
          <Button type="submit" loading={create.isPending} disabled={!name.trim()}>
            <Plus className="size-4" aria-hidden />
            Add
          </Button>
        </form>
      </Card>

      <ErrorText>{error}</ErrorText>

      <Card className="mt-5">
        {isLoading ? (
          <div className="grid place-items-center py-16">
            <Spinner />
          </div>
        ) : (data ?? []).length === 0 ? (
          <EmptyState title="No categories yet" hint="Create one above, then use it when adding expenses." />
        ) : (
          <ul className="divide-y divide-line py-2">
            {data!.map((c) => {
              const accent = c.color;
              const editing = editingId === c.id;
              return (
                <li key={c.id} className="flex items-center gap-4 px-5 py-4 sm:px-7">
                  <span className="size-3 shrink-0 rounded-full" style={{ background: accent }} aria-hidden />
                  {editing ? (
                    <form
                      className="flex min-w-0 flex-1 gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(c);
                      }}
                    >
                      <Input autoFocus aria-label={`Rename ${c.name}`} maxLength={50} value={draft} onChange={(e) => setDraft(e.target.value)} className="min-w-0 flex-1 py-2" />
                      <button type="submit" aria-label="Save name" className="rounded-full p-2 text-emerald-500 transition hover:bg-emerald-500/10">
                        <Check className="size-4" />
                      </button>
                      <button type="button" aria-label="Cancel" onClick={() => setEditingId(null)} className="rounded-full p-2 text-muted transition hover:bg-surface-2">
                        <X className="size-4" />
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className="min-w-0 flex-1 truncate font-semibold">{c.name}</span>
                      <button
                        onClick={() => {
                          setEditingId(c.id);
                          setDraft(c.name);
                        }}
                        aria-label={`Rename ${c.name}`}
                        className="rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-fg"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button onClick={() => del(c)} aria-label={`Delete ${c.name}`} className="rounded-full p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-500">
                        <Trash2 className="size-4" />
                      </button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}
