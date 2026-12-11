import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const frontend = dirname(fileURLToPath(import.meta.url));
const apiDirectory = resolve(frontend, 'src/lib/api');
const originalData = resolve(frontend, 'src/original/data.ts');

export default defineConfig({
  root: resolve(frontend, 'original'),
  base: './',
  publicDir: false,
  css: { postcss: frontend },
  plugins: [
    react(),
    {
      name: 'original-preview',
      enforce: 'pre',
      resolveId(source, importer) {
        if (!importer || !source.startsWith('.')) return;
        const file = resolve(dirname(importer), source).replace(/\.ts$/, '');
        if (file === resolve(apiDirectory, 'client') || file === resolve(apiDirectory, 'sse')) {
          return originalData;
        }
      },
      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'atletico-badge.svg',
          source: readFileSync(resolve(frontend, 'public/atletico-badge.svg')),
        });
      },
    },
  ],
  build: {
    outDir: resolve(frontend, 'dist-original'),
    emptyOutDir: true,
  },
});
