import {
  chmodSync,
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeSync,
} from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export type BridgeConfig = {
  /** Port for the model proxy. The web app calls this. */
  apiPort: number;
  /** Port for the Sign in with ChatGPT loopback callback. */
  loginPort: number;
  host: string;
  /** Shared secret the web app must present. Absent means the bridge refuses everything. */
  sharedSecret: string | null;
  /** Where the OAuth tokens live. 0600, because they are a paid plan's credentials. */
  tokenPath: string;
  clientId: string | null;
  provider: 'siwc' | 'mock';
  upstreamTimeoutMs: number;
};

function int(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BridgeConfig {
  const configuredSecret = env.AYC_TUTOR_SECRET;
  const rawSecret = configuredSecret?.trim();
  const sharedSecret = rawSecret && rawSecret.length >= 32 ? rawSecret : null;
  if (configuredSecret !== undefined && (rawSecret?.length ?? 0) < 32)
    console.error(
      'AYC_TUTOR_SECRET is shorter than 32 characters; bridge shared secret is disabled.',
    );
  return {
    apiPort: int(env, 'AYC_BRIDGE_API_PORT', 8791),
    loginPort: int(env, 'AYC_BRIDGE_LOGIN_PORT', 8792),
    // Loopback only, always. The bridge holds a paid plan's token and a model proxy
    // is exactly the thing that must never listen on a routable interface.
    host: '127.0.0.1',
    sharedSecret,
    tokenPath:
      env.AYC_TUTOR_TOKEN_PATH?.trim() ||
      path.join(
        env.AYC_CONFIG_DIR?.trim() || path.join(os.homedir(), '.config', 'ayc'),
        'tutor.json',
      ),
    clientId: env.AYC_TUTOR_CLIENT_ID?.trim() || null,
    provider: env.AYC_TUTOR_PROVIDER === 'siwc' ? 'siwc' : 'mock',
    upstreamTimeoutMs: int(env, 'AYC_TUTOR_UPSTREAM_TIMEOUT_MS', 120_000),
  };
}

export type StoredToken = {
  accessToken: string;
  refreshToken?: string;
  /** Absolute expiry in epoch milliseconds, so no clock parsing is needed later. */
  expiresAt?: number;
  /** Opaque id the provider may use to identify the plan holder. */
  agentHostId?: string;
};

export function readToken(tokenPath: string): StoredToken | null {
  if (!existsSync(tokenPath)) return null;
  try {
    const parsed = JSON.parse(
      readFileSync(tokenPath, 'utf8'),
    ) as Partial<StoredToken>;
    return typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0
      ? {
          accessToken: parsed.accessToken,
          refreshToken:
            typeof parsed.refreshToken === 'string'
              ? parsed.refreshToken
              : undefined,
          expiresAt:
            typeof parsed.expiresAt === 'number' ? parsed.expiresAt : undefined,
          agentHostId:
            typeof parsed.agentHostId === 'string'
              ? parsed.agentHostId
              : undefined,
        }
      : null;
  } catch {
    // A corrupt token file is treated as no token, which makes the bridge refuse
    // work and report it, rather than crash on every request.
    return null;
  }
}

export function writeToken(tokenPath: string, token: StoredToken): void {
  const directory = path.dirname(tokenPath);
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  chmodSync(directory, 0o700);
  const temporary = path.join(
    directory,
    `.${path.basename(tokenPath)}.${process.pid}.${Math.random().toString(16).slice(2)}.tmp`,
  );
  let descriptor: number | undefined;
  try {
    descriptor = openSync(temporary, 'wx', 0o600);
    const contents = Buffer.from(JSON.stringify(token, null, 2), 'utf8');
    let offset = 0;
    while (offset < contents.length)
      offset += writeSync(
        descriptor,
        contents,
        offset,
        contents.length - offset,
      );
    fsyncSync(descriptor);
    closeSync(descriptor);
    descriptor = undefined;
    renameSync(temporary, tokenPath);
    // umask only removes permission bits. The risk is an existing loose target and
    // a partial in-place write, so atomic replacement is followed by explicit chmod.
    chmodSync(tokenPath, 0o600);
  } finally {
    if (descriptor !== undefined) closeSync(descriptor);
    if (existsSync(temporary)) unlinkSync(temporary);
  }
}

/**
 * Whether a token can still be used. `now` is injectable so the refresh window can
 * be tested without waiting an hour for it.
 */
export function tokenIsFresh(
  token: StoredToken | null,
  skewMs = 60_000,
  now: number = Date.now(),
): boolean {
  if (!token) return false;
  if (token.expiresAt === undefined) return true;
  return token.expiresAt - skewMs > now;
}
