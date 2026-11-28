import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests run against a running stack (API + worker + website). Start it with
 * `docker compose up -d`, then the API, worker and `next start`, or set E2E_BASE_URL.
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:3000', trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile-web', use: { ...devices['Pixel 7'] }, testMatch: /marketing/ },
  ],
});
