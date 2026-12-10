import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false, // sequential for API state consistency
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:5188',
    trace: 'on-first-retry',
    // Use playwright-managed Chromium
    launchOptions: {
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  // Start vite dev server before tests
  webServer: {
    command: 'node e2e/serve.mjs',
    url: 'http://127.0.0.1:5188',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
