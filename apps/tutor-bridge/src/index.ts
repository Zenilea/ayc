import { createBridge, listen, close } from './server.js';

const bridge = createBridge();
await listen(bridge);

console.log(
  `tutor bridge listening on http://${bridge.config.host}:${bridge.config.apiPort} ` +
    `(provider: ${bridge.config.provider})`,
);
if (bridge.config.provider === 'siwc') {
  console.log(
    `sign in with: http://${bridge.config.host}:${bridge.config.loginPort}/auth/login`,
  );
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void close(bridge).then(() => process.exit(0));
  });
}
