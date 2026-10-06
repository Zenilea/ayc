import { defineConfig } from 'vitest/config';

// Unit tests must never open the real database. The default data directory is the
// same one the running production app uses, so a test that forgets this would read
// and write production state. Setting it here rather than per file removes that
// possibility; a test that needs its own directory must opt in explicitly.
export default defineConfig({
  test: {
    env: { AYC_DATA_DIR: 'memory' },
    // PGlite's WASM startup and a cold migration can exceed Vitest's 5s default
    // when worker processes start together on a loaded machine.
    testTimeout: 15_000,
    // Loud rather than silent, so an explicit per-file override cannot quietly win.
    setupFiles: ['./test/guard-real-database.ts'],
  },
});
