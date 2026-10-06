import {
  getCourseTopics,
  getQuestions,
  unitOf,
  type Course,
  type Topic,
} from '@ayc/content';
import { courseLatestAttempts, startedTopicIds, type AycDb } from '@ayc/db';

/** `value` is mastery (0 to 100); `started` counts topics with any answer. */
export type UnitProgress = {
  unit: number;
  started: number;
  total: number;
  value: number;
};

export type TopicProgress = {
  topicId: string;
  unit: number;
  started: boolean;
  mastery: number;
};

/**
 * Topic mastery: distinct multiple-choice questions whose latest attempt is correct,
 * divided by the multiple-choice questions in the topic's bank. Free response is
 * excluded because nothing grades it, and ids not in the bank are ignored so a retired
 * question cannot push a topic past 100%.
 */
export function topicMastery(
  mcqIds: readonly string[],
  correctIds: ReadonlySet<string>,
): number {
  const bank = new Set(mcqIds);
  if (bank.size === 0) return 0;
  let right = 0;
  for (const id of bank) if (correctIds.has(id)) right += 1;
  return Math.min(1, right / bank.size);
}

/** Unit ring value is the mean topic mastery; untouched topics count as zero. */
export function unitMasteryPercent(topicMasteries: readonly number[]): number {
  if (topicMasteries.length === 0) return 0;
  const mean =
    topicMasteries.reduce((sum, value) => sum + value, 0) /
    topicMasteries.length;
  return Math.round(mean * 100);
}

export const masteryExplanation =
  "Mastery: questions answered correctly out of the topic's question bank.";

/** Read each topic's start state and mastery from the same database snapshot. */
export async function courseTopicProgress(
  course: Course,
  userId: string,
  topics?: readonly Topic[],
  database?: AycDb,
): Promise<TopicProgress[]> {
  const courseTopics = topics ?? (await getCourseTopics(course));
  const [startedIds, latest] = await Promise.all([
    startedTopicIds(userId, course.slug, database),
    courseLatestAttempts(userId, course.slug, database),
  ]);
  const correctByTopic = new Map<string, Set<string>>();
  for (const attempt of latest) {
    if (attempt.correct !== true) continue;
    const ids = correctByTopic.get(attempt.topicId) ?? new Set<string>();
    ids.add(attempt.questionId);
    correctByTopic.set(attempt.topicId, ids);
  }
  const started = new Set(startedIds);
  return Promise.all(
    courseTopics.map(async (topic) => {
      const bank = (await getQuestions(course, topic.id))
        .filter((question) => question.kind === 'mcq')
        .map((question) => question.id);
      return {
        topicId: topic.id,
        unit: unitOf(topic.id),
        started: started.has(topic.id),
        mastery: topicMastery(bank, correctByTopic.get(topic.id) ?? new Set()),
      };
    }),
  );
}

/** Total topics with answers, counted only among the course's authored topics. */
export function startedTopicCount(progress: readonly TopicProgress[]): number {
  return progress.reduce((count, topic) => count + Number(topic.started), 0);
}

/** Course mastery is the mean of the same per-topic measure used by unit rings. */
export function courseMasteryPercent(
  progress: readonly TopicProgress[],
): number {
  return unitMasteryPercent(progress.map((topic) => topic.mastery));
}

/** Reduce the shared per-topic progress into the unit rows shown by UnitPath. */
export function unitProgressFromTopics(
  course: Course,
  progress: readonly TopicProgress[],
): UnitProgress[] {
  const byUnit = new Map<number, TopicProgress[]>();
  for (const topic of progress) {
    const topics = byUnit.get(topic.unit) ?? [];
    topics.push(topic);
    byUnit.set(topic.unit, topics);
  }
  return course.units.map((unit) => {
    const topics = byUnit.get(unit.number) ?? [];
    return {
      unit: unit.number,
      started: startedTopicCount(topics),
      total: topics.length,
      value: unitMasteryPercent(topics.map((topic) => topic.mastery)),
    };
  });
}
