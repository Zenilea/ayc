import { afterEach, describe, expect, it } from 'vitest';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { close, createBridge, isLoopback, listen, SECRET_HEADER, type Bridge } from '../src/server.js';
import type { BridgeConfig } from '../src/config.js';

const started: Bridge[] = [];
const scratchDirs: string[] = [];

function scratchDir(): string {
  const dir = path.join(tmpdir(), `ayc-bridge-${Math.random().toString(16).slice(2)}`);
  scratchDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (started.length > 0) await close(started.pop()!);
  while (scratchDirs.length > 0) rmSync(scratchDirs.pop()!, { recursive: true, force: true });
});

/** Ports above 48000 keep the bridge out of the way of the app and the real bridge. */
let nextPort = 48_100;

function config(overrides: Partial<BridgeConfig> = {}): BridgeConfig {
  nextPort += 2;
  return {
    apiPort: nextPort,
    loginPort: nextPort + 1,
    host: '127.0.0.1',
    sharedSecret: 'test-secret',
    tokenPath: path.join(scratchDir(), 'tutor.json'),
    clientId: null,
    provider: 'mock',
    ...overrides,
  };
}

async function running(overrides: Partial<BridgeConfig> = {}) {
  const bridge = createBridge({ config: config(overrides) });
  started.push(bridge);
  await listen(bridge);
  return bridge;
}

function url(bridge: Bridge, path: string): string {
  return `http://127.0.0.1:${bridge.config.apiPort}${path}`;
}

async function callResponses(bridge: Bridge, body: unknown, secret: string | null) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== null) headers[SECRET_HEADER] = secret;
  const response = await fetch(url(bridge, '/v1/responses'), { method: 'POST', headers, body: JSON.stringify(body) });
  return { status: response.status, text: await response.text() };
}

describe('loopback detection', () => {
  it('accepts loopback in both IPv4 and IPv6 forms and rejects everything else', () => {
    expect(isLoopback('127.0.0.1')).toBe(true);
    expect(isLoopback('127.0.0.5')).toBe(true);
    expect(isLoopback('::1')).toBe(true);
    expect(isLoopback('::ffff:127.0.0.1')).toBe(true);
    expect(isLoopback('10.0.0.4')).toBe(false);
    expect(isLoopback('192.168.1.20')).toBe(false);
    expect(isLoopback('::ffff:10.0.0.4')).toBe(false);
    expect(isLoopback(undefined)).toBe(false);
  });
});

describe('bridge access control', () => {
  it('refuses a request with no shared secret header', async () => {
    const bridge = await running();
    const result = await callResponses(bridge, { input: [] }, null);
    expect(result.status).toBe(401);
  });

  it('refuses a request with the wrong shared secret', async () => {
    const bridge = await running();
    const result = await callResponses(bridge, { input: [] }, 'not-the-secret');
    expect(result.status).toBe(401);
    expect(result.text).not.toContain('test-secret');
  });

  it('refuses everything when no shared secret is configured at all', async () => {
    const bridge = await running({ sharedSecret: null });
    const result = await callResponses(bridge, { input: [] }, 'anything');
    // 503 rather than 401: the bridge is unusable, not the caller unauthorised.
    expect(result.status).toBe(503);
  });

  it('answers health without a secret but never leaks a token', async () => {
    const bridge = await running();
    const response = await fetch(url(bridge, '/health'));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({ ok: true, provider: 'mock', signedIn: false });
    expect(body).not.toMatch(/accessToken|Bearer /);
  });
});

describe('mock provider', () => {
  it('answers the first turn with a tool call and the second with text', async () => {
    const bridge = await running();
    const tools = [{ name: 'get_topic' }];

    const first = await callResponses(bridge, { input: [{ type: 'message' }], tools }, 'test-secret');
    expect(first.status).toBe(200);
    expect(first.text).toContain('"type":"function_call"');
    expect(first.text).toContain('"name":"get_topic"');

    const second = await callResponses(bridge, {
      input: [{ type: 'message' }, { type: 'function_call_output', output: 'topic 1.1' }],
      tools,
    }, 'test-secret');
    expect(second.status).toBe(200);
    expect(second.text).toContain('response.output_text.delta');
    expect(second.text).toContain('topic 1.1');
  });

  it('is deterministic, so a test can assert on exact text', async () => {
    const bridge = await running();
    const body = { input: [{ type: 'function_call_output', output: 'same' }], tools: [{ name: 'get_topic' }] };
    const first = await callResponses(bridge, body, 'test-secret');
    const second = await callResponses(bridge, body, 'test-secret');
    expect(first.text).toBe(second.text);
  });

  it('rejects a body that is not JSON', async () => {
    const bridge = await running();
    const response = await fetch(url(bridge, '/v1/responses'), {
      method: 'POST',
      headers: { 'content-type': 'application/json', [SECRET_HEADER]: 'test-secret' },
      body: 'not json',
    });
    expect(response.status).toBe(400);
  });
});

describe('login route', () => {
  it('redirects to the provider with a PKCE challenge when a client id exists', async () => {
    const bridge = await running({ clientId: 'client-123' });
    const response = await fetch(`http://127.0.0.1:${bridge.config.loginPort}/auth/login`, { redirect: 'manual' });
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://auth.openai.com/oauth/authorize');
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:${bridge.config.loginPort}/auth/callback`);
    expect(location.searchParams.get('code_challenge')).toBeTruthy();
    expect(location.searchParams.get('state')).toBeTruthy();
  });

  it('says so plainly when there is no client id yet', async () => {
    const bridge = await running({ clientId: null });
    const response = await fetch(`http://127.0.0.1:${bridge.config.loginPort}/auth/login`);
    expect(response.status).toBe(503);
    expect(await response.text()).toContain('No client id configured');
  });

  it('rejects a callback whose state does not match', async () => {
    const bridge = await running({ clientId: 'client-123' });
    await fetch(`http://127.0.0.1:${bridge.config.loginPort}/auth/login`, { redirect: 'manual' });
    const response = await fetch(`http://127.0.0.1:${bridge.config.loginPort}/auth/callback?code=abc&state=wrong`);
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('state did not match');
  });
});