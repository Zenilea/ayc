import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  oxc: false,
  esbuild: { jsx: 'automatic' },
  resolve: {
    // Next resolves `@/` from the tsconfig paths; unit tests import source files
    // directly, so they need the same alias rather than the Next resolution.
    alias: { '@': path.resolve(import.meta.dirname, 'src') },
  },
  test: {
    include: ['test/**/*.test.ts', 'src/**/*.test.ts', 'src/**/*.test.tsx'],
    globalSetup: ['../../packages/db/test/web-vitest-setup.ts'],
    setupFiles: ['./test/use-db-template.ts'],
    // Route tests exercise the database, which must never be the real one.
    env: { AYC_DATA_DIR: 'memory' },
    // PGlite starts from one migrated snapshot; two workers also match CI's CPU budget.
    maxWorkers: 2,
    // Leave room for PGlite startup on slower CI hardware after avoiding repeat migrations.
    testTimeout: 15_000,
  },
});
