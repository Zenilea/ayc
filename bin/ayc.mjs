#!/usr/bin/env node
import os from 'node:os';
import path from 'node:path';
import { access, readdir, rm, stat } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const envFile = path.join(os.homedir(), '.config/ayc/ayc.env');
try {
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (match && process.env[match[1]] === undefined) {
      const value = match[2].replace(/^['"]|['"]$/g, '').replaceAll('$HOME', os.homedir());
      process.env[match[1]] = value;
    }
  }
} catch { /* install has not created the environment file yet */ }
const dataDir = process.env.AYC_DATA_DIR || path.join(os.homedir(), '.local/share/ayc');
const label = 'ai.ayc.web';
const uid = typeof process.getuid === 'function' ? process.getuid() : '';
const domain = `gui/${uid}`;

function usage() {
  console.log(`Usage: ayc <command> [options]

Commands:
  doctor             Check LaunchAgents, listener, health, Tailscale, and data directory
  backup [--dir DIR] Back up the database (default: ~/ayc-backups; keep 7)
  version            Print the installed AYC version`);
}
function run(command, args, options = {}) {
  return spawnSync(command, args, { encoding: 'utf8', ...options });
}
function commandExists(command) {
  return run('sh', ['-c', `command -v "$1" >/dev/null 2>&1`, 'ayc', command]).status === 0;
}
function addCheck(rows, name, ok, detail) {
  rows.push({ name, ok, detail });
}
async function doctor() {
  const rows = [];
  const web = run('launchctl', ['print', `${domain}/${label}`]);
  addCheck(rows, 'LaunchAgent ai.ayc.web loaded', web.status === 0, web.status === 0 ? 'loaded' : 'not loaded');

  let listenerOk = false;
  let listenerDetail = 'lsof unavailable or no listener';
  if (commandExists('lsof')) {
    const lsof = run('lsof', ['-nP', '-iTCP:8790', '-sTCP:LISTEN']);
    const lines = lsof.stdout.trim().split('\n').slice(1).filter(Boolean);
    const onlyLoopback = lines.length > 0 && lines.every((line) => /\b127\.0\.0\.1:8790\s+\(LISTEN\)$/.test(line));
    listenerOk = onlyLoopback;
    listenerDetail = lines.length === 0 ? 'not listening' : onlyLoopback ? '127.0.0.1:8790 only' : 'not bound to 127.0.0.1 only';
  }
  addCheck(rows, 'Port 8790 listener', listenerOk, listenerDetail);

  let healthOk = false;
  let healthDetail = 'request failed';
  if (commandExists('curl')) {
    const headers = process.env.AYC_OWNER_EMAIL ? ['-H', `Tailscale-User-Login: ${process.env.AYC_OWNER_EMAIL}`] : [];
    const health = run('curl', ['-fsS', ...headers, 'http://127.0.0.1:8790/api/health']);
    if (health.status === 0) {
      try {
        const json = JSON.parse(health.stdout);
        healthOk = json.ok === true && json.db === 'ok';
        healthDetail = healthOk ? 'ok:true, db:ok' : 'unexpected response';
      } catch { healthDetail = 'invalid JSON'; }
    }
  }
  addCheck(rows, '/api/health', healthOk, healthDetail);

  let serveOk = false;
  let serveDetail = 'Tailscale CLI unavailable';
  const tailscale = process.env.TAILSCALE_BIN || (commandExists('tailscale') ? 'tailscale' : '/Applications/Tailscale.app/Contents/MacOS/Tailscale');
  if (commandExists(tailscale) || tailscale.startsWith('/Applications/')) {
    const serve = run(tailscale, ['serve', 'status']);
    serveOk = serve.status === 0 && serve.stdout.includes(':8443');
    serveDetail = serveOk ? ':8443 configured' : 'serve :8443 not found';
  }
  addCheck(rows, 'Tailscale serve', serveOk, serveDetail);

  let writable = false;
  try { await access(dataDir, 3); writable = (await stat(dataDir)).isDirectory(); } catch { /* missing or inaccessible */ }
  if (!writable) {
    try { await access(path.dirname(dataDir), 3); writable = true; } catch { /* report below */ }
  }
  addCheck(rows, 'Data directory writable', writable, dataDir);

  const docsync = run('launchctl', ['print', `${domain}/ai.ayc.docsync`]);
  addCheck(rows, 'LaunchAgent ai.ayc.docsync loaded', docsync.status === 0, docsync.status === 0 ? 'loaded' : 'not loaded');

  let modeOk = false;
  let modeDetail = 'missing';
  try {
    const mode = (await stat(envFile)).mode & 0o777;
    modeOk = mode === 0o600;
    modeDetail = `mode ${mode.toString(8).padStart(3, '0')}`;
  } catch { /* report below */ }
  addCheck(rows, 'Environment file mode 0600', modeOk, modeDetail);

  const width = Math.max(...rows.map((row) => row.name.length));
  console.log(`${'CHECK'.padEnd(width)}  RESULT  DETAILS`);
  console.log(`${'-'.repeat(width)}  ------  -------`);
  for (const row of rows) console.log(`${row.name.padEnd(width)}  ${row.ok ? 'PASS' : 'FAIL'}    ${row.detail}`);
  if (rows.some((row) => !row.ok)) process.exitCode = 1;
}
async function backup(args) {
  let directory = path.join(os.homedir(), 'ayc-backups');
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--dir' && args[i + 1]) { directory = args[++i]; }
    else { throw new Error(`Unknown backup option: ${args[i]}`); }
  }
  directory = path.resolve(directory.replace(/^~(?=\/|$)/, os.homedir()));
  process.chdir(path.join(root, 'apps/web'));
  const db = await import('@ayc/db');
  await db.getDb();
  await db.backup(directory);
  const backupName = /^ayc-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z\.tar\.gz$/;
  const files = (await readdir(directory, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && backupName.test(entry.name))
    .map(async (entry) => ({ name: entry.name, mtime: (await stat(path.join(directory, entry.name))).mtimeMs }));
  const sorted = (await Promise.all(files)).sort((a, b) => b.mtime - a.mtime);
  for (const old of sorted.slice(7)) await rm(path.join(directory, old.name));
  console.log(`Backup created in ${directory}; retained ${Math.min(sorted.length, 7)} backup(s).`);
}

const [command, ...args] = process.argv.slice(2);
if (!command || command === '--help' || command === '-h') usage();
else if (command === 'doctor') await doctor();
else if (command === 'backup') await backup(args);
else if (command === 'version') {
  const packageJson = require(path.join(root, 'package.json'));
  console.log(packageJson.version);
} else {
  console.error(`Unknown command: ${command}`);
  usage();
  process.exitCode = 2;
}
