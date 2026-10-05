import { enqueueVideo } from '@ayc/db';
import { authMode } from '@/lib/auth';
import { randomUUID } from 'node:crypto';

export async function POST() {
  if (authMode() !== 'dev') return new Response('Not found', { status: 404 });
  const youtubeId = randomUUID().replaceAll('-', '').slice(0, 11);
  const row = await enqueueVideo({
    course: 'biology',
    topicId: '1.1',
    payload: {
      youtubeId,
      source: 'manual',
      startSeconds: 5,
      channelHint: 'Test channel',
    },
  });
  return Response.json({ id: row.id, youtubeId }, { status: 201 });
}
