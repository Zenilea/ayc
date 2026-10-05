import { advanceReviewDue, ensureUser } from '@ayc/db';
import { authMode, identity } from '@/lib/auth';
import { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

/**
 * Dev only: move the caller's review due dates back by `days`, so an e2e run can make a
 * card due without waiting a day. Gated like `api/test/seed-curation`.
 */
export async function POST(request: NextRequest) {
  if (authMode() !== 'dev') return new Response('Not found', { status: 404 });
  const body = (await request.json().catch(() => null)) as {
    days?: unknown;
  } | null;
  const days =
    typeof body?.days === 'number' &&
    Number.isInteger(body.days) &&
    body.days > 0 &&
    body.days <= 3650
      ? body.days
      : 1;
  const user = await ensureUser(await identity(request));
  return Response.json({ moved: await advanceReviewDue(user.id, days) });
}
