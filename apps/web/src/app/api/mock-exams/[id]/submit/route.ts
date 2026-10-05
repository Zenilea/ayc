import { ensureUser, mockExamById } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { finishMockExam } from '@/lib/mock-exam-submit';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    return Response.json({ error: 'Invalid id' }, { status: 400 });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).length > 0
  )
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  const user = await ensureUser(await identity(request));
  const exam = await mockExamById(user.id, id);
  if (!exam) return Response.json({ error: 'Exam not found' }, { status: 404 });
  if (exam.submittedAt) return Response.json({ ok: true, submitted: true });
  const result = await finishMockExam(user.id, exam);
  if ('error' in result)
    return Response.json(
      { error: 'Unable to submit exam' },
      { status: result.error },
    );
  if ('alreadySubmitted' in result)
    return Response.json({ ok: true, submitted: true });
  return Response.json({ ok: true });
}
