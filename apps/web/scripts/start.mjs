import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { assertLoopbackBind } = await import('../src/lib/auth.ts').catch(
  async () => ({
    assertLoopbackBind: (host) => {
      if (process.env.AUTH_MODE === 'tailscale' && host !== '127.0.0.1')
        throw new Error('AUTH_MODE=tailscale requires binding to 127.0.0.1');
    },
  }),
);
const args = process.argv.slice(2);
const hostArg = args.find((arg, i) =>
  arg === '-H' || arg === '--hostname'
    ? args[i + 1]
    : arg.startsWith('--hostname='),
);
const host = hostArg?.startsWith('--hostname=')
  ? hostArg.split('=')[1]
  : hostArg
    ? args[args.indexOf(hostArg) + 1]
    : (process.env.HOSTNAME ?? '127.0.0.1');
assertLoopbackBind(host);
const nextBin = require.resolve('next/dist/bin/next', {
  paths: [process.cwd()],
});
const child = spawn(
  process.execPath,
  [nextBin, 'start', '-H', host, '-p', process.env.PORT ?? '8790'],
  { stdio: 'inherit', env: process.env },
);
child.on('exit', (code) => process.exit(code ?? 0));
