import { defineConfig, devices } from '@playwright/test';

const devUrl = 'http://127.0.0.1:8795';
const tailscaleUrl = 'http://127.0.0.1:8796';
const devServer = {
  command: 'pnpm dev',
  url: devUrl,
  reuseExistingServer: false,
  env: {
    AUTH_MODE: 'dev',
    PORT: '8795',
    AYC_DATA_DIR: 'memory',
    AYC_DISABLE_EXTERNAL_METADATA: '1',
    AYC_GRADER_PROVIDER: 'mock',
  },
  timeout: 120_000,
};

export default defineConfig({
  testDir: './e2e',
  globalTeardown: './global-teardown.ts',
  expect: { timeout: process.env.CI ? 15_000 : 5_000 },
  projects: [
    // Most specs run against dev, with isolated user headers; identity is production-only.
    {
      name: 'dev',
      testIgnore: /(?:identity|mobile-core|.*\.mobile)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: devUrl },
    },
    {
      name: 'mobile',
      testMatch: /(mobile-core|.*\.mobile)\.spec\.ts/,
      use: { ...devices['Pixel 7'], baseURL: devUrl },
    },
    // Identity and security also run against production with real header auth.
    {
      name: 'tailscale',
      testMatch: /(?:identity|security)\.spec\.ts/,
      use: { ...devices['Desktop Chrome'], baseURL: tailscaleUrl },
    },
  ],
  webServer: process.env.PLAYWRIGHT_DEV_ONLY
    ? [devServer]
    : [
        devServer,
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
