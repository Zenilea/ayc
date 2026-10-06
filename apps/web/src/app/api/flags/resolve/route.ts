import { resolveFlag } from '@ayc/db';
import { isAuthorized } from '@/lib/auth';
import { NextRequest } from 'next/server';
import { resolveFlagRequestSchema } from '@/lib/api-schemas';

/**
 * Marks a report as dealt with. A question fix is a commit, so resolving a report
 * records only that it has been handled; it deliberately does not edit the bank.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const parsed = resolveFlagRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json({ error: 'Invalid flag id' }, { status: 400 });
  }

  const resolved = await resolveFlag(parsed.data.flagId);
  if (!resolved)
    return Response.json({ error: 'No such report' }, { status: 404 });
  return Response.json(
    { ok: true, resolvedAt: resolved.resolvedAt },
    { status: 200 },
  );
}
