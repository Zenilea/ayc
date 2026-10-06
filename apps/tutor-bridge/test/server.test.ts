import { afterEach, describe, expect, it, vi } from 'vitest';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  allowedHost,
  close,
  createBridge,
  isLoopback,
  listen,
  SECRET_HEADER,
  type Bridge,
} from '../src/server.js';
import type { BridgeConfig } from '../src/config.js';
import { writeToken } from '../src/config.js';
import { TOKEN_URL } from '../src/siwc.js';

const started: Bridge[] = [];
const scratchDirs: string[] = [];

function scratchDir(): string {
  const dir = path.join(
    tmpdir(),
    `ayc-bridge-${Math.random().toString(16).slice(2)}`,
  );
  scratchDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (started.length > 0) await close(started.pop()!);
  while (scratchDirs.length > 0)
    rmSync(scratchDirs.pop()!, { recursive: true, force: true });
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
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
    upstreamTimeoutMs: 120_000,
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

async function callResponses(
  bridge: Bridge,
  body: unknown,
  secret: string | null,
) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
  };
  if (secret !== null) headers[SECRET_HEADER] = secret;
  const response = await fetch(url(bridge, '/v1/responses'), {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

async function dispatch(
  bridge: Bridge,
  pathname: string,
  listener: 'api' | 'login',
  options: {
    peer?: string;
    body?: string;
    secret?: string;
    host?: string | null;
    fetchSite?: string;
  } = {},
) {
  const response = {
    headersSent: false,
    status: 0,
    headers: {} as Record<string, unknown>,
    body: '',
    writeHead(
      this: {
        headersSent: boolean;
        status: number;
        headers: Record<string, unknown>;
      },
      status: number,
      headers?: Record<string, unknown>,
    ) {
      this.status = status;
      this.headers = headers ?? {};
      this.headersSent = true;
    },
    write(this: { body: string }, chunk: Buffer | string) {
      this.body += chunk.toString();
    },
    end(this: { body: string }, chunk?: Buffer | string) {
      if (chunk) this.body += chunk.toString();
    },
  };
  const request = {
    url: pathname,
    method: 'POST',
    headers: {
      host: options.host === null ? undefined : (options.host ?? '127.0.0.1'),
      [SECRET_HEADER]: options.secret,
      'sec-fetch-site': options.fetchSite,
    },
    socket: { remoteAddress: options.peer ?? '127.0.0.1' },
    async *[Symbol.asyncIterator]() {
      if (options.body) yield Buffer.from(options.body);
    },
  };
  await bridge.handleRequest(
    request as never,
    response as never,
    listener === 'api' ? bridge.config.apiPort : bridge.config.loginPort,
    listener,
  );
  return response;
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

describe('Host allowlist', () => {
  it('accepts allowed loopback hosts and rejects missing or unrelated hosts on both listeners', async () => {
    const bridge = createBridge({ config: config({ clientId: 'client-123' }) });
    for (const host of [
      'localhost',
      'localhost:8792',
      'LOCALHOST:8791',
      '127.0.0.1:8791',
      '[::1]:8792',
    ]) {
      expect(allowedHost(host)).toBe(true);
      expect((await dispatch(bridge, '/health', 'api', { host })).status).toBe(
        200,
      );
      expect(
        (await dispatch(bridge, '/health', 'login', { host })).status,
      ).toBe(200);
    }
    for (const host of [
      null,
      'evil.example',
      'localhost.evil.example',
      '127.0.0.2:8791',
      '[::2]:8792',
    ] as const) {
      expect(allowedHost(host ?? undefined)).toBe(false);
      expect((await dispatch(bridge, '/health', 'api', { host })).status).toBe(
        421,
      );
      expect(
        (await dispatch(bridge, '/health', 'login', { host })).status,
      ).toBe(421);
    }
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
    expect(JSON.parse(body)).toMatchObject({
      ok: true,
      provider: 'mock',
      signedIn: false,
    });
    expect(body).not.toMatch(/accessToken|Bearer /);
  });

  it('keeps listener routes separate', async () => {
    const bridge = createBridge({ config: config({ clientId: 'client-123' }) });
    expect((await dispatch(bridge, '/auth/login', 'api')).status).toBe(404);
    expect((await dispatch(bridge, '/v1/responses', 'login')).status).toBe(404);
    expect((await dispatch(bridge, '/health', 'login')).status).toBe(200);
  });

  it('refuses a non-loopback peer before routing', async () => {
    const bridge = createBridge({ config: config() });
    for (const [pathName, listener] of [
      ['/auth/login', 'login'],
      ['/auth/callback', 'login'],
      ['/v1/responses', 'api'],
      ['/health', 'api'],
    ] as const) {
      const response = await dispatch(bridge, pathName, listener, {
        peer: '10.0.0.2',
      });
      expect(response.status).toBe(403);
      expect(response.body).toContain('loopback');
    }
  });

  it('fails closed with 503 when the API secret is unset or empty', async () => {
    for (const sharedSecret of [null, '']) {
      const bridge = createBridge({ config: config({ sharedSecret }) });
      const response = await dispatch(bridge, '/v1/responses', 'api', {
        body: JSON.stringify({ input: [] }),
        secret: 'anything',
      });
      expect(response.status).toBe(503);
    }
  });

  it('rejects an empty supplied secret through the fixed-length comparison', async () => {
    const bridge = createBridge({ config: config() });
    const response = await dispatch(bridge, '/v1/responses', 'api', {
      body: JSON.stringify({ input: [] }),
      secret: '',
    });
    expect(response.status).toBe(401);
  });

  it('returns a successful SIWC upstream stream verbatim through the handler', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    writeToken(target, {
      accessToken: 'fresh-access',
      expiresAt: Date.now() + 3_600_000,
    });
    const streamBody =
      'data: {"type":"response.output_text.delta","delta":"hello"}\n\n';
    const fetchImpl: typeof fetch = vi.fn(
      async () =>
        new Response(streamBody, {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
    );
    const bridge = createBridge({
      config: config({
        provider: 'siwc',
        clientId: 'client-123',
        tokenPath: target,
      }),
      fetchImpl,
    });

    const response = await dispatch(bridge, '/v1/responses', 'api', {
      body: JSON.stringify({ input: [] }),
      secret: 'test-secret',
    });

    expect(response.status).toBe(200);
    expect(response.body).toBe(streamBody);
  });

  it('returns the mock function_call stream through the handler', async () => {
    const bridge = createBridge({ config: config() });

    const response = await dispatch(bridge, '/v1/responses', 'api', {
      body: JSON.stringify({
        input: [{ type: 'message' }],
        tools: [{ name: 'get_topic' }],
      }),
      secret: 'test-secret',
    });

    expect(response.status).toBe(200);
    expect(response.body).toContain('"type":"function_call"');
    expect(response.body).toContain('"name":"get_topic"');
  });

  it('refreshes an expiry-less token after 401 and retries upstream once', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    writeToken(target, {
      accessToken: 'old-access',
      refreshToken: 'old-refresh',
    });
    const proxyFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('old-access old-refresh test-secret Bearer old-access', {
          status: 401,
        }),
      )
      .mockResolvedValueOnce(
        new Response('data: {"type":"response.completed"}\n\n', {
          status: 200,
          headers: { 'content-type': 'text/event-stream' },
        }),
      );
    const fetchImpl: typeof fetch = vi.fn(async (input, init) => {
      if (String(input) === TOKEN_URL) {
        return new Response(
          JSON.stringify({
            access_token: 'new-access',
            refresh_token: 'new-refresh',
            expires_in: 3600,
          }),
          { status: 200 },
        );
      }
      return proxyFetch(input, init);
    });
    const bridge = createBridge({
      config: config({
        provider: 'siwc',
        clientId: 'client-123',
        tokenPath: target,
      }),
      fetchImpl,
    });
    const response = await dispatch(bridge, '/v1/responses', 'api', {
      body: JSON.stringify({ input: [] }),
      secret: 'test-secret',
    });
    const result = { status: response.status, text: response.body };
    expect(result.status).toBe(200);
    expect(proxyFetch).toHaveBeenCalledTimes(2);
    expect(proxyFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      authorization: 'Bearer old-access',
    });
    expect(proxyFetch.mock.calls[1]?.[1]?.headers).toMatchObject({
      authorization: 'Bearer new-access',
    });
    expect(result.text).not.toContain('old-access');
    expect(result.text).not.toContain('new-access');
    expect(result.text).not.toContain('old-refresh');
    expect(result.text).not.toContain('new-refresh');
    expect(result.text).not.toContain('test-secret');
    expect(result.text).not.toContain('Bearer ');
  });

  it('emits a parser-compatible SSE error when upstream times out', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    writeToken(target, {
      accessToken: 'private-access',
      refreshToken: 'private-refresh',
      expiresAt: Date.now() + 3_600_000,
    });
    const proxyFetch: typeof fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('aborted', 'AbortError')),
          { once: true },
        );
      });
    const bridge = createBridge({
      config: config({
        provider: 'siwc',
        clientId: 'client-123',
        tokenPath: target,
        upstreamTimeoutMs: 5,
      }),
      fetchImpl: proxyFetch,
    });
    const response = await dispatch(bridge, '/v1/responses', 'api', {
      body: JSON.stringify({ input: [] }),
      secret: 'test-secret',
    });
    expect(response.status).toBe(200);
    expect(response.body).toContain('event: error');
    expect(response.body).toContain('"type":"error"');
    expect(response.body).toContain('Upstream request timed out.');
    expect(response.body).not.toContain('private-access');
    expect(response.body).not.toContain('private-refresh');
  });
});

describe('mock provider', () => {
  it('answers the first turn with a tool call and the second with text', async () => {
    const bridge = await running();
    const tools = [{ name: 'get_topic' }];

    const first = await callResponses(
      bridge,
      { input: [{ type: 'message' }], tools },
      'test-secret',
    );
    expect(first.status).toBe(200);
    expect(first.text).toContain('"type":"function_call"');
    expect(first.text).toContain('"name":"get_topic"');

    const second = await callResponses(
      bridge,
      {
        input: [
          { type: 'message' },
          { type: 'function_call_output', output: 'topic 1.1' },
        ],
        tools,
      },
      'test-secret',
    );
    expect(second.status).toBe(200);
    expect(second.text).toContain('response.output_text.delta');
    expect(second.text).toContain(
      'Mock tutor reply. I checked the study materials.',
    );
  });

  it('is deterministic, so a test can assert on exact text', async () => {
    const bridge = await running();
    const body = {
      input: [{ type: 'function_call_output', output: 'same' }],
      tools: [{ name: 'get_topic' }],
    };
    const first = await callResponses(bridge, body, 'test-secret');
    const second = await callResponses(bridge, body, 'test-secret');
    expect(first.text).toBe(second.text);
  });

  it('rejects a body that is not JSON', async () => {
    const bridge = await running();
    const response = await fetch(url(bridge, '/v1/responses'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        [SECRET_HEADER]: 'test-secret',
      },
      body: 'not json',
    });
    expect(response.status).toBe(400);
  });
});

describe('login route', () => {
  it('refuses a cross-site login start but allows typed URL and clients without the header', async () => {
    const bridge = createBridge({ config: config({ clientId: 'client-123' }) });
    expect(
      (
        await dispatch(bridge, '/auth/login', 'login', {
          fetchSite: 'cross-site',
        })
      ).status,
    ).toBe(403);
    expect(
      (await dispatch(bridge, '/auth/login', 'login', { fetchSite: 'none' }))
        .status,
    ).toBe(302);
    expect((await dispatch(bridge, '/auth/login', 'login')).status).toBe(302);
  });

  it('redirects to the provider with a PKCE challenge when a client id exists', async () => {
    const bridge = await running({ clientId: 'client-123' });
    const response = await fetch(
      `http://127.0.0.1:${bridge.config.loginPort}/auth/login`,
      { redirect: 'manual' },
    );
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin + location.pathname).toBe(
      'https://auth.openai.com/oauth/authorize',
    );
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('redirect_uri')).toBe(
      `http://127.0.0.1:${bridge.config.loginPort}/auth/callback`,
    );
    expect(location.searchParams.get('code_challenge')).toBeTruthy();
    expect(location.searchParams.get('state')).toBeTruthy();
  });

  it('says so plainly when there is no client id yet', async () => {
    const bridge = await running({ clientId: null });
    const response = await fetch(
      `http://127.0.0.1:${bridge.config.loginPort}/auth/login`,
    );
    expect(response.status).toBe(503);
    expect(await response.text()).toContain('No client id configured');
  });

  it('rejects a callback whose state does not match', async () => {
    const bridge = await running({ clientId: 'client-123' });
    await fetch(`http://127.0.0.1:${bridge.config.loginPort}/auth/login`, {
      redirect: 'manual',
    });
    const response = await fetch(
      `http://127.0.0.1:${bridge.config.loginPort}/auth/callback?code=abc&state=wrong`,
    );
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('state did not match');
  });

  it('keeps a pending login after a forged callback and successfully exchanges the real code', async () => {
    const target = path.join(scratchDir(), 'tutor.json');
    const fetchImpl: typeof fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            access_token: 'injected-access-token',
            refresh_token: 'injected-refresh-token',
            expires_in: 3600,
          }),
          { status: 200 },
        ),
    );
    const bridge = createBridge({
      config: config({ clientId: 'client-123', tokenPath: target }),
      fetchImpl,
    });
    const start = await dispatch(bridge, '/auth/login', 'login');
    const state = new URL(String(start.headers.location)).searchParams.get(
      'state',
    )!;
    expect(
      (
        await dispatch(
          bridge,
          '/auth/callback?code=forged&state=wrong',
          'login',
        )
      ).status,
    ).toBe(400);
    expect(
      (await dispatch(bridge, '/auth/callback?state=' + state, 'login')).status,
    ).toBe(400);
    expect(
      (
        await dispatch(
          bridge,
          '/auth/callback?error=access_denied&state=' + state,
          'login',
        )
      ).status,
    ).toBe(400);
    const complete = await dispatch(
      bridge,
      '/auth/callback?code=good-code&state=' + state,
      'login',
    );
    expect(complete.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse((await import('node:fs')).readFileSync(target, 'utf8')),
    ).toMatchObject({
      accessToken: 'injected-access-token',
      refreshToken: 'injected-refresh-token',
    });
  });

  it('expires pending login after ten minutes using the injected clock', async () => {
    let now = 1_000;
    const bridge = createBridge({
      config: config({ clientId: 'client-123' }),
      now: () => now,
    });
    const start = await dispatch(bridge, '/auth/login', 'login');
    const state = new URL(String(start.headers.location)).searchParams.get(
      'state',
    )!;
    now += 10 * 60_000 + 1;
    const result = await dispatch(
      bridge,
      `/auth/callback?code=abc&state=${state}`,
      'login',
    );
    expect(result.status).toBe(400);
    expect(result.body).toContain('expired');
  });
});
