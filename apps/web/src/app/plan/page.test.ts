import { describe, expect, it } from 'vitest';
import {
  buildCourseSchedule,
  groupPlanItemsByDate,
  MAX_TOPICS_PER_COURSE_PER_DAY,
  MINUTES_PER_TOPIC,
  mockExamDates,
} from '@/lib/plan';

describe('study plan page schedule', () => {
  it('paces work, keeps weak started topics, and schedules dated mock exams', () => {
    const today = new Date(2026, 9, 5);
    const items = buildCourseSchedule(
      { slug: 'biology', title: 'AP Biology', examDate: '2027-05-03' },
      [
        {
          id: '1.1',
          title: 'Paced topic',
          unit: 1,
          unitTitle: 'Chemistry of Life',
          started: false,
          mastery: 0.25,
        },
        {
          id: '1.2',
          title: 'Water and Life',
          unit: 1,
          unitTitle: 'Chemistry of Life',
          started: false,
          mastery: 0,
        },
        {
          id: '2.1',
          title: 'Started weak topic',
          unit: 2,
          unitTitle: 'Cell Structure',
          started: true,
          mastery: 0,
        },
        {
          id: '3.1',
          title: 'Mastered topic',
          unit: 3,
          unitTitle: 'Cellular Energetics',
          started: true,
          mastery: 1,
        },
      ],
      today,
    );
    const learning = items.filter((item) => item.kind === 'Learn');
    const mocks = items.filter((item) => item.kind === 'Mock exam');

    expect(learning).toHaveLength(2);
    expect(learning.map((item) => item.title)).toContain('Paced topic');
    expect(learning.map((item) => item.title)).toContain('Started weak topic');
    expect(learning.map((item) => item.title)).not.toContain('Mastered topic');
    expect(learning[0]?.date).toEqual(new Date(2026, 9, 5));
    expect(learning.find((item) => item.topicId === '2.1')?.date).toEqual(
      new Date(2026, 9, 5),
    );
    expect(mocks.length).toBeGreaterThan(1);
    expect(mocks[0]?.date).toEqual(new Date(2026, 9, 12));
    expect(mocks.at(-1)?.date).toEqual(new Date(2027, 3, 26));
    expect(mocks.every((item) => item.href === '/c/biology/mock-exam')).toBe(
      true,
    );
  });

  it('keeps exam-anchored mock dates stable across adjacent days', () => {
    const today = new Date(2026, 9, 5);
    const tomorrow = new Date(2026, 9, 6);
    expect(
      mockExamDates('2027-05-03', today).map((date) => date.toDateString()),
    ).toEqual(
      mockExamDates('2027-05-03', tomorrow).map((date) => date.toDateString()),
    );
  });

  it('spreads overdue and returning topics under the daily course cap', () => {
    const topics = Array.from({ length: 9 }, (_, index) => ({
      id: `1.${index + 1}`,
      title: `Topic ${index + 1}`,
      unit: 1,
      unitTitle: 'One',
      started: true,
      mastery: index / 20,
    }));
    const items = buildCourseSchedule(
      { slug: 'biology', title: 'AP Biology', examDate: '2027-05-03' },
      topics,
      new Date(2026, 9, 5),
    ).filter((item) => item.kind === 'Learn');
    const counts = new Map<string, number>();
    for (const item of items) {
      const key = item.date.toDateString();
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(
      MAX_TOPICS_PER_COURSE_PER_DAY,
    );
    expect(new Set(items.map((item) => item.date.toDateString())).size).toBe(5);
  });

  it('adds the item estimates into a daily study time', () => {
    const items = buildCourseSchedule(
      { slug: 'biology', title: 'AP Biology', examDate: '2027-05-03' },
      [
        {
          id: '1.1',
          title: 'First topic',
          unit: 1,
          unitTitle: 'One',
          started: false,
          mastery: 0,
        },
      ],
      new Date(2026, 9, 5),
    ).filter((item) => item.kind === 'Learn');
    const [day] = groupPlanItemsByDate(items);
    expect(day?.estimatedMinutes).toBe(MINUTES_PER_TOPIC);
  });
});
