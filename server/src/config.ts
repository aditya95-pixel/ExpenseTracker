import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1).default('postgresql://localhost:5432/placeholder'),
  JWT_SECRET: z.string().min(16).default('dev-only-secret-change-me-please'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
});

export const config = schema.parse(process.env);
