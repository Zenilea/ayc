import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { drizzle, type PgliteDatabase } from 'drizzle-orm/pglite';
import { migrate as drizzleMigrate } from 'drizzle-orm/pglite/migrator';
import { eq } from 'drizzle-orm';
import * as schema from './schema.js';

export type AycDb = PgliteDatabase<typeof schema>;
type DbState = { client: PGlite; db: AycDb; ready: Promise<void> };
const globalDb = globalThis as typeof globalThis & { __aycDb?: DbState };
const migrationsFolder = path.join(process.cwd(), '../../packages/db/migrations');
export async function getDb(): Promise<AycDb> {
  if (!globalDb.__aycDb) {
    const dataSetting = process.env.AYC_DATA_DIR ?? path.join(os.homedir(), '.local/share/ayc');
    const dataDir = dataSetting === 'memory' ? undefined : path.join(dataSetting, 'pg');
    if (dataDir) await mkdir(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const db = drizzle(client, { schema });
    const ready = drizzleMigrate(db, { migrationsFolder });
    globalDb.__aycDb = { client, db, ready };
  }
  await globalDb.__aycDb.ready;
  return globalDb.__aycDb.db;
}
export async function ensureUser(email: string, displayName?: string) {
  const db = await getDb();
  const [found] = await db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
  if (found) return found;
  const [created] = await db.insert(schema.users).values({ email, displayName }).returning();
  return created!;
}
export async function backup(dir: string): Promise<void> {
  const state = globalDb.__aycDb;
  if (!state) throw new Error('Database has not been opened');
  await state.ready;
  await mkdir(dir, { recursive: true });
  const dump = await state.client.dumpDataDir();
  const { writeFile } = await import('node:fs/promises');
  await writeFile(path.join(dir, `ayc-${new Date().toISOString().replaceAll(':', '-')}.tar.gz`), new Uint8Array(await dump.arrayBuffer()));
}
export { schema };
export * from './curation.js';
export * from './practice.js';
export * from './tutor.js';
