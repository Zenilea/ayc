import { describe, expect, it } from 'vitest';
import {
  DAILY_GOAL,
  currentStreakLabel,
  daysBetween,
  summarizeStreak,
} from './streak';

const d = (...days: string[]) => days.map((day) => ({ day, count: 1 }));

describe('summarizeStreak', () => {
  it('is empty with no history', () => {
    expect(summarizeStreak([], '2026-10-05')).toEqual({
      current: 0,
      longest: 0,
      returning: false,
      todayCount: 0,
      goalMet: false,
    });
  });

  it('counts consecutive days', () => {
    const s = summarizeStreak(
      d('2026-10-03', '2026-10-04', '2026-10-05'),
      '2026-10-05',
    );
    expect(s).toMatchObject({ current: 3, longest: 3, returning: false });
  });

  it('forgives a single quiet day between active days', () => {
    const s = summarizeStreak(
      d('2026-10-01', '2026-10-03', '2026-10-05'),
      '2026-10-05',
    );
    expect(s).toMatchObject({ current: 3, longest: 3 });
  });

  it('two quiet days start a new run and keep the longest', () => {
    const s = summarizeStreak(
      d('2026-10-01', '2026-10-02', '2026-10-03', '2026-10-06'),
      '2026-10-06',
    );
    expect(s).toMatchObject({ current: 1, longest: 3, returning: true });
  });

  it('stays alive when today is empty but yesterday was active', () => {
    const s = summarizeStreak(d('2026-10-03', '2026-10-04'), '2026-10-05');
    expect(s).toMatchObject({ current: 2, returning: false, todayCount: 0 });
  });

  it('stays alive when only the day before yesterday was active', () => {
    expect(
      summarizeStreak(d('2026-10-02', '2026-10-03'), '2026-10-05'),
    ).toMatchObject({ current: 2, returning: false });
  });

  it('is returning when today and both previous days are empty', () => {
    const s = summarizeStreak(d('2026-10-01', '2026-10-02'), '2026-10-05');
    expect(s).toMatchObject({ current: 0, longest: 2, returning: true });
  });

  it('ignores days with a zero count and days after today', () => {
    const s = summarizeStreak(
      [
        { day: '2026-10-04', count: 0 },
        { day: '2026-10-09', count: 4 },
      ],
      '2026-10-05',
    );
    expect(s).toMatchObject({ current: 0, longest: 0, returning: false });
  });

  it('is unaffected by a DST transition week', () => {
    // US spring forward 2026-03-08 and fall back 2026-11-01.
    expect(
      summarizeStreak(
        d('2026-03-07', '2026-03-08', '2026-03-09', '2026-03-10'),
        '2026-03-10',
      ).current,
    ).toBe(4);
    expect(
      summarizeStreak(d('2026-10-30', '2026-11-01', '2026-11-02'), '2026-11-02')
        .current,
    ).toBe(3);
    expect(daysBetween('2026-03-07', '2026-03-09')).toBe(2);
    expect(daysBetween('2026-10-31', '2026-11-02')).toBe(2);
  });

  it('reports the daily goal count', () => {
    expect(DAILY_GOAL).toBe(10);
    expect(
      summarizeStreak([{ day: '2026-10-05', count: 9 }], '2026-10-05'),
    ).toMatchObject({ todayCount: 9, goalMet: false });
    expect(
      summarizeStreak([{ day: '2026-10-05', count: 10 }], '2026-10-05'),
    ).toMatchObject({ todayCount: 10, goalMet: true });
  });
});

describe('currentStreakLabel', () => {
  it('never says "0 days" to a returning or new student', () => {
    for (const history of [d('2026-10-01'), []]) {
      const label = currentStreakLabel(summarizeStreak(history, '2026-10-05'));
      expect(label).toEqual({
        text: 'Starts with your next answer',
        isCount: false,
      });
    }
    expect(
      currentStreakLabel(summarizeStreak(d('2026-10-05'), '2026-10-05')),
    ).toEqual({ text: '1 day', isCount: true });
  });
});
