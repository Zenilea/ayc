export type PlanTopic = {
  id: string;
  title: string;
  unit: number;
  unitTitle: string;
  mastered: boolean;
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
