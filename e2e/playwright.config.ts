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
  // The API talks to a remote database, so allow assertions a little more time than the 5s default.
  expect: { timeout: 10_000 },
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
      // Tests run against the PRODUCTION build (what actually ships), served by `vite preview`, which reuses the
      // dev proxy config (/api -> API_URL). A dev server compiles modules on first request, so a cold start with
      // many parallel browsers made lazy routes load too slowly and the suite flaky. The build is fast and deterministic.
      command: `npm run build && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: '../client',
      url: `http://localhost:${WEB_PORT}`,
      env: { API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
