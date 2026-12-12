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
    setupFiles: ['./test/use-db-template.ts', './test/no-paid-apis.ts'],
    // Route tests exercise the database, which must never be the real one, and
    // no test may use a paid model API even when the shell exports a provider or
    // key (scripts/ayc.env.example sets AYC_TUTOR_PROVIDER=anthropic).
    env: {
      AYC_DATA_DIR: 'memory',
      AYC_TUTOR_PROVIDER: 'mock',
      AYC_GRADER_PROVIDER: 'mock',
      ANTHROPIC_API_KEY: '',
      ANTHROPIC_BASE_URL: '',
      AYC_GCP_PROJECT: '',
      GOOGLE_APPLICATION_CREDENTIALS: '',
      AYC_TUTOR_SECRET: '',
    },
    // PGlite starts from one migrated snapshot; two workers also match CI's CPU budget.
    maxWorkers: 2,
    // Leave room for PGlite startup on slower CI hardware after avoiding repeat migrations.
    testTimeout: 15_000,
  },
});
