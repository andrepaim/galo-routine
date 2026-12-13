import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// The Android bundle uses vite.official.config.ts.
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'src/**/*.spec.{ts,tsx}'],
    coverage: {
      reporter: ['text', 'html'],
      include: ['src/official/**/*.{ts,tsx}', 'src/lib/**', 'src/constants/**'],
    },
  },
})
