import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import {
  CourseSchema,
  TopicSchema,
  QuestionSchema,
  StimulusSchema,
  type Course,
  type Topic,
  type Question,
  type Stimulus,
} from './schema';
import { isQuestionDataFile } from './question-files';

export * from './schema';
export * from './question-files';
export * from './mock-bank-audit';
export * from './mock-stimulus-policy';
export * from './content-text-lint';
export * from './math-lint';
export * from './lesson-lint';
export { z } from 'zod';

const contentRoot =
  process.env.AYC_CONTENT_DIR ??
  path.join(process.cwd(), '../../packages/content/courses');
const questionsRoot =
  process.env.AYC_QUESTIONS_DIR ??
  (process.env.AYC_CONTENT_DIR
    ? path.join(process.env.AYC_CONTENT_DIR, '..', 'questions')
    : path.join(process.cwd(), '../../packages/content/questions'));
const immutableContent = process.env.NODE_ENV === 'production';

type CacheEntry<T> = { stamp: string; value: Promise<T> };
const cache = new Map<string, CacheEntry<unknown>>();

async function fileStamp(file: string): Promise<string> {
  try {
    const details = await stat(file);
    return `${details.mtimeMs}:${details.size}`;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 'missing';
    throw error;
  }
}

function stampOf(file: string): Promise<string> {
  return immutableContent ? Promise.resolve('immutable') : fileStamp(file);
}

function listOnce<T>(key: string, list: () => Promise<T>): Promise<T> {
  return immutableContent ? cached(key, 'immutable', list) : list();
}

async function cached<T>(key: string, stamp: string, load: () => Promise<T>) {
  const previous = cache.get(key) as CacheEntry<T> | undefined;
  if (previous?.stamp === stamp) return previous.value;
  const value = load();
  cache.set(key, { stamp, value });
  try {
    return await value;
  } catch (error) {
    if (cache.get(key)?.value === value) cache.delete(key);
    throw error;
  }
}

async function yamlFile<T>(file: string, parse: (raw: unknown) => T) {
  const stamp = await stampOf(file);
  return cached(file, stamp, async () =>
    parse(YAML.parse(await readFile(file, 'utf8'))),
  );
}

async function courseFiles() {
  const listCourses = async () =>
    (await readdir(contentRoot, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => path.join(contentRoot, entry.name, 'course.yaml'))
      .sort();
  const dirs = await listOnce('course-files', listCourses);
  const stamps = await Promise.all(dirs.map(stampOf));
  return {
    dirs,
    stamp: dirs.map((file, index) => `${file}:${stamps[index]}`).join('|'),
  };
}

async function loadTopicsByUnit(course: Course, unitNumber: number) {
  const topicDir = path.join(
    contentRoot,
    course.slug,
    'units',
    String(unitNumber),
    'topics',
  );
  const listTopics = async () => {
    try {
      return (await readdir(topicDir)).filter(
        (file) => file.endsWith('.yaml') || file.endsWith('.yml'),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return [];
    }
  };
  const topicFiles = await listOnce(`topics-files:${topicDir}`, listTopics);
  const topicPaths = topicFiles.map((file) => path.join(topicDir, file));
  const stamps = await Promise.all(topicPaths.map(stampOf));
  const stamp = topicPaths
    .map((file, index) => `${file}:${stamps[index]}`)
    .join('|');
  return cached<Topic[]>(topicDir, stamp, async () => {
    try {
      const topics = await Promise.all(
        topicFiles.map((file) =>
          yamlFile(path.join(topicDir, file), (raw) => TopicSchema.parse(raw)),
        ),
      );
      return topics.sort((a, b) =>
        a.id.localeCompare(b.id, undefined, { numeric: true }),
      );
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  });
}

export async function loadCourses(): Promise<Course[]> {
  const { dirs, stamp } = await courseFiles();
  return cached('courses', stamp, async () =>
    Promise.all(
      dirs.map((file) => yamlFile(file, (raw) => CourseSchema.parse(raw))),
    ).then((courses) => courses.sort((a, b) => a.slug.localeCompare(b.slug))),
  );
}

export async function getCourse(slug: string): Promise<Course | undefined> {
  return (await loadCourses()).find((course) => course.slug === slug);
}

export async function getUnit(course: string | Course, n: number) {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  return record?.units.find((unit) => unit.number === n);
}

/** Load every topic in curriculum order for one course. */
export async function getCourseTopics(
  course: string | Course,
): Promise<Topic[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return [];
  const topicsByUnit = await Promise.all(
    record.units.map((unit) => getTopics(record, unit.number)),
  );
  return topicsByUnit.flat();
}

/** Return the unit number encoded in a validated topic id, such as `4.3`. */
export function unitOf(topicId: string): number {
  if (!/^\d+\.\d+$/.test(topicId)) return Number.NaN;
  return Number(topicId.slice(0, topicId.indexOf('.')));
}

export async function getTopic(
  course: string | Course,
  id: string,
): Promise<Topic | undefined> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record || !/^\d+\.\d+$/.test(id)) return undefined;
  return (await getTopics(record, unitOf(id))).find((topic) => topic.id === id);
}

export async function getTopics(
  course: string | Course,
  unitNumber: number,
): Promise<Topic[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record?.units.some((unit) => unit.number === unitNumber)) return [];
  return loadTopicsByUnit(record, unitNumber);
}

export async function getQuestions(
  course: string | Course,
  topicId: string,
): Promise<Question[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record || !/^\d+\.\d+$/.test(topicId)) return [];
  const file = path.join(questionsRoot, record.slug, `${topicId}.json`);
  const stamp = await stampOf(file);
  return cached(file, stamp, async () => {
    try {
      const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
      const values = Array.isArray(parsed) ? parsed : [parsed];
      return values.map((value) => QuestionSchema.parse(value));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  });
}

async function questionFiles(course: Course) {
  const directory = path.join(questionsRoot, course.slug);
  const listQuestions = async () => {
    try {
      return (await readdir(directory)).filter(isQuestionDataFile);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return [];
    }
  };
  const files = await listOnce(`question-files:${directory}`, listQuestions);
  const paths = [
    ...files.map((file) => path.join(directory, file)),
    path.join(directory, 'stimuli.json'),
  ];
  const stamps = await Promise.all(paths.map(stampOf));
  return {
    directory,
    files,
    stamp: paths.map((file, index) => `${file}:${stamps[index]}`).join('|'),
  };
}

export async function getQuestionBank(course: string | Course) {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return undefined;
  const { directory, files: indexedFiles, stamp } = await questionFiles(record);
  return cached(directory, stamp, async () => {
    const topicIds = indexedFiles
      .map((file) => path.basename(file, '.json'))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const all = (
      await Promise.all(
        topicIds.map((topicId) => getQuestions(record, topicId)),
      )
    ).flat();
    return {
      all,
      byId: new Map(all.map((question) => [question.id, question])),
      stimuli: await getStimuli(record),
    };
  });
}

/** Load the course stimulus catalog separately from topic question files. */
export async function getStimuli(course: string | Course): Promise<Stimulus[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return [];
  const file = path.join(questionsRoot, record.slug, 'stimuli.json');
  const stamp = await stampOf(file);
  return cached(file, stamp, async () => {
    try {
      const values: unknown = JSON.parse(await readFile(file, 'utf8'));
      if (!Array.isArray(values))
        throw new Error('stimuli.json must contain an array');
      return values.map((value) => StimulusSchema.parse(value));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  });
}

/** Counts only. Used by pages that must not ship question bodies. */
export async function getQuestionCounts(
  course: string | Course,
): Promise<Record<string, number>> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record) return {};
  const { directory, files, stamp } = await questionFiles(record);
  return cached(`counts:${directory}`, stamp, async () => {
    const counts: Record<string, number> = {};
    await Promise.all(
      files.map(async (file) => {
        try {
          const raw: unknown = JSON.parse(
            await readFile(path.join(directory, file), 'utf8'),
          );
          counts[path.basename(file, '.json')] = Array.isArray(raw)
            ? raw.length
            : 1;
        } catch {
          // Broken bank files should not break pages that only need counts.
        }
      }),
    );
    return counts;
  });
}

/** Every question in a course, ordered by unit then topic. */
export async function getAllQuestions(
  course: string | Course,
): Promise<Question[]> {
  return (await getQuestionBank(course))?.all ?? [];
}
