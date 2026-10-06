import type { PGlite } from '@electric-sql/pglite';
import type { PgliteDatabase } from 'drizzle-orm/pglite';
import type * as dbSchema from '../src/schema.js';

type TestDatabase = {
  client: PGlite;
  db: PgliteDatabase<typeof dbSchema>;
  ready: Promise<void>;
};

/** Install a lazy, isolated clone of the migrated snapshot for web tests. */
export async function installTestDatabase(templatePath: string): Promise<void> {
  const globalDb = globalThis as typeof globalThis & {
    __aycDb?: TestDatabase;
  };
  const existing = Object.getOwnPropertyDescriptor(globalDb, '__aycDb');
  if (existing) return;

  let ready: Promise<void> | undefined;
  const testDatabase: TestDatabase = {
    client: undefined as unknown as PGlite,
    db: undefined as unknown as PgliteDatabase<typeof dbSchema>,
    get ready(): Promise<void> {
      // Database-free test files should not pay PGlite's startup cost.
      return (ready ??= initializeTestDatabase(templatePath, testDatabase));
    },
  };
  globalDb.__aycDb = testDatabase;
}

async function initializeTestDatabase(
  templatePath: string,
  state: TestDatabase,
): Promise<void> {
  const [fs, pglite, drizzleModule, dbModule] = await Promise.all([
    import('node:fs/promises'),
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('../dist/index.js'),
  ]);
  const template = await fs.readFile(templatePath);
  const client = new pglite.PGlite({
    loadDataDir: new Blob([new Uint8Array(template)]),
  });
  state.client = client;
  state.db = drizzleModule.drizzle(client, { schema: dbModule.schema });
  await client.waitReady;
}
