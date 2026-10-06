import {
  ensureUser,
  getUserThread,
  recentThreadsWithTitles,
  threadHistory,
} from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';
import {
  tutorThreadResponseSchema,
  tutorThreadsResponseSchema,
} from '@/lib/api-schemas';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  const user = await ensureUser(await identity(request));
  const threadId = request.nextUrl.searchParams.get('threadId');
  if (threadId) {
    const thread = await getUserThread(threadId, user.id);
    if (!thread)
      return Response.json({ error: 'Thread not found' }, { status: 404 });
    const turns = await threadHistory(thread.id, 100);
    return Response.json(tutorThreadResponseSchema.parse({ thread, turns }));
  }

  const threads = await recentThreadsWithTitles(user.id, 20);
  return Response.json(tutorThreadsResponseSchema.parse({ threads }));
}
