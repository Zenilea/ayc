import { spawnSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../..',
);
const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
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

    const result = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'bin/ayc.mjs'), 'backup', '--dir', backupDir],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: dataDir,
          PORT: '1',
        },
        timeout: 60_000,
      },
    );
    expect(result.status, result.stderr || result.stdout).toBe(0);

    const entries = await readdir(backupDir);
    const createdArchive = entries.find(
      (name) =>
        /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/.test(
          name,
        ) && !name.startsWith('ayc-2020-'),
    );
    expect(createdArchive).toBeDefined();
    expect(
      (await stat(path.join(backupDir, createdArchive!))).size,
    ).toBeGreaterThan(0);
    expect((await stat(backupDir)).mode & 0o777).toBe(0o700);
    expect(
      (await stat(path.join(backupDir, createdArchive!))).mode & 0o777,
    ).toBe(0o600);
    expect(
      entries.filter((name) =>
        /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/.test(name),
      ),
    ).toHaveLength(7);
    expect(await readFile(unrelated, 'utf8')).toBe('keep this file');
  }, 60_000);
});

describe('ayc restore CLI', () => {
  /** Writes a database with one known row, then backs it up. */
  async function seedAndBackup(tempDir: string) {
    const dataDir = path.join(tempDir, 'data');
    const backupDir = path.join(tempDir, 'backups');
    await mkdir(backupDir, { recursive: true });

    // A separate process against a real PGlite directory, because that is what the
    // backup captures and what the restore has to reproduce.
    const seedScript = path.join(tempDir, 'seed.mjs');
    await writeFile(
      seedScript,
      `
      import {
        getDb,
        ensureUser,
        recordAttempt,
        closeDb,
      } from ${JSON.stringify(path.join(repoRoot, 'packages/db/dist/index.js'))};
      const user = await ensureUser('restore-test@local');
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: 'biology-1.1-q01',
        answer: 'C',
        correct: true,
      });
      await closeDb();
      console.log('seeded');
    `,
    );
    const seed = spawnSync(process.execPath, [seedScript], {
      cwd: path.join(repoRoot, 'apps/web'),
      encoding: 'utf8',
      env: { ...process.env, HOME: tempDir, AYC_DATA_DIR: dataDir },
      timeout: 90_000,
    });
    expect(seed.status, seed.stderr || seed.stdout).toBe(0);

    const backup = spawnSync(
      process.execPath,
      [path.join(repoRoot, 'bin/ayc.mjs'), 'backup', '--dir', backupDir],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: dataDir,
          PORT: '1',
        },
        timeout: 90_000,
      },
    );
    expect(backup.status, backup.stderr || backup.stdout).toBe(0);
    return { dataDir, backupDir };
  }

  it('restores a backup into a fresh data directory with the rows intact', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-restore-'));
    tempDirs.push(tempDir);
    const { dataDir, backupDir } = await seedAndBackup(tempDir);

    const fresh = path.join(tempDir, 'restored');
    await mkdir(path.join(fresh, 'pg'), { recursive: true });
    const staleStaging = path.join(fresh, '.restore-crashed-run');
    await mkdir(staleStaging, { recursive: true });
    await writeFile(path.join(staleStaging, 'partial'), 'partial restore');
    const restore = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--from',
        backupDir,
        '--into',
        fresh,
      ],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 90_000,
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: dataDir,
          PORT: '1',
        },
      },
    );
    expect(restore.status, restore.stderr || restore.stdout).toBe(0);
    expect(restore.stdout).toContain('Restored');
    expect(restore.stdout).toContain(
      `Previous database kept at ${fresh}/pg.pre-restore-`,
    );
    expect(await readdir(path.join(fresh, 'pg'))).not.toContain(
      'archive.tar.gz',
    );
    expect(
      (await readdir(fresh)).some((name) => name.startsWith('pg.pre-restore-')),
    ).toBe(true);
    expect(await readdir(fresh)).not.toContain('.restore-crashed-run');

    // Prove it by opening the restored copy and reading the row back.
    const checkScript = path.join(tempDir, 'check.mjs');
    await writeFile(
      checkScript,
      `
      import { getDb, closeDb } from ${JSON.stringify(path.join(repoRoot, 'packages/db/dist/index.js'))};
      const db = await getDb();
      const rows = await db.execute("select email from users");
      const attempts = await db.execute("select question_id from attempts");
      await closeDb();
      console.log(JSON.stringify({ users: rows.rows, attempts: attempts.rows.length }));
    `,
    );
    const check = spawnSync(process.execPath, [checkScript], {
      cwd: path.join(repoRoot, 'apps/web'),
      encoding: 'utf8',
      env: { ...process.env, AYC_DATA_DIR: fresh },
      timeout: 90_000,
    });
    expect(check.status, check.stderr || check.stdout).toBe(0);
    expect(JSON.parse(check.stdout.trim().split('\n').pop()!)).toEqual({
      users: [{ email: 'restore-test@local' }],
      attempts: 1,
    });
  }, 120_000);

  it('refuses to overwrite an existing data directory without --force', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-restore-guard-'));
    tempDirs.push(tempDir);
    const { dataDir, backupDir } = await seedAndBackup(tempDir);

    const guarded = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--from',
        backupDir,
        '--into',
        dataDir,
      ],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 90_000,
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: dataDir,
          PORT: '1',
        },
      },
    );
    expect(guarded.status).not.toBe(0);
    expect(guarded.stderr).toContain('--force');
  }, 120_000);

  it('keeps the original data intact when a corrupt archive is restored with --force', async () => {
    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), 'ayc-restore-corrupt-'),
    );
    tempDirs.push(tempDir);
    const target = path.join(tempDir, 'data', 'pg');
    await mkdir(target, { recursive: true });
    await writeFile(
      path.join(target, 'sentinel'),
      'original database contents',
    );
    const archive = path.join(tempDir, 'ayc-2026-10-05T00-00-00.000Z.tar.gz');
    await writeFile(archive, 'not a gzip archive');

    const result = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--file',
        archive,
        '--into',
        path.join(tempDir, 'data'),
        '--force',
      ],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: path.join(tempDir, 'other-data'),
          PORT: '1',
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(await readFile(path.join(target, 'sentinel'), 'utf8')).toBe(
      'original database contents',
    );
    expect(
      (await readdir(path.join(tempDir, 'data'))).filter((name) =>
        name.startsWith('pg.restore-staging-'),
      ),
    ).toEqual([]);
  }, 60_000);

  it('refuses a partial PostgreSQL archive and preserves the original data', async () => {
    const tempDir = await mkdtemp(
      path.join(os.tmpdir(), 'ayc-restore-partial-'),
    );
    tempDirs.push(tempDir);
    const { backupDir } = await seedAndBackup(tempDir);
    const backupName = (await readdir(backupDir)).find((name) =>
      name.endsWith('.tar.gz'),
    )!;
    const extracted = path.join(tempDir, 'partial-tree');
    await mkdir(extracted);
    const unpack = spawnSync(
      'tar',
      ['-xzf', path.join(backupDir, backupName), '-C', extracted],
      { encoding: 'utf8' },
    );
    expect(unpack.status, unpack.stderr).toBe(0);

    // PG_VERSION remains present, but this essential control file makes PGlite
    // unable to open the staged database.
    const controlFile = path.join(extracted, 'global', 'pg_control');
    await stat(controlFile);
    await rm(controlFile);
    const partialArchive = path.join(
      tempDir,
      'ayc-2026-10-05T00-00-00.000Z.tar.gz',
    );
    const pack = spawnSync(
      'tar',
      ['-czf', partialArchive, '-C', extracted, '.'],
      { encoding: 'utf8' },
    );
    expect(pack.status, pack.stderr).toBe(0);

    const targetDir = path.join(tempDir, 'data', 'pg');
    await mkdir(targetDir, { recursive: true });
    await writeFile(
      path.join(targetDir, 'sentinel'),
      'original database contents',
    );
    const result = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--file',
        partialArchive,
        '--into',
        path.join(tempDir, 'data'),
        '--force',
      ],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 90_000,
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: path.join(tempDir, 'other-data'),
          PORT: '1',
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('cannot be opened or read');
    expect(await readFile(path.join(targetDir, 'sentinel'), 'utf8')).toBe(
      'original database contents',
    );
  }, 120_000);

  it('says so plainly when there is no backup to restore', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-restore-empty-'));
    tempDirs.push(tempDir);
    const empty = path.join(tempDir, 'empty');
    await mkdir(empty, { recursive: true });

    const result = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--from',
        empty,
        '--into',
        path.join(tempDir, 'out'),
      ],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        timeout: 60_000,
        env: {
          ...process.env,
          HOME: tempDir,
          AYC_DATA_DIR: path.join(tempDir, 'data'),
          PORT: '1',
        },
      },
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('No AYC backups found');
  }, 60_000);

  it('rejects conflicting archive sources and relative restore targets', async () => {
    const tempDir = await mkdtemp(path.join(os.tmpdir(), 'ayc-restore-args-'));
    tempDirs.push(tempDir);
    const backupDir = path.join(tempDir, 'backups');
    await mkdir(backupDir);
    const archive = path.join(backupDir, 'ayc-2026-10-05T00-00-00.000Z.tar.gz');
    await writeFile(archive, 'fixture');
    const env = {
      ...process.env,
      HOME: tempDir,
      AYC_DATA_DIR: path.join(tempDir, 'data'),
      PORT: '1',
    };

    const conflicting = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--from',
        backupDir,
        archive,
      ],
      { cwd: repoRoot, encoding: 'utf8', env },
    );
    expect(conflicting.status).not.toBe(0);
    expect(conflicting.stderr).toContain(
      'Choose either --from DIR or one archive path',
    );

    const relativeTarget = spawnSync(
      process.execPath,
      [
        path.join(repoRoot, 'bin/ayc.mjs'),
        'restore',
        '--file',
        archive,
        '--into',
        'relative-target',
      ],
      { cwd: repoRoot, encoding: 'utf8', env },
    );
    expect(relativeTarget.status).not.toBe(0);
    expect(relativeTarget.stderr).toContain(
      '--into must be an absolute directory path',
    );
  });
});
