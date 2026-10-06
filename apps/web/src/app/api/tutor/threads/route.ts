import {
  ensureUser,
  getUserThread,
  recentThreads,
  threadHistory,
} from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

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
    return Response.json({ thread, turns });
  }

  const threads = await recentThreads(user.id, 20);
  const items = await Promise.all(
    threads.map(async (thread) => {
      const turns = await threadHistory(thread.id, 100);
      const firstStudentTurn = turns.find((turn) => turn.role === 'user');
      return {
        id: thread.id,
        course: thread.course,
        topicId: thread.topicId,
        mode: thread.mode,
        updatedAt: thread.updatedAt,
        title: firstStudentTurn?.content.slice(0, 72) || 'New tutor chat',
      };
    }),
  );
  return Response.json({ threads: items });
}
