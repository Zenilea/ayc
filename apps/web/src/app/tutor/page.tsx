import { getCourseTopics, loadCourses } from '@ayc/content';
import { TutorPageClient, type TutorCourseChoice } from './TutorPageClient';

export const dynamic = 'force-dynamic';

export default async function TutorPage() {
  const courses = await loadCourses();
  const choices: TutorCourseChoice[] = [];
  for (const course of courses) {
    const topics = await getCourseTopics(course);
    choices.push({
      slug: course.slug,
      title: course.title,
      topics: topics.map((topic) => ({ id: topic.id, title: topic.title })),
    });
  }
  return <TutorPageClient courses={choices} />;
}
