import { describe, expect, it } from 'vitest';
import { TopicSchema } from '@ayc/content';
import { mergeTopicVideos } from './content-overlay';

const topic = TopicSchema.parse({
  id: '1.1',
  title: 'Topic',
  objectives: [],
  cedUrl: 'https://example.com',
  keyIdeas: [],
  videos: [
    { youtubeId: 'filefirst', startSeconds: 4 },
    { youtubeId: 'duplicate' },
    { youtubeId: 'flagged' },
    { youtubeId: 'rejected' },
  ],
  practice: { official: [] },
});

describe('content overlay', () => {
  it('keeps file order first, deduplicates, and removes flagged and rejected ids', () => {
    expect(
      mergeTopicVideos(
        topic,
        [{ youtubeId: 'approved' }, { youtubeId: 'duplicate' }],
        ['flagged', 'rejected'],
      ).videos,
    ).toEqual([
      { youtubeId: 'filefirst', startSeconds: 4 },
      { youtubeId: 'duplicate' },
      { youtubeId: 'approved' },
    ]);
  });
});
