import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getDb, schema } from '@ayc/db';
import { parseYouTubeId, queueManualVideo } from './manual-video';

beforeEach(() => {
  process.env.AYC_DATA_DIR = 'memory';
});
afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.contentFlags);
  await db.delete(schema.curationQueue);
});

describe('manual video addition', () => {
  it('accepts YouTube IDs and URLs and immediately queues an approved manual video', async () => {
    expect(parseYouTubeId('https://youtu.be/abcdefghijk?t=12')).toBe(
      'abcdefghijk',
    );
    const form = new FormData();
    form.set('course', 'biology');
    form.set('topicId', '1.1');
    form.set('youtube', 'abcdefghijk');
    form.set('startSeconds', '12');
    const db = await getDb();
    const candidate = await queueManualVideo(form, 'owner@example.test', db);
    expect(candidate).toMatchObject({
      course: 'biology',
      topicId: '1.1',
      status: 'approved',
      decidedBy: 'owner@example.test',
      payload: { youtubeId: 'abcdefghijk', startSeconds: 12, source: 'manual' },
    });
  });

  it('rejects invalid start times and non-video links', async () => {
    const form = new FormData();
    form.set('course', 'biology');
    form.set('topicId', '1.1');
    form.set('youtube', 'abcdefghijk');
    form.set('startSeconds', '-1');
    await expect(queueManualVideo(form, 'owner')).rejects.toThrow(
      'whole number of seconds',
    );
    form.set('youtube', 'https://example.com/watch?v=abcdefghijk');
    form.set('startSeconds', '0');
    await expect(queueManualVideo(form, 'owner')).rejects.toThrow(
      'valid YouTube URL',
    );
  });
});
