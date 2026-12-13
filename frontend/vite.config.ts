import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Unit tests only. The official UI and the original-design demo build with their own configs.
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'src/**/*.spec.{ts,tsx}'],
    coverage: {
      reporter: ['text', 'html'],
      include: ['src/lib/**', 'src/pages/**', 'src/components/**'],
    },
  },
})
