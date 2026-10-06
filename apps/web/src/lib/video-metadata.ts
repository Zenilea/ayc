import { videoMetadataResponseSchema } from './api-schemas';

export type VideoMetadata = { title: string; channel: string };

const CACHE_TTL = 24 * 60 * 60 * 1000;
const cache = new Map<
  string,
  { expiresAt: number; value: Promise<VideoMetadata> }
>();

async function fetchMetadata(youtubeId: string): Promise<VideoMetadata> {
  if (process.env.AYC_DISABLE_EXTERNAL_METADATA === '1')
    return { title: 'Video', channel: 'Video' };
  try {
    const response = await fetch(
      'https://www.youtube.com/oembed?url=' +
        encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`) +
        '&format=json',
    );
    if (!response.ok) return { title: 'Video', channel: 'Video' };
    const data = videoMetadataResponseSchema.parse(await response.json());
    if (!data.title || !data.author_name)
      return { title: 'Video', channel: 'Video' };
    return { title: data.title, channel: data.author_name };
  } catch {
    return { title: 'Video', channel: 'Video' };
  }
}

export function getVideoMetadata(youtubeId: string): Promise<VideoMetadata> {
  const current = cache.get(youtubeId);
  if (current && current.expiresAt > Date.now()) return current.value;
  const value = fetchMetadata(youtubeId);
  cache.set(youtubeId, { expiresAt: Date.now() + CACHE_TTL, value });
  return value;
}

export function clearVideoMetadataCache(): void {
  cache.clear();
}
