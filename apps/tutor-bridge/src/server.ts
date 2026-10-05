import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import {
  loadConfig,
  readToken,
  tokenIsFresh,
  writeToken,
  type BridgeConfig,
} from './config.js';
import { mockStream, type MockInput, type MockTool } from './mock.js';
import {
  authorizeUrl,
  createPkce,
  ensureFreshToken,
  exchangeCode,
  redirectUri,
  refreshTokenAfterUnauthorized,
  stateMatches,
  type Pkce,
} from './siwc.js';

export const RESPONSES_URL = 'https://api.openai.com/v1/responses';
export const SECRET_HEADER = 'x-ayc-bridge-secret';

type PendingLogin = { pkce: Pkce; createdAt: number };

/** A login attempt older than this is treated as abandoned. */
const LOGIN_TTL_MS = 10 * 60_000;

function secretsMatch(provided: string | undefined, expected: string): boolean {
  if (provided === undefined) return false;
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

function sendSseError(res: http.ServerResponse, message: string): void {
  if (!res.headersSent)
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });
  res.end(
    `event: error\ndata: ${JSON.stringify({ type: 'error', message })}\n\n`,
  );
}

/**
 * Loopback only. The socket peer is checked rather than a header, because a header
 * claiming loopback is exactly what an off-host caller would send.
 */
export function isLoopback(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const address = remoteAddress.startsWith('::ffff:')
    ? remoteAddress.slice(7)
    : remoteAddress;
  return (
    address === '127.0.0.1' || address === '::1' || address.startsWith('127.')
  );
}

function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

function sendText(
  res: http.ServerResponse,
  status: number,
  body: string,
): void {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(body);
}

async function readBody(
  request: http.IncomingMessage,
  limitBytes = 1_000_000,
): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk as string);
    total += buffer.length;
    if (total > limitBytes) throw new Error('Request body too large');
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export type BridgeDeps = {
  config?: BridgeConfig;
  /** Injected so tests never reach the network. */
  fetchImpl?: typeof fetch;
  now?: () => number;
};

export function createBridge(deps: BridgeDeps = {}) {
  const config = deps.config ?? loadConfig();
  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = deps.now ?? Date.now;
  /** One in-flight login. One bridge holds one plan, so one login at a time. */
  let pending: PendingLogin | null = null;

  async function proxyResponses(
    request: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<void> {
    if (!config.sharedSecret) {
      // With no secret configured, nobody can prove they may use the bridge. Failing
      // closed is the only safe default for a proxy that holds a credential.
      return sendText(
        res,
        503,
        'Bridge is not configured with a shared secret.',
      );
    }
    if (
      !secretsMatch(
        request.headers[SECRET_HEADER] as string | undefined,
        config.sharedSecret,
      )
    ) {
      return sendText(res, 401, 'Missing or wrong shared secret.');
    }
    const raw = await readBody(request);
    let payload: { input?: unknown[]; tools?: unknown[] };
    try {
      payload = JSON.parse(raw) as typeof payload;
    } catch {
      return sendText(res, 400, 'Body was not JSON.');
    }

    if (config.provider === 'mock') {
      res.writeHead(200, {
        'content-type': 'text/event-stream',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      res.end(
        mockStream({
          input: payload.input as MockInput[] | undefined,
          tools: payload.tools as MockTool[] | undefined,
        }),
      );
      return;
    }

    if (!config.clientId) {
      sendSseError(res, 'No client id configured.');
      return;
    }

    let token = readToken(config.tokenPath);
    try {
      token =
        token && tokenIsFresh(token)
          ? token
          : await ensureFreshToken({
              clientId: config.clientId,
              tokenPath: config.tokenPath,
              now: now(),
              fetchImpl,
            });
    } catch {
      sendSseError(res, 'Could not refresh the sign in token.');
      return;
    }
    if (!token) {
      sendSseError(res, 'Not signed in. Run the tutor login first.');
      return;
    }

    // Forward to the Responses API and pass the stream straight through. The bridge
    // adds nothing here: no prompt editing, no tool handling, no logging of the body.
    const callUpstream = async (accessToken: string) => {
      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        config.upstreamTimeoutMs,
      );
      try {
        const response = await fetchImpl(RESPONSES_URL, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${accessToken}`,
            'content-type': 'application/json',
            accept: 'text/event-stream',
          },
          body: raw,
          signal: controller.signal,
        });
        return { response, finish: () => clearTimeout(timeout) };
      } catch (failure) {
        clearTimeout(timeout);
        throw failure;
      }
    };
    let upstream: Response;
    let finishRequest: () => void;
    try {
      const firstAttempt = await callUpstream(token.accessToken);
      upstream = firstAttempt.response;
      finishRequest = firstAttempt.finish;
      if (upstream.status === 401) {
        finishRequest();
        const refreshed = await refreshTokenAfterUnauthorized({
          clientId: config.clientId,
          tokenPath: config.tokenPath,
          usedAccessToken: token.accessToken,
          fetchImpl,
        });
        if (!refreshed)
          return sendSseError(res, 'Not signed in. Run the tutor login first.');
        const retry = await callUpstream(refreshed.accessToken);
        upstream = retry.response;
        finishRequest = retry.finish;
      }
    } catch (error) {
      return sendSseError(
        res,
        (error as Error).name === 'AbortError'
          ? 'Upstream request timed out.'
          : 'Upstream request failed.',
      );
    }
    if (!upstream.ok || !upstream.body) {
      finishRequest();
      return sendSseError(
        res,
        `Upstream refused the request: ${upstream.status}`,
      );
    }

    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-store',
      connection: 'keep-alive',
    });

    try {
      const reader = upstream.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        res.write(Buffer.from(value));
      }
      res.end();
    } catch (error) {
      sendSseError(
        res,
        (error as Error).name === 'AbortError'
          ? 'Upstream request timed out.'
          : 'Upstream stream failed.',
      );
    } finally {
      finishRequest();
    }
  }

  async function startLogin(
    res: http.ServerResponse,
    port: number,
  ): Promise<void> {
    if (!config.clientId)
      return sendText(
        res,
        503,
        'No client id configured. Set AYC_TUTOR_CLIENT_ID.',
      );
    const pkce = createPkce();
    pending = { pkce, createdAt: now() };
    res.writeHead(302, {
      location: authorizeUrl(config.clientId, redirectUri(port), pkce),
    });
    res.end();
  }

  async function finishLogin(
    url: URL,
    res: http.ServerResponse,
    port: number,
  ): Promise<void> {
    if (!pending || now() - pending.createdAt > LOGIN_TTL_MS) {
      pending = null;
      return sendText(res, 400, 'That sign in link has expired. Start again.');
    }
    if (url.searchParams.has('error'))
      return sendText(res, 400, 'Sign in failed.');
    if (!stateMatches(pending.pkce.state, url.searchParams.get('state'))) {
      return sendText(res, 400, 'Sign in state did not match.');
    }
    const code = url.searchParams.get('code');
    if (!code)
      return sendText(res, 400, 'No authorization code in the callback.');
    // Capture the verifier before clearing state. It is never written to disk.
    const verifier = pending.pkce.verifier;
    pending = null;

    // The exchange is async and the browser is already waiting on this response, so
    // the work starts here and the page says plainly what happens next.
    try {
      const token = await exchangeCode({
        clientId: config.clientId!,
        code,
        verifier,
        loginPort: port,
        fetchImpl,
      });
      writeToken(config.tokenPath, token);
    } catch {
      console.error('tutor login failed.');
      return sendText(res, 502, 'Could not finish sign in. Start again.');
    }

    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(
      '<!doctype html><meta charset="utf-8"><title>AYC tutor</title><p>Finishing sign in. You can close this tab.</p>',
    );
  }

  async function handleRequest(
    request: http.IncomingMessage,
    response: http.ServerResponse,
    port: number,
    listener: 'api' | 'login',
  ): Promise<void> {
    try {
      if (!isLoopback(request.socket.remoteAddress ?? undefined)) {
        return sendText(response, 403, 'Bridge accepts loopback callers only.');
      }
      if (!allowedHost(request.headers.host))
        return sendText(response, 421, 'Host is not allowed.');
      const url = new URL(
        request.url ?? '/',
        `http://${request.headers.host ?? '127.0.0.1'}`,
      );

      if (listener === 'api' && url.pathname.startsWith('/auth/'))
        return sendText(response, 404, 'Not found.');
      if (listener === 'login' && url.pathname.startsWith('/v1/'))
        return sendText(response, 404, 'Not found.');
      if (listener === 'login') {
        if (url.pathname === '/auth/login') {
          const fetchSite = request.headers['sec-fetch-site'];
          if (
            fetchSite !== undefined &&
            fetchSite !== 'none' &&
            fetchSite !== 'same-origin'
          )
            return sendText(response, 403, 'Cross-site login start refused.');
          return await startLogin(response, port);
        }
        if (url.pathname === '/auth/callback')
          return await finishLogin(url, response, port);
        if (url.pathname === '/health') return health(response);
        return sendText(response, 404, 'Not found.');
      }
      if (url.pathname === '/health') {
        return health(response);
      }
      if (url.pathname === '/v1/responses') {
        if (request.method !== 'POST')
          return sendText(response, 405, 'Use POST.');
        return await proxyResponses(request, response);
      }
      return sendText(response, 404, 'Not found.');
    } catch {
      if (!response.headersSent)
        sendText(response, 500, 'Bridge request failed.');
      else response.end();
    }
  }

  function health(response: http.ServerResponse): void {
    const token = readToken(config.tokenPath);
    sendJson(response, 200, {
      ok: true,
      provider: config.provider,
      signedIn: Boolean(token),
      tokenFresh: tokenIsFresh(token),
    });
  }

  // Both listeners share one handler. `port` is passed in because the OAuth redirect
  // URI has to name the port the browser actually reached.
  const server = http.createServer(
    (request, response) =>
      void handleRequest(request, response, config.apiPort, 'api'),
  );
  const loginServer = http.createServer(
    (request, response) =>
      void handleRequest(request, response, config.loginPort, 'login'),
  );

  return { server, loginServer, config, handleRequest };
}

export function allowedHost(header: string | undefined): boolean {
  if (!header) return false;
  let hostname: string;
  try {
    const parsed = new URL(`http://${header}`);
    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== '/' ||
      parsed.search ||
      parsed.hash
    )
      return false;
    hostname = parsed.hostname.toLowerCase();
  } catch {
    return false;
  }
  hostname = hostname.replace(/^\[|\]$/g, '');
  return (
    hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'
  );
}

export type Bridge = ReturnType<typeof createBridge>;

export function listen(bridge: Bridge): Promise<void> {
  return new Promise((resolve, reject) => {
    bridge.server.once('error', reject);
    bridge.server.listen(bridge.config.apiPort, bridge.config.host, () => {
      bridge.loginServer.once('error', reject);
      bridge.loginServer.listen(
        bridge.config.loginPort,
        bridge.config.host,
        () => resolve(),
      );
    });
  });
}

export async function close(bridge: Bridge): Promise<void> {
  await Promise.all([
    new Promise<void>((resolve) => bridge.server.close(() => resolve())),
    new Promise<void>((resolve) => bridge.loginServer.close(() => resolve())),
  ]);
}
