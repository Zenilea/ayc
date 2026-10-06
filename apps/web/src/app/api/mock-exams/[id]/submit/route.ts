import { ensureUser, mockExamById, startFrqSection } from '@ayc/db';
import { markFrqMockGradesPending } from '@ayc/db';
import { after } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { gradeMockFrqs } from '@/lib/mock-exam-grading';
import { loadMockBank } from '@/lib/mock-exam';
import { mockExamSubmitRequestSchema, uuidSchema } from '@/lib/api-schemas';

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
  if (exam.kind === 'mock' && exam.section === 'mcq') {
    const bank = await loadMockBank(exam.course);
    if (!bank)
      return Response.json({ error: 'Course not found' }, { status: 404 });
    const started = await startFrqSection(
      user.id,
      exam.id,
      exam.length === 'half'
        ? Math.ceil(bank.course.mockExam.frq.minutes / 2)
        : bank.course.mockExam.frq.minutes,
    );
    const updated = started ?? (await mockExamById(user.id, id));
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
  if ('alreadySubmitted' in result)
    return Response.json({ ok: true, submitted: true });
  const completed = await mockExamById(user.id, id);
  if (completed && completed.frqQuestionIds.length > 0) {
    const pending = await markFrqMockGradesPending(
      user.id,
      completed.id,
      completed.frqQuestionIds,
    );
    if (pending) after(() => gradeMockFrqs(pending));
  }
  return Response.json({ ok: true, submitted: true });
}
