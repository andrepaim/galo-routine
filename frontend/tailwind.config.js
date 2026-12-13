import { readFileSync } from 'node:fs';

// The official palette comes from pronto/DESIGN.md. Edit it there and run pronto/generate.py.
const official = JSON.parse(readFileSync(new URL('../pronto/generated-spark/design.json', import.meta.url), 'utf8'));

/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./src/**/*.{ts,tsx}'] },
  theme: {
    extend: {
      colors: {
        'galo-black': '#1A1A1A',
        'galo-dark': '#0D0D0D',
        'card-bg': '#2A2A2A',
        'card-border': '#444444',
        'star-gold': '#FFD700',
        'star-gold-dark': '#E6C200',
        'text-primary': '#FFFFFF',
        'text-secondary': '#B0B0B0',
        'text-muted': '#707070',
        'accent-green': '#2ECC71',
        'accent-red': '#E63946',
        'accent-green-container': 'rgba(46, 204, 113, 0.2)',
        // Official app ("matchday kit"): pitch, surface, raised, chalk, mist, ash, gold, secondary, danger.
        ...official,
      },
      fontFamily: {
        display: ['Nunito Variable', 'Segoe UI', 'system-ui', 'sans-serif'],
        score: ['Barlow Condensed', 'Arial Narrow', 'sans-serif'],
      },
      keyframes: {
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-in-down': {
          from: { opacity: '0', transform: 'translateY(-12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in-up': {
          from: { opacity: '0', transform: 'translateY(12px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'fade-in-left': {
          from: { opacity: '0', transform: 'translateX(-12px)' },
          to: { opacity: '1', transform: 'translateX(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.4s ease',
        'fade-in-down': 'fade-in-down 0.4s ease',
        'fade-in-up': 'fade-in-up 0.4s ease',
        'fade-in-left': 'fade-in-left 0.4s ease',
      },
    },
  },
  plugins: [],
};
