import { pluralize } from './plural';
import type { ScheduledPlanItem } from './plan';

export const DAILY_MINUTES_BUDGET = 90;
export const MINUTES_PER_TEN_FLASHCARDS = 8;
export const MINUTES_PER_REVIEW_QUESTION = 4;
export const FLASHCARDS_PER_ESTIMATE = 10;
export const MAX_PUSH_FORWARD_DAYS = 365;

/** Keep fixed mock dates and move other work forward until each day fits. */
export function fitPlanItemsToDailyBudget(
  items: readonly ScheduledPlanItem[],
  examDates: ReadonlyMap<string, Date> = new Map(),
  reportDate?: Date,
): ScheduledPlanItem[] {
  const ordered = items
    .flatMap(splitOversizedItem)
    .sort(
      (a, b) =>
        a.date.getTime() - b.date.getTime() ||
        itemPriority(a.kind) - itemPriority(b.kind) ||
        a.course.localeCompare(b.course),
    );
  const paced = roundRobinByCourse(ordered);
  const minutesByDay = new Map<string, number>();
  const mocks = ordered.filter((item) => item.kind === 'Mock exam');
  const output: ScheduledPlanItem[] = [...mocks];
  const unfitted = new Map<string, ScheduledPlanItem[]>();
  for (const mock of mocks) {
    const key = dayKey(mock.date);
    minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + mock.estimatedMinutes);
  }

  for (const item of paced.filter((entry) => entry.kind !== 'Mock exam')) {
    const date = calendarDay(item.date);
    const examDate = examDates.get(item.course);
    let pushedDays = 0;
    while (
      canPushItem(date, item, minutesByDay, examDate) &&
      pushedDays < MAX_PUSH_FORWARD_DAYS
    ) {
      date.setDate(date.getDate() + 1);
      pushedDays += 1;
    }
    const afterExam = examDate && date > calendarDay(examDate);
    const stillOverBudget = isOverDailyBudget(date, item, minutesByDay);
    if (afterExam || stillOverBudget) {
      const courseItems = unfitted.get(item.course) ?? [];
      courseItems.push(item);
      unfitted.set(item.course, courseItems);
      continue;
    }
    const key = dayKey(date);
    minutesByDay.set(key, (minutesByDay.get(key) ?? 0) + item.estimatedMinutes);
    output.push({ ...item, date });
  }
  addUnscheduledReports(output, unfitted, reportDate);
  return output.sort((a, b) => a.date.getTime() - b.date.getTime());
}

function addUnscheduledReports(
  output: ScheduledPlanItem[],
  unfitted: ReadonlyMap<string, ScheduledPlanItem[]>,
  reportDate?: Date,
) {
  for (const [course, missed] of unfitted) {
    const example = missed[0]!;
    const allTopics = missed.every((item) => item.kind === 'Learn');
    output.push({
      date: calendarDay(reportDate ?? example.date),
      course,
      title: allTopics
        ? `${missed.length} ${missed.length === 1 ? 'topic does' : 'topics do'} not fit before the exam`
        : 'Some study work does not fit the schedule',
      detail: allTopics ? 'Review your study plan' : 'Check your study plan',
      href: example.href.split('/').slice(0, 3).join('/'),
      kind: 'Unscheduled',
      estimatedMinutes: 0,
    });
  }
}

function canPushItem(
  date: Date,
  item: ScheduledPlanItem,
  minutesByDay: ReadonlyMap<string, number>,
  examDate?: Date | null,
): boolean {
  return (
    isOverDailyBudget(date, item, minutesByDay) &&
    (!examDate || date < calendarDay(examDate))
  );
}

function isOverDailyBudget(
  date: Date,
  item: ScheduledPlanItem,
  minutesByDay: ReadonlyMap<string, number>,
): boolean {
  return (
    (minutesByDay.get(dayKey(date)) ?? 0) + item.estimatedMinutes >
    DAILY_MINUTES_BUDGET
  );
}

function roundRobinByCourse(items: readonly ScheduledPlanItem[]) {
  const itemsByDay = new Map<string, ScheduledPlanItem[]>();
  for (const item of items) {
    const key = dayKey(item.date);
    const dayItems = itemsByDay.get(key) ?? [];
    dayItems.push(item);
    itemsByDay.set(key, dayItems);
  }
  return [...itemsByDay.values()].flatMap(roundRobinDay);
}

function roundRobinDay(items: readonly ScheduledPlanItem[]) {
  const byCourse = new Map<string, ScheduledPlanItem[]>();
  for (const item of items) {
    if (item.kind === 'Mock exam') continue;
    const courseItems = byCourse.get(item.course) ?? [];
    courseItems.push(item);
    byCourse.set(item.course, courseItems);
  }
  const queues = [...byCourse.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, courseItems]) => courseItems);
  const output: ScheduledPlanItem[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const queue of queues) {
      const item = queue.shift();
      if (item) {
        output.push(item);
        added = true;
      }
    }
  }
  return output;
}

function splitOversizedItem(item: ScheduledPlanItem): ScheduledPlanItem[] {
  if (
    item.kind === 'Mock exam' ||
    item.estimatedMinutes <= DAILY_MINUTES_BUDGET
  )
    return [item];
  if (item.kind === 'Review') return splitReviewItem(item);
  if (item.kind === 'Flashcards') return splitFlashcardItem(item);
  return [item];
}

function splitReviewItem(item: ScheduledPlanItem): ScheduledPlanItem[] {
  const count = item.reviewQuestionCount;
  if (!count) return [item];
  const questionsPerSession = Math.floor(
    DAILY_MINUTES_BUDGET / MINUTES_PER_REVIEW_QUESTION,
  );
  let remaining = count;
  const sessions: ScheduledPlanItem[] = [];
  while (remaining > 0) {
    const questions = Math.min(remaining, questionsPerSession);
    sessions.push({
      ...item,
      title: `Review ${pluralize(questions, 'missed question')}`,
      estimatedMinutes: questions * MINUTES_PER_REVIEW_QUESTION,
      reviewQuestionCount: questions,
    });
    remaining -= questions;
  }
  return sessions;
}

function splitFlashcardItem(item: ScheduledPlanItem): ScheduledPlanItem[] {
  if (!item.flashcardCounts) return [item];
  let newCount = item.flashcardCounts.new;
  let dueCount = item.flashcardCounts.due;
  const cardsPerSession = Math.floor(
    (DAILY_MINUTES_BUDGET * FLASHCARDS_PER_ESTIMATE) /
      MINUTES_PER_TEN_FLASHCARDS,
  );
  const sessions: ScheduledPlanItem[] = [];
  while (newCount + dueCount > 0) {
    const due = Math.min(dueCount, cardsPerSession);
    const fresh = Math.min(newCount, cardsPerSession - due);
    const total = due + fresh;
    sessions.push({
      ...item,
      title: `Review ${pluralize(fresh, 'new card')}, ${pluralize(due, 'due card')}`,
      estimatedMinutes: Math.ceil(
        (total / FLASHCARDS_PER_ESTIMATE) * MINUTES_PER_TEN_FLASHCARDS,
      ),
      flashcardCounts: { new: fresh, due },
    });
    dueCount -= due;
    newCount -= fresh;
  }
  return sessions;
}

function dayKey(date: Date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function calendarDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function itemPriority(kind: ScheduledPlanItem['kind']) {
  return { Review: 0, Learn: 1, Flashcards: 2, 'Mock exam': 3, Unscheduled: 4 }[
    kind
  ];
}
