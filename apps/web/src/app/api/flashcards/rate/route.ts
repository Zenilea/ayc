import { ensureUser, rateCard } from '@ayc/db';
import { getCourse, getTopics } from '@ayc/content';
import { identity, isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';

export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });
  if (
    !request.headers
      .get('content-type')
      ?.toLowerCase()
      .startsWith('application/json')
  ) {
    return Response.json(
      { error: 'Content-Type must be application/json' },
      { status: 400 },
    );
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid rating' }, { status: 400 });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return Response.json({ error: 'Invalid rating' }, { status: 400 });
  const value = body as Record<string, unknown>;
  if (
    typeof value.course !== 'string' ||
    typeof value.cardId !== 'string' ||
    (value.rating !== 'again' && value.rating !== 'good')
  ) {
    return Response.json({ error: 'Invalid rating' }, { status: 400 });
  }
  const course = await getCourse(value.course);
  if (!course)
    return Response.json({ error: 'Unknown course' }, { status: 400 });
  const topics = await Promise.all(
    course.units.map((unit) => getTopics(course, unit.number)),
  );
  if (
    !topics
      .flat()
      .some((topic) =>
        topic.flashcards?.some((card) => card.id === value.cardId),
      )
  ) {
    return Response.json({ error: 'Unknown card' }, { status: 400 });
  }
  const user = await ensureUser(await identity(request));
  const result = await rateCard(
    user.id,
    course.slug,
    value.cardId,
    value.rating,
  );
  return Response.json({ box: result.box, dueAt: result.dueAt.toISOString() });
}
