import type { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { AppError } from '../../errors.js';
import type { CreateExpense, ListQuery, UpdateExpense } from './expenses.schemas.js';

const select = {
  id: true,
  amountCents: true,
  currency: true,
  date: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, color: true } },
  subcategory: { select: { id: true, name: true } },
} as const;

const notFound = () => new AppError(404, 'Expense not found', 'NOT_FOUND');

// A client-supplied categoryId must belong to the same user, otherwise it could point at someone else's data.
async function assertOwnsCategory(userId: string, categoryId: string) {
  const found = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true } });
  if (!found) throw new AppError(400, 'Unknown category', 'INVALID_CATEGORY');
}

// A subcategory must exist, belong to the caller (via its category) AND to the expense's category.
async function assertSubcategoryFits(userId: string, categoryId: string, subcategoryId: string) {
  const found = await prisma.subcategory.findFirst({
    where: { id: subcategoryId, categoryId, category: { userId } },
    select: { id: true },
  });
  if (!found) throw new AppError(400, 'Unknown subcategory for this category', 'INVALID_SUBCATEGORY');
}

// Keyset (cursor) pagination over (date desc, id desc). Unlike OFFSET it stays fast on deep pages
// and doesn't skip or repeat rows when new expenses are inserted mid-scroll. The cursor is opaque to clients.
type Cursor = { d: string; i: string };
const encodeCursor = (c: Cursor) => Buffer.from(JSON.stringify(c)).toString('base64url');
function decodeCursor(raw: string): Cursor {
  try {
    const c = JSON.parse(Buffer.from(raw, 'base64url').toString());
    if (typeof c.i === 'string' && !Number.isNaN(Date.parse(c.d))) return c;
  } catch {
    /* fall through */
  }
  throw new AppError(400, 'Invalid cursor', 'INVALID_CURSOR');
}

export async function list(userId: string, q: ListQuery) {
  const and: Prisma.ExpenseWhereInput[] = [];
  if (q.cursor) {
    const c = decodeCursor(q.cursor);
    const d = new Date(c.d);
    and.push({ OR: [{ date: { lt: d } }, { date: d, id: { lt: c.i } }] });
  }
  const rows = await prisma.expense.findMany({
    where: {
      userId,
      ...(q.categoryId && { categoryId: q.categoryId }),
      ...((q.from || q.to) && { date: { ...(q.from && { gte: q.from }), ...(q.to && { lte: q.to }) } }),
      AND: and,
    },
    select,
    orderBy: [{ date: 'desc' }, { id: 'desc' }],
    take: q.limit + 1, // one extra row tells us whether another page exists
  });
  const hasMore = rows.length > q.limit;
  const items = hasMore ? rows.slice(0, q.limit) : rows;
  const last = items.at(-1);
  return {
    items,
    nextCursor: hasMore && last ? encodeCursor({ d: last.date.toISOString(), i: last.id }) : null,
  };
}

export async function get(userId: string, id: string) {
  const row = await prisma.expense.findFirst({ where: { id, userId }, select });
  if (!row) throw notFound();
  return row;
}

export async function create(userId: string, input: CreateExpense) {
  await assertOwnsCategory(userId, input.categoryId);
  if (input.subcategoryId) await assertSubcategoryFits(userId, input.categoryId, input.subcategoryId);
  return prisma.expense.create({ data: { ...input, userId }, select });
}

export async function update(userId: string, id: string, input: UpdateExpense) {
  if (input.categoryId) await assertOwnsCategory(userId, input.categoryId);
  const data: UpdateExpense = { ...input };
  if (input.categoryId || input.subcategoryId) {
    // Validate the subcategory against the category the expense will have after this update.
    const current = await prisma.expense.findFirst({ where: { id, userId }, select: { categoryId: true } });
    if (!current) throw notFound();
    const categoryId = input.categoryId ?? current.categoryId;
    if (input.subcategoryId) await assertSubcategoryFits(userId, categoryId, input.subcategoryId);
    // Moving to another category without choosing a subcategory drops the old one (it belongs to the old category).
    else if (input.categoryId !== current.categoryId && input.subcategoryId === undefined) data.subcategoryId = null;
  }
  const { count } = await prisma.expense.updateMany({ where: { id, userId }, data });
  if (count === 0) throw notFound();
  return get(userId, id);
}

export async function remove(userId: string, id: string) {
  const { count } = await prisma.expense.deleteMany({ where: { id, userId } });
  if (count === 0) throw notFound();
}
