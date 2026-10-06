import { ensureUser, mockExamById, saveMockExamAnswer } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { acceptsMockAnswer, loadMockBank } from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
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
  if (!acceptsMockAnswer(exam.deadlineAt)) {
    await finishMockExam(user.id, exam);
    return Response.json({ error: 'Exam is closed' }, { status: 400 });
  }
  if (!exam.questionIds.includes(questionId))
    return Response.json({ error: 'Unknown question' }, { status: 400 });
  const bank = await loadMockBank(exam.course);
  const option = bank?.byId
    .get(questionId)
    ?.options?.some((item) => item.key === answer);
  if (!option)
    return Response.json({ error: 'Invalid option' }, { status: 400 });
  const saved = await saveMockExamAnswer(
    user.id,
    id,
    questionId,
    answer,
    sequence,
  );
  return saved || sequence !== undefined
    ? Response.json({ ok: true })
    : Response.json({ error: 'Exam not found' }, { status: 404 });
}
