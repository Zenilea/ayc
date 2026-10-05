import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET } from './route';

describe('health route', () => {
  it('reports application and database status', async () => {
    // Read the real version rather than pinning it, so a release bump does not have
    // to be mirrored here for this test to stay honest.
    const root = JSON.parse(
      await readFile(path.join(process.cwd(), '../../package.json'), 'utf8'),
    ) as { version: string };
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      ok: true,
      version: root.version,
      commit: 'dev',
      db: 'ok',
    });
  });
});
