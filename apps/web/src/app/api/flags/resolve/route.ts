import { resolveFlag } from '@ayc/db';
import { isAuthorized } from '@/lib/auth';
import { isId, readJsonObject } from '@/lib/flag-input';
import { NextRequest } from 'next/server';

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Marks a report as dealt with. A question fix is a commit, so resolving a report
 * records only that it has been handled; it deliberately does not edit the bank.
 */
export async function POST(request: NextRequest) {
  if (!isAuthorized(request)) return new Response('Forbidden', { status: 403 });

  const body = await readJsonObject(request);
  if (!body)
    return Response.json(
      { error: 'Body must be a JSON object' },
      { status: 400 },
    );
  if (!isId(body.flagId) || !uuidPattern.test(body.flagId)) {
    return Response.json({ error: 'Invalid flag id' }, { status: 400 });
  }

  const resolved = await resolveFlag(body.flagId);
  if (!resolved)
    return Response.json({ error: 'No such report' }, { status: 404 });
  return Response.json(
    { ok: true, resolvedAt: resolved.resolvedAt },
    { status: 200 },
  );
}
