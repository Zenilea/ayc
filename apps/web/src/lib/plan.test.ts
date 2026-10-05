import { describe, expect, it } from 'vitest';
import { makeCoursePlan, orderPlanTopics, type PlanTopic } from './plan';

const topics: PlanTopic[] = [
  {
    id: '1.1',
    title: 'Low unit first',
    unit: 1,
    unitTitle: 'One',
    mastered: false,
  },
  {
    id: '2.1',
    title: 'High unit first',
    unit: 2,
    unitTitle: 'Two',
    mastered: false,
  },
  {
    id: '2.2',
    title: 'High unit second',
    unit: 2,
    unitTitle: 'Two',
    mastered: false,
  },
  { id: '3.1', title: 'Done', unit: 3, unitTitle: 'Three', mastered: true },
];

describe('study plan', () => {
  it('orders topics by curriculum unit, then numeric topic id', () => {
    const shuffled: PlanTopic[] = [
      {
        id: '6.2',
        title: 'Later',
        unit: 6,
        unitTitle: 'Later unit',
        mastered: false,
      },
      {
        id: '1.10',
        title: 'Tenth',
        unit: 1,
        unitTitle: 'First unit',
        mastered: false,
      },
      {
        id: '1.2',
        title: 'Second',
        unit: 1,
        unitTitle: 'First unit',
        mastered: false,
      },
    ];
    expect(orderPlanTopics(shuffled).map((topic) => topic.id)).toEqual([
      '1.2',
      '1.10',
      '6.2',
    ]);
  });

  it('schedules unit 1 before a heavier unit 6', () => {
    const calculusLike = [
      {
        id: '6.1',
        title: 'Integration',
        unit: 6,
        unitTitle: 'Integration',
        examWeight: '17–20%',
        mastered: false,
      },
      {
        id: '1.1',
        title: 'Limits',
        unit: 1,
        unitTitle: 'Limits',
        examWeight: '4–7%',
        mastered: false,
      },
    ];
    const plan = makeCoursePlan(
      calculusLike,
      '2026-10-20',
      new Date(2026, 9, 5),
    );
    expect(plan.suggested.map((topic) => topic.unit)).toEqual([1, 6]);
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
      mastered: false,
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

  it('reports completion when every topic is mastered', () => {
    const plan = makeCoursePlan(
      topics.map((topic) => ({ ...topic, mastered: true, mastery: 1 })),
      '2026-12-01',
      new Date(2026, 9, 5),
    );
    expect(plan.status).toBe('complete');
    expect(plan.mastered).toBe(topics.length);
    expect(plan.suggested).toEqual([]);
    expect(plan.weakest).toEqual([]);
  });
});
