import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearVideoMetadataCache, getVideoMetadata } from './video-metadata';

describe('YouTube oEmbed metadata cache', () => {
  afterEach(() => {
    clearVideoMetadataCache();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('reuses metadata for 24 hours', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ title: 'A lesson', author_name: 'AYC' }),
          { status: 200 },
        ),
      );
    await expect(getVideoMetadata('abc')).resolves.toEqual({
      title: 'A lesson',
      channel: 'AYC',
    });
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 - 1);
    await expect(getVideoMetadata('abc')).resolves.toEqual({
      title: 'A lesson',
      channel: 'AYC',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2);
    await getVideoMetadata('abc');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('uses the friendly Video fallback when oEmbed fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(
      new Error('network unavailable'),
    );
    await expect(getVideoMetadata('missing')).resolves.toEqual({
      title: 'Video',
      channel: 'Video',
    });
  });
});
