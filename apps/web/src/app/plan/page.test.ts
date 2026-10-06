import { describe, expect, it } from 'vitest';
import { buildCourseSchedule } from '@/lib/plan';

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
          mastered: false,
          mastery: 0.25,
        },
        {
          id: '1.2',
          title: 'Water and Life',
          unit: 1,
          unitTitle: 'Chemistry of Life',
          mastered: false,
          mastery: 0,
        },
        {
          id: '2.1',
          title: 'Started weak topic',
          unit: 2,
          unitTitle: 'Cell Structure',
          mastered: false,
          started: true,
          mastery: 0,
        },
        {
          id: '3.1',
          title: 'Mastered topic',
          unit: 3,
          unitTitle: 'Cellular Energetics',
          mastered: true,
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
    expect(mocks[0]?.date).toEqual(new Date(2026, 9, 19));
    expect(mocks.at(-1)?.date).toEqual(new Date(2027, 3, 26));
  });
});
