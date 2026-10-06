import { describe, expect, it } from 'vitest';
import { loadCourses } from '@ayc/content';
import { mockExamSpec } from '@/lib/mock-exam';
import {
  buildCourseSchedule,
  DAILY_MINUTES_BUDGET,
  fitPlanItemsToDailyBudget,
  groupPlanItemsByDate,
  MAX_TOPICS_PER_COURSE_PER_DAY,
  MINUTES_PER_TOPIC,
  mockExamDates,
  planItemTitle,
} from '@/lib/plan';

async function courseBySlug(slug: string) {
  const course = (await loadCourses()).find((item) => item.slug === slug);
  if (!course) throw new Error(`Missing course ${slug}`);
  return course;
}

describe('study plan page schedule', () => {
  it('uses a visible revisit label in the plan item name', () => {
    expect(
      planItemTitle({ title: 'Applying the Power Rule', isRevisit: true }),
    ).toBe('Revisit: Applying the Power Rule');
  });

  it('paces work, keeps weak started topics, and schedules spec-length mocks', async () => {
    const today = new Date(2026, 9, 5);
    const biology = await courseBySlug('biology');
    const items = buildCourseSchedule(
      biology,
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
    expect(mocks[0]?.estimatedMinutes).toBe(
      mockExamSpec(biology, 'half').totalMinutes,
    );
    expect(mocks.at(-1)?.estimatedMinutes).toBe(
      mockExamSpec(biology, 'full').totalMinutes,
    );
    expect(mocks.at(-1)?.estimatedMinutes).toBe(180);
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

  it('spreads overdue and returning topics under the per-course topic cap', async () => {
    const topics = Array.from({ length: 9 }, (_, index) => ({
      id: `1.${index + 1}`,
      title: `Topic ${index + 1}`,
      unit: 1,
      unitTitle: 'One',
      started: true,
      mastery: index / 20,
    }));
    const items = buildCourseSchedule(
      await courseBySlug('biology'),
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

  it('adds the item estimates into a daily study time', async () => {
    const items = buildCourseSchedule(
      await courseBySlug('biology'),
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

  it('fits work into the shared daily budget while preserving mock dates', async () => {
    const biology = await courseBySlug('biology');
    const mock = buildCourseSchedule(biology, [], new Date(2026, 9, 5)).find(
      (item) => item.kind === 'Mock exam',
    )!;
    const overflowDate = new Date(2026, 9, 5);
    const fitted = fitPlanItemsToDailyBudget([
      mock,
      {
        date: overflowDate,
        course: biology.title,
        title: 'First topic',
        detail: 'Unit 1',
        href: '/first',
        kind: 'Learn',
        estimatedMinutes: 60,
      },
      {
        date: overflowDate,
        course: biology.title,
        title: 'Flashcards',
        detail: 'New cards',
        href: '/cards',
        kind: 'Flashcards',
        estimatedMinutes: 40,
      },
    ]);
    const byDay = new Map<string, number>();
    for (const item of fitted) {
      const key = item.date.toDateString();
      byDay.set(key, (byDay.get(key) ?? 0) + item.estimatedMinutes);
    }
    for (const [day, minutes] of byDay) {
      const hasMock = fitted.some(
        (item) => item.kind === 'Mock exam' && item.date.toDateString() === day,
      );
      expect(minutes).toBeLessThanOrEqual(
        hasMock
          ? Math.max(DAILY_MINUTES_BUDGET, mock.estimatedMinutes)
          : DAILY_MINUTES_BUDGET,
      );
    }
    expect(fitted.find((item) => item.kind === 'Mock exam')?.date).toEqual(
      mock.date,
    );
    expect(fitted.find((item) => item.title === 'First topic')?.date).toEqual(
      overflowDate,
    );
    expect(fitted.find((item) => item.title === 'Flashcards')?.date).toEqual(
      new Date(2026, 9, 6),
    );
  });

  it('uses the full Psychology duration from the exam specification', async () => {
    const psychology = await courseBySlug('psychology');
    const mock = buildCourseSchedule(psychology, [], new Date(2027, 4, 1)).find(
      (item) => item.kind === 'Mock exam',
    );
    expect(mock?.estimatedMinutes).toBe(
      mockExamSpec(psychology, 'full').totalMinutes,
    );
    expect(mock?.estimatedMinutes).toBe(160);
  });

  it('splits large review and flashcard queues into budget-sized sessions', () => {
    const day = new Date(2026, 9, 5);
    const fitted = fitPlanItemsToDailyBudget([
      {
        date: day,
        course: 'All courses',
        title: 'Review 32 missed questions',
        detail: 'Questions ready now',
        href: '/review',
        kind: 'Review',
        estimatedMinutes: 128,
        reviewQuestionCount: 32,
      },
      {
        date: day,
        course: 'AP Biology',
        title: 'Review 200 new, 160 due flashcards',
        detail: 'Study today’s new cards and scheduled reviews',
        href: '/c/biology/flashcards',
        kind: 'Flashcards',
        estimatedMinutes: 288,
        flashcardCounts: { new: 200, due: 160 },
      },
    ]);
    const byDay = new Map<string, number>();
    for (const item of fitted) {
      const key = item.date.toDateString();
      byDay.set(key, (byDay.get(key) ?? 0) + item.estimatedMinutes);
    }
    expect(Math.max(...byDay.values())).toBeLessThanOrEqual(
      DAILY_MINUTES_BUDGET,
    );
    expect(fitted.filter((item) => item.kind === 'Review')).toHaveLength(2);
    expect(fitted.filter((item) => item.kind === 'Flashcards')).toHaveLength(4);
  });
});
