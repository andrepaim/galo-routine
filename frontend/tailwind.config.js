/** @type {import('tailwindcss').Config} */
export default {
  content: { relative: true, files: ['./index.html', './src/**/*.{ts,tsx}'] },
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
        // Official app ("matchday kit"), see docs/android/redesign-instructions.md
        pitch: '#0C0C0D',
        surface: '#18181A',
        raised: '#232326',
        chalk: { DEFAULT: '#F6F4EE', ink: '#55534D', track: '#D9D6CC' },
        mist: '#B4B2AB',
        ash: '#8F8D86',
        gold: {
          DEFAULT: '#FFC72C',
          edge: '#B07C00',
          ink: '#1A1400',
          soft: '#E0B64A',
          'soft-border': '#B8922A',
        },
        secondary: { DEFAULT: '#2C2C30', edge: '#1B1B1E' },
        danger: '#FF7A6B',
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
