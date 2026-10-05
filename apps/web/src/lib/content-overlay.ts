import { getTopic, type Topic } from '@ayc/content';
import { approvedVideos, blockedVideoIds, getDb, type AycDb } from '@ayc/db';

export function mergeTopicVideos(
  topic: Topic,
  additions: Array<{ youtubeId: string; startSeconds?: number }>,
  blockedIds: Iterable<string> = [],
): Topic {
  const blocked = new Set(blockedIds);
  const seen = new Set<string>();
  const videos = [...topic.videos, ...additions].filter((video) => {
    if (blocked.has(video.youtubeId) || seen.has(video.youtubeId)) return false;
    seen.add(video.youtubeId);
    return true;
  });
  return { ...topic, videos };
}

export async function getTopicWithOverlay(
  course: string,
  id: string,
  database?: AycDb,
): Promise<Topic | undefined> {
  const topic = await getTopic(course, id);
  if (!topic) return undefined;
  const db = database ?? (await getDb());
  const [blocked, approvals] = await Promise.all([
    blockedVideoIds(course, id, db),
    approvedVideos(course, id, db),
  ]);
  return mergeTopicVideos(
    topic,
    approvals.map((item) => ({
      youtubeId: item.payload.youtubeId,
      startSeconds: item.payload.startSeconds,
    })),
    blocked,
  );
}
