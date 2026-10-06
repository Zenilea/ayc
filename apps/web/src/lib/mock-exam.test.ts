import { describe, expect, it, vi } from 'vitest';
import {
  getCourse,
  unitOf,
  type Course,
  type Question,
  type Unit,
} from '@ayc/content';
import {
  allocateUnitCounts,
  compositeApEstimate,
  devMockCount,
  mockExamSpec,
  pickMcqPart,
  pickByUnit,
  fillFrqSlots,
  seededRandom,
  shuffled,
  scoreAnswers,
  unitWeights,
  safeExamPayload,
  mockExamOptions,
} from './mock-exam';
import {
  acceptsMockAnswer,
  mockExamExpired,
  mockExamTimeWarning,
  remainingMockTime,
  startMockExamClock,
} from './mock-exam-time';

const units: Unit[] = [
  { number: 1, title: 'One', examWeight: { min: 8, max: 11 } },
  { number: 2, title: 'Two', examWeight: { min: 20, max: 20 } },
  { number: 3, title: 'Three', examWeight: { min: 70.5, max: 70.5 } },
];
const question = (
  id: string,
  topicId: string,
  answer = 'A',
): Extract<Question, { kind: 'mcq' }> => ({
  id,
  topicId,
  kind: 'mcq',
  stem: id,
  options: [{ key: 'A', text: 'a', rationale: 'a' }],
  answer,
  difficulty: 1,
  source: 'generated',
});
const frq = (
  id: string,
  topicId: string,
): Extract<Question, { kind: 'frq' }> => ({
  id,
  topicId,
  kind: 'frq',
  stem: id,
  rubric: [{ points: 1, criterion: 'A' }],
  difficulty: 1,
  source: 'generated',
});
const scoreCourse: Course = {
  slug: 'biology',
  title: 'AP Biology',
  accent: 'green',
  exam: {
    date: '2027-05-03',
    session: 'afternoon',
    sourceUrl: 'https://example.com',
  },
  mockExam: {
    sectionI: {
      weight: 0.5,
      parts: [
        { id: 'mcq', kind: 'multiple-choice', questionCount: 60, minutes: 90 },
      ],
    },
    sectionII: {
      weight: 0.5,
      parts: [
        {
          id: 'frq',
          kind: 'free-response',
          minutes: 70,
          slots: [
            { frqType: 'article-analysis', points: 7 },
            { frqType: 'evidence-based', points: 7 },
          ],
        },
      ],
    },
    sourceUrl: 'https://example.com',
    scoreBands: [
      { minRatio: 0, score: 1 },
      { minRatio: 0.3, score: 2 },
      { minRatio: 0.45, score: 3 },
      { minRatio: 0.6, score: 4 },
      { minRatio: 0.75, score: 5 },
    ],
  },
  units: [],
};

describe('mock exam allocation and scoring', () => {
  it('calculates section counts and total time from the course spec', () => {
    const full = mockExamSpec(scoreCourse, 'full');
    const half = mockExamSpec(scoreCourse, 'half');
    expect(full).toMatchObject({
      mcqCount: 60,
      mcqMinutes: 90,
      frqCount: 2,
      frqMinutes: 70,
      totalMinutes: 160,
    });
    expect(half).toMatchObject({
      mcqCount: 30,
      frqCount: 1,
      frqMinutes: 35,
    });
  });
  it('applies the half-length rule independently to Calculus timed parts', async () => {
    const calculus = await getCourse('calculus-bc');
    expect(calculus).toBeDefined();
    const half = mockExamSpec(calculus!, 'half');
    expect(
      half.sectionI.map((part) => [part.questionCount, part.minutes]),
    ).toEqual([
      [15, 31],
      [7, 19],
    ]);
    expect(
      half.sectionII.map((part) => [part.slots.length, part.minutes]),
    ).toEqual([
      [1, 15],
      [2, 30],
    ]);
  });
  it('halves the time of a half-length FRQ part independently of selected slot points', async () => {
    const biology = await getCourse('biology');
    expect(biology).toBeDefined();
    const half = mockExamSpec(biology!, 'half');
    expect(half.sectionII.map((part) => part.minutes)).toEqual([45]);
  });
  it('keeps stimulus sets whole and splits calculator-required parts', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      { ...question('set-a1', '1.1'), stimulusId: 'bio-s01' },
      { ...question('set-a2', '1.1'), id: 'set-a2', stimulusId: 'bio-s01' },
      { ...question('set-b1', '2.1'), stimulusId: 'bio-s02' },
      { ...question('set-b2', '2.1'), id: 'set-b2', stimulusId: 'bio-s02' },
      { ...question('discrete', '1.1'), id: 'discrete' },
    ];
    const selected = pickMcqPart(
      units.slice(0, 2),
      pool,
      3,
      undefined,
      new Set(),
      () => 0.4,
    );
    const ids = new Set(selected.map((item) => item.id));
    expect(ids.has('set-a1')).toBe(ids.has('set-a2'));
    expect(ids.has('set-b1')).toBe(ids.has('set-b2'));
    const calcPool = [
      { ...question('none-a', '1.1'), calculator: 'none' as const },
      { ...question('required-a', '1.1'), calculator: 'required' as const },
    ];
    expect(
      pickMcqPart(units, calcPool, 1, 'none', new Set()).map((item) => item.id),
    ).toEqual(['none-a']);
    expect(
      pickMcqPart(units, calcPool, 1, 'required', new Set()).map(
        (item) => item.id,
      ),
    ).toEqual(['required-a']);
  });
  it('never exceeds the requested MCQ count when a set spans its unit quota', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 3 }, (_, index) => ({
        ...question(`set-a${index}`, '1.1'),
        stimulusId: 'bio-a',
      })),
      ...Array.from({ length: 3 }, (_, index) => ({
        ...question(`set-b${index}`, '2.1'),
        stimulusId: 'bio-b',
      })),
      ...Array.from({ length: 8 }, (_, index) =>
        question(`extra-${index}`, `${(index % 3) + 1}.1`),
      ),
    ];
    const selected = pickMcqPart(
      units,
      pool,
      4,
      undefined,
      new Set(),
      () => 0.4,
    );
    expect(selected).toHaveLength(4);
    const selectedIds = new Set(selected.map((question) => question.id));
    for (const ids of [
      ['set-a0', 'set-a1', 'set-a2'],
      ['set-b0', 'set-b1', 'set-b2'],
    ]) {
      const selectedFromSet = ids.filter((id) => selectedIds.has(id)).length;
      expect([0, ids.length]).toContain(selectedFromSet);
    }
  });
  it('caps shared-stimulus questions within the course policy share', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-a-${index}`, '1.1'),
        stimulusId: 'shared-a',
      })),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-b-${index}`, '1.1'),
        stimulusId: 'shared-b',
      })),
      ...Array.from({ length: 10 }, (_, index) =>
        question(`discrete-${index}`, '1.1'),
      ),
    ];
    const selected = pickMcqPart(
      units.slice(0, 1),
      pool,
      10,
      undefined,
      new Set(),
      () => 0.25,
      0.4,
    );
    expect(selected).toHaveLength(10);
    expect(
      selected.filter((item) => item.stimulusId).length,
    ).toBeLessThanOrEqual(4);
  });
  it('keeps stimulus sets contiguous and in bank order while shuffling units', () => {
    const pool: Extract<Question, { kind: 'mcq' }>[] = [
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-a-${index}`, '1.1'),
        stimulusId: 'shared-a',
      })),
      ...Array.from({ length: 2 }, (_, index) =>
        question(`discrete-${index}`, '1.1'),
      ),
      ...Array.from({ length: 4 }, (_, index) => ({
        ...question(`set-b-${index}`, '1.1'),
        stimulusId: 'shared-b',
      })),
      ...Array.from({ length: 2 }, (_, index) =>
        question(`discrete-${index + 2}`, '1.1'),
      ),
    ];
    const bankOrder = new Map(
      ['shared-a', 'shared-b'].map((stimulusId) => [
        stimulusId,
        pool
          .filter((item) => item.stimulusId === stimulusId)
          .map((item) => item.id),
      ]),
    );
    const orders = new Set<string>();

    for (const seed of ['seed-a', 'seed-b', 'seed-c', 'seed-d', 'seed-e']) {
      const selected = pickMcqPart(
        units.slice(0, 1),
        pool,
        pool.length,
        undefined,
        new Set(),
        seededRandom(seed),
        0.8,
      );
      const order = selected.map((item) => item.stimulusId ?? item.id);
      orders.add(
        order.filter((unit, index) => order.indexOf(unit) === index).join(','),
      );

      for (const stimulusId of ['shared-a', 'shared-b']) {
        const indexes = selected.flatMap((item, index) =>
          item.stimulusId === stimulusId ? [index] : [],
        );
        expect(indexes).toHaveLength(4);
        expect(indexes[indexes.length - 1]! - indexes[0]! + 1).toBe(4);
        expect(indexes.map((index) => selected[index]!.id)).toEqual(
          bankOrder.get(stimulusId),
        );
      }
    }

    expect(orders.size).toBeGreaterThan(1);
  });
  it('shuffles mock options deterministically while keeping each key with its text', () => {
    const item = {
      ...question('shuffle-item', '1.1'),
      options: ['A', 'B', 'C', 'D'].map((key) => ({
        key,
        text: `text-${key}`,
        rationale: `why-${key}`,
      })),
    };
    const bank = new Map([[item.id, item]]);
    const first = safeExamPayload([item.id], 'exam-one', bank)[0]!;
    const reload = safeExamPayload([item.id], 'exam-one', bank)[0]!;
    const otherExam = safeExamPayload([item.id], 'exam-two', bank)[0]!;
    expect(first.options).toEqual(reload.options);
    expect(first.options).toEqual(
      mockExamOptions(item, 'exam-one').map(({ key, text }) => ({ key, text })),
    );
    expect(first.options.map((option) => option.key)).not.toEqual(
      otherExam.options.map((option) => option.key),
    );
    expect(first.options.map((option) => option.text)).toEqual(
      first.options.map((option) => `text-${option.key}`),
    );
  });
  it('allocates discrete questions by numeric unit-weight midpoints', () => {
    const pool = Array.from({ length: 30 }, (_, index) =>
      question(`discrete-${index}`, `${(index % 3) + 1}.1`),
    );
    const selected = pickMcqPart(
      units,
      pool,
      10,
      undefined,
      new Set(),
      () => 0.6,
    );
    const counts = Object.fromEntries(
      units.map((unit) => [
        unit.number,
        selected.filter((item) => unitOf(item.topicId) === unit.number).length,
      ]),
    );
    expect(counts).toEqual(allocateUnitCounts(units, 10));
  });
  it('fills FRQ slots in order from matching typed and scored items', () => {
    const pool: Extract<Question, { kind: 'frq' }>[] = [
      {
        ...frq('article', '1.1'),
        frqType: 'article-analysis',
        rubric: [{ points: 7, criterion: 'A' }],
      },
      {
        ...frq('evidence', '1.1'),
        frqType: 'evidence-based',
        rubric: [{ points: 7, criterion: 'B' }],
      },
    ];
    const selected = fillFrqSlots(
      [
        { frqType: 'article-analysis', points: 7 },
        { frqType: 'evidence-based', points: 7 },
      ],
      pool,
      new Set(),
      () => 0.2,
    );
    expect(selected?.map((item) => item.id)).toEqual(['article', 'evidence']);
    expect(
      fillFrqSlots([{ frqType: 'missing', points: 7 }], pool, new Set()),
    ).toBeUndefined();
  });
  it('uses seeded Fisher-Yates shuffling with even three-item permutations', () => {
    const frequencies = new Map<string, number>();
    for (let index = 0; index < 10_000; index++) {
      const result = shuffled([1, 2, 3], seededRandom(`shuffle-${index}`)).join(
        '',
      );
      frequencies.set(result, (frequencies.get(result) ?? 0) + 1);
    }
    expect(frequencies.size).toBe(6);
    for (const count of frequencies.values())
      expect(count).toBeGreaterThan(1_500);
  });
  it('selects unseen FRQs across units using exam weights first', () => {
    const frqs: Question[] = [
      frq('seen-1', '1.1'),
      frq('new-1', '1.2'),
      frq('new-2', '2.1'),
    ];
    const selected = pickByUnit(
      units.slice(0, 2),
      frqs,
      2,
      new Set(['seen-1']),
      { random: () => 0.5 },
    );
    expect(selected.map((item) => item.id)).toHaveLength(2);
    expect(selected.map((item) => item.id)).not.toContain('seen-1');
    expect(selected.map((item) => item.id)).toContain('new-1');
  });

  it('weights Psychology at two thirds MCQ and one third FRQ', () => {
    const psychology = {
      ...scoreCourse,
      mockExam: {
        ...scoreCourse.mockExam,
        sectionI: { weight: 0.667, parts: scoreCourse.mockExam.sectionI.parts },
        sectionII: { ...scoreCourse.mockExam.sectionII, weight: 0.333 },
      },
    };
    expect(compositeApEstimate(psychology, 1, 0)).toBe(4);
    expect(compositeApEstimate(psychology, 0, 1)).toBe(2);
  });
  it('counts down on the clock and stops its interval when unmounted', () => {
    vi.useFakeTimers();
    const elapsed: number[] = [];
    const stop = startMockExamClock((milliseconds) =>
      elapsed.push(milliseconds),
    );
    vi.advanceTimersByTime(3000);
    expect(elapsed).toEqual([1000, 2000, 3000]);
    stop();
    vi.advanceTimersByTime(2000);
    expect(elapsed).toHaveLength(3);
    vi.useRealTimers();
  });
  it('uses the midpoint of ranges, shares unweighted remainder and rounds allocations to count', () => {
    expect(unitWeights(units)).toEqual({ 1: 9.5, 2: 20, 3: 70.5 });
    const counts = allocateUnitCounts(units, 11);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(11);
    expect(counts).toEqual({ 1: 1, 2: 2, 3: 8 });
  });
  it('selects unique questions and prefers unseen questions', () => {
    const bank = [
      question('a', '1.1'),
      question('b', '1.2'),
      question('c', '2.1'),
      question('d', '3.1'),
      question('e', '3.2'),
      question('f', '3.3'),
    ];
    const selected = pickByUnit(
      units,
      bank.filter((item) => item.kind === 'mcq'),
      4,
      new Set(['a']),
      { random: () => 0.8 },
    );
    expect(new Set(selected.map((item) => item.id)).size).toBe(4);
    expect(selected.map((item) => item.id)).not.toContain('a');
  });
  it('keeps unit tests inside the chosen unit and allocates challenges by exam weight', () => {
    const bank = [
      question('a', '1.1'),
      question('b', '1.2'),
      question('c', '2.1'),
      question('d', '3.1'),
      question('e', '3.2'),
      question('f', '3.3'),
    ];
    expect(
      pickByUnit(
        [units[0]!],
        bank.filter((item) => item.kind === 'mcq'),
        2,
        new Set(['a']),
        { random: () => 0.8, shuffleOutput: false },
      ).map((q) => q.topicId),
    ).toEqual(['1.2', '1.1']);
    const challenge = pickByUnit(
      units,
      bank.filter((item) => item.kind === 'mcq'),
      5,
      new Set(),
      { random: () => 0.7 },
    );
    const distribution = Object.fromEntries(
      units.map((unit) => [
        unit.number,
        challenge.filter((q) => unitOf(q.topicId) === unit.number).length,
      ]),
    );
    expect(distribution).toEqual({ 1: 1, 2: 1, 3: 3 });
  });
  it('scores answers and applies score bands at their edges', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `q${i}`);
    const bank = new Map(ids.map((id) => [id, question(id, '1.1')]));
    const score = (correct: number) =>
      scoreAnswers(
        ids,
        Object.fromEntries(ids.slice(0, correct).map((id) => [id, 'A'])),
        bank,
        scoreCourse,
      ).estimatedAp;
    expect(score(15)).toBe(5);
    expect(score(12)).toBe(4);
    expect(score(9)).toBe(3);
    expect(score(6)).toBe(2);
    expect(score(5)).toBe(1);
  });
  it('restores remaining time from server deadline across client clock skew and elapsed time', () => {
    const serverNow = '2026-10-05T12:00:00Z';
    const deadline = '2026-10-05T12:30:00Z';
    expect(remainingMockTime(deadline, serverNow)).toBe(30 * 60_000);
    expect(remainingMockTime(deadline, serverNow, 5 * 60_000)).toBe(
      25 * 60_000,
    );
    expect(remainingMockTime(serverNow, serverNow, 1000)).toBe(0);
  });
  it('accepts answers through the 30 second grace period only', () => {
    const deadline = new Date('2026-10-05T12:00:00Z');
    expect(acceptsMockAnswer(deadline, deadline.getTime() + 30_000)).toBe(true);
    expect(acceptsMockAnswer(deadline, deadline.getTime() + 30_001)).toBe(
      false,
    );
    expect(mockExamExpired(deadline, deadline.getTime() + 30_000)).toBe(false);
    expect(mockExamExpired(deadline, deadline.getTime() + 30_001)).toBe(true);
  });
  it('announces five and one minute warnings once at their thresholds', () => {
    const announced = new Set<number>();
    const fiveMinuteWarning = mockExamTimeWarning(299_000, announced);
    expect(fiveMinuteWarning).toEqual({
      message: 'Five minutes remaining.',
      thresholds: [300],
    });
    fiveMinuteWarning?.thresholds.forEach((threshold) =>
      announced.add(threshold),
    );
    expect(mockExamTimeWarning(240_000, announced)).toBeNull();

    const oneMinuteWarning = mockExamTimeWarning(59_000, announced);
    expect(oneMinuteWarning).toEqual({
      message: 'One minute remaining.',
      thresholds: [300, 60],
    });
  });
  it('does not expire untimed tests', () => {
    expect(mockExamExpired(null, Number.MAX_SAFE_INTEGER)).toBe(false);
    expect(acceptsMockAnswer(null, Number.MAX_SAFE_INTEGER)).toBe(true);
  });
  it('ignores dev question count overrides in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(
      devMockCount(
        new Request('https://ayc.test', {
          headers: { 'x-ayc-dev-mock-count': '3' },
        }),
        20,
      ),
    ).toBe(20);
    vi.unstubAllEnvs();
  });
});
