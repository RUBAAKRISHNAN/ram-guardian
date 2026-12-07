import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/live-postgres.integration.ts'],
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
