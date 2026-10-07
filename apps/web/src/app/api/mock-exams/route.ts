import { ensureUser, activeMockExam, createMockExam, getDb } from '@ayc/db';
import { unitOf } from '@ayc/content';
import { after } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import {
  devMockCount,
  devMockFirstQuestionId,
  allocatePartQuestionCounts,
  loadMockBank,
  mockExamExpired,
  mockExamSpec,
  pickByUnit,
  pickMockExamMcqPart,
  putMockQuestionFirst,
  fillFrqSlots,
  seededRandom,
  unseenQuestionIds,
} from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
import {
  advanceExpiredSection,
  hasNextMockExamPart,
} from '@/lib/mock-exam-sections';
import { gradeMockFrqs } from '@/lib/mock-exam-grading';
import {
  mockExamCreateRequestSchema,
  mockExamStartResponseSchema,
} from '@/lib/api-schemas';

const OPEN_EXAM_INDEX = 'mock_exams_one_open_per_scope';

function isUniqueConstraintViolation(error: unknown, constraint: string) {
  const seen = new Set<object>();
  let current = error;
  while (current && typeof current === 'object' && !seen.has(current)) {
    seen.add(current);
    const databaseError = current as {
      code?: unknown;
      constraint?: unknown;
      cause?: unknown;
    };
    if (
      databaseError.code === '23505' &&
      databaseError.constraint === constraint
    )
      return true;
    current = databaseError.cause;
  }
  return false;
}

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
    if (
      current.kind === 'mock' &&
      (current.examPlan.length > 0
        ? hasNextMockExamPart(current)
        : current.section === 'mcq')
    ) {
      await advanceExpiredSection(current);
    } else {
      const result = await finishMockExam(user.id, current);
      if (
        !('error' in result) &&
        !('duplicate' in result) &&
        result.exam.frqQuestionIds.length > 0
      )
        after(() => gradeMockFrqs(result.exam));
    }
    current = await activeMockExam(user.id, course, db, scope);
  }
  if (current)
    return Response.json(
      mockExamStartResponseSchema.parse({ id: current.id, resumed: true }),
    );
  const seen = await unseenQuestionIds(user.id, course, db);
  const spec = kind === 'mock' ? mockExamSpec(bank.course, length) : null;
  const normal = spec ? spec.mcqCount : kind === 'unit' ? 15 : 30;
  const mcqs = bank.all.filter((question) => question.kind === 'mcq');
  const unitUsableCount = selectedUnit
    ? mcqs.filter(
        (question) => unitOf(question.topicId) === selectedUnit.number,
      ).length
    : 0;
  if (selectedUnit && unitUsableCount < 5)
    return Response.json(
      { error: 'This unit needs more multiple-choice questions.' },
      { status: 400 },
    );
  const count = selectedUnit
    ? devMockCount(request, normal, unitUsableCount)
    : devMockCount(request, normal);
  const mcqPool = selectedUnit
    ? mcqs.filter(
        (question) => unitOf(question.topicId) === selectedUnit.number,
      )
    : mcqs;
  const random = seededRandom(`${user.id}:${Date.now()}:${course}`);
  const partCounts = spec
    ? allocatePartQuestionCounts(
        spec.sectionI.map((part) => part.questionCount ?? 0),
        count,
      )
    : [];
  const mcqPartQuestions =
    spec && !selectedUnit
      ? spec.sectionI.map((part, index) =>
          part.kind === 'multiple-choice'
            ? pickMockExamMcqPart({
                course,
                units: bank.course.units,
                pool: mcqPool,
                count: partCounts[index] ?? 0,
                fullLengthCount:
                  bank.course.mockExam.sectionI.parts[index]?.kind ===
                  'multiple-choice'
                    ? bank.course.mockExam.sectionI.parts[index]!.questionCount
                    : 0,
                calculator: part.calculator,
                seen,
                random,
              })
            : [],
        )
      : [];
  const selectedQuestions =
    spec && !selectedUnit
      ? mcqPartQuestions.flat()
      : pickByUnit(
          selectedUnit ? [selectedUnit] : bank.course.units,
          mcqPool,
          count,
          seen,
          { shuffleOutput: !selectedUnit },
        );
  const firstQuestionId = devMockFirstQuestionId(request, mcqPool);
  const questions = putMockQuestionFirst(
    selectedQuestions,
    firstQuestionId,
    mcqPool,
  );
  if (questions.length !== count)
    return Response.json(
      { error: 'Not enough multiple-choice questions' },
      { status: 400 },
    );
  const usedFrqs = new Set(seen);
  const frqPartQuestions = spec
    ? spec.sectionII.map((part) => {
        const selected =
          fillFrqSlots(
            part.slots,
            bank.all.filter((question) => question.kind === 'frq'),
            usedFrqs,
            random,
          ) ?? [];
        selected.forEach((question) => usedFrqs.add(question.id));
        return selected;
      })
    : [];
  const frqs = frqPartQuestions.flat();
  const frqCount = spec?.frqCount ?? 0;
  if (kind === 'mock' && frqs.length !== frqCount)
    return Response.json(
      { error: 'Not enough free-response questions' },
      { status: 400 },
    );
  const examPlan = spec
    ? [
        ...spec.sectionI.map((part, index) => ({
          section: 'mcq' as const,
          id: part.id,
          minutes: part.minutes,
          questionIds: mcqPartQuestions[index]!.map((question) => question.id),
        })),
        ...spec.sectionII.map((part, index) => ({
          section: 'frq' as const,
          id: part.id,
          minutes: part.minutes,
          questionIds: frqPartQuestions[index]!.map((question) => question.id),
        })),
      ]
    : undefined;
  const minutes = spec?.sectionI[0]?.minutes ?? null;
  let exam: Awaited<ReturnType<typeof createMockExam>>;
  try {
    exam = await createMockExam({
      userId: user.id,
      course,
      kind,
      unit: selectedUnit?.number ?? null,
      length: kind === 'mock' ? length : 'full',
      questionIds: questions.map((q) => q.id),
      minutes,
      frqMinutes: spec?.sectionII[0]?.minutes ?? null,
      frqQuestionIds: frqs.map((question) => question.id),
      examPlan,
    });
  } catch (error) {
    if (!isUniqueConstraintViolation(error, OPEN_EXAM_INDEX)) throw error;
    const concurrentlyCreated = await activeMockExam(
      user.id,
      course,
      db,
      scope,
    );
    if (!concurrentlyCreated) throw error;
    return Response.json(
      mockExamStartResponseSchema.parse({
        id: concurrentlyCreated.id,
        resumed: true,
      }),
    );
  }
  return Response.json(
    mockExamStartResponseSchema.parse({ id: exam.id, resumed: false }),
    { status: 201 },
  );
}
