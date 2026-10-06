import { ensureUser, mockExamById } from '@ayc/db';
import { after } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { gradeMockFrqs } from '@/lib/mock-exam-grading';
import { advanceExpiredSection } from '@/lib/mock-exam-sections';
import { mockExamSubmitRequestSchema, uuidSchema } from '@/lib/api-schemas';
import { advanceMockExamPart } from '@ayc/db';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success)
    return Response.json({ error: 'Invalid id' }, { status: 400 });
  const parsed = mockExamSubmitRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  const user = await ensureUser(await identity(request));
  const exam = await mockExamById(user.id, id);
  if (!exam) return Response.json({ error: 'Exam not found' }, { status: 404 });
  if (exam.submittedAt && exam.correct !== null)
    return Response.json({ ok: true, submitted: true });
  const requestedSection = parsed.data.section ?? exam.section;
  if (requestedSection !== exam.section)
    return Response.json(
      { error: 'Exam section has changed' },
      { status: 409 },
    );
  if (exam.kind === 'mock' && exam.examPlan) {
    if (exam.partIndex + 1 < exam.examPlan.length) {
      const next = await advanceMockExamPart(exam);
      if (next)
        return Response.json({
          ok: true,
          section: next.section,
          partIndex: next.partIndex,
          deadlineAt:
            next.section === 'frq' ? next.frqDeadlineAt : next.deadlineAt,
        });
      const latest = await mockExamById(user.id, id);
      if (latest && latest.partIndex > exam.partIndex)
        return Response.json({
          ok: true,
          section: latest.section,
          partIndex: latest.partIndex,
          deadlineAt:
            latest.section === 'frq' ? latest.frqDeadlineAt : latest.deadlineAt,
        });
      return Response.json({ error: 'Exam part changed' }, { status: 409 });
    }
  }
  if (exam.kind === 'mock' && exam.section === 'mcq') {
    const advanced = await advanceExpiredSection(exam, true);
    const updated =
      advanced.section === 'frq' ? advanced : await mockExamById(user.id, id);
    if (updated?.section === 'frq')
      return Response.json({
        ok: true,
        section: 'frq',
        deadlineAt: updated.frqDeadlineAt,
      });
  }
  const result = await finishMockExam(user.id, exam);
  if ('error' in result)
    return Response.json(
      { error: 'Unable to submit exam' },
      { status: result.error },
    );
  if (result.exam.frqQuestionIds.length > 0)
    after(() => gradeMockFrqs(result.exam));
  return Response.json({ ok: true, submitted: true });
}
