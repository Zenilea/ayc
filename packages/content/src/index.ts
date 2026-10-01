import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { CourseSchema, TopicSchema, type Course, type Topic } from './schema';

export * from './schema';
const contentRoot = process.env.AYC_CONTENT_DIR ?? path.join(process.cwd(), '../../packages/content/courses');
export async function loadCourses(): Promise<Course[]> {
  const dirs = (await readdir(/*turbopackIgnore: true*/ contentRoot, { withFileTypes: true })).filter((entry) => entry.isDirectory());
  const courses = await Promise.all(dirs.map(async ({ name }) => {
    const raw = YAML.parse(await readFile(path.join(contentRoot, name, 'course.yaml'), 'utf8'));
    return CourseSchema.parse(raw);
  }));
  return courses.sort((a, b) => a.slug.localeCompare(b.slug));
}
export async function getCourse(slug: string): Promise<Course | undefined> {
  return (await loadCourses()).find((course) => course.slug === slug);
}
export async function getUnit(course: string | Course, n: number) {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  return record?.units.find((unit) => unit.number === n);
}
export async function getTopic(course: string | Course, id: string): Promise<Topic | undefined> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record || !/^\d+\.\d+$/.test(id)) return undefined;
  const unit = Number(id.split('.')[0]);
  const topicDir = path.join(contentRoot, record.slug, 'units', String(unit), 'topics');
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ topicDir)).filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'));
    for (const file of files) {
      const topic = TopicSchema.parse(YAML.parse(await readFile(path.join(topicDir, file), 'utf8')));
      if (topic.id === id) return topic;
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  return undefined;
}
export async function getTopics(course: string | Course, unitNumber: number): Promise<Topic[]> {
  const record = typeof course === 'string' ? await getCourse(course) : course;
  if (!record?.units.some((unit) => unit.number === unitNumber)) return [];
  const topicDir = path.join(contentRoot, record.slug, 'units', String(unitNumber), 'topics');
  try {
    const files = (await readdir(/*turbopackIgnore: true*/ topicDir)).filter((file) => file.endsWith('.yaml') || file.endsWith('.yml'));
    const topics = await Promise.all(files.map(async (file) => TopicSchema.parse(YAML.parse(await readFile(path.join(topicDir, file), 'utf8')))));
    return topics.sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}
