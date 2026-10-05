import { defineConfig, devices } from '@playwright/test';

const devUrl = 'http://127.0.0.1:8795';
const tailscaleUrl = 'http://127.0.0.1:8796';

export default defineConfig({
  testDir: './e2e',
  projects: [
    // Everything except the identity spec runs against the dev server, one user per spec file.
    { name: 'dev', testIgnore: /identity\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: devUrl } },
    // The identity spec runs against the production build with real header auth, so a regression
    // in how identity is resolved under AUTH_MODE=tailscale cannot pass unnoticed.
    { name: 'tailscale', testMatch: /identity\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: tailscaleUrl } },
  ],
  webServer: [
    {
      command: 'pnpm dev',
      url: devUrl,
      reuseExistingServer: false,
      env: { AUTH_MODE: 'dev', PORT: '8795', AYC_DATA_DIR: 'memory', AYC_DISABLE_EXTERNAL_METADATA: '1' },
      timeout: 120_000,
    },
    {
      // The standalone build is what production runs; `pnpm build` must have run first (CI does).
      // /api/health is the only path middleware lets through without the owner header.
      command: 'node .next/standalone/apps/web/server.js',
      url: `${tailscaleUrl}/api/health`,
      reuseExistingServer: false,
      env: {
        AUTH_MODE: 'tailscale',
        AYC_OWNER_EMAIL: 'owner@e2e.test',
        AYC_DATA_DIR: 'memory',
        AYC_DISABLE_EXTERNAL_METADATA: '1',
        HOSTNAME: '127.0.0.1',
        PORT: '8796',
      },
      timeout: 120_000,
    },
  ],
});
