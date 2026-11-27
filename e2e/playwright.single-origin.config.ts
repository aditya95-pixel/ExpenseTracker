import { defineConfig } from '@playwright/test';
import base from './playwright.config';

// The deployed shape: ONE process, where the API also serves the built React app (same as the Docker image).
// Runs the entire normal suite plus tests/deployment.spec.ts, so it checks what production actually serves:
// SPA fallback for deep links, the strict Content-Security-Policy, caching headers.
const PORT = 4100;

export default defineConfig({
  ...base,
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  projects: (base.projects ?? []).map((p) => ({ ...p, metadata: { singleOrigin: true } })),
  webServer: {
    command: 'npm --prefix ../client run build && npx tsx src/index.ts',
    cwd: '../server',
    url: `http://localhost:${PORT}/api/health`,
    // NODE_ENV=test (not production) only so the auth rate limiter stays off for a suite that signs up many users.
    env: { PORT: String(PORT), NODE_ENV: 'test', STATIC_DIR: '../client/dist' },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
