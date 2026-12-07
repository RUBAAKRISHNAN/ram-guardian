import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Each file boots its own in-memory PostgreSQL (PGlite, WASM). Running them one at a time keeps memory
    // use flat; in parallel, low-memory machines kill the workers ("Worker exited unexpectedly").
    fileParallelism: false,
  },
});
