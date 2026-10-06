import { claimFrqMockGradeRetry, ensureUser, mockExamById } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { gradeMockFrqs } from '@/lib/mock-exam-grading';
import { mockExamGradeRetryRequestSchema, uuidSchema } from '@/lib/api-schemas';
import { after } from 'next/server';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success)
    return Response.json({ error: 'Invalid id' }, { status: 400 });
  const parsed = mockExamGradeRetryRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  const user = await ensureUser(await identity(request));
  const exam = await mockExamById(user.id, id);
  if (
    !exam ||
    !exam.submittedAt ||
    !exam.frqQuestionIds.includes(parsed.data.questionId)
  )
    return Response.json({ error: 'Exam not found' }, { status: 404 });
  const claimed = await claimFrqMockGradeRetry(
    user.id,
    exam.id,
    parsed.data.questionId,
  );
  if (!claimed)
    return Response.json(
      {
        error:
          'This response is already graded or still being graded. Try again later.',
      },
      { status: 409 },
    );
  after(() => gradeMockFrqs(claimed, parsed.data.questionId));
  return Response.json({ ok: true, grading: true });
}
