import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const frontend = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(frontend, 'official'),
  base: './',
  publicDir: false,
  css: { postcss: frontend },
  plugins: [react()],
  build: {
    outDir: resolve(frontend, 'dist-official'),
    emptyOutDir: true,
    target: 'es2022',
    license: { fileName: 'licenses/third-party.md' },
  },
});
