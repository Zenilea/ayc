import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {
  CourseSchema,
  TopicSchema,
  QuestionSchema,
  type Course,
  type Topic,
  type Question,
} from './schema';

export * from './schema';
const contentRoot =
  process.env.AYC_CONTENT_DIR ??
  path.join(process.cwd(), '../../packages/content/courses');
const questionsRoot =
  process.env.AYC_QUESTIONS_DIR ??
  (process.env.AYC_CONTENT_DIR
    ? path.join(process.env.AYC_CONTENT_DIR, '..', 'questions')
    : path.join(process.cwd(), '../../packages/content/questions'));
export async function loadCourses(): Promise<Course[]> {
  const dirs = (
    await readdir(/*turbopackIgnore: true*/ contentRoot, {
      withFileTypes: true,
    })
  ).filter((entry) => entry.isDirectory());
  const courses = await Promise.all(
    dirs.map(async ({ name }) => {
      const raw = YAML.parse(
        await readFile(path.join(contentRoot, name, 'course.yaml'), 'utf8'),
      );
      return CourseSchema.parse(raw);
    }),
  );
  return courses.sort((a, b) => a.slug.localeCompare(b.slug));
}
export async function getCourse(slug: string): Promise<Course | undefined> {
  return (await loadCourses()).find((course) => course.slug === slug);
}
export async function getUnit(course: string | Course, n: number) {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  return record?.units.find((unit) => unit.number === n);
}
export async function getTopic(
  course: string | Course,
  id: string,
): Promise<Topic | undefined> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record || !/^\d+\.\d+$/.test(id)) return undefined;
  const unit = Number(id.split('.')[0]);
  const topicDir = path.join(
    contentRoot,
    record.slug,
    'units',
    String(unit),
    'topics',
  );
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ topicDir)).filter(
      (file) => file.endsWith('.yaml') || file.endsWith('.yml'),
    );
    for (const file of files) {
      const topic = TopicSchema.parse(
        YAML.parse(await readFile(path.join(topicDir, file), 'utf8')),
      );
      if (topic.id === id) return topic;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return undefined;
}
export async function getTopics(
  course: string | Course,
  unitNumber: number,
): Promise<Topic[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record?.units.some((unit) => unit.number === unitNumber)) return [];
  const topicDir = path.join(
    contentRoot,
    record.slug,
    'units',
    String(unitNumber),
    'topics',
  );
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ topicDir)).filter(
      (file) => file.endsWith('.yaml') || file.endsWith('.yml'),
    );
    const topics = await Promise.all(
      files.map(async (file) =>
        TopicSchema.parse(
          YAML.parse(await readFile(path.join(topicDir, file), 'utf8')),
        ),
      ),
    );
    return topics.sort((a, b) =>
      a.id.localeCompare(b.id, undefined, { numeric: true }),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/**
 * The published question bank for one topic, MCQs first then FRQs, as authored.
 * Every file holds 8 MCQ then 2 FRQ in difficulty order; that order is part of the
 * authoring contract, so it is preserved rather than re-sorted.
 */
export async function getQuestions(
  course: string | Course,
  topicId: string,
): Promise<Question[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record || !/^\d+\.\d+$/.test(topicId)) return [];
  try {
    const raw = await readFile(
      path.join(questionsRoot, record.slug, `${topicId}.json`),
      'utf8',
    );
    const parsed: unknown = JSON.parse(raw);
    const values = Array.isArray(parsed) ? parsed : [parsed];
    return values.map((value) => QuestionSchema.parse(value));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** Counts only. Used by the home and topic pages to avoid shipping question bodies. */
export async function getQuestionCounts(
  course: string | Course,
): Promise<Record<string, number>> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return {};
  let files: string[];
  try {
    files = await readdir(
      /*turbopackIgnore: true*/ path.join(questionsRoot, record.slug),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  const counts: Record<string, number> = {};
  await Promise.all(
    files
      .filter((file) => file.endsWith('.json'))
      .map(async (file) => {
        try {
          const parsed: unknown = JSON.parse(
            await readFile(path.join(questionsRoot, record.slug, file), 'utf8'),
          );
          counts[path.basename(file, '.json')] = Array.isArray(parsed)
            ? parsed.length
            : 1;
        } catch {
          /* an unreadable bank file should not break a page that only counts */
        }
      }),
  );
  return counts;
}

/** Every question in a course, for review tooling. Ordered by unit then topic. */
export async function getAllQuestions(
  course: string | Course,
): Promise<Question[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return [];
  let files: string[];
  try {
    files = await readdir(
      /*turbopackIgnore: true*/ path.join(questionsRoot, record.slug),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
  const topics = files
    .filter((file) => file.endsWith('.json'))
    .map((file) => path.basename(file, '.json'))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const nested = await Promise.all(
    topics.map(async (topicId) => await getQuestions(record, topicId)),
  );
  return nested.flat();
}
