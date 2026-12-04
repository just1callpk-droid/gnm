import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: ['test/globalSetup.ts'],
    // Database tests share one replica set; each file uses its own database name.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
