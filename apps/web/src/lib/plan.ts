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
export const MINUTES_PER_TEN_FLASHCARDS = 8;
export const MINUTES_PER_MOCK_EXAM = 90;
export const MINUTES_PER_REVIEW_QUESTION = 4;
export const FLASHCARDS_PER_ESTIMATE = 10;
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
  kind: 'Learn' | 'Mock exam' | 'Flashcards' | 'Review';
  estimatedMinutes: number;
};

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
  course: { slug: string; title: string; examDate: string },
  topics: readonly PlanTopic[],
  today: Date,
): ScheduledPlanItem[] {
  const plan = makeCoursePlan(topics, course.examDate, today);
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
    };
  });
  for (const date of mockExamDates(course.examDate, today)) {
    items.push({
      date,
      course: course.title,
      title: 'Take a mock exam',
      detail: 'Practice under timed conditions',
      href: `/c/${course.slug}/mock-exam`,
      kind: 'Mock exam',
      estimatedMinutes: MINUTES_PER_MOCK_EXAM,
    });
  }
  return items;
}

function spreadTopicsAcrossDays(topics: readonly PlannedTopic[]) {
  const dailyCounts = new Map<number, number>();
  return [...topics]
    .sort(
      (a, b) =>
        a.suggestedDay - b.suggestedDay ||
        Number(b.started) - Number(a.started) ||
        a.mastery - b.mastery ||
        a.unit - b.unit ||
        a.id.localeCompare(b.id, undefined, { numeric: true }),
    )
    .map((topic) => {
      let suggestedDay = topic.suggestedDay;
      while (
        (dailyCounts.get(suggestedDay) ?? 0) >= MAX_TOPICS_PER_COURSE_PER_DAY
      ) {
        suggestedDay += 1;
      }
      dailyCounts.set(suggestedDay, (dailyCounts.get(suggestedDay) ?? 0) + 1);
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
  const [year, month, day] = examDate.split('-').map(Number) as [
    number,
    number,
    number,
  ];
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
