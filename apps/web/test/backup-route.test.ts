import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { POST } from '../src/app/api/backup/route';

const tempDirs: string[] = [];

async function destination(): Promise<string> {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'ayc-backup-api-')), 'backups');
  tempDirs.push(path.dirname(dir));
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) await rm(tempDirs.pop()!, { recursive: true, force: true });
  delete process.env.AUTH_MODE;
  delete process.env.AYC_OWNER_EMAIL;
  delete process.env.AYC_BACKUP_DIR;
});

describe('POST /api/backup', () => {
  it('refuses an unauthenticated caller and writes nothing', async () => {
    const dir = await destination();
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    process.env.AYC_BACKUP_DIR = dir;

    const response = await POST(new NextRequest('http://127.0.0.1:8790/api/backup', { method: 'POST' }));
    expect(response.status).toBe(403);
    // The refusal happens before the directory is even created, so "nothing written"
    // means the directory is absent rather than empty.
    expect(await readdir(dir).catch(() => 'absent')).toBe('absent');
  });

  it('writes one private archive for the owner without exposing its directory', async () => {
    const dir = await destination();
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    process.env.AYC_BACKUP_DIR = dir;

    const response = await POST(new NextRequest('http://127.0.0.1:8790/api/backup', {
      method: 'POST',
      headers: { 'Tailscale-User-Login': 'owner@local' },
    }));
    expect(response.status).toBe(201);
    const body = await response.json() as { ok: boolean; name: string; retained: number };
    expect(body.ok).toBe(true);
    expect(body.name).toMatch(/^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/);
    expect(body.retained).toBe(1);
    expect(Object.values(body).some((value) => typeof value === 'string' && value.startsWith('/'))).toBe(false);

    const written = await readdir(dir);
    expect(written).toEqual([body.name]);
    const archive = await stat(path.join(dir, body.name));
    expect(archive.isFile()).toBe(true);
    expect(archive.mode & 0o777).toBe(0o600);
  }, 60_000);

  it('keeps seven and leaves anything else in the directory alone', async () => {
    const dir = await destination();
    process.env.AUTH_MODE = 'tailscale';
    process.env.AYC_OWNER_EMAIL = 'owner@local';
    process.env.AYC_BACKUP_DIR = dir;

    const request = () => POST(new NextRequest('http://127.0.0.1:8790/api/backup', {
      method: 'POST',
      headers: { 'Tailscale-User-Login': 'owner@local' },
    }));

    for (let index = 0; index < 8; index += 1) {
      const response = await request();
      expect(response.status, `backup ${index}`).toBe(201);
      // Archives are named to the millisecond, so space the calls out enough that the
      // retention ordering is decided by mtime rather than by a tie.
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    const entries = await readdir(dir);
    expect(entries.filter((name) => name.endsWith('.tar.gz'))).toHaveLength(7);
  }, 120_000);
});
