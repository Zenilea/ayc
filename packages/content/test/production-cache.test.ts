import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.doUnmock('node:fs/promises');
  vi.resetModules();
});

describe('production content cache', () => {
  it('does not list or stat files again after the first lookup', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    vi.doMock('node:fs/promises', async (importOriginal) => {
      const actual = await importOriginal<typeof import('node:fs/promises')>();
      return {
        ...actual,
        readdir: vi.fn(actual.readdir),
        stat: vi.fn(actual.stat),
      };
    });
    const filesystem = await import('node:fs/promises');
    const readdir = vi.mocked(filesystem.readdir);
    const stat = vi.mocked(filesystem.stat);
    const content = await import('../src/index.js');

    const first = await content.getQuestionBank('biology');
    const readdirCount = readdir.mock.calls.length;
    const statCount = stat.mock.calls.length;
    const second = await content.getQuestionBank('biology');

    expect(first).toBeDefined();
    expect(second).toBe(first);
    expect(readdirCount).toBeGreaterThan(0);
    expect(readdir.mock.calls).toHaveLength(readdirCount);
    expect(stat.mock.calls).toHaveLength(statCount);
  });
});
