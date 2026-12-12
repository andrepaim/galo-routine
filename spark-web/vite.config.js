import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { fontLicenses } from '../frontend/font-licenses.ts';

const source = relative => fileURLToPath(new URL(relative, import.meta.url));
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  plugins: [fontLicenses()],
  css: { postcss: source('../frontend') },
  resolve: { dedupe: ['firebase'] },
  build: { license: { fileName: 'licenses/third-party.md' } },
  server: {
    fs: {
      allow: [source('./'), source('../frontend'), source('../firebase/task-commands.mjs'), source('../firebase/routine-schedule.mjs')]
    }
  }
});
