import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import { fontLicenses } from './font-licenses';

const path = (name: string) => fileURLToPath(new URL(name, import.meta.url));

export default defineConfig({
  root: path('craque/'),
  mode: 'craque',
  base: './',
  publicDir: false,
  plugins: [react(), fontLicenses()],
  css: {
    postcss: {
      plugins: [
        tailwindcss({
          content: [path('src/{craque,official}/**/*.{ts,tsx}')],
          theme: { extend: {
            colors: {
              pitch: 'var(--canvas)', surface: 'var(--panel)', raised: 'var(--raised)',
              chalk: { DEFAULT: '#fafafa', ink: '#343434', track: '#dedede' },
              ash: 'var(--muted)', mist: 'var(--muted)', danger: '#ff9187',
              gold: { DEFAULT: '#ffcb48', edge: '#bd8622', ink: '#141414', soft: '#ffda80', 'soft-border': '#c5a15a' },
              secondary: { DEFAULT: 'var(--raised)', edge: 'var(--canvas)' },
            },
            fontFamily: {
              display: ['Nunito Variable', 'system-ui', 'sans-serif'],
              score: ['Barlow Condensed', 'sans-serif'],
            },
          } },
        }),
        autoprefixer(),
      ],
    },
  },
  build: {
    outDir: path('dist-craque/'),
    emptyOutDir: true,
    target: 'es2022',
    license: { fileName: 'licenses/third-party.md' },
  },
});
