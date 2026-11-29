import { z } from 'zod';

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
});

export const idParam = z.object({ id: z.uuid() });

export const subcategorySchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(50),
});

export const subIdParam = z.object({ id: z.uuid(), subId: z.uuid() });
