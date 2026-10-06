import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { BridgeConfig } from './config.js';

export type BridgeServers = {
  server: Server;
  loginServer: Server;
  config: BridgeConfig;
};

export function sendJson(
  response: ServerResponse,
  status: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(payload),
  });
  response.end(payload);
}

export function sendText(
  response: ServerResponse,
  status: number,
  body: string,
): void {
  response.writeHead(status, { 'content-type': 'text/plain; charset=utf-8' });
  response.end(body);
}

export async function readBody(
  request: IncomingMessage,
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

export function isLoopback(remoteAddress: string | undefined): boolean {
  if (!remoteAddress) return false;
  const address = remoteAddress.startsWith('::ffff:')
    ? remoteAddress.slice(7)
    : remoteAddress;
  return (
    address === '127.0.0.1' || address === '::1' || address.startsWith('127.')
  );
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

export function listen(bridge: BridgeServers): Promise<void> {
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

export async function close(bridge: BridgeServers): Promise<void> {
  await Promise.all([
    new Promise<void>((resolve) => bridge.server.close(() => resolve())),
    new Promise<void>((resolve) => bridge.loginServer.close(() => resolve())),
  ]);
}
