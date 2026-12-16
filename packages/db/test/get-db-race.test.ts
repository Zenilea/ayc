import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These open real databases on disk, like the backup tests.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const opened = vi.hoisted(() => ({ dirs: [] as unknown[], failMigrations: 0 }));
vi.mock('drizzle-orm/pglite/migrator', async (importOriginal) => {
  const real =
    await importOriginal<typeof import('drizzle-orm/pglite/migrator')>();
  return {
    ...real,
    migrate: ((...args: Parameters<typeof real.migrate>) =>
      opened.failMigrations-- > 0
        ? Promise.reject(new Error('migration failed'))
        : real.migrate(...args)) as typeof real.migrate,
  };
});
vi.mock('@electric-sql/pglite', async (importOriginal) => {
  const real = await importOriginal<typeof import('@electric-sql/pglite')>();
  return {
    ...real,
    PGlite: class extends real.PGlite {
      constructor(...args: ConstructorParameters<typeof real.PGlite>) {
        super(...args);
        opened.dirs.push(args[0]);
      }
    },
  };
});

let { closeDb, getDb, schema } = await import('../src/index.js');

let tempDir: string;
beforeEach(async () => {
  await closeDb();
  // The setup file already loaded the real module; reload it so it sees the counting mock.
  vi.resetModules();
  ({ closeDb, getDb, schema } = await import('../src/index.js'));
  opened.dirs.length = 0;
  tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-get-db-race-'));
});
afterEach(async () => {
  await closeDb();
  process.env.AYC_DATA_DIR = 'memory';
  await rm(tempDir, { recursive: true, force: true });
});

describe('getDb concurrent first use', () => {
  it('opens one database for simultaneous callers', async () => {
    process.env.AYC_DATA_DIR = tempDir;
    const [first, second] = await Promise.all([getDb(), getDb()]);
    expect(second).toBe(first);
    expect(opened.dirs).toHaveLength(1);
    expect(await first.select().from(schema.users)).toEqual([]);
  });

  it('retries after a failed open instead of caching the failure', async () => {
    process.env.AYC_DATA_DIR = path.join(tempDir, 'data');
    opened.failMigrations = 1;
    await expect(Promise.all([getDb(), getDb()])).rejects.toThrow(
      'migration failed',
    );
    expect(await (await getDb()).select().from(schema.users)).toEqual([]);
    expect(opened.dirs).toHaveLength(2);
  });
});
