import { defineConfig, devices } from '@playwright/test';

// Dedicated ports so the suite never collides with (or reuses) your everyday dev servers on 4000/5173.
const API_PORT = 4100;
const WEB_PORT = 5273;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : undefined,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  globalTeardown: './global-teardown.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      // NODE_ENV=test turns off the auth rate limiter, which would otherwise block a suite that signs up many users.
      command: 'npx tsx src/index.ts',
      cwd: '../server',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { PORT: String(API_PORT), NODE_ENV: 'test' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // --bypass-lock lets this run alongside your own `npm run dev` (Vite 8 otherwise refuses a 2nd server).
      command: `npx vite --port ${WEB_PORT} --strictPort --bypass-lock`,
      cwd: '../client',
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
