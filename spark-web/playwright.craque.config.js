import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './craque',
  use: {
    viewport: { width: 390, height: 844 },
    locale: 'pt-BR', hasTouch: true, isMobile: true, timezoneId: 'America/Sao_Paulo',
  },
});
