import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

describe('ayc backup CLI', () => {
  it('creates an archive and only prunes matching backup archives beyond seven', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-backup-cli-'));
    tempDirs.push(tempDir);
    const dataDir = path.join(tempDir, 'data');
    const backupDir = path.join(tempDir, 'backups');
    await mkdir(backupDir, { recursive: true });

    for (let i = 0; i < 8; i += 1) {
      const name = `ayc-2020-01-01T00-00-${String(i).padStart(2, '0')}.000Z.tar.gz`;
      const archive = path.join(backupDir, name);
      await writeFile(archive, 'old backup');
      const oldDate = new Date(Date.UTC(2020, 0, 1, 0, 0, i));
      await utimes(archive, oldDate, oldDate);
    }
    const unrelated = path.join(backupDir, 'ayc-important.tar.gz');
    await writeFile(unrelated, 'keep this file');

    const result = spawnSync(process.execPath, [path.join(repoRoot, 'bin/ayc.mjs'), 'backup', '--dir', backupDir], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, AYC_DATA_DIR: dataDir },
      timeout: 60_000,
    });
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const entries = await readdir(backupDir);
    const createdArchive = entries.find((name) => /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/.test(name) && !name.startsWith('ayc-2020-'));
    expect(createdArchive).toBeDefined();
    expect((await stat(path.join(backupDir, createdArchive!))).size).toBeGreaterThan(0);
    expect(entries.filter((name) => /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/.test(name))).toHaveLength(7);
    expect(await readFile(unrelated, 'utf8')).toBe('keep this file');
  }, 60_000);
});
