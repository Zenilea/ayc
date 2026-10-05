import { afterEach, describe, expect, it } from 'vitest';
import {
  approvedVideos,
  decide,
  enqueueVideo,
  flagContent,
  getDb,
  listQueue,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.contentFlags);
  await db.delete(schema.curationQueue);
});

describe('curation repository', () => {
  it('enqueues idempotently, lists and decides candidates', async () => {
    const input = {
      course: 'biology',
      topicId: '1.1',
      payload: {
        youtubeId: 'abcdefghijk',
        source: 'api' as const,
        startSeconds: 0,
        query: 'query words',
      },
    };
    const candidate = await enqueueVideo(input);
    expect((await enqueueVideo(input)).id).toBe(candidate.id);
    expect(
      (await listQueue({ course: 'biology', status: 'pending' })).map(
        (row) => row.id,
      ),
    ).toEqual([candidate.id]);
    expect(
      await decide(candidate.id, 'approved', 'owner@example.com'),
    ).toMatchObject({ status: 'approved', decidedBy: 'owner@example.com' });
    expect(
      (await approvedVideos('biology', '1.1')).map(
        (row) => row.payload.youtubeId,
      ),
    ).toEqual(['abcdefghijk']);
  });

  it('hides approved videos with unresolved flags', async () => {
    const candidate = await enqueueVideo({
      course: 'biology',
      topicId: '1.1',
      payload: { youtubeId: 'abcdefghijk', source: 'manual' },
      status: 'approved',
    });
    await flagContent({
      course: 'biology',
      topicId: '1.1',
      youtubeId: 'abcdefghijk',
      reason: 'broken',
      createdBy: 'dev@local',
    });
    expect(await approvedVideos('biology', '1.1')).toEqual([]);
    expect(candidate.status).toBe('approved');
  });
});
