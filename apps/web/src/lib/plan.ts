export type PlanTopic = {
  id: string;
  title: string;
  unit: number;
  unitTitle: string;
  mastered: boolean;
  started?: boolean;
  mastery?: number;
};

export type PlannedTopic = PlanTopic & { suggestedDay: number };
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
};

/** Place course work on paced days and mocks on dates that do not move on reload. */
export function buildCourseSchedule(
  course: { slug: string; title: string; examDate: string },
  topics: readonly PlanTopic[],
  today: Date,
): ScheduledPlanItem[] {
  const plan = makeCoursePlan(topics, course.examDate, today);
  const scheduledTopics =
    plan.status === 'review'
      ? plan.weakest.map((topic) => ({ ...topic, suggestedDay: 0 }))
      : includeWeakStartedTopics(topics, plan.suggested);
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
    });
  }
  return items;
}

function includeWeakStartedTopics(
  topics: readonly PlanTopic[],
  paced: readonly PlannedTopic[],
): PlannedTopic[] {
  const combined = new Map(paced.map((topic) => [topic.id, topic]));
  const weakStarted = topics
    .filter((topic) => topic.started && !topic.mastered)
    .sort((left, right) => (left.mastery ?? 0) - (right.mastery ?? 0));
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

/** A mock every 14 days, with a final session inside the 14-day review buffer. */
export function mockExamDates(examDate: string, today: Date): Date[] {
  const start = calendarDay(today);
  const [year, month, day] = examDate.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const exam = new Date(year, month - 1, day);
  const finalReviewStart = new Date(exam);
  finalReviewStart.setDate(finalReviewStart.getDate() - 14);
  const finalMock = new Date(exam);
  finalMock.setDate(finalMock.getDate() - 7);
  const dates: Date[] = [];
  for (const date = new Date(start); date < finalReviewStart;) {
    date.setDate(date.getDate() + 14);
    if (date < finalReviewStart) dates.push(new Date(date));
  }
  if (finalMock >= start && !dates.some((date) => sameDay(date, finalMock))) {
    dates.push(finalMock);
  }
  return dates;
}

function calendarDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function sameDay(left: Date, right: Date) {
  return left.toDateString() === right.toDateString();
}

/** Pure study schedule; `today` is explicit so callers and tests control the date. */
export function makeCoursePlan(
  topics: readonly PlanTopic[],
  examDate: string,
  today: Date,
): CoursePlan {
  const daysLeft = daysToExam(examDate, today);
  const ordered = orderPlanTopics(topics);
  const mastered = ordered.filter((topic) => topic.mastered).length;
  const remaining = ordered.filter((topic) => !topic.mastered);
  const studyDays = Math.max(0, daysLeft - 14);
  const weakest = [...remaining].sort(
    (a, b) => (a.mastery ?? 0) - (b.mastery ?? 0),
  );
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
