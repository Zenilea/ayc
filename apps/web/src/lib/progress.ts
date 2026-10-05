import { getTopics, type Course } from '@ayc/content';
import { ensureUser, startedTopicIds, type AycDb } from '@ayc/db';
import { identity } from './auth';
import { ringValue, type UnitProgress } from '@/components/UnitPath';

/**
 * Per-unit progress for one course, counted from topics that have answers in them.
 *
 * A topic counts as started as soon as anything is answered in it, so the ring moves
 * before anything is mastered. The unit page and the course page both need this, so it
 * lives here rather than being written out twice.
 *
 * The query itself stays in `@ayc/db`, which is the only package that talks to drizzle.
 */
export async function unitProgressFor(course: Course, database?: AycDb): Promise<UnitProgress[]> {
  const user = await ensureUser(await identity());
  const started = new Set(await startedTopicIds(user.id, course.slug, database));
  return await Promise.all(course.units.map(async (unit) => {
    const topics = await getTopics(course, unit.number);
    const count = topics.filter((topic) => started.has(topic.id)).length;
    return { unit: unit.number, started: count, total: topics.length, value: ringValue(count, topics.length) };
  }));
}

export { ringValue };
