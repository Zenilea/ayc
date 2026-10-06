import { describe, expect, it, vi } from 'vitest';
import type { Course, Question, Unit } from '@ayc/content';
import {
  allocateUnitCounts,
  devMockCount,
  scoreAnswers,
  selectMockQuestions,
  selectUnitQuestions,
  unitWeights,
} from './mock-exam';
import {
  acceptsMockAnswer,
  beginMockExamSubmit,
  mockExamExpired,
  mockExamTimeWarning,
  remainingMockTime,
  shouldAutoSubmitMockExam,
  startMockExamClock,
} from './mock-exam-time';

const units: Unit[] = [
  { number: 1, title: 'One', examWeight: '8–11%' },
  { number: 2, title: 'Two', examWeight: '20%' },
  { number: 3, title: 'Three' },
];
const question = (id: string, topicId: string, answer = 'A'): Question => ({
  id,
  topicId,
  kind: 'mcq',
  stem: id,
  options: [{ key: 'A', text: 'a', rationale: 'a' }],
  answer,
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
    mcqCount: 60,
    minutes: 90,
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
  it('starts a timer-driven auto-submit once when the deadline reaches zero', () => {
    vi.useFakeTimers();
    const serverNow = new Date('2026-10-05T12:00:00.000Z');
    vi.setSystemTime(serverNow);
    const deadline = new Date(serverNow.getTime() + 2000).toISOString();
    const submitState = { current: false };
    const submit = vi.fn();
    const stop = startMockExamClock((elapsed) => {
      if (
        shouldAutoSubmitMockExam(
          deadline,
          remainingMockTime(deadline, serverNow.toISOString(), elapsed),
        ) &&
        beginMockExamSubmit(submitState)
      ) {
        submit();
      }
    });
    vi.advanceTimersByTime(5000);
    stop();
    expect(submit).toHaveBeenCalledTimes(1);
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
    const selected = selectMockQuestions(
      units,
      bank,
      4,
      new Set(['a']),
      () => 0.8,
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
      selectUnitQuestions(units[0]!, bank, 2, new Set(['a']), () => 0.8).map(
        (q) => q.topicId,
      ),
    ).toEqual(['1.2', '1.1']);
    const challenge = selectMockQuestions(units, bank, 5, new Set(), () => 0.7);
    const distribution = Object.fromEntries(
      units.map((unit) => [
        unit.number,
        challenge.filter((q) => Number(q.topicId.split('.')[0]) === unit.number)
          .length,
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
  it('auto-submits timed exams at expiry, but leaves untimed exams open', () => {
    expect(shouldAutoSubmitMockExam('2026-10-05T12:00:00Z', 0)).toBe(true);
    expect(shouldAutoSubmitMockExam('2026-10-05T12:00:00Z', 1)).toBe(false);
    expect(shouldAutoSubmitMockExam(null, 0)).toBe(false);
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
