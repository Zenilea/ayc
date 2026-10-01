import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: './e2e', use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:8790' }, webServer: { command: 'pnpm dev', url: 'http://127.0.0.1:8790', reuseExistingServer: !process.env.CI, env: { AUTH_MODE: 'dev', PORT: '8790' }, timeout: 120_000 } });
