export type PlanTopic = {
  id: string;
  title: string;
  unit: number;
  unitTitle: string;
  examWeight?: string;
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

/** Returns the midpoint of a range such as "8-11%" or "8–11%". */
export function examWeightMidpoint(weight: string | undefined): number {
  if (!weight) return 0;
  const values = [...weight.matchAll(/\d+(?:\.\d+)?/g)].map((match) => Number(match[0]));
  if (values.length === 0) return 0;
  return values.length === 1 ? values[0]! : (values[0]! + values[1]!) / 2;
}

/** Sort units by exam weight, then retain authored topic order within each unit. */
export function orderPlanTopics(topics: readonly PlanTopic[]): PlanTopic[] {
  const weights = new Map<number, number>();
  for (const topic of topics) weights.set(topic.unit, examWeightMidpoint(topic.examWeight));
  return [...topics].sort((a, b) => weights.get(b.unit)! - weights.get(a.unit)!
    || a.unit - b.unit
    || a.id.localeCompare(b.id, undefined, { numeric: true }));
}

/** Pure study schedule; `today` is explicit so callers and tests control the date. */
export function makeCoursePlan(topics: readonly PlanTopic[], examDate: string, today: Date): CoursePlan {
  const daysLeft = daysToExam(examDate, today);
  const ordered = orderPlanTopics(topics);
  const mastered = ordered.filter((topic) => topic.mastered).length;
  const remaining = ordered.filter((topic) => !topic.mastered);
  const studyDays = Math.max(0, daysLeft - 14);
  const weakest = [...remaining].sort((a, b) => (a.mastery ?? 0) - (b.mastery ?? 0));
  if (daysLeft < 14) {
    return { daysLeft, mastered, total: ordered.length, status: 'review', suggested: [], weakest: weakest.slice(0, 5), studyDays };
  }
  if (remaining.length === 0) {
    return { daysLeft, mastered, total: ordered.length, status: 'complete', suggested: [], weakest: [], studyDays };
  }
  const scheduled = remaining.map((topic, index) => ({
    ...topic,
    suggestedDay: studyDays === 0 ? 0 : Math.floor(index * studyDays / remaining.length),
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
