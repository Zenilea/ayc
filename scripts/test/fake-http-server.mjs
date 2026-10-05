import { createServer } from 'node:http';
import { appendFile, writeFile } from 'node:fs/promises';

const [statusArg, portFile, requestLog] = process.argv.slice(2);
const status = Number(statusArg || 201);
const server = createServer(async (request, response) => {
  await appendFile(requestLog, `${request.method} ${request.url} ${request.headers['tailscale-user-login'] || '<none>'}\n`);
  const health = request.url === '/api/health';
  response.writeHead(health ? 403 : status, { 'content-type': 'application/json' });
  response.end(health ? '{"error":"Forbidden"}' : status === 201 ? '{"ok":true,"name":"ayc-fixture.tar.gz","retained":1}' : '{"error":"Forbidden"}');
});
server.on('error', (error) => {
  if (error.code === 'EPERM' || error.code === 'EACCES') process.exit(23);
  throw error;
});
server.listen(0, '127.0.0.1', async () => {
  const address = server.address();
  if (address && typeof address === 'object') await writeFile(portFile, String(address.port));
});
