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
              pitch: '#0b1529', surface: '#172743', raised: '#233754',
              chalk: { DEFAULT: '#f4f8ff', ink: '#354563', track: '#ccd7ea' },
              ash: '#a8bad4', mist: '#b7c7df', danger: '#ff9187',
              gold: { DEFAULT: '#ffcb48', edge: '#bd8622', ink: '#181f2c', soft: '#ffda80', 'soft-border': '#c5a15a' },
              secondary: { DEFAULT: '#263d5c', edge: '#112039' },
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
