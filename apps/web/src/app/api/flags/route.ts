import { flagContent } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

/**
 * Accepts a report about either a video or a question. Exactly one target is
 * required so a report can never be filed against nothing and then be unreadable
 * when someone triages the queue.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const body = await request.json() as {
    course?: unknown; topicId?: unknown; questionId?: unknown; youtubeId?: unknown; reason?: unknown;
  };
  if (typeof body.course !== 'string' || !body.course
    || typeof body.topicId !== 'string' || !/^\d+\.\d+$/.test(body.topicId)
    || typeof body.reason !== 'string' || body.reason.trim().length === 0) {
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  }

  const questionId = body.questionId === undefined ? null : body.questionId;
  const youtubeId = body.youtubeId === undefined ? null : body.youtubeId;
  if (questionId !== null && typeof questionId !== 'string') {
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  }
  if (youtubeId !== null && typeof youtubeId !== 'string') {
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  }
  if (questionId === null && youtubeId === null) {
    return Response.json({ error: 'A flag needs a questionId or a youtubeId' }, { status: 400 });
  }
  if (body.reason.length > 2_000) return Response.json({ error: 'Reason too long' }, { status: 413 });

  await flagContent({
    course: body.course,
    topicId: body.topicId,
    questionId,
    youtubeId,
    reason: body.reason.trim(),
    createdBy: await identity(request),
  });
  return Response.json({ ok: true }, { status: 201 });
}