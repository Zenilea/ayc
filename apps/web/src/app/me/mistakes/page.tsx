import Link from 'next/link';
import { getCourse, getQuestions, getTopic, loadCourses } from '@ayc/content';
import { ensureUser, latestWrongAttempts } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { PracticeSet } from '@/components/PracticeSet';
import { usableQuestions } from '@/lib/practice-questions';
import { identity } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export default async function MistakesPage() {
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const wrong = await latestWrongAttempts(user.id);
  const courseMap = new Map(courses.map((course) => [course.slug, course]));
  const groups = new Map<
    string,
    {
      course: string;
      unit: number;
      topicId: string;
      title: string;
      questions: ReturnType<typeof usableQuestions>;
      latest: Date;
    }
  >();
  for (const attempt of wrong) {
    const course =
      courseMap.get(attempt.course) ?? (await getCourse(attempt.course));
    if (!course) continue;
    const topic = await getTopic(course, attempt.topicId);
    if (!topic) continue;
    const source = (await getQuestions(course, topic.id)).find(
      (question) =>
        question.id === attempt.questionId && question.kind === 'mcq',
    );
    if (!source) continue;
    const safe = usableQuestions([source]);
    if (safe.length === 0) continue;
    const key = `${course.slug}/${topic.id}`;
    const group = groups.get(key) ?? {
      course: course.slug,
      unit: Number(topic.id.split('.')[0]),
      topicId: topic.id,
      title: topic.title,
      questions: [],
      latest: attempt.createdAt,
    };
    group.questions.push(...safe);
    if (attempt.createdAt > group.latest) group.latest = attempt.createdAt;
    groups.set(key, group);
  }
  const ordered = [...groups.values()].sort(
    (a, b) => b.latest.getTime() - a.latest.getTime(),
  );
  const unitGroups = new Map<
    string,
    { course: string; unit: number; title: string; topics: typeof ordered }
  >();
  for (const topic of ordered) {
    const key = `${topic.course}/${topic.unit}`;
    const course = courseMap.get(topic.course)!;
    const group = unitGroups.get(key) ?? {
      course: topic.course,
      unit: topic.unit,
      title:
        course.units.find((unit) => unit.number === topic.unit)?.title ??
        `Unit ${topic.unit}`,
      topics: [],
    };
    group.topics.push(topic);
    unitGroups.set(key, group);
  }
  return (
    <div className="mx-auto max-w-4xl">
      <nav aria-label="Breadcrumb" className="mb-6">
        <Link
          href="/me"
          className="inline-flex min-h-11 items-center text-sm font-semibold text-muted underline underline-offset-2 hover:text-ink"
        >
          My learning
        </Link>
      </nav>
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Mistakes to revisit
        </h1>
        <p className="mt-3 leading-7 text-muted">
          Questions you most recently missed, ready for another try.
        </p>
      </header>
      {ordered.length === 0 ? (
        <EmptyState title="No mistakes to revisit." />
      ) : (
        <div className="space-y-8">
          {[...unitGroups.values()].map((group) => {
            const course = courseMap.get(group.course)!;
            return (
              <section
                key={`${group.course}/${group.unit}`}
                className={`course-${group.course}`}
                aria-labelledby={`mistake-${group.course}-${group.unit}`}
              >
                <h2
                  id={`mistake-${group.course}-${group.unit}`}
                  className="mb-1 font-display text-2xl font-extrabold"
                >
                  {course.title} · Unit {group.unit}
                </h2>
                <p className="mb-4 text-sm text-muted">{group.title}</p>
                <div className="space-y-6">
                  {group.topics.map((topic) => (
                    <section
                      key={topic.topicId}
                      aria-labelledby={`mistake-${group.course}-${topic.topicId}`}
                    >
                      <h3
                        id={`mistake-${group.course}-${topic.topicId}`}
                        className="mb-3 font-display text-lg font-bold"
                      >
                        {topic.topicId} · {topic.title}
                      </h3>
                      <PracticeSet
                        questions={topic.questions}
                        course={group.course}
                        topicId={topic.topicId}
                      />
                    </section>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
