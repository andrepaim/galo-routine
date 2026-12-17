import { readFileSync } from 'node:fs';

// The official palette comes from pronto/DESIGN.md. Edit it there and run pronto/generate.py.
const official = JSON.parse(readFileSync(new URL('../pronto/generated-spark/design.json', import.meta.url), 'utf8'));

/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./src/**/*.{ts,tsx}', '!./src/craque/**'] },
  theme: {
    extend: {
      colors: official,
      fontFamily: {
        display: ['Nunito Variable', 'Segoe UI', 'system-ui', 'sans-serif'],
        score: ['Barlow Condensed', 'Arial Narrow', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
