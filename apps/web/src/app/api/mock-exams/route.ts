import {
  ensureUser,
  activeMockExam,
  createMockExam,
  getDb,
  startFrqSection,
} from '@ayc/db';
import { identity, isAuthorized } from '@/lib/auth';
import {
  devMockCount,
  loadMockBank,
  mockExamExpired,
  safeExamPayload,
  safeFrqPayload,
  selectMockFrqs,
  selectMockQuestions,
  selectUnitQuestions,
  unseenQuestionIds,
} from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { mockExamCreateRequestSchema } from '@/lib/api-schemas';

export async function POST(request: Request) {
  if (!isAuthorized(request))
    return Response.json({ error: 'Forbidden' }, { status: 403 });
  const parsed = mockExamCreateRequestSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success)
    return Response.json({ error: 'Invalid request' }, { status: 400 });
  const { course, kind, unit, length } = parsed.data;
  const bank = await loadMockBank(course);
  if (!bank) return Response.json({ error: 'Unknown course' }, { status: 404 });
  const selectedUnit =
    kind === 'unit'
      ? bank.course.units.find((item) => item.number === unit)
      : undefined;
  if (kind === 'unit' && !selectedUnit)
    return Response.json({ error: 'Unknown unit' }, { status: 400 });
  const user = await ensureUser(await identity(request));
  const db = await getDb();
  const scope = {
    kind,
    ...(selectedUnit ? { unit: selectedUnit.number } : {}),
  };
  let current = await activeMockExam(user.id, course, db, scope);
  const currentDeadline =
    current?.section === 'frq'
      ? current.frqDeadlineAt
      : (current?.deadlineAt ?? null);
  if (current && mockExamExpired(currentDeadline)) {
    if (current.kind === 'mock' && current.section === 'mcq') {
      await startFrqSection(
        user.id,
        current.id,
        current.length === 'half'
          ? Math.ceil(bank.course.mockExam.frq.minutes / 2)
          : bank.course.mockExam.frq.minutes,
      );
    } else {
      await finishMockExam(user.id, current);
    }
    current = await activeMockExam(user.id, course, db, scope);
  }
  if (current)
    return Response.json({
      id: current.id,
      resumed: true,
      questions: safeExamPayload(current.questionIds, bank.byId),
      frqQuestions: safeFrqPayload(current.frqQuestionIds, bank.byId),
      section: current.section,
      frqAnswers: current.frqAnswers,
      frqAnswerSequences: current.frqAnswerSequences,
      frqDeadlineAt: current.frqDeadlineAt,
      answers: current.answers,
      answerSequences: current.answerSequences,
      deadlineAt: current.deadlineAt,
      startedAt: current.startedAt,
      serverNow: new Date().toISOString(),
    });
  const seen = await unseenQuestionIds(user.id, course, db);
  const normal =
    kind === 'mock'
      ? length === 'half'
        ? Math.ceil(bank.course.mockExam.mcqCount / 2)
        : bank.course.mockExam.mcqCount
      : kind === 'unit'
        ? 15
        : 30;
  const unitUsableCount = selectedUnit
    ? bank.all.filter(
        (q) =>
          Number(q.topicId.split('.')[0]) === selectedUnit.number &&
          q.kind === 'mcq' &&
          q.answer &&
          q.options?.length,
      ).length
    : 0;
  if (selectedUnit && unitUsableCount < 5)
    return Response.json(
      { error: 'This unit needs more multiple-choice questions.' },
      { status: 400 },
    );
  const count = selectedUnit
    ? Math.min(devMockCount(request, normal), unitUsableCount)
    : devMockCount(request, normal);
  const questions = selectedUnit
    ? selectUnitQuestions(selectedUnit, bank.all, count, seen)
    : selectMockQuestions(bank.course.units, bank.all, count, seen);
  if (questions.length !== count)
    return Response.json(
      { error: 'Not enough multiple-choice questions' },
      { status: 400 },
    );
  const frqs =
    kind === 'mock'
      ? selectMockFrqs(
          bank.course.units,
          bank.all,
          length === 'half'
            ? Math.ceil(bank.course.mockExam.frq.count / 2)
            : bank.course.mockExam.frq.count,
          seen,
        )
      : [];
  const frqCount =
    length === 'half'
      ? Math.ceil(bank.course.mockExam.frq.count / 2)
      : bank.course.mockExam.frq.count;
  if (kind === 'mock' && frqs.length !== frqCount)
    return Response.json(
      { error: 'Not enough free-response questions' },
      { status: 400 },
    );
  const minutes =
    kind === 'mock'
      ? length === 'half'
        ? Math.ceil(bank.course.mockExam.minutes / 2)
        : bank.course.mockExam.minutes
      : null;
  const exam = await createMockExam({
    userId: user.id,
    course,
    kind,
    unit: selectedUnit?.number ?? null,
    length: kind === 'mock' ? length : 'full',
    questionIds: questions.map((q) => q.id),
    minutes,
    frqQuestionIds: frqs.map((question) => question.id),
  });
  return Response.json(
    {
      id: exam.id,
      resumed: false,
      questions: safeExamPayload(exam.questionIds, bank.byId),
      frqQuestions: safeFrqPayload(exam.frqQuestionIds, bank.byId),
      section: exam.section,
      frqAnswers: exam.frqAnswers,
      frqAnswerSequences: exam.frqAnswerSequences,
      frqDeadlineAt: exam.frqDeadlineAt,
      answers: exam.answers,
      answerSequences: exam.answerSequences,
      deadlineAt: exam.deadlineAt,
      startedAt: exam.startedAt,
      serverNow: new Date().toISOString(),
    },
    { status: 201 },
  );
}
