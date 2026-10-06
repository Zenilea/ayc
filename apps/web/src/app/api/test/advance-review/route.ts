import { advanceReviewDue, ensureUser } from '@ayc/db';
import { authMode, identity } from '@/lib/auth';
import { NextRequest } from 'next/server';
import { advanceReviewRequestSchema } from '@/lib/api-schemas';

export const dynamic = 'force-dynamic';

/**
 * Dev only: move the caller's review due dates back by `days`, so an e2e run can make a
 * card due without waiting a day. Gated like `api/test/seed-curation`.
 */
export async function POST(request: NextRequest) {
  if (authMode() !== 'dev') return new Response('Not found', { status: 404 });
  const parsed = advanceReviewRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  const days = parsed.success ? (parsed.data.days ?? 1) : 1;
  const user = await ensureUser(await identity(request));
  return Response.json({ moved: await advanceReviewDue(user.id, days) });
}
