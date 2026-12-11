import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test',
  testMatch: '**/*.spec.js',
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5193', viewport: { width: 360, height: 800 } },
  webServer: {
    command: 'npm run dev:emulator -- --port 5193 --strictPort',
    url: 'http://127.0.0.1:5193',
    reuseExistingServer: false
  }
});
