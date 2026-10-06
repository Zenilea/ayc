import { describe, expect, it } from 'vitest';
import { loadCourses } from '@ayc/content';
import {
  buildStudySchedule,
  DAILY_MINUTES_BUDGET,
  fitPlanItemsToDailyBudget,
  groupPlanItemsByDate,
  makeCoursePlan,
  MAX_PUSH_FORWARD_DAYS,
  orderPlanTopics,
  planItemTitle,
  type PlanTopic,
} from './plan';

const topics: PlanTopic[] = [
  {
    id: '1.1',
    title: 'Low unit first',
    unit: 1,
    unitTitle: 'One',
    started: false,
    mastery: 0,
  },
  {
    id: '2.1',
    title: 'High unit first',
    unit: 2,
    unitTitle: 'Two',
    started: false,
    mastery: 0,
  },
  {
    id: '2.2',
    title: 'High unit second',
    unit: 2,
    unitTitle: 'Two',
    started: true,
    mastery: 0.5,
  },
  {
    id: '3.1',
    title: 'Done',
    unit: 3,
    unitTitle: 'Three',
    started: true,
    mastery: 1,
  },
];

describe('study plan', () => {
  it('keeps new topics in curriculum order and marks earlier work to revisit', async () => {
    const courses = await loadCourses();
    const biology = courses.find((course) => course.slug === 'biology')!;
    const scheduled = buildStudySchedule(
      [
        {
          course: biology,
          topics: [
            { ...topics[0]!, id: '1.1', started: false },
            { ...topics[0]!, id: '1.2', started: true, mastery: 0.5 },
            { ...topics[1]!, id: '2.1', started: false },
            { ...topics[1]!, id: '3.1', unit: 3, started: false },
          ],
          flashcards: { newCount: 0, dueCount: 0 },
        },
      ],
      0,
      new Date(2027, 3, 10),
    ).filter((item) => item.kind === 'Learn');
    const newTopics = scheduled.filter((item) => !item.isRevisit);

    expect(newTopics.map((item) => item.topicId)).toEqual([
      '1.1',
      '2.1',
      '3.1',
    ]);
    expect(newTopics.map((item) => item.date.getTime())).toEqual(
      [...newTopics.map((item) => item.date.getTime())].sort(),
    );
    expect(scheduled.find((item) => item.topicId === '1.2')?.isRevisit).toBe(
      true,
    );
    expect(planItemTitle({ title: 'Cell structure', isRevisit: true })).toBe(
      'Revisit: Cell structure',
    );
  });

  it('round-robins course topics onto a normal day within its minute budget', async () => {
    const courses = await loadCourses();
    const today = new Date(2026, 9, 6);
    const schedule = buildStudySchedule(
      courses.map((course) => ({
        course,
        topics: [
          {
            id: '1.1',
            title: `${course.title} first topic`,
            unit: 1,
            unitTitle: 'Unit 1',
            started: false,
            mastery: 0,
          },
        ],
        flashcards: { newCount: 20, dueCount: 0 },
      })),
      0,
      today,
    );

    const days = groupPlanItemsByDate(schedule);
    expect(schedule.filter((item) => item.kind === 'Learn')).toHaveLength(4);
    const normalDay = days.find(
      (day) => day.date.toDateString() === today.toDateString(),
    );
    expect(
      normalDay?.items
        .filter((item) => item.kind === 'Learn')
        .map((item) => item.course),
    ).toEqual(courses.map((course) => course.title).sort());
    expect(normalDay?.estimatedMinutes).toBeLessThanOrEqual(
      DAILY_MINUTES_BUDGET,
    );
    expect(
      days.every(
        (day) =>
          day.items.some((item) => item.kind === 'Mock exam') ||
          day.estimatedMinutes <= DAILY_MINUTES_BUDGET,
      ),
    ).toBe(true);
    expect(days.length).toBeGreaterThan(1);
  });

  it('orders topics by curriculum unit, then numeric topic id', () => {
    const shuffled: PlanTopic[] = [
      {
        id: '6.2',
        title: 'Later',
        unit: 6,
        unitTitle: 'Later unit',
        started: false,
        mastery: 0,
      },
      {
        id: '1.10',
        title: 'Tenth',
        unit: 1,
        unitTitle: 'First unit',
        started: false,
        mastery: 0,
      },
      {
        id: '1.2',
        title: 'Second',
        unit: 1,
        unitTitle: 'First unit',
        started: false,
        mastery: 0,
      },
    ];
    expect(orderPlanTopics(shuffled).map((topic) => topic.id)).toEqual([
      '1.2',
      '1.10',
      '6.2',
    ]);
  });

  it('schedules unit 1 before a heavier unit 6', () => {
    const calculusLike: PlanTopic[] = [
      {
        id: '6.1',
        title: 'Integration',
        unit: 6,
        unitTitle: 'Integration',
        started: false,
        mastery: 0,
      },
      {
        id: '1.1',
        title: 'Limits',
        unit: 1,
        unitTitle: 'Limits',
        started: false,
        mastery: 0,
      },
    ];
    const plan = makeCoursePlan(
      calculusLike,
      '2026-10-20',
      new Date(2026, 9, 5),
    );
    expect(plan.suggested.map((topic) => topic.unit)).toEqual([1, 6]);
  });

  it('keeps unit order when a weak topic is pulled forward', async () => {
    const baseCourse = (await loadCourses()).find(
      (item) => item.slug === 'calculus-bc',
    )!;
    const course = {
      ...baseCourse,
      exam: { ...baseCourse.exam, date: '2026-11-05' },
    };
    const scheduled = buildStudySchedule(
      [
        {
          course,
          topics: [
            {
              ...topics[1]!,
              id: '2.2',
              unit: 2,
              started: true,
              mastery: 0.5,
            },
            { ...topics[0]!, id: '1.2', unit: 1 },
            { ...topics[0]!, id: '1.1', unit: 1 },
          ],
          flashcards: { newCount: 0, dueCount: 0 },
        },
      ],
      0,
      new Date(2026, 9, 6),
    ).filter((item) => item.kind === 'Learn');

    expect(scheduled.map((item) => item.topicId)).toEqual([
      '1.1',
      '1.2',
      '2.2',
    ]);
  });

  it('stops pushing topics at the course exam date and reports the overflow', () => {
    const exam = new Date(2026, 9, 7);
    const items = [
      {
        date: new Date(2026, 9, 6),
        course: 'AP Biology',
        title: 'Take a mock exam',
        detail: 'Timed practice',
        href: '/c/biology/mock-exam',
        kind: 'Mock exam' as const,
        estimatedMinutes: DAILY_MINUTES_BUDGET,
      },
      {
        date: new Date(2026, 9, 7),
        course: 'AP Biology',
        title: 'Take another mock exam',
        detail: 'Timed practice',
        href: '/c/biology/mock-exam',
        kind: 'Mock exam' as const,
        estimatedMinutes: DAILY_MINUTES_BUDGET,
      },
      {
        date: new Date(2026, 9, 6),
        course: 'AP Biology',
        topicId: '1.1',
        title: 'Cell structure',
        detail: 'Unit 1',
        href: '/c/biology/u/1/t/1.1',
        kind: 'Learn' as const,
        estimatedMinutes: 20,
      },
    ];

    const result = fitPlanItemsToDailyBudget(
      items,
      new Map([['AP Biology', exam]]),
      new Date(2026, 9, 6),
    );

    expect(
      result.filter((item) => item.kind === 'Learn').map((item) => item.date),
    ).toEqual([]);
    expect(result.find((item) => item.kind === 'Unscheduled')?.title).toBe(
      '1 topic does not fit before the exam',
    );
    expect(
      result.every((item) => item.kind === 'Unscheduled' || item.date <= exam),
    ).toBe(true);
  });

  it('has a finite push-forward limit and reports work that reaches it', () => {
    const start = new Date(2026, 0, 1);
    const blockedDays = Array.from(
      { length: MAX_PUSH_FORWARD_DAYS + 1 },
      (_, index) => {
        const date = new Date(start);
        date.setDate(date.getDate() + index);
        return {
          date,
          course: 'AP Biology',
          title: 'Take a mock exam',
          detail: 'Timed practice',
          href: '/c/biology/mock-exam',
          kind: 'Mock exam' as const,
          estimatedMinutes: DAILY_MINUTES_BUDGET,
        };
      },
    );
    const topic = {
      ...blockedDays[0]!,
      topicId: '1.1',
      title: 'Cell structure',
      href: '/c/biology/u/1/t/1.1',
      kind: 'Learn' as const,
      estimatedMinutes: 20,
    };

    const result = fitPlanItemsToDailyBudget(
      [...blockedDays, topic],
      new Map(),
    );

    expect(result.filter((item) => item.kind === 'Mock exam')).toHaveLength(
      MAX_PUSH_FORWARD_DAYS + 1,
    );
    expect(result.some((item) => item.kind === 'Unscheduled')).toBe(true);
  });

  it('spreads topics across the study window and gives this week its share', () => {
    const plan = makeCoursePlan(topics, '2026-11-04', new Date(2026, 9, 5));
    expect(plan.daysLeft).toBe(30);
    expect(plan.status).toBe('on-track');
    expect(plan.mastered).toBe(1);
    expect(plan.suggested.map((topic) => topic.id)).toEqual(['1.1', '2.1']);
    expect(plan.suggested[0]?.suggestedDay).toBe(0);
  });

  it('marks a packed schedule as behind while evenly assigning its topics', () => {
    const many = Array.from({ length: 20 }, (_, index): PlanTopic => ({
      id: `1.${index + 1}`,
      title: `Topic ${index + 1}`,
      unit: 1,
      unitTitle: 'One',
      started: false,
      mastery: 0,
    }));
    const plan = makeCoursePlan(many, '2026-10-20', new Date(2026, 9, 5));
    expect(plan.status).toBe('behind');
    expect(plan.studyDays).toBe(1);
    expect(plan.suggested).toHaveLength(20);
  });

  it('switches to review inside the final 14 days and points to weakest topics', () => {
    const plan = makeCoursePlan(
      topics.map((topic, index) => ({ ...topic, mastery: index / 4 })),
      '2026-10-18',
      new Date(2026, 9, 5),
    );
    expect(plan.status).toBe('review');
    expect(plan.suggested).toEqual([]);
    expect(plan.weakest[0]?.id).toBe('1.1');
  });

  it('reports completion when every topic has full mastery', () => {
    const plan = makeCoursePlan(
      topics.map((topic) => ({ ...topic, mastery: 1 })),
      '2026-12-01',
      new Date(2026, 9, 5),
    );
    expect(plan.status).toBe('complete');
    expect(plan.mastered).toBe(topics.length);
    expect(plan.suggested).toEqual([]);
    expect(plan.weakest).toEqual([]);
  });
});
