import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e-original',
  outputDir: process.env.ORIGINAL_QA_DIR ?? './test-results-original',
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
  use: {
    browserName: 'chromium',
    // Render text with the same grayscale antialiasing in the document and nested scroll layer.
    launchOptions: { args: ['--disable-lcd-text'] },
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    timezoneId: 'America/Sao_Paulo',
    locale: 'pt-BR',
  },
  webServer: [
    {
      command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5193 --strictPort',
      cwd: process.env.ORIGINAL_WEB_ROOT,
      url: 'http://127.0.0.1:5193',
    },
    {
      command: 'node node_modules/vite/bin/vite.js preview --outDir dist-original --host 127.0.0.1 --port 5194 --strictPort',
      url: 'http://127.0.0.1:5194',
    },
  ],
});
