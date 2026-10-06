import { getQuestions, getTopics, type Course, type Topic } from '@ayc/content';
import {
  courseLatestAttempts,
  ensureUser,
  startedTopicIds,
  type AycDb,
} from '@ayc/db';
import { identity } from './auth';

/** `value` is mastery (0 to 100); `started` counts topics with any answer. */
export type UnitProgress = {
  unit: number;
  started: number;
  total: number;
  value: number;
};

/**
 * Topic mastery: distinct multiple-choice questions whose latest attempt is correct,
 * divided by the multiple-choice questions in the topic's bank, capped at 1. Free
 * response is excluded because nothing grades it, and ids not in the bank are ignored
 * so a retired question cannot push a topic past 100%.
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

/**
 * Unit ring value (0 to 100): the mean topic mastery over every topic in the unit.
 * Untouched topics count as 0, so a unit only reads full once every topic is.
 */
export function unitMasteryPercent(topicMasteries: readonly number[]): number {
  if (topicMasteries.length === 0) return 0;
  const mean =
    topicMasteries.reduce((sum, value) => sum + value, 0) /
    topicMasteries.length;
  return Math.round(mean * 100);
}

export const masteryExplanation =
  "Mastery: questions answered correctly out of the topic's question bank.";

export type TopicProgress = {
  topicId: string;
  started: boolean;
  mastery: number;
};

/** Resolve the shared topic mastery measure for each topic in one course. */
export async function courseTopicProgress(
  course: Course,
  database?: AycDb,
): Promise<TopicProgress[]> {
  const topics = (
    await Promise.all(
      course.units.map((unit) => getTopics(course, unit.number)),
    )
  ).flat();
  return topicProgressFor(course, topics, database);
}

/** Resolve the same mastery measure for a subset, such as one unit's topic list. */
export async function topicProgressFor(
  course: Course,
  topics: readonly Topic[],
  database?: AycDb,
): Promise<TopicProgress[]> {
  const user = await ensureUser(await identity());
  const [startedIds, latest] = await Promise.all([
    startedTopicIds(user.id, course.slug, database),
    courseLatestAttempts(user.id, course.slug, database),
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
    topics.map(async (topic) => {
      const bank = (await getQuestions(course, topic.id))
        .filter((question) => question.kind === 'mcq')
        .map((question) => question.id);
      return {
        topicId: topic.id,
        started: started.has(topic.id),
        mastery: topicMastery(bank, correctByTopic.get(topic.id) ?? new Set()),
      };
    }),
  );
}

/** Course mastery is the mean of the same per-topic percentage used by unit rings. */
export async function courseMasteryPercent(
  course: Course,
  database?: AycDb,
): Promise<number> {
  const topics = await courseTopicProgress(course, database);
  if (topics.length === 0) return 0;
  return unitMasteryPercent(topics.map((topic) => topic.mastery));
}

/**
 * Per-unit progress for one course. The ring is mastery; "started" is the secondary
 * count of topics with any answer, counted only over topics that exist in the course.
 *
 * The queries stay in `@ayc/db`, which is the only package that talks to drizzle.
 */
export async function unitProgressFor(
  course: Course,
  database?: AycDb,
): Promise<UnitProgress[]> {
  const user = await ensureUser(await identity());
  const [startedIds, latest] = await Promise.all([
    startedTopicIds(user.id, course.slug, database),
    courseLatestAttempts(user.id, course.slug, database),
  ]);
  const started = new Set(startedIds);
  const correctByTopic = new Map<string, Set<string>>();
  for (const attempt of latest) {
    if (attempt.correct !== true) continue;
    const ids = correctByTopic.get(attempt.topicId) ?? new Set<string>();
    ids.add(attempt.questionId);
    correctByTopic.set(attempt.topicId, ids);
  }
  return await Promise.all(
    course.units.map(async (unit) => {
      const topics = await getTopics(course, unit.number);
      const masteries = await Promise.all(
        topics.map(async (topic) => {
          const mcqIds = (await getQuestions(course, topic.id))
            .filter((question) => question.kind === 'mcq')
            .map((question) => question.id);
          return topicMastery(
            mcqIds,
            correctByTopic.get(topic.id) ?? new Set(),
          );
        }),
      );
      return {
        unit: unit.number,
        started: topics.filter((topic) => started.has(topic.id)).length,
        total: topics.length,
        value: unitMasteryPercent(masteries),
      };
    }),
  );
}

/** Topics that exist in the course and have an answer, for the course-level "started" count. */
export async function startedTopicCount(
  course: Course,
  database?: AycDb,
): Promise<{ started: number; total: number }> {
  const user = await ensureUser(await identity());
  const started = new Set(
    await startedTopicIds(user.id, course.slug, database),
  );
  const all = (
    await Promise.all(
      course.units.map((unit) => getTopics(course, unit.number)),
    )
  ).flat();
  return {
    started: all.filter((topic) => started.has(topic.id)).length,
    total: all.length,
  };
}
