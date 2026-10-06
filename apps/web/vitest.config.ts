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
    include: ['test/**/*.test.ts', 'src/**/*.test.ts'],
    // Route tests exercise the database, which must never be the real one.
    env: { AYC_DATA_DIR: 'memory' },
    // Keep parallel PGlite startup within the web worker's five-second test budget.
    maxWorkers: 4,
  },
});
