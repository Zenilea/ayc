import {
  getCourse,
  getQuestionBank,
  unitOf,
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
  const sectionI = course.mockExam.sectionI.parts.map((part) => ({
    ...part,
    section: 'mcq' as const,
    questionCount:
      part.kind === 'multiple-choice'
        ? half
          ? Math.ceil(part.questionCount / 2)
          : part.questionCount
        : undefined,
    minutes: half ? Math.ceil(part.minutes / 2) : part.minutes,
  }));
  const sectionII = course.mockExam.sectionII.parts.flatMap((part) => {
    if (part.kind !== 'free-response') return [];
    if (!half) return [{ ...part, section: 'frq' as const }];
    const slots = part.slots.slice(0, Math.ceil(part.slots.length / 2));
    const minutes = Math.ceil(part.minutes / 2);
    return [{ ...part, section: 'frq' as const, slots, minutes }];
  });
  const mcqCount = sectionI.reduce(
    (sum, part) => sum + (part.questionCount ?? 0),
    0,
  );
  const mcqMinutes = sectionI.reduce((sum, part) => sum + part.minutes, 0);
  const frqCount = sectionII.reduce((sum, part) => sum + part.slots.length, 0);
  const frqMinutes = sectionII.reduce((sum, part) => sum + part.minutes, 0);
  return {
    sectionI,
    sectionII,
    mcqCount,
    mcqMinutes,
    frqCount,
    frqMinutes,
    totalMinutes: mcqMinutes + frqMinutes,
  };
}

export function unitWeights(units: Unit[]): Record<number, number> {
  const midpoints = units.map((unit) => ({
    number: unit.number,
    weight: (unit.examWeight.min + unit.examWeight.max) / 2,
  }));
  const sum = midpoints.reduce((total, item) => total + item.weight, 0);
  return Object.fromEntries(
    midpoints.map((item) => [item.number, (item.weight * 100) / sum]),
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

export function shuffled<T>(
  values: T[],
  random: () => number = Math.random,
): T[] {
  const result = [...values];
  for (let index = result.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [result[index], result[target]] = [result[target]!, result[index]!];
  }
  return result;
}

/** Build a repeatable stream for one exam selection from a stable seed. */
export function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (const character of seed) {
    state = Math.imul(state ^ character.charCodeAt(0), 16777619);
  }
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function mockExamOptions<T extends { key: string }>(
  question: { id: string; options: T[] },
  examId: string,
): T[] {
  return shuffled(
    question.options,
    seededRandom(`${examId}:${question.id}:options`),
  );
}

export function pickByUnit(
  units: Unit[],
  pool: Question[],
  count: number,
  seen: Set<string>,
  options: { random?: () => number; shuffleOutput?: boolean } = {},
): Question[] {
  const random = options.random ?? Math.random;
  const shuffleOutput = options.shuffleOutput ?? true;
  const allocation = allocateUnitCounts(units, count);
  const output: Question[] = [];
  for (const unit of units) {
    const candidates = pool.filter(
      (question) => unitOf(question.topicId) === unit.number,
    );
    const unseen = candidates.filter((q) => !seen.has(q.id));
    const ordered = [
      ...shuffled(unseen, random),
      ...shuffled(
        candidates.filter((question) => seen.has(question.id)),
        random,
      ),
    ];
    output.push(...ordered.slice(0, allocation[unit.number] ?? 0));
  }
  if (output.length < count) {
    const selected = new Set(output.map((question) => question.id));
    const remaining = pool.filter((question) => !selected.has(question.id));
    const unseen = shuffled(
      remaining.filter((question) => !seen.has(question.id)),
      random,
    );
    const seenQuestions = shuffled(
      remaining.filter((question) => seen.has(question.id)),
      random,
    );
    output.push(
      ...[...unseen, ...seenQuestions].slice(0, count - output.length),
    );
  }
  return shuffleOutput ? shuffled(output, random) : output;
}

function shuffleMcqQuestionUnits(
  questions: Extract<Question, { kind: 'mcq' }>[],
  random: () => number,
): Extract<Question, { kind: 'mcq' }>[] {
  const groups = new Map<string, Extract<Question, { kind: 'mcq' }>[]>();
  for (const question of questions) {
    const key = question.stimulusId
      ? `stimulus:${question.stimulusId}`
      : `question:${question.id}`;
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  return shuffled([...groups.values()], random).flat();
}

/** Keep shared stimulus groups intact while filling one timed MCQ part. */
export function pickMcqPart(
  units: Unit[],
  pool: Extract<Question, { kind: 'mcq' }>[],
  count: number,
  calculator: 'none' | 'required' | undefined,
  seen: Set<string>,
  random: () => number = Math.random,
  maxSetShare = 0.4,
): Extract<Question, { kind: 'mcq' }>[] {
  const eligible = calculator
    ? pool.filter((question) => question.calculator === calculator)
    : pool;
  const groups = new Map<string, typeof eligible>();
  for (const question of eligible) {
    const key = question.stimulusId ?? `discrete:${question.id}`;
    groups.set(key, [...(groups.get(key) ?? []), question]);
  }
  const sets = [...groups.values()].filter((group) => group.length > 1);
  const discrete = [...groups.values()]
    .filter((group) => group.length === 1)
    .flat();
  const allocation = allocateUnitCounts(units, count);
  const selected: typeof eligible = [];
  const maxSetItems = Math.floor(count * maxSetShare + Number.EPSILON);
  for (const unit of units) {
    const target = allocation[unit.number] ?? 0;
    const candidates = shuffled(
      sets.filter((group) => unitOf(group[0]!.topicId) === unit.number),
      random,
    );
    for (const group of candidates) {
      const unitSelected = selected.filter(
        (question) => unitOf(question.topicId) === unit.number,
      ).length;
      if (
        selected.filter((item) => item.stimulusId !== undefined).length +
          group.length <=
          maxSetItems &&
        selected.length + group.length <= count &&
        unitSelected < target &&
        (!group.some((question) => seen.has(question.id)) ||
          !discrete.some((question) => !seen.has(question.id)))
      )
        selected.push(...group);
    }
  }
  const selectedIds = new Set(selected.map((question) => question.id));
  for (const unit of units) {
    const unitSelected = selected.filter(
      (question) => unitOf(question.topicId) === unit.number,
    ).length;
    const needed = Math.max(0, (allocation[unit.number] ?? 0) - unitSelected);
    const candidates = discrete.filter(
      (question) =>
        unitOf(question.topicId) === unit.number &&
        !selectedIds.has(question.id),
    );
    const remainingCount = Math.max(0, count - selected.length);
    const unseen = shuffled(
      candidates.filter((question) => !seen.has(question.id)),
      random,
    );
    const previouslySeen = shuffled(
      candidates.filter((question) => seen.has(question.id)),
      random,
    );
    for (const question of [...unseen, ...previouslySeen].slice(
      0,
      Math.min(needed, remainingCount),
    )) {
      selected.push(question);
      selectedIds.add(question.id);
    }
  }
  if (selected.length < count) {
    const remaining = discrete.filter(
      (question) => !selectedIds.has(question.id),
    );
    const unseen = shuffled(
      remaining.filter((question) => !seen.has(question.id)),
      random,
    );
    const previouslySeen = shuffled(
      remaining.filter((question) => seen.has(question.id)),
      random,
    );
    selected.push(
      ...[...unseen, ...previouslySeen].slice(0, count - selected.length),
    );
  }
  return shuffleMcqQuestionUnits(selected, random);
}

export function fillFrqSlots(
  slots: { frqType: string; points: number }[],
  pool: Extract<Question, { kind: 'frq' }>[],
  seen: Set<string>,
  random: () => number = Math.random,
): Extract<Question, { kind: 'frq' }>[] | undefined {
  const selected: Extract<Question, { kind: 'frq' }>[] = [];
  const used = new Set<string>();
  for (const slot of slots) {
    const candidates = pool.filter(
      (question) =>
        question.frqType === slot.frqType &&
        question.rubric.reduce((sum, item) => sum + item.points, 0) ===
          slot.points &&
        !used.has(question.id),
    );
    const unseen = shuffled(
      candidates.filter((question) => !seen.has(question.id)),
      random,
    );
    const fallback = shuffled(
      candidates.filter((question) => seen.has(question.id)),
      random,
    );
    const question = unseen[0] ?? fallback[0];
    if (!question) return undefined;
    selected.push(question);
    used.add(question.id);
  }
  return selected;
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
          correct: question?.kind === 'mcq' && answer === question.answer,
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
    course.mockExam.sectionI.weight * mcqRatio +
      course.mockExam.sectionII.weight * frqRatio,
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
  examId: string,
  byId: Map<string, Question>,
  stimuli: { id: string; title: string; body: string }[] = [],
): (McqPracticeQuestion & { stimulus?: { title: string; body: string } })[] {
  const questions = questionIds.flatMap((id) => {
    const question = byId.get(id);
    return question ? [question] : [];
  });
  return usableQuestions(questions)
    .filter(
      (question): question is McqPracticeQuestion => question.kind === 'mcq',
    )
    .map((question) => {
      const original = questions.find((item) => item.id === question.id);
      const stimulus = stimuli.find((item) => item.id === original?.stimulusId);
      const options = mockExamOptions(question, examId);
      return stimulus
        ? {
            ...question,
            options,
            stimulus: { title: stimulus.title, body: stimulus.body },
          }
        : { ...question, options };
    });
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
