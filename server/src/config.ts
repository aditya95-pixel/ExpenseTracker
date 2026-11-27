import 'dotenv/config';
import { z } from 'zod';

export const DEV_JWT_SECRET = 'dev-only-secret-change-me-please';

const common = {
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  // Directory holding the built React app. When set, the API also serves the SPA (single-origin deployment).
  STATIC_DIR: z.string().optional(),
  // Number of reverse proxies in front of the app (Render = 1). Needed for correct client IPs (rate limiting).
  TRUST_PROXY: z.coerce.number().int().min(0).optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
};

// Development and tests get convenient defaults...
const devSchema = z.object({
  ...common,
  DATABASE_URL: z.string().min(1).default('postgresql://localhost:5432/placeholder'),
  JWT_SECRET: z.string().min(16).default(DEV_JWT_SECRET),
});

// ...production gets none: a missing or weak secret must stop the boot, not silently weaken security.
const prodSchema = z.object({
  ...common,
  DATABASE_URL: z.string().min(1, 'is required in production'),
  JWT_SECRET: z
    .string()
    .min(32, 'must be at least 32 characters in production (generate one with: openssl rand -hex 32)')
    .refine((v) => v !== DEV_JWT_SECRET, 'must not be the development default'),
});

export type Config = z.infer<typeof devSchema>;

export function parseConfig(env: NodeJS.ProcessEnv): Config {
  const result = (env.NODE_ENV === 'production' ? prodSchema : devSchema).safeParse(env);
  if (!result.success) {
    const lines = result.error.issues.map((i) => `  - ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  return result.data;
}

export const config = parseConfig(process.env);
