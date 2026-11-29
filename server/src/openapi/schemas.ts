import { z } from 'zod';
import { extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';

// Adds .openapi() to Zod. Must run before any schema below calls it.
extendZodWithOpenApi(z);

// Response shapes. They are documented in the spec AND used by the contract tests to parse real API
// responses, so the documentation cannot silently drift from what the server actually returns.

export const ErrorSchema = z
  .object({
    error: z.object({
      code: z.string().openapi({ example: 'VALIDATION_ERROR' }),
      message: z.string().openapi({ example: 'Invalid input' }),
      details: z
        .array(z.object({ path: z.string(), message: z.string() }))
        .optional()
        .openapi({ description: 'Per-field problems, present on VALIDATION_ERROR.' }),
    }),
  })
  .openapi('Error');

export const UserSchema = z
  .object({ id: z.uuid(), email: z.email(), createdAt: z.iso.datetime() })
  .openapi('User');

export const SubcategorySchema = z
  .object({ id: z.uuid(), name: z.string().openapi({ example: 'Electricity bill' }) })
  .openapi('Subcategory');

export const CategorySchema = z
  .object({
    id: z.uuid(),
    name: z.string().openapi({ example: 'Groceries' }),
    color: z.string().regex(/^#[0-9a-f]{6}$/i).openapi({ example: '#8b5cf6', description: 'Hex accent assigned by the server.' }),
    subcategories: z.array(SubcategorySchema),
  })
  .openapi('Category');

export const ExpenseSchema = z
  .object({
    id: z.uuid(),
    amountCents: z.number().int().openapi({ example: 123456, description: 'Integer minor units (paise/cents), never a float.' }),
    currency: z.string().length(3).openapi({ example: 'INR' }),
    date: z.iso.datetime().openapi({ description: 'Stored as UTC midnight of the expense date.' }),
    note: z.string().nullable(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    category: CategorySchema.omit({ subcategories: true }),
    subcategory: SubcategorySchema.nullable(),
  })
  .openapi('Expense');

export const ExpensePageSchema = z
  .object({
    items: z.array(ExpenseSchema),
    nextCursor: z.string().nullable().openapi({ description: 'Opaque cursor for the next page, or null on the last page.' }),
  })
  .openapi('ExpensePage');

export const SummarySchema = z
  .object({
    currency: z.string(),
    totalCents: z.number().int(),
    count: z.number().int(),
    averageCents: z.number().int(),
  })
  .openapi('Summary');

export const CategoryTotalsSchema = z
  .object({
    currency: z.string(),
    categories: z.array(
      z.object({
        categoryId: z.uuid(),
        name: z.string(),
        color: z.string(),
        totalCents: z.number().int(),
        count: z.number().int(),
        share: z.number().min(0).max(1).openapi({ description: 'Fraction of the total, 0 to 1.' }),
      }),
    ),
  })
  .openapi('CategoryTotals');

export const MonthlyTotalsSchema = z
  .object({
    currency: z.string(),
    months: z.array(
      z.object({
        month: z.string().regex(/^\d{4}-\d{2}$/).openapi({ example: '2026-11' }),
        totalCents: z.number().int(),
        count: z.number().int(),
      }),
    ),
  })
  .openapi('MonthlyTotals');

export const HealthSchema = z
  .object({ status: z.enum(['ok', 'unavailable']).openapi({ example: 'ok' }) })
  .openapi('Health');

export const UserEnvelope = z.object({ user: UserSchema });
export const SubcategoryEnvelope = z.object({ subcategory: SubcategorySchema });
export const CategoryEnvelope = z.object({ category: CategorySchema });
export const CategoryListEnvelope = z.object({ categories: z.array(CategorySchema) });
export const ExpenseEnvelope = z.object({ expense: ExpenseSchema });
