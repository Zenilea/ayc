import { chmod, mkdir, readdir, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { BACKUP_FILE_PATTERN, backupAndPrune, getDb } from '@ayc/db';
import { isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';
let backupRunning = false;

function minimumIntervalSeconds(): number {
  const configured = process.env.AYC_BACKUP_MIN_INTERVAL_SECONDS;
  return configured !== undefined &&
    /^\d+$/.test(configured) &&
    Number.isSafeInteger(Number(configured))
    ? Number(configured)
    : 600;
}

function intervalDescription(seconds: number): string {
  if (seconds === 600) return '10 minutes';
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} minute${minutes === 1 ? '' : 's'}`;
  }
  return `${seconds} second${seconds === 1 ? '' : 's'}`;
}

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
  if (backupRunning)
    return Response.json(
      { ok: false, error: 'A backup is already running' },
      { status: 409 },
    );
  backupRunning = true;

  try {
    const directory = path.resolve(
      (
        process.env.AYC_BACKUP_DIR?.trim() ||
        path.join(os.homedir(), 'ayc-backups')
      ).replace(/^~(?=\/|$)/, os.homedir()),
    );
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await chmod(directory, 0o700);

    const intervalSeconds = minimumIntervalSeconds();
    const candidates = (
      await readdir(directory, { withFileTypes: true })
    ).filter((entry) => entry.isFile() && BACKUP_FILE_PATTERN.test(entry.name));
    let newest: { name: string; mtimeMs: number } | undefined;
    for (const entry of candidates) {
      const fileStat = await stat(path.join(directory, entry.name));
      if (!newest || fileStat.mtimeMs > newest.mtimeMs)
        newest = { name: entry.name, mtimeMs: fileStat.mtimeMs };
    }
    if (newest) {
      const elapsedSeconds = (Date.now() - newest.mtimeMs) / 1000;
      if (elapsedSeconds < intervalSeconds) {
        const retryAfter = Math.max(
          1,
          Math.ceil(intervalSeconds - elapsedSeconds),
        );
        return Response.json(
          {
            ok: false,
            error: `A backup was taken less than ${intervalDescription(intervalSeconds)} ago`,
            name: newest.name,
          },
          { status: 429, headers: { 'Retry-After': String(retryAfter) } },
        );
      }
    }

    // Ensure the database is open. In normal operation the app already has it; this
    // also makes the route correct on its own rather than depending on call order.
    await getDb();

    const name = await backupAndPrune(directory);
    if (!name)
      return Response.json({ error: 'No backup was written' }, { status: 500 });
    const retained = (await readdir(directory, { withFileTypes: true })).filter(
      (entry) => entry.isFile() && BACKUP_FILE_PATTERN.test(entry.name),
    ).length;
    return Response.json({ ok: true, name, retained }, { status: 201 });
  } finally {
    backupRunning = false;
  }
}
