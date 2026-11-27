import { z } from 'zod';
import { currencyCode, isoDateInput } from '../../lib/validators.js';

const currency = currencyCode.default('INR');

export const rangeQuerySchema = z
  .object({
    from: isoDateInput.optional(),
    to: isoDateInput.optional(),
    currency,
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '`from` must be before `to`', path: ['from'] });

export const monthlyQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(24).default(12),
  currency,
});

export type RangeQuery = z.infer<typeof rangeQuerySchema>;
export type MonthlyQuery = z.infer<typeof monthlyQuerySchema>;
