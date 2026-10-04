import { mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { backupAndPrune, getDb } from '@ayc/db';
import { isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Take a backup through the running app.
 *
 * This exists because a nightly job cannot simply open the embedded database itself:
 * the web process is holding it. Dumping through the process that owns it is the
 * only way to get a consistent copy, which is why the plan says backups use
 * dumpDataDir() through the running app and never a directory copy.
 *
 * The destination is fixed by configuration and cannot be supplied by the caller,
 * because this endpoint writes files.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const directory = path.resolve(
    (process.env.AYC_BACKUP_DIR?.trim() || path.join(os.homedir(), 'ayc-backups')).replace(/^~(?=\/|$)/, os.homedir()),
  );
  await mkdir(directory, { recursive: true });

  // Ensure the database is open. In normal operation the app already has it; this
  // also makes the route correct on its own rather than depending on call order.
  await getDb();

  const name = await backupAndPrune(directory);
  if (!name) return Response.json({ error: 'No backup was written' }, { status: 500 });
  return Response.json({ ok: true, name, directory }, { status: 201 });
}
