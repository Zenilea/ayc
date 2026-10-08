import { unitOf, type Question, type Unit } from '@ayc/content';
import { mockStimulusPolicy, requiredMockStimulusSets } from '@ayc/content';
import {
  usableQuestions,
  type McqPracticeQuestion,
} from '@/lib/practice-questions';
import type { Course } from '@ayc/content';
import type { MockExamLength } from '@ayc/db';
import { frqDisplayLabel } from './frq-label';
import { isRecallStem } from './mock-exam-recall';
import { shuffled, seededRandom } from './mock-exam-random';
export { shuffled, seededRandom } from './mock-exam-random';
export { fillFrqSlots } from './mock-exam-frq';
export {
  acceptsMockAnswer,
  mockExamExpired,
  remainingMockTime,
} from './mock-exam-time';
export {
  compositeApEstimate,
  estimateApScore,
  scoreAnswers,
} from './mock-exam-scoring';
export {
  devMockCount,
  devMockFirstQuestionId,
  loadMockBank,
  putMockQuestionFirst,
  unseenQuestionIds,
} from './mock-exam-bank';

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

export function allocatePartQuestionCounts(
  partCounts: number[],
  totalCount: number,
): number[] {
  const fullTotal = partCounts.reduce((sum, value) => sum + value, 0);
  if (!fullTotal) return partCounts.map(() => 0);
  const rows = partCounts.map((value, index) => {
    const exact = (totalCount * value) / fullTotal;
    return { index, count: Math.floor(exact), remainder: exact % 1 };
  });
  let remaining = totalCount - rows.reduce((sum, row) => sum + row.count, 0);
  rows
    .sort(
      (left, right) =>
        right.remainder - left.remainder || left.index - right.index,
    )
    .forEach((row) => {
      if (remaining-- > 0) row.count++;
    });
  return rows
    .sort((left, right) => left.index - right.index)
    .map((row) => row.count);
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
    output.push(
      ...unseenFirst(candidates, seen, random).slice(
        0,
        allocation[unit.number] ?? 0,
      ),
    );
  }
  if (output.length < count) {
    const selected = new Set(output.map((question) => question.id));
    const remaining = pool.filter((question) => !selected.has(question.id));
    output.push(
      ...unseenFirst(remaining, seen, random).slice(0, count - output.length),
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

/** Shuffles `candidates`, listing never-seen items before seen ones. */
function unseenFirst<T extends { id: string }>(
  candidates: T[],
  seen: Set<string>,
  random: () => number,
): T[] {
  return [
    ...shuffled(
      candidates.filter((q) => !seen.has(q.id)),
      random,
    ),
    ...shuffled(
      candidates.filter((q) => seen.has(q.id)),
      random,
    ),
  ];
}

/**
 * A selection priority, not a display order: never-seen items are chosen
 * before seen ones, and a vocabulary-recall item is chosen only after every
 * applied item has been used. `pickMcqPart` finishes by reshuffling the
 * selection, so recall items are not pinned to the end of the exam.
 */
function orderDiscrete(
  candidates: Extract<Question, { kind: 'mcq' }>[],
  seen: Set<string>,
  random: () => number,
): Extract<Question, { kind: 'mcq' }>[] {
  const applied = candidates.filter((question) => !isRecallStem(question.stem));
  const recall = candidates.filter((question) => isRecallStem(question.stem));
  return [applied, recall].flatMap((group) => unseenFirst(group, seen, random));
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
  minSets = 0,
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
      const selectedSetCount = new Set(
        selected.flatMap((question) =>
          question.stimulusId ? [question.stimulusId] : [],
        ),
      ).size;
      const needsRequiredSet = selectedSetCount < minSets;
      if (
        selected.filter((item) => item.stimulusId !== undefined).length +
          group.length <=
          maxSetItems &&
        selected.length + group.length <= count &&
        (unitSelected < target || needsRequiredSet) &&
        (needsRequiredSet ||
          !group.some((question) => seen.has(question.id)) ||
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
    for (const question of orderDiscrete(candidates, seen, random).slice(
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
    selected.push(
      ...orderDiscrete(remaining, seen, random).slice(
        0,
        count - selected.length,
      ),
    );
  }
  return shuffleMcqQuestionUnits(selected, random);
}

export function pickMockExamMcqPart(input: {
  course: string;
  units: Unit[];
  pool: Question[];
  count: number;
  fullLengthCount: number;
  calculator: 'none' | 'required' | undefined;
  seen: Set<string>;
  random: () => number;
}) {
  const mcqs = input.pool.filter(
    (question): question is Extract<Question, { kind: 'mcq' }> =>
      question.kind === 'mcq',
  );
  const eligible = input.calculator
    ? mcqs.filter((question) => question.calculator === input.calculator)
    : mcqs;
  const sets = new Map<string, number>();
  for (const question of eligible) {
    if (!question.stimulusId) continue;
    sets.set(question.stimulusId, (sets.get(question.stimulusId) ?? 0) + 1);
  }
  const setLengths = [...sets.values()].filter((length) => length > 1);
  const minSets = requiredMockStimulusSets(
    input.course,
    input.count,
    input.fullLengthCount,
    setLengths.length,
    setLengths.length ? Math.min(...setLengths) : 0,
  );
  return pickMcqPart(
    input.units,
    eligible,
    input.count,
    input.calculator,
    input.seen,
    input.random,
    mockStimulusPolicy(input.course).maxSetShare,
    minSets,
  );
}

export function safeExamPayload(
  questionIds: string[],
  examId: string,
  byId: Map<string, Question>,
  stimuli: { id: string; title: string; body: string; note?: string }[] = [],
): (McqPracticeQuestion & {
  stimulus?: { title: string; body: string; note?: string };
})[] {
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
            stimulus: {
              title: stimulus.title,
              body: stimulus.body,
              ...(stimulus.note ? { note: stimulus.note } : {}),
            },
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
            frqLabel: frqDisplayLabel(
              question.frqType,
              question.rubric.reduce((sum, item) => sum + item.points, 0),
            ),
          },
        ]
      : [];
  });
}
