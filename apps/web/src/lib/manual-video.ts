import { getCourse, getTopic } from '@ayc/content';
import { enqueueVideo, type AycDb } from '@ayc/db';

export function parseYouTubeId(input: string): string {
  const trimmed = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error('Enter a YouTube URL or 11-character video ID.');
  }
  if (
    ![
      'youtu.be',
      'www.youtube.com',
      'youtube.com',
      'm.youtube.com',
      'youtube-nocookie.com',
      'www.youtube-nocookie.com',
    ].includes(url.hostname.toLowerCase())
  )
    throw new Error('Enter a valid YouTube URL or video ID.');
  const id =
    url.hostname === 'youtu.be'
      ? url.pathname.split('/')[1]
      : (url.searchParams.get('v') ??
        url.pathname.match(/\/embed\/([^/]+)/)?.[1] ??
        url.pathname.match(/\/shorts\/([^/]+)/)?.[1]);
  if (!id || !/^[A-Za-z0-9_-]{11}$/.test(id))
    throw new Error('That YouTube URL does not contain a valid video ID.');
  return id;
}

export async function queueManualVideo(
  formData: FormData,
  by: string,
  database?: AycDb,
) {
  const course = String(formData.get('course') ?? '');
  const topicId = String(formData.get('topicId') ?? '');
  const videoId = parseYouTubeId(String(formData.get('youtube') ?? ''));
  const startSeconds = Number(formData.get('startSeconds') ?? 0);
  if (!Number.isInteger(startSeconds) || startSeconds < 0)
    throw new Error('Start time must be a whole number of seconds.');
  if (
    !course ||
    !topicId ||
    !(await getCourse(course)) ||
    !(await getTopic(course, topicId))
  )
    throw new Error('Choose a valid course and topic.');
  return enqueueVideo(
    {
      course,
      topicId,
      payload: { youtubeId: videoId, startSeconds, source: 'manual' },
      status: 'approved',
      decidedBy: by,
    },
    database,
  );
}
