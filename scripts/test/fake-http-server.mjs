import { createServer } from 'node:http';
import { appendFile, writeFile } from 'node:fs/promises';

const [statusArg, portFile, requestLog] = process.argv.slice(2);
const status = Number(statusArg || 201);
const server = createServer(async (request, response) => {
  const hasJsonType = request.headers['content-type'] === 'application/json';
  await appendFile(
    requestLog,
    `${request.method} ${request.url} ` +
      `${request.headers['tailscale-user-login'] || '<none>'} ` +
      `${request.headers['content-type'] || '<none>'}\n`,
  );
  const health = request.url === '/api/health';
  const actualStatus = health ? 403 : hasJsonType ? status : 415;
  response.writeHead(actualStatus, {
    'content-type': 'application/json',
    ...(actualStatus === 429 ? { 'retry-after': '600' } : {}),
  });
  response.end(
    health
      ? '{"error":"Forbidden"}'
      : actualStatus === 201
        ? '{"ok":true,"name":"ayc-fixture.tar.gz","retained":1}'
        : actualStatus === 429
          ? '{"ok":false,"error":"recent","name":"ayc-fixture.tar.gz"}'
          : '{"ok":false,"error":"Forbidden"}',
  );
});
server.on('error', (error) => {
  if (error.code === 'EPERM' || error.code === 'EACCES') process.exit(23);
  throw error;
});
server.listen(0, '127.0.0.1', async () => {
  const address = server.address();
  if (address && typeof address === 'object')
    await writeFile(portFile, String(address.port));
});
