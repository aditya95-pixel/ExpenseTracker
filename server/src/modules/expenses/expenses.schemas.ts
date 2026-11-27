import { z } from 'zod';

export const createExpenseSchema = z.object({
  amountCents: z.number().int().positive().max(100_000_000_00),
  categoryId: z.uuid(),
  date: z.coerce.date(),
  note: z.string().trim().max(500).optional(),
  currency: z.string().length(3).toUpperCase().optional(),
});

export const updateExpenseSchema = createExpenseSchema
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Provide at least one field to update');

export const listQuerySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(20),
    cursor: z.string().optional(),
    categoryId: z.uuid().optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be before `to`', path: ['from'] });

export type CreateExpense = z.infer<typeof createExpenseSchema>;
export type UpdateExpense = z.infer<typeof updateExpenseSchema>;
export type ListQuery = z.infer<typeof listQuerySchema>;
