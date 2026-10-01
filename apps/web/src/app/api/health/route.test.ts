import { describe, expect, it } from 'vitest';
import { GET } from './route';
describe('health route', () => { it('reports application and database status', async () => { process.env.AYC_DATA_DIR = 'memory'; const response = await GET(); expect(response.status).toBe(200); expect(await response.json()).toMatchObject({ ok: true, version: '0.1.0', commit: 'dev', db: 'ok' }); }); });
