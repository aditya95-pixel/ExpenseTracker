import { Prisma } from '@prisma/client';
import { prisma } from '../../db.js';
import { AppError } from '../../errors.js';

const select = {
  id: true,
  name: true,
  color: true,
  subcategories: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
} as const;

// Keep in sync with ACCENTS in client/src/lib/colors.ts.
export const PALETTE = ['#f43f5e', '#3b82f6', '#8b5cf6', '#06b6d4', '#f59e0b', '#10b981'] as const;

// Picks the palette colour this user has used least (ties go to palette order), so the first six
// categories are always visually distinct and later ones reuse colours as evenly as possible.
export async function nextColor(userId: string): Promise<string> {
  const used = await prisma.category.groupBy({ by: ['color'], where: { userId }, _count: { _all: true } });
  const counts = new Map(used.map((u) => [u.color, u._count._all]));
  return PALETTE.reduce((best, c) => ((counts.get(c) ?? 0) < (counts.get(best) ?? 0) ? c : best), PALETTE[0]);
}

export const list = (userId: string) =>
  prisma.category.findMany({ where: { userId }, select, orderBy: { name: 'asc' } });

export async function create(userId: string, name: string) {
  try {
    return await prisma.category.create({ data: { userId, name, color: await nextColor(userId) }, select });
  } catch (e) {
    throw mapError(e);
  }
}

export async function rename(userId: string, id: string, name: string) {
  try {
    // updateMany with userId in the filter makes ownership part of the query itself.
    const { count } = await prisma.category.updateMany({ where: { id, userId }, data: { name } });
    if (count === 0) throw notFound();
    return await prisma.category.findUniqueOrThrow({ where: { id }, select });
  } catch (e) {
    throw mapError(e);
  }
}

export async function remove(userId: string, id: string) {
  try {
    // Explicit check gives the normal, readable path; the FK RESTRICT (mapped below) still guards the race
    // where an expense is added between this check and the delete.
    const owned = await prisma.category.findFirst({ where: { id, userId }, select: { id: true } });
    if (!owned) throw notFound();
    if ((await prisma.expense.count({ where: { categoryId: id } })) > 0) throw inUse();
    await prisma.category.deleteMany({ where: { id, userId } });
  } catch (e) {
    throw mapError(e);
  }
}

// ---- Subcategories ---------------------------------------------------------------------------
// Ownership comes from the parent category, so every lookup filters on `category: { userId }`.
const subSelect = { id: true, name: true } as const;
const subNotFound = () => new AppError(404, 'Subcategory not found', 'NOT_FOUND');
const subInUse = () => new AppError(409, 'Subcategory still has expenses', 'SUBCATEGORY_IN_USE');

export async function createSub(userId: string, categoryId: string, name: string) {
  const owned = await prisma.category.findFirst({ where: { id: categoryId, userId }, select: { id: true } });
  if (!owned) throw notFound();
  try {
    return await prisma.subcategory.create({ data: { categoryId, name }, select: subSelect });
  } catch (e) {
    throw mapSubError(e);
  }
}

export async function renameSub(userId: string, categoryId: string, id: string, name: string) {
  try {
    const { count } = await prisma.subcategory.updateMany({ where: { id, categoryId, category: { userId } }, data: { name } });
    if (count === 0) throw subNotFound();
    return await prisma.subcategory.findUniqueOrThrow({ where: { id }, select: subSelect });
  } catch (e) {
    throw mapSubError(e);
  }
}

export async function removeSub(userId: string, categoryId: string, id: string) {
  try {
    const owned = await prisma.subcategory.findFirst({ where: { id, categoryId, category: { userId } }, select: { id: true } });
    if (!owned) throw subNotFound();
    if ((await prisma.expense.count({ where: { subcategoryId: id } })) > 0) throw subInUse();
    await prisma.subcategory.deleteMany({ where: { id, categoryId, category: { userId } } });
  } catch (e) {
    throw mapSubError(e);
  }
}

function mapSubError(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return new AppError(409, 'Subcategory name already exists in this category', 'SUBCATEGORY_EXISTS');
    if (e.code === 'P2003') return subInUse();
  }
  if (e instanceof Prisma.PrismaClientUnknownRequestError && e.message.includes('23001')) return subInUse();
  return e;
}

const notFound = () => new AppError(404, 'Category not found', 'NOT_FOUND');

const inUse = () => new AppError(409, 'Category still has expenses', 'CATEGORY_IN_USE');

function mapError(e: unknown) {
  if (e instanceof Prisma.PrismaClientKnownRequestError) {
    if (e.code === 'P2002') return new AppError(409, 'Category name already exists', 'CATEGORY_EXISTS');
    if (e.code === 'P2003') return inUse();
  }
  // Postgres 23001 (RESTRICT violation) is reported by Prisma as an unknown request error.
  if (e instanceof Prisma.PrismaClientUnknownRequestError && e.message.includes('23001')) return inUse();
  return e;
}
