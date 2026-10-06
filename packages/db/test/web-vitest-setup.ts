import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { migrate } from 'drizzle-orm/pglite/migrator';

type SetupContext = {
  provide: (key: string, value: string) => void;
};

/** Build one empty migrated snapshot for Vitest workers to clone. */
export default async function setup({ provide }: SetupContext) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'ayc-web-db-'));
  const templatePath = path.join(directory, 'migrated-data.tar');
  const client = new PGlite();

  try {
    await migrate(drizzle(client), {
      migrationsFolder: path.join(import.meta.dirname, '../migrations'),
    });
    const dump = await client.dumpDataDir();
    await writeFile(templatePath, new Uint8Array(await dump.arrayBuffer()));
    provide('dbTemplatePath', templatePath);
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  } finally {
    await client.close();
  }

  return async () => rm(directory, { recursive: true, force: true });
}
