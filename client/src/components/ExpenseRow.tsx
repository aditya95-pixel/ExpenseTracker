import { Pencil, Trash2 } from 'lucide-react';
import type { Expense } from '../lib/api';
import { formatDate, formatMoney } from '../lib/money';

type Props = { expense: Expense; onEdit?: () => void; onDelete?: () => void };

export function ExpenseRow({ expense, onEdit, onDelete }: Props) {
  const accent = expense.category.color;
  return (
    <li className="group flex items-center gap-4 px-5 py-4 sm:px-7">
      <span
        aria-hidden
        className="grid size-11 shrink-0 place-items-center rounded-2xl border border-line text-base font-extrabold"
        style={{ color: accent, background: `color-mix(in srgb, ${accent} 12%, transparent)` }}
      >
        {expense.category.name.charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">{expense.note || expense.category.name}</p>
        <p className="truncate text-sm text-muted">
          {expense.note ? `${expense.category.name} · ` : ''}
          {expense.subcategory ? `${expense.subcategory.name} · ` : ''}
          {formatDate(expense.date)}
        </p>
      </div>
      <p className="text-lg font-extrabold tabular-nums">{formatMoney(expense.amountCents, expense.currency)}</p>
      {(onEdit || onDelete) && (
        <div className="flex gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
          {onEdit && (
            <button onClick={onEdit} aria-label={`Edit ${expense.note || expense.category.name}`} className="rounded-full p-2 text-muted transition hover:bg-surface-2 hover:text-fg">
              <Pencil className="size-4" />
            </button>
          )}
          {onDelete && (
            <button onClick={onDelete} aria-label={`Delete ${expense.note || expense.category.name}`} className="rounded-full p-2 text-muted transition hover:bg-rose-500/10 hover:text-rose-500">
              <Trash2 className="size-4" />
            </button>
          )}
        </div>
      )}
    </li>
  );
}
