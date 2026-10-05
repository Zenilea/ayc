import { describe, expect, it } from 'vitest';
import {
  accuracyByCourse,
  accuracyByDifficulty,
  accuracyByUnit,
  activityWindow,
  type AccuracyAttempt,
} from './insights';

const attempts: AccuracyAttempt[] = [
  { course: 'psychology', unit: 1, difficulty: 1, kind: 'mcq', correct: true },
  { course: 'psychology', unit: 1, difficulty: 1, kind: 'mcq', correct: false },
  { course: 'psychology', unit: 2, difficulty: 2, kind: 'mcq', correct: true },
  { course: 'psychology', unit: 2, difficulty: 2, kind: 'frq', correct: null },
  { course: 'physics-1', unit: 1, difficulty: 3, kind: 'mcq', correct: null },
];

describe('accuracy insights', () => {
  it('counts MCQ attempts by course and unit, excluding ungraded free responses', () => {
    expect(accuracyByCourse(attempts)).toEqual([
      {
        key: 'physics-1',
        course: 'physics-1',
        correct: 0,
        total: 0,
        percent: 0,
      },
      {
        key: 'psychology',
        course: 'psychology',
        correct: 2,
        total: 3,
        percent: 67,
      },
    ]);
    expect(
      accuracyByUnit(attempts).find((row) => row.key === 'psychology-2'),
    ).toMatchObject({ correct: 1, total: 1, percent: 100 });
  });

  it('groups MCQ accuracy by difficulty and excludes null grades', () => {
    expect(
      accuracyByDifficulty(attempts).map(({ correct, total, percent }) => ({
        correct,
        total,
        percent,
      })),
    ).toEqual([
      { correct: 1, total: 2, percent: 50 },
      { correct: 1, total: 1, percent: 100 },
      { correct: 0, total: 0, percent: 0 },
    ]);
  });
});

describe('14-day activity window', () => {
  it('fills quiet days and crosses a month boundary', () => {
    const result = activityWindow(
      [
        { day: '2026-09-30', count: 2 },
        { day: '2026-10-05', count: 4 },
      ],
      new Date(2026, 9, 5),
    );
    expect(result).toHaveLength(14);
    expect(result[0]).toMatchObject({ day: '2026-09-22', count: 0 });
    expect(result[8]).toMatchObject({ day: '2026-09-30', count: 2 });
    expect(result[13]).toMatchObject({ day: '2026-10-05', count: 4 });
  });
});
