import { flagContent } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';
import { flagRequestSchema } from '@/lib/api-schemas';

/**
 * Accepts a report about either a video or a question. Exactly one target is
 * required so a report can never be filed against nothing and then be unreadable
 * when someone triages the queue.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const parsed = flagRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  const body = parsed.data;

  await flagContent({
    course: body.course,
    topicId: body.topicId,
    questionId: body.questionId ?? null,
    youtubeId: body.youtubeId ?? null,
    reason: body.reason,
    createdBy: await identity(request),
  });
  return Response.json({ ok: true }, { status: 201 });
}
