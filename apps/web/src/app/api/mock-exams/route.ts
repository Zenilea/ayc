import { ensureUser, activeMockExam, createMockExam, getDb } from '@ayc/db';
import { unitOf } from '@ayc/content';
import { after } from 'next/server';
import { identity, isAuthorized } from '@/lib/auth';
import {
  devMockCount,
  loadMockBank,
  mockExamExpired,
  mockExamSpec,
  pickByUnit,
  unseenQuestionIds,
} from '@/lib/mock-exam';
import { finishMockExam } from '@/lib/mock-exam-submit';
import { advanceExpiredSection } from '@/lib/mock-exam-sections';
import { gradeMockFrqs } from '@/lib/mock-exam-grading';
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
      await advanceExpiredSection(current);
    } else {
      const result = await finishMockExam(user.id, current);
      if (!('error' in result) && result.exam.frqQuestionIds.length > 0)
        after(() => gradeMockFrqs(result.exam));
    }
    current = await activeMockExam(user.id, course, db, scope);
  }
  if (current) return Response.json({ id: current.id, resumed: true });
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
    ? Math.min(devMockCount(request, normal), unitUsableCount)
    : devMockCount(request, normal);
  const mcqPool = selectedUnit
    ? mcqs.filter(
        (question) => unitOf(question.topicId) === selectedUnit.number,
      )
    : mcqs;
  const questions = pickByUnit(
    selectedUnit ? [selectedUnit] : bank.course.units,
    mcqPool,
    count,
    seen,
    { shuffleOutput: !selectedUnit },
  );
  if (questions.length !== count)
    return Response.json(
      { error: 'Not enough multiple-choice questions' },
      { status: 400 },
    );
  const frqs = spec
    ? pickByUnit(
        bank.course.units,
        bank.all.filter((question) => question.kind === 'frq'),
        spec.frqCount,
        seen,
      )
    : [];
  const frqCount = spec?.frqCount ?? 0;
  if (kind === 'mock' && frqs.length !== frqCount)
    return Response.json(
      { error: 'Not enough free-response questions' },
      { status: 400 },
    );
  const minutes = spec?.mcqMinutes ?? null;
  const exam = await createMockExam({
    userId: user.id,
    course,
    kind,
    unit: selectedUnit?.number ?? null,
    length: kind === 'mock' ? length : 'full',
    questionIds: questions.map((q) => q.id),
    minutes,
    frqMinutes: spec?.frqMinutes ?? null,
    frqQuestionIds: frqs.map((question) => question.id),
  });
  return Response.json({ id: exam.id, resumed: false }, { status: 201 });
}
