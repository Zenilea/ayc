import { mkdirSync } from 'node:fs';
import {
  mkdir,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
  chmod,
} from 'node:fs/promises';
import { spawn } from 'node:child_process';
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
const migrationsFolder = path.join(
  process.cwd(),
  '../../packages/db/migrations',
);
export async function getDb(): Promise<AycDb> {
  let state = globalDb.__aycDb;
  if (!state) {
    const dataSetting =
      process.env.AYC_DATA_DIR ?? path.join(os.homedir(), '.local/share/ayc');
    const dataDir =
      dataSetting === 'memory' ? undefined : path.join(dataSetting, 'pg');
    // Synchronous so nothing awaits between the check above and the assignment
    // below; an await here let two first callers each open the database.
    if (dataDir) mkdirSync(dataDir, { recursive: true });
    const client = new PGlite(dataDir);
    const db = drizzle(client, { schema });
    const opened: DbState = {
      client,
      db,
      // Callers hear of a failed open only once it is closed and forgotten, so a retry starts clean.
      ready: drizzleMigrate(db, { migrationsFolder }).catch(async (error) => {
        await client.close().catch(() => {});
        if (globalDb.__aycDb === opened) delete globalDb.__aycDb;
        throw error;
      }),
    };
    state = globalDb.__aycDb = opened;
  }
  await state.ready;
  return state.db;
}
export async function ensureUser(email: string, displayName?: string) {
  const db = await getDb();
  const [found] = await db
    .select()
    .from(schema.users)
    .where(eq(schema.users.email, email))
    .limit(1);
  if (found) return found;
  const [created] = await db
    .insert(schema.users)
    .values({ email, displayName })
    .returning();
  return created!;
}
/**
 * Close the embedded database and forget the singleton.
 *
 * A CLI that opens the database and exits must call this. PGlite keeps the event loop
 * alive after its last statement, so without it a command that has already finished
 * printing hangs forever, which would turn the nightly backup into a job that never
 * completes.
 */
export async function closeDb(): Promise<void> {
  const state = globalDb.__aycDb;
  if (!state) return;
  await state.ready;
  await state.client.close();
  delete globalDb.__aycDb;
}

export async function backup(dir: string): Promise<void> {
  const state = globalDb.__aycDb;
  if (!state) throw new Error('Database has not been opened');
  await state.ready;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const dump = await state.client.dumpDataDir();
  const { writeFile } = await import('node:fs/promises');
  const file = path.join(
    dir,
    `ayc-${new Date().toISOString().replaceAll(':', '-')}.tar.gz`,
  );
  await writeFile(file, new Uint8Array(await dump.arrayBuffer()), {
    mode: 0o600,
  });
  await chmod(file, 0o600);
}
/**
 * Unpack a `backup()` archive into a data directory.
 *
 * This deliberately does not go through the running client's PGlite: a restore is
 * for a database nothing is using, and opening the live one to do it would risk
 * writing over the copy being restored. The archive is extracted by a child process
 * so the calling process never holds the data directory open.
 */
export async function restoreInto(
  targetDir: string,
  archive: Uint8Array,
): Promise<void> {
  const parent = path.dirname(targetDir);
  await mkdir(parent, { recursive: true });
  const stale = await readdir(parent, { withFileTypes: true });
  for (const entry of stale) {
    if (entry.isDirectory() && /^\.restore-[A-Za-z0-9._-]+$/.test(entry.name)) {
      await rm(path.join(parent, entry.name), { recursive: true, force: true });
    }
  }
  const suffix = `${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const staging = path.join(parent, `.restore-${suffix}`);
  const archivePath = path.join(parent, `.restore-archive-${suffix}.tar.gz`);
  await mkdir(staging, { mode: 0o700 });
  try {
    await writeFile(archivePath, archive, { mode: 0o600 });
    await new Promise<void>((resolve, reject) => {
      const child = spawn('tar', ['-xzf', archivePath, '-C', staging], {
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let stderr = '';
      child.stderr?.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on('error', reject);
      child.on('close', (code) =>
        code === 0
          ? resolve()
          : reject(new Error(`tar failed (${code}): ${stderr.trim()}`)),
      );
    });
    // dumpDataDir writes the contents of pg/, not a pg/ directory, so the extracted
    // entries are the database itself and move up one level into place.
    const extracted = await readdir(staging);
    if (!extracted.includes('PG_VERSION')) {
      throw new Error(
        'That archive does not contain a PostgreSQL data directory.',
      );
    }
    let stagedClient: PGlite | undefined;
    let validationError: unknown;
    try {
      stagedClient = new PGlite(staging);
      await stagedClient.query('SELECT 1');
      // `users` is created by the initial migration and is present in every real AYC DB.
      await stagedClient.query('SELECT count(*) FROM users');
    } catch (error) {
      validationError = error;
    }
    if (stagedClient) {
      try {
        await stagedClient.close();
      } catch (error) {
        validationError ??= error;
      }
    }
    if (validationError) {
      throw new Error(
        'That archive contains a PostgreSQL data directory that cannot be opened or read.',
        { cause: validationError },
      );
    }
    await rm(targetDir, { recursive: true, force: true });
    await rename(staging, targetDir);
  } finally {
    await rm(staging, { recursive: true, force: true });
    await rm(archivePath, { force: true });
  }
}

/** Backup file naming, shared by the CLI and the running app so they cannot disagree. */
export const BACKUP_FILE_PATTERN =
  /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/;

/**
 * Write a backup and prune old ones.
 *
 * Returns the archive name. Pruning only ever deletes files matching the backup
 * naming pattern, so anything else the owner has put in the directory survives.
 */
export async function backupAndPrune(dir: string, keep = 7): Promise<string> {
  await backup(dir);
  const entries = await readdir(dir, { withFileTypes: true });
  const files = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && BACKUP_FILE_PATTERN.test(entry.name))
      .map(async (entry) => ({
        name: entry.name,
        mtime: (await stat(path.join(dir, entry.name))).mtimeMs,
      })),
  );
  const sorted = files.sort((a, b) => b.mtime - a.mtime);
  for (const old of sorted.slice(keep)) await rm(path.join(dir, old.name));
  return sorted[0]?.name ?? '';
}

export { schema };
export type {
  FrqMockGrade,
  FrqMockGradeResult,
  MockExam,
  MockExamKind,
} from './schema.js';
export * from './curation.js';
export * from './practice.js';
export * from './tutor.js';
export * from './review.js';
export * from './activity.js';
export * from './mock-exams.js';
export * from './mock-exam-grades.js';
export * from './grades.js';
export * from './ai-budget.js';
export * from './flashcards.js';
