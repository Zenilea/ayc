import { getTopics, loadCourses } from '@ayc/content';
import { TutorPageClient, type TutorCourseChoice } from './TutorPageClient';

export const dynamic = 'force-dynamic';

export default async function TutorPage() {
  const courses = await loadCourses();
  const choices: TutorCourseChoice[] = [];
  for (const course of courses) {
    const topics = await Promise.all(
      course.units.map((unit) => getTopics(course, unit.number)),
    );
    choices.push({
      slug: course.slug,
      title: course.title,
      topics: topics
        .flat()
        .map((topic) => ({ id: topic.id, title: topic.title })),
    });
  }
  return <TutorPageClient courses={choices} />;
}
