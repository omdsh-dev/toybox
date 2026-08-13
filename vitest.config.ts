import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['plugins/*/tests/**/*.spec.ts'],
    environment: 'node',
    testTimeout: 30_000,
  },
})
