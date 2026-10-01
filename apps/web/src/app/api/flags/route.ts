import { flagContent } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  const body = await request.json() as { course?: unknown; topicId?: unknown; youtubeId?: unknown; reason?: unknown };
  if (typeof body.course !== 'string' || typeof body.topicId !== 'string' || typeof body.youtubeId !== 'string' || typeof body.reason !== 'string') return Response.json({ error: 'Invalid flag' }, { status: 400 });
  await flagContent({ course: body.course, topicId: body.topicId, youtubeId: body.youtubeId, reason: body.reason, createdBy: identity(request) });
  return Response.json({ ok: true }, { status: 201 });
}
