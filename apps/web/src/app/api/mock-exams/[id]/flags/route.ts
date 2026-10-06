import { ensureUser, mockExamById, setMockExamFlag } from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import { acceptsMockAnswer } from '@/lib/mock-exam-time';
import { mockExamFlagRequestSchema, uuidSchema } from '@/lib/api-schemas';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success)
    return Response.json({ error: 'Invalid id' }, { status: 400 });

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  }
  const parsed = mockExamFlagRequestSchema.safeParse(rawBody);
  if (!parsed.success)
    return Response.json({ error: 'Invalid flag' }, { status: 400 });
  const { questionId, flagged } = parsed.data;
  const user = await ensureUser(await identity(request));
  const exam = await mockExamById(user.id, id);
  if (!exam) return Response.json({ error: 'Exam not found' }, { status: 404 });
  if (exam.submittedAt)
    return Response.json({ error: 'Exam is closed' }, { status: 400 });
  if (exam.kind === 'mock' && exam.section !== 'mcq')
    return Response.json({ error: 'Section I is closed' }, { status: 400 });
  if (!acceptsMockAnswer(exam.deadlineAt)) {
    return Response.json({ error: 'Exam is closed' }, { status: 400 });
  }
  const activeQuestionIds =
    exam.examPlan?.[exam.partIndex]?.questionIds ?? exam.questionIds;
  if (!activeQuestionIds.includes(questionId))
    return Response.json({ error: 'Unknown question' }, { status: 400 });

  const saved = await setMockExamFlag(user.id, id, questionId, flagged);
  return saved
    ? Response.json({ flags: saved.flags })
    : Response.json({ error: 'Exam is closed' }, { status: 400 });
}
