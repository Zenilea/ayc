import { afterAll, expect } from 'vitest';
import { getDb } from '../src/index.js';

/**
 * Fails the run if the tests ever opened the real database rather than an
 * in-memory one. The default data directory is shared with the running production
 * app, so this is the difference between a harmless test and a corrupted
 * deployment. The check runs after the suite, because a database is opened lazily on
 * first use and a test may be what opens it.
 */
afterAll(async () => {
  expect(
    process.env.AYC_DATA_DIR,
    'tests must not use the real data directory',
  ).toBe('memory');

  // Touching getDb() here is safe: by this point it is already resolved, and if no
  // test opened a database at all this stays an in-memory one.
  await getDb();
});
