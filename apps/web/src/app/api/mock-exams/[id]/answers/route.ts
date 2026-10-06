import {
  ensureUser,
  mockExamById,
  saveFrqMockAnswer,
  saveMockExamAnswer,
  startFrqSection,
} from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { acceptsMockAnswer, loadMockBank } from '@/lib/mock-exam';
import { mockAnswerRequestSchema, uuidSchema } from '@/lib/api-schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success)
    return Response.json({ error: 'Invalid id' }, { status: 400 });
  const parsed = mockAnswerRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: 'Invalid answer' }, { status: 400 });
  const { questionId, answer, sequence } = parsed.data;
  const user = await ensureUser(await identity(request));
  const exam = await mockExamById(user.id, id);
  if (!exam) return Response.json({ error: 'Exam not found' }, { status: 404 });
  if (exam.submittedAt)
    return Response.json({ error: 'Exam is closed' }, { status: 400 });
  const frq = exam.kind === 'mock' && exam.section === 'frq';
  if (
    frq
      ? !acceptsMockAnswer(exam.frqDeadlineAt)
      : !acceptsMockAnswer(exam.deadlineAt)
  ) {
    if (exam.kind === 'mock' && exam.section === 'mcq') {
      const bank = await loadMockBank(exam.course);
      if (bank)
        await startFrqSection(
          user.id,
          id,
          exam.length === 'half'
            ? Math.ceil(bank.course.mockExam.frq.minutes / 2)
            : bank.course.mockExam.frq.minutes,
        );
    }
    return Response.json({ error: 'Exam is closed' }, { status: 400 });
  }
  const allowedIds = frq ? exam.frqQuestionIds : exam.questionIds;
  if (!allowedIds.includes(questionId))
    return Response.json({ error: 'Unknown question' }, { status: 400 });
  const bank = await loadMockBank(exam.course);
  const question = bank?.byId.get(questionId);
  if (frq && question?.kind === 'frq') {
    if (answer.length > 20_000)
      return Response.json({ error: 'Answer is too long' }, { status: 400 });
    if (sequence === undefined)
      return Response.json(
        { error: 'Missing answer sequence' },
        { status: 400 },
      );
    const saved = await saveFrqMockAnswer(
      user.id,
      id,
      questionId,
      answer,
      sequence,
    );
    if (saved) return Response.json({ ok: true });
    const latest = await mockExamById(user.id, id);
    return latest && latest.section === 'frq' && !latest.submittedAt
      ? Response.json({ ok: true })
      : Response.json({ error: 'Exam is closed' }, { status: 400 });
  }
  const option =
    question?.kind === 'mcq' &&
    question.options?.some((item) => item.key === answer);
  if (!option || exam.section !== 'mcq')
    return Response.json({ error: 'Invalid option' }, { status: 400 });
  const saved = await saveMockExamAnswer(
    user.id,
    id,
    questionId,
    answer,
    sequence,
  );
  if (saved) return Response.json({ ok: true });
  const latest = await mockExamById(user.id, id);
  if (!latest)
    return Response.json({ error: 'Exam not found' }, { status: 404 });
  return latest.section === 'mcq' && !latest.submittedAt
    ? Response.json({ ok: true })
    : Response.json({ error: 'Exam is closed' }, { status: 400 });
}
