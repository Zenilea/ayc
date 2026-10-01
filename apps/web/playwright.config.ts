import { defineConfig, devices } from '@playwright/test';
export default defineConfig({ testDir: './e2e', use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:8795' }, webServer: { command: 'pnpm dev', url: 'http://127.0.0.1:8795', reuseExistingServer: false, env: { AUTH_MODE: 'dev', PORT: '8795', AYC_DATA_DIR: 'memory', AYC_DISABLE_EXTERNAL_METADATA: '1' }, timeout: 120_000 } });
