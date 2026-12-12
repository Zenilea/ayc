#!/usr/bin/env node
import os from 'node:os';
import path from 'node:path';
import {
  access,
  lstat,
  readdir,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '..',
);
const envFile = path.join(os.homedir(), '.config/ayc/ayc.env');
try {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && process.env[match[1]] === undefined) {
      const value = match[2]
        .replace(/^['"]|['"]$/g, '')
        .replaceAll('$HOME', os.homedir());
      process.env[match[1]] = value;
    }
  }
} catch {
  /* install has not created the environment file yet */
}
const dataDir =
  process.env.AYC_DATA_DIR || path.join(os.homedir(), '.local/share/ayc');
const label = 'ai.ayc.web';
const uid = typeof process.getuid === 'function' ? process.getuid() : '';
const domain = `gui/${uid}`;

function usage() {
  console.log(`Usage: ayc <command> [options]

Commands:
  doctor             Check LaunchAgents, listener, health, Tailscale, and data directory
  backup [--dir DIR] Back up the database (default: ~/ayc-backups; keep 7)
  restore [--from DIR | --file ARCHIVE | ARCHIVE] [--into DIR] [--force]
                           Restore the newest backup from a directory or one named archive
  version            Print the installed AYC version`);
}
function run(command, args, options = {}) {
  return spawnSync(command, args, { encoding: 'utf8', ...options });
}
function commandExists(command) {
  return (
    run('sh', ['-c', `command -v "$1" >/dev/null 2>&1`, 'ayc', command])
      .status === 0
  );
}
function addCheck(rows, name, ok, detail) {
  rows.push({ name, ok, detail });
}
/** A row that needs attention but does not fail the doctor run. */
function addWarning(rows, name, detail) {
  rows.push({ name, ok: true, warn: true, detail });
}
/** Age in ms of the newest AYC backup, or null when there is none. */
async function newestBackupAge(directory) {
  const backupName =
    /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/;
  const entries = await readdir(directory, { withFileTypes: true }).catch(
    () => [],
  );
  const times = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && backupName.test(entry.name))
      .map((entry) =>
        stat(path.join(directory, entry.name)).then(
          (info) => info.mtimeMs,
          () => 0,
        ),
      ),
  );
  return times.length === 0 ? null : Date.now() - Math.max(...times);
}
async function doctor() {
  const rows = [];
  const web = run('launchctl', ['print', `${domain}/${label}`]);
  addCheck(
    rows,
    'LaunchAgent ai.ayc.web loaded',
    web.status === 0,
    web.status === 0 ? 'loaded' : 'not loaded',
  );

  // The tutor bridge is optional: with no client id the tutor runs on mock and
  // nothing needs the bridge. So this only complains if it is expected.
  // Unset means Claude Haiku 5.5 (ADR-0007); Gemini and the bridge are explicit.
  const provider = process.env.AYC_TUTOR_PROVIDER?.trim() || 'anthropic';
  const graderProvider = process.env.AYC_GRADER_PROVIDER?.trim() || 'anthropic';
  if (provider === 'siwc' || provider === 'chatgpt') {
    const tutor = run('launchctl', ['print', `${domain}/ai.ayc.tutor`]);
    addCheck(
      rows,
      'LaunchAgent ai.ayc.tutor loaded',
      tutor.status === 0,
      tutor.status === 0 ? 'loaded' : 'not loaded',
    );
  }

  // An environment file from before the Haiku switch can still pin the archived
  // Vertex provider, which keeps billing Google Cloud. Say so without failing.
  const onVertex = [
    provider === 'gemini' ? 'AYC_TUTOR_PROVIDER' : null,
    graderProvider === 'gemini' ? 'AYC_GRADER_PROVIDER' : null,
  ].filter(Boolean);
  if (onVertex.length > 0)
    addWarning(
      rows,
      'Archived Vertex provider',
      `${onVertex.join(' and ')}=gemini keeps Vertex AI in use; Claude Haiku 5.5 is the default (set anthropic, see docs/operations.md)`,
    );

  // Claude runs the tutor and the FRQ grader by default. Report only whether the
  // key is set, never the key itself.
  if (provider === 'anthropic' || graderProvider === 'anthropic') {
    const keySet = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
    addCheck(
      rows,
      'ANTHROPIC_API_KEY for Claude Haiku 5.5',
      keySet,
      keySet ? 'set' : 'missing',
    );
  }

  const backupDir = path.resolve(
    (
      process.env.AYC_BACKUP_DIR || path.join(os.homedir(), 'ayc-backups')
    ).replace(/^~(?=\/|$)/, os.homedir()),
  );
  const backupAgent = run('launchctl', ['print', `${domain}/ai.ayc.backup`]);
  addCheck(
    rows,
    'LaunchAgent ai.ayc.backup loaded',
    backupAgent.status === 0,
    backupAgent.status === 0 ? 'loaded' : 'not loaded',
  );
  const footprintAgent = run('launchctl', [
    'print',
    `${domain}/ai.ayc.footprint`,
  ]);
  addCheck(
    rows,
    'LaunchAgent ai.ayc.footprint loaded',
    footprintAgent.status === 0,
    footprintAgent.status === 0 ? 'loaded' : 'not loaded',
  );
  const newest = await newestBackupAge(backupDir);
  addCheck(
    rows,
    'A recent backup exists',
    newest !== null && newest < 40 * 60 * 60 * 1000,
    newest === null
      ? `none in ${backupDir}`
      : `newest is ${Math.round(newest / 3600000)}h old`,
  );

  let listenerOk = false;
  let listenerDetail = 'lsof unavailable or no listener';
  if (commandExists('lsof')) {
    const lsof = run('lsof', ['-nP', '-iTCP:8790', '-sTCP:LISTEN']);
    const lines = lsof.stdout.trim().split('\n').slice(1).filter(Boolean);
    const onlyLoopback =
      lines.length > 0 &&
      lines.every((line) => /\b127\.0\.0\.1:8790\s+\(LISTEN\)$/.test(line));
    listenerOk = onlyLoopback;
    listenerDetail =
      lines.length === 0
        ? 'not listening'
        : onlyLoopback
          ? '127.0.0.1:8790 only'
          : 'not bound to 127.0.0.1 only';
  }
  addCheck(rows, 'Port 8790 listener', listenerOk, listenerDetail);

  let healthOk = false;
  let healthDetail = 'request failed';
  if (commandExists('curl')) {
    const headers = process.env.AYC_OWNER_EMAIL
      ? ['-H', `Tailscale-User-Login: ${process.env.AYC_OWNER_EMAIL}`]
      : [];
    const health = run('curl', [
      '-fsS',
      ...headers,
      'http://127.0.0.1:8790/api/health',
    ]);
    if (health.status === 0) {
      try {
        const json = JSON.parse(health.stdout);
        healthOk = json.ok === true && json.db === 'ok';
        healthDetail = healthOk ? 'ok:true, db:ok' : 'unexpected response';
      } catch {
        healthDetail = 'invalid JSON';
      }
    }
  }
  addCheck(rows, '/api/health', healthOk, healthDetail);

  let serveOk = false;
  let serveDetail = 'Tailscale CLI unavailable';
  const tailscale =
    process.env.TAILSCALE_BIN ||
    (commandExists('tailscale')
      ? 'tailscale'
      : '/Applications/Tailscale.app/Contents/MacOS/Tailscale');
  if (commandExists(tailscale) || tailscale.startsWith('/Applications/')) {
    const serve = run(tailscale, ['serve', 'status']);
    serveOk = serve.status === 0 && serve.stdout.includes(':8443');
    serveDetail = serveOk ? ':8443 configured' : 'serve :8443 not found';
  }
  addCheck(rows, 'Tailscale serve', serveOk, serveDetail);

  let writable = false;
  try {
    await access(dataDir, 3);
    writable = (await stat(dataDir)).isDirectory();
  } catch {
    /* missing or inaccessible */
  }
  if (!writable) {
    try {
      await access(path.dirname(dataDir), 3);
      writable = true;
    } catch {
      /* report below */
    }
  }
  addCheck(rows, 'Data directory writable', writable, dataDir);

  const docsync = run('launchctl', ['print', `${domain}/ai.ayc.docsync`]);
  addCheck(
    rows,
    'LaunchAgent ai.ayc.docsync loaded',
    docsync.status === 0,
    docsync.status === 0 ? 'loaded' : 'not loaded',
  );

  let modeOk = false;
  let modeDetail = 'missing';
  try {
    const mode = (await stat(envFile)).mode & 0o777;
    modeOk = mode === 0o600;
    modeDetail = `mode ${mode.toString(8).padStart(3, '0')}`;
  } catch {
    /* report below */
  }
  addCheck(rows, 'Environment file mode 0600', modeOk, modeDetail);

  const width = Math.max(...rows.map((row) => row.name.length));
  console.log(`${'CHECK'.padEnd(width)}  RESULT  DETAILS`);
  console.log(`${'-'.repeat(width)}  ------  -------`);
  for (const row of rows)
    console.log(
      `${row.name.padEnd(width)}  ${row.warn ? 'WARN' : row.ok ? 'PASS' : 'FAIL'}    ${row.detail}`,
    );
  if (rows.some((row) => !row.ok)) process.exitCode = 1;
}
async function backup(args) {
  let directory = path.join(os.homedir(), 'ayc-backups');
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--dir' && args[i + 1]) {
      directory = args[++i];
    } else {
      throw new Error(`Unknown backup option: ${args[i]}`);
    }
  }
  directory = path.resolve(directory.replace(/^~(?=\/|$)/, os.homedir()));
  process.chdir(path.join(root, 'apps/web'));
  const db = await import('@ayc/db');
  let backupName;
  try {
    await db.getDb();
    backupName = await db.backupAndPrune(directory);
    if (!backupName) throw new Error('No backup was written');
  } finally {
    // PGlite keeps the event loop alive, so the command would hang after printing.
    await db.closeDb();
  }
  const entries = (await readdir(directory, { withFileTypes: true })).filter(
    (entry) =>
      entry.isFile() &&
      /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/.test(
        entry.name,
      ),
  );
  console.log(
    `Backup created: ${backupName}; retained ${entries.length} backup(s).`,
  );
}

/**
 * Restore the newest archive (or a named one) into a data directory.
 *
 * Refuses to run while the app answers locally or a process has files open in the
 * target database, even with `--force`. `--force` is required to replace existing
 * non-empty data because it may contain study history that exists in one place.
 */
async function restore(args) {
  let directory = '';
  let file = '';
  let into = dataDir;
  let force = false;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--from') {
      if (!args[i + 1] || args[i + 1].startsWith('-'))
        throw new Error('--from requires a directory path.');
      if (directory || file)
        throw new Error(
          'Choose either --from DIR or one archive path, not both.',
        );
      directory = args[++i];
    } else if (args[i] === '--file') {
      if (!args[i + 1] || args[i + 1].startsWith('-'))
        throw new Error('--file requires an archive path.');
      if (directory || file)
        throw new Error(
          'Choose either --from DIR or one archive path, not both.',
        );
      file = args[++i];
    } else if (args[i] === '--into') {
      if (!args[i + 1] || args[i + 1].startsWith('-'))
        throw new Error('--into requires a directory path.');
      into = args[++i];
    } else if (args[i] === '--force') force = true;
    else if (!args[i].startsWith('-')) {
      if (directory || file)
        throw new Error(
          'Choose either --from DIR or one archive path, not both.',
        );
      file = args[i];
    } else throw new Error(`Unknown restore option: ${args[i]}`);
  }

  const backupName =
    /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/;
  let chosen;
  if (file) {
    const expanded = file.replace(/^~(?=\/|$)/, os.homedir());
    chosen = path.resolve(expanded);
  } else {
    directory = path.resolve(
      (directory || path.join(os.homedir(), 'ayc-backups')).replace(
        /^~(?=\/|$)/,
        os.homedir(),
      ),
    );
    const archives = (
      await readdir(directory, { withFileTypes: true }).catch(() => [])
    )
      .filter((entry) => entry.isFile() && backupName.test(entry.name))
      .map(async (entry) => ({
        name: entry.name,
        path: path.join(directory, entry.name),
        mtime: (await stat(path.join(directory, entry.name))).mtimeMs,
      }));
    const sorted = (await Promise.all(archives)).sort(
      (a, b) => b.mtime - a.mtime,
    );
    if (sorted.length === 0)
      throw new Error(`No AYC backups found in ${directory}`);
    chosen = sorted[0].path;
  }
  if (!backupName.test(path.basename(chosen)))
    throw new Error(
      `${path.basename(chosen)} does not look like an AYC backup.`,
    );
  const archiveStat = await lstat(chosen).catch(() => null);
  if (!archiveStat?.isFile())
    throw new Error(`Backup archive is not a regular file: ${chosen}`);

  const expandedInto = into.replace(/^~(?=\/|$)/, os.homedir());
  if (!path.isAbsolute(expandedInto))
    throw new Error(
      '--into must be an absolute directory path (or begin with ~/).',
    );
  into = path.resolve(expandedInto);
  if (into === path.parse(into).root || into === path.resolve(os.homedir())) {
    throw new Error(
      '--into cannot be / or your home directory. Choose a dedicated data directory.',
    );
  }
  const intoStat = await stat(into).catch(() => null);
  if (intoStat && !intoStat.isDirectory())
    throw new Error(`--into must be a directory: ${into}`);

  const target = path.join(into, 'pg');
  const targetStat = await lstat(target).catch(() => null);
  let appAnswered = false;
  try {
    await fetch(`http://127.0.0.1:${process.env.PORT || 8790}/api/health`, {
      signal: globalThis.AbortSignal.timeout(1500),
    });
    appAnswered = true;
  } catch {
    /* Connection refused or no HTTP response means the local app is not answering. */
  }
  if (appAnswered) {
    throw new Error(
      `The app is answering on port ${process.env.PORT || 8790}; stop ai.ayc.web before restoring.`,
    );
  }
  if (commandExists('lsof')) {
    const targetStat = await stat(target).catch(() => null);
    if (targetStat?.isDirectory()) {
      const open = run('lsof', ['-nP', '+D', target]);
      if (
        open.stdout
          .trim()
          .split('\n')
          .some((line) => line && !line.startsWith('COMMAND'))
      ) {
        throw new Error(
          `A process has files open under ${target}; stop ai.ayc.web (and any ` +
            'other process using this database) before restoring.',
        );
      }
    }
  }
  const existing = await readdir(target).catch(() => null);
  const hasExistingData = existing !== null && existing.length > 0;
  if (hasExistingData && !force) {
    throw new Error(
      `${target} already holds data. Re-run with --force to replace it, or restore somewhere else with --into.`,
    );
  }
  const stamp = new Date().toISOString().replaceAll(':', '-');
  const staging = `${target}.restore-staging-${stamp}-${process.pid}`;
  const previous = `${target}.pre-restore-${stamp}`;
  await rm(staging, { recursive: true, force: true });
  process.chdir(path.join(root, 'apps/web'));
  const db = await import('@ayc/db');
  let movedOld = false;
  try {
    await db.restoreInto(staging, new Uint8Array(await readFile(chosen)));
    if (targetStat) {
      await rename(target, previous);
      movedOld = true;
    }
    try {
      await rename(staging, target);
    } catch (error) {
      if (movedOld) await rename(previous, target);
      throw error;
    }
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
  if (movedOld) console.log(`Previous database kept at ${previous}.`);
  console.log(`Restored ${path.basename(chosen)} into ${target}.`);
  if (into === dataDir)
    console.log(
      'Start the web app to pick this up; nothing is running against it right now.',
    );
}

const [command, ...args] = process.argv.slice(2);
if (!command || command === '--help' || command === '-h') usage();
else if (command === 'doctor') await doctor();
else if (command === 'backup') await backup(args);
else if (command === 'restore') await restore(args);
else if (command === 'version') {
  const packageJson = require(path.join(root, 'package.json'));
  console.log(packageJson.version);
} else {
  console.error(`Unknown command: ${command}`);
  usage();
  process.exitCode = 2;
}
