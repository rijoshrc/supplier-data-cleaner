import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    passWithNoTests: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      exclude: [
        // Startup script: reads env vars, binds a port and calls process.exit. Its pieces
        // (OrderStore.fromFile, createApp) are tested directly instead.
        'src/server.ts',
        // Type declarations and re-exports only; no runtime logic.
        'src/types.ts',
        'src/normalize/index.ts',
      ],
      reporter: ['text', 'html'],
      thresholds: {
        statements: 95,
        branches: 95,
        functions: 95,
        lines: 95,
      },
    },
  },
});
