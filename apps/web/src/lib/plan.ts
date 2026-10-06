import { parseDay } from '@ayc/content';
import type { Course } from '@ayc/content';
import { mockExamSpec } from './mock-exam';
import { pluralize } from './plural';
import {
  FLASHCARDS_PER_ESTIMATE,
  fitPlanItemsToDailyBudget,
  MINUTES_PER_REVIEW_QUESTION,
  MINUTES_PER_TEN_FLASHCARDS,
} from './plan-budget';

export {
  DAILY_MINUTES_BUDGET,
  FLASHCARDS_PER_ESTIMATE,
  fitPlanItemsToDailyBudget,
  MAX_PUSH_FORWARD_DAYS,
  MINUTES_PER_REVIEW_QUESTION,
  MINUTES_PER_TEN_FLASHCARDS,
} from './plan-budget';

export type PlanTopic = {
  id: string;
  title: string;
  unit: number;
  unitTitle: string;
  started: boolean;
  mastery: number;
};

export type PlannedTopic = PlanTopic & { suggestedDay: number };
export const MAX_TOPICS_PER_COURSE_PER_DAY = 2;
export const MINUTES_PER_TOPIC = 20;
export type CoursePlan = {
  daysLeft: number;
  mastered: number;
  total: number;
  status: 'review' | 'behind' | 'on-track' | 'complete';
  suggested: PlannedTopic[];
  weakest: PlanTopic[];
  studyDays: number;
};

/** Preserve curriculum sequence so later units never precede their prerequisites. */
export function orderPlanTopics(topics: readonly PlanTopic[]): PlanTopic[] {
  return [...topics].sort(
    (a, b) =>
      a.unit - b.unit || a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
}

export type ScheduledPlanItem = {
  date: Date;
  course: string;
  topicId?: string;
  title: string;
  detail: string;
  href: string;
  kind: 'Learn' | 'Mock exam' | 'Flashcards' | 'Review' | 'Unscheduled';
  estimatedMinutes: number;
  reviewQuestionCount?: number;
  flashcardCounts?: { new: number; due: number };
  isRevisit?: boolean;
};

export function planItemTitle(
  item: Pick<ScheduledPlanItem, 'title' | 'isRevisit'>,
) {
  return item.isRevisit ? `Revisit: ${item.title}` : item.title;
}

export function groupPlanItemsByDate(items: readonly ScheduledPlanItem[]) {
  const days = new Map<string, { date: Date; items: ScheduledPlanItem[] }>();
  for (const item of items) {
    const key = `${item.date.getFullYear()}-${item.date.getMonth()}-${item.date.getDate()}`;
    const day = days.get(key) ?? { date: item.date, items: [] };
    day.items.push(item);
    days.set(key, day);
  }
  return [...days.values()].map((day) => ({
    ...day,
    estimatedMinutes: day.items.reduce(
      (total, item) => total + item.estimatedMinutes,
      0,
    ),
  }));
}

/** Place course work on paced days and mocks on dates that do not move on reload. */
export function buildCourseSchedule(
  course: Course,
  topics: readonly PlanTopic[],
  today: Date,
): ScheduledPlanItem[] {
  const plan = makeCoursePlan(topics, course.exam.date, today);
  const weakTopicIds = new Set(
    topics
      .filter((topic) => topic.started && topic.mastery < 1)
      .map((topic) => topic.id),
  );
  const scheduledTopics = spreadTopicsAcrossDays(
    plan.status === 'review'
      ? plan.weakest.map((topic) => ({ ...topic, suggestedDay: 0 }))
      : includeWeakStartedTopics(topics, plan.suggested),
  );
  const items: ScheduledPlanItem[] = scheduledTopics.map((topic) => {
    const date = calendarDay(today);
    date.setDate(date.getDate() + topic.suggestedDay);
    return {
      date,
      course: course.title,
      topicId: topic.id,
      title: topic.title,
      detail: `Unit ${topic.unit}`,
      href: `/c/${course.slug}/u/${topic.unit}/t/${topic.id}`,
      kind: 'Learn' as const,
      estimatedMinutes: MINUTES_PER_TOPIC,
      isRevisit: weakTopicIds.has(topic.id),
    };
  });
  const dates = mockExamDates(course.exam.date, today);
  const [examYear, examMonth, examDay] = parseDay(course.exam.date);
  const exam = new Date(examYear, examMonth - 1, examDay);
  for (const date of dates) {
    const daysUntilExam = Math.round(
      (exam.getTime() - date.getTime()) / 86_400_000,
    );
    const length = daysUntilExam <= 30 ? 'full' : 'half';
    items.push({
      date,
      course: course.title,
      title: 'Take a mock exam',
      detail: 'Practice under timed conditions',
      href: `/c/${course.slug}/mock-exam`,
      kind: 'Mock exam',
      estimatedMinutes: mockExamSpec(course, length).totalMinutes,
    });
  }
  return items;
}

/** Build the shared schedule so the plan page and Home use identical pacing. */
export function buildStudySchedule(
  courses: readonly {
    course: Course;
    topics: readonly PlanTopic[];
    flashcards: { newCount: number; dueCount: number };
  }[],
  missedQuestionCount: number,
  today: Date,
): ScheduledPlanItem[] {
  const examDates = new Map(
    courses.map(({ course }) => {
      const [year, month, day] = parseDay(course.exam.date);
      return [course.title, new Date(year, month - 1, day)] as const;
    }),
  );
  const items = courses.flatMap(({ course, topics, flashcards }) => {
    const scheduled = buildCourseSchedule(course, topics, today);
    const cardCount = flashcards.newCount + flashcards.dueCount;
    if (cardCount > 0) {
      scheduled.push({
        date: calendarDay(today),
        course: course.title,
        title: `Review ${pluralize(flashcards.newCount, 'new card')}, ${pluralize(flashcards.dueCount, 'due card')}`,
        detail: 'Study today’s new cards and scheduled reviews',
        href: `/c/${course.slug}/flashcards`,
        kind: 'Flashcards',
        estimatedMinutes: Math.ceil(
          (cardCount / FLASHCARDS_PER_ESTIMATE) * MINUTES_PER_TEN_FLASHCARDS,
        ),
        flashcardCounts: {
          new: flashcards.newCount,
          due: flashcards.dueCount,
        },
      });
    }
    return scheduled;
  });
  if (missedQuestionCount > 0) {
    items.push({
      date: calendarDay(today),
      course: 'All courses',
      title: `Review ${pluralize(missedQuestionCount, 'missed question')}`,
      detail: 'Questions ready now',
      href: '/review',
      kind: 'Review',
      estimatedMinutes: missedQuestionCount * MINUTES_PER_REVIEW_QUESTION,
      reviewQuestionCount: missedQuestionCount,
    });
  }
  return fitPlanItemsToDailyBudget(items, examDates, today);
}

function spreadTopicsAcrossDays(topics: readonly PlannedTopic[]) {
  const dailyCounts = new Map<number, number>();
  let previousDay = 0;
  return [...topics]
    .sort(
      (a, b) =>
        a.unit - b.unit ||
        a.id.localeCompare(b.id, undefined, { numeric: true }),
    )
    .map((topic) => {
      let suggestedDay = Math.max(topic.suggestedDay, previousDay);
      while (
        (dailyCounts.get(suggestedDay) ?? 0) >= MAX_TOPICS_PER_COURSE_PER_DAY
      ) {
        suggestedDay += 1;
      }
      dailyCounts.set(suggestedDay, (dailyCounts.get(suggestedDay) ?? 0) + 1);
      previousDay = suggestedDay;
      return { ...topic, suggestedDay };
    });
}

function includeWeakStartedTopics(
  topics: readonly PlanTopic[],
  paced: readonly PlannedTopic[],
): PlannedTopic[] {
  const combined = new Map(paced.map((topic) => [topic.id, topic]));
  const weakStarted = topics
    .filter((topic) => topic.started && topic.mastery < 1)
    .sort((left, right) => left.mastery - right.mastery);
  for (const topic of weakStarted) {
    if (!combined.has(topic.id))
      combined.set(topic.id, { ...topic, suggestedDay: 0 });
  }
  return [...combined.values()].sort(
    (left, right) =>
      left.suggestedDay - right.suggestedDay ||
      left.unit - right.unit ||
      left.id.localeCompare(right.id, undefined, { numeric: true }),
  );
}

/** Anchor mocks to exam day so reloading on a later date never moves them. */
export function mockExamDates(examDate: string, today: Date): Date[] {
  const start = calendarDay(today);
  const [year, month, day] = parseDay(examDate);
  const exam = new Date(year, month - 1, day);
  const dates: Date[] = [];
  const date = new Date(exam);
  date.setDate(date.getDate() - 7);
  while (date >= start) {
    dates.push(new Date(date));
    date.setDate(date.getDate() - 14);
  }
  return dates.sort((a, b) => a.getTime() - b.getTime());
}

function calendarDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Pure study schedule; `today` is explicit so callers and tests control the date. */
export function makeCoursePlan(
  topics: readonly PlanTopic[],
  examDate: string,
  today: Date,
): CoursePlan {
  const daysLeft = daysToExam(examDate, today);
  const ordered = orderPlanTopics(topics);
  const mastered = ordered.filter((topic) => topic.mastery >= 1).length;
  const remaining = ordered.filter((topic) => topic.mastery < 1);
  const studyDays = Math.max(0, daysLeft - 14);
  const weakest = [...remaining].sort((a, b) => a.mastery - b.mastery);
  if (daysLeft < 14) {
    return {
      daysLeft,
      mastered,
      total: ordered.length,
      status: 'review',
      suggested: [],
      weakest: weakest.slice(0, 5),
      studyDays,
    };
  }
  if (remaining.length === 0) {
    return {
      daysLeft,
      mastered,
      total: ordered.length,
      status: 'complete',
      suggested: [],
      weakest: [],
      studyDays,
    };
  }
  const scheduled = remaining.map((topic, index) => ({
    ...topic,
    suggestedDay:
      studyDays === 0 ? 0 : Math.floor((index * studyDays) / remaining.length),
  }));
  return {
    daysLeft,
    mastered,
    total: ordered.length,
    status: remaining.length > studyDays ? 'behind' : 'on-track',
    suggested: scheduled.filter((topic) => topic.suggestedDay < 7),
    weakest,
    studyDays,
  };
}
import { daysToExam } from './exam';
