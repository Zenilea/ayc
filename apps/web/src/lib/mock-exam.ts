import {
  getCourse,
  getQuestionBank,
  type Question,
  type Unit,
} from '@ayc/content';
import { answeredQuestionIds, type AycDb } from '@ayc/db';
import {
  usableQuestions,
  type McqPracticeQuestion,
} from '@/lib/practice-questions';
import type { Course } from '@ayc/content';
import type { MockExamLength } from '@ayc/db';
export {
  acceptsMockAnswer,
  mockExamExpired,
  remainingMockTime,
} from './mock-exam-time';

export function mockExamSpec(course: Course, length: MockExamLength) {
  const half = length === 'half';
  const mcqCount = half
    ? Math.ceil(course.mockExam.mcqCount / 2)
    : course.mockExam.mcqCount;
  const mcqMinutes = half
    ? Math.ceil(course.mockExam.minutes / 2)
    : course.mockExam.minutes;
  const frqCount = half
    ? Math.ceil(course.mockExam.frq.count / 2)
    : course.mockExam.frq.count;
  const frqMinutes = half
    ? Math.ceil(course.mockExam.frq.minutes / 2)
    : course.mockExam.frq.minutes;
  return {
    mcqCount,
    mcqMinutes,
    frqCount,
    frqMinutes,
    totalMinutes: mcqMinutes + frqMinutes,
  };
}

export function unitWeights(units: Unit[]): Record<number, number> {
  const parsed = units.map((unit) => {
    const match = unit.examWeight?.match(
      /(\d+(?:\.\d+)?)\s*(?:[–-]\s*(\d+(?:\.\d+)?))?\s*%?/,
    );
    return {
      number: unit.number,
      weight: match
        ? (Number(match[1]) + Number(match[2] ?? match[1])) / 2
        : null,
    };
  });
  const fixed = parsed.filter((item) => item.weight !== null);
  const missing = parsed.filter((item) => item.weight === null);
  const sum = fixed.reduce((total, item) => total + item.weight!, 0);
  if (missing.length === 0) {
    const denominator = sum || parsed.length;
    return Object.fromEntries(
      parsed.map((item) => [
        item.number,
        sum ? (item.weight! * 100) / denominator : 100 / denominator,
      ]),
    );
  }
  const scale = sum > 100 ? 100 / sum : 1;
  const remaining = Math.max(0, 100 - sum * scale);
  return Object.fromEntries(
    parsed.map((item) => [
      item.number,
      item.weight === null
        ? missing.length
          ? remaining / missing.length
          : 0
        : item.weight * scale,
    ]),
  );
}

export function allocateUnitCounts(
  units: Unit[],
  count: number,
): Record<number, number> {
  const weights = unitWeights(units);
  const rows = units.map((unit) => {
    const exact = (count * (weights[unit.number] ?? 0)) / 100;
    return {
      number: unit.number,
      n: Math.floor(exact),
      remainder: exact - Math.floor(exact),
    };
  });
  let left = count - rows.reduce((sum, row) => sum + row.n, 0);
  rows.sort((a, b) => b.remainder - a.remainder || a.number - b.number);
  for (let i = 0; i < rows.length && left > 0; i++, left--) rows[i]!.n++;
  return Object.fromEntries(rows.map((row) => [row.number, row.n]));
}

export function selectMockQuestions(
  units: Unit[],
  questions: Question[],
  count: number,
  seen: Set<string>,
  random = Math.random,
): Question[] {
  const allocation = allocateUnitCounts(units, count);
  const output: Question[] = [];
  for (const unit of units) {
    const candidates = questions.filter(
      (q) =>
        Number(q.topicId.split('.')[0]) === unit.number &&
        q.kind === 'mcq' &&
        q.answer &&
        q.options?.length,
    );
    const unseen = candidates.filter((q) => !seen.has(q.id));
    const pool = [
      ...unseen.sort(() => random() - 0.5),
      ...candidates.filter((q) => seen.has(q.id)).sort(() => random() - 0.5),
    ];
    output.push(...pool.slice(0, allocation[unit.number] ?? 0));
  }
  if (output.length < count) {
    const selected = new Set(output.map((question) => question.id));
    const remaining = questions.filter(
      (q) =>
        q.kind === 'mcq' &&
        q.answer &&
        q.options?.length &&
        !selected.has(q.id),
    );
    const unseen = remaining
      .filter((q) => !seen.has(q.id))
      .sort(() => random() - 0.5);
    const seenQuestions = remaining
      .filter((q) => seen.has(q.id))
      .sort(() => random() - 0.5);
    output.push(
      ...[...unseen, ...seenQuestions].slice(0, count - output.length),
    );
  }
  return output.sort(() => random() - 0.5);
}

export function selectUnitQuestions(
  unit: Unit,
  questions: Question[],
  count: number,
  seen: Set<string>,
  random = Math.random,
): Question[] {
  const candidates = questions.filter(
    (q) =>
      Number(q.topicId.split('.')[0]) === unit.number &&
      q.kind === 'mcq' &&
      q.answer &&
      q.options?.length,
  );
  const unseen = candidates
    .filter((q) => !seen.has(q.id))
    .sort(() => random() - 0.5);
  const answered = candidates
    .filter((q) => seen.has(q.id))
    .sort(() => random() - 0.5);
  return [...unseen, ...answered].slice(0, count);
}

export function selectMockFrqs(
  units: Unit[],
  questions: Question[],
  count: number,
  seen: Set<string>,
  random = Math.random,
): Question[] {
  const allocation = allocateUnitCounts(units, count);
  const chosen: Question[] = [];
  for (const unit of units) {
    const candidates = questions.filter(
      (question) =>
        question.kind === 'frq' &&
        question.rubric?.length &&
        Number(question.topicId.split('.')[0]) === unit.number,
    );
    const unseen = candidates.filter((question) => !seen.has(question.id));
    const pool = [
      ...unseen.sort(() => random() - 0.5),
      ...candidates
        .filter((question) => seen.has(question.id))
        .sort(() => random() - 0.5),
    ];
    chosen.push(...pool.slice(0, allocation[unit.number] ?? 0));
  }
  if (chosen.length < count) {
    const selected = new Set(chosen.map((question) => question.id));
    const remaining = questions.filter(
      (question) =>
        question.kind === 'frq' &&
        question.rubric?.length &&
        !selected.has(question.id),
    );
    const unseen = remaining
      .filter((question) => !seen.has(question.id))
      .sort(() => random() - 0.5);
    const seenQuestions = remaining
      .filter((question) => seen.has(question.id))
      .sort(() => random() - 0.5);
    chosen.push(
      ...[...unseen, ...seenQuestions].slice(0, count - chosen.length),
    );
  }
  return chosen.sort(() => random() - 0.5);
}

export function scoreAnswers(
  questionIds: string[],
  answers: Record<string, string>,
  byId: Map<string, Question>,
  course: import('@ayc/content').Course,
  correctOverride?: number,
) {
  const byQuestion = Object.fromEntries(
    questionIds.map((id) => {
      const question = byId.get(id);
      const answer = answers[id];
      return [
        id,
        {
          answered: answer !== undefined,
          correct: question?.answer !== undefined && answer === question.answer,
        },
      ];
    }),
  );
  const computedCorrect = Object.values(byQuestion).filter(
    (result) => result.correct,
  ).length;
  const correct = correctOverride ?? computedCorrect;
  const total = questionIds.length;
  const percent = total ? Math.round((correct * 100) / total) : 0;
  const ratio = total ? correct / total : 0;
  const estimatedAp = estimateApScore(course, ratio);
  return { correct, total, percent, ratio, estimatedAp, byQuestion };
}

export function estimateApScore(
  course: import('@ayc/content').Course,
  ratio: number,
): number {
  const normalized = Math.max(0, Math.min(1, ratio));
  return (
    [...course.mockExam.scoreBands]
      .reverse()
      .find((band) => normalized >= band.minRatio)?.score ?? 1
  );
}

export function compositeApEstimate(
  course: import('@ayc/content').Course,
  mcqRatio: number,
  frqRatio: number,
): number {
  return estimateApScore(
    course,
    course.mockExam.mcqWeight * mcqRatio +
      course.mockExam.frq.weight * frqRatio,
  );
}

export function devMockCount(request: Request, normal: number): number {
  if (process.env.NODE_ENV === 'production') return normal;
  const raw = request.headers.get('x-ayc-dev-mock-count');
  if (!raw || !/^\d{1,3}$/.test(raw)) return normal;
  const count = Number(raw);
  return count > 0 ? Math.min(count, normal) : normal;
}
export async function loadMockBank(courseSlug: string) {
  const course = await getCourse(courseSlug);
  if (!course) return undefined;
  const bank = await getQuestionBank(course);
  if (!bank) return undefined;
  return { course, ...bank };
}
export async function unseenQuestionIds(
  userId: string,
  course: string,
  db?: AycDb,
) {
  return new Set(await answeredQuestionIds(userId, course, db));
}
export function safeExamPayload(
  questionIds: string[],
  byId: Map<string, Question>,
): McqPracticeQuestion[] {
  const questions = questionIds.flatMap((id) => {
    const question = byId.get(id);
    return question ? [question] : [];
  });
  return usableQuestions(questions).filter(
    (question): question is McqPracticeQuestion => question.kind === 'mcq',
  );
}

export function safeFrqPayload(
  questionIds: string[],
  byId: Map<string, Question>,
) {
  return questionIds.flatMap((id) => {
    const question = byId.get(id);
    return question?.kind === 'frq'
      ? [
          {
            id: question.id,
            stem: question.stem,
            difficulty: question.difficulty,
          },
        ]
      : [];
  });
}
