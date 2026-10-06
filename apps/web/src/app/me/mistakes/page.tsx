import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getQuestionBank, getTopics, loadCourses } from '@ayc/content';
import { ensureUser, latestWrongAttempts } from '@ayc/db';
import { EmptyState } from '@/components/EmptyState';
import { PracticeSet } from '@/components/PracticeSet';
import { usableQuestions } from '@/lib/practice-questions';
import { identity } from '@/lib/auth';
import { Breadcrumbs } from '@/components/Breadcrumbs';
import { sortMistakeGroups } from '@/lib/mistakes';

export const dynamic = 'force-dynamic';

function mistakePageHref(course: string | undefined, page: number) {
  const params = new URLSearchParams({
    ...(course ? { course } : {}),
    page: String(page),
  });
  return `/me/mistakes?${params}`;
}

export default async function MistakesPage({
  searchParams,
}: {
  searchParams: Promise<{ course?: string; page?: string }>;
}) {
  const query = await searchParams;
  const page =
    Number.isInteger(Number(query.page)) && Number(query.page) > 0
      ? Number(query.page)
      : 1;
  const [courses, user] = await Promise.all([
    loadCourses(),
    ensureUser(await identity()),
  ]);
  const wrong = (await latestWrongAttempts(user.id)).filter(
    (attempt) => !query.course || attempt.course === query.course,
  );
  const courseMap = new Map(courses.map((course) => [course.slug, course]));
  const neededCourses = new Set(wrong.map((attempt) => attempt.course));
  const attemptCourses = courses.filter((course) =>
    neededCourses.has(course.slug),
  );
  const [bankEntries, topicEntries] = await Promise.all([
    Promise.all(
      attemptCourses.map(
        async (course) => [course.slug, await getQuestionBank(course)] as const,
      ),
    ),
    Promise.all(
      attemptCourses.map(
        async (course) =>
          [
            course.slug,
            (
              await Promise.all(
                course.units.map((unit) => getTopics(course, unit.number)),
              )
            ).flat(),
          ] as const,
      ),
    ),
  ]);
  const banks = new Map(bankEntries.filter((entry) => entry[1]));
  const topics = new Map(
    topicEntries.map(([slug, items]) => [
      slug,
      new Map(items.map((topic) => [topic.id, topic])),
    ]),
  );
  const groups = new Map<
    string,
    {
      course: string;
      unit: number;
      topicId: string;
      title: string;
      questions: ReturnType<typeof usableQuestions>;
    }
  >();
  for (const attempt of wrong) {
    const course = courseMap.get(attempt.course);
    if (!course) continue;
    const source = banks.get(course.slug)?.byId.get(attempt.questionId);
    if (!source || source.topicId !== attempt.topicId) continue;
    const topic = topics.get(course.slug)?.get(attempt.topicId);
    if (!topic) continue;
    const unit = Number(attempt.topicId.split('.')[0]);
    const courseUnit = course.units.find((item) => item.number === unit);
    if (!courseUnit || source.kind !== 'mcq') continue;
    const safe = usableQuestions([source]);
    if (safe.length === 0) continue;
    const key = `${course.slug}/${topic.id}`;
    const group = groups.get(key) ?? {
      course: course.slug,
      unit,
      topicId: attempt.topicId,
      title: topic.title,
      questions: [],
    };
    group.questions.push(...safe);
    groups.set(key, group);
  }
  const ordered = sortMistakeGroups([...groups.values()]);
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
  const pageSize = 8;
  const pageTopics = ordered.slice((page - 1) * pageSize, page * pageSize);
  const pageCount = Math.max(1, Math.ceil(ordered.length / pageSize));
  const pageGroups = new Set(
    pageTopics.map((topic) => `${topic.course}/${topic.unit}`),
  );
  return (
    <div className="mx-auto max-w-4xl">
      <Breadcrumbs
        items={[{ label: 'My learning', href: '/me' }, { label: 'Mistakes' }]}
      />
      <header className="mb-8">
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          Mistakes to revisit
        </h1>
        <p className="mt-3 leading-7 text-muted">
          Grouped by course, unit, and topic. Questions you missed are ready for
          another try.
        </p>
      </header>
      <form
        className="mb-6 flex flex-wrap items-center gap-3"
        action="/me/mistakes"
      >
        <label htmlFor="mistake-course" className="text-sm font-semibold">
          Course
        </label>
        <select
          id="mistake-course"
          name="course"
          defaultValue={query.course ?? ''}
          className="min-h-11 rounded-control border border-line bg-paper px-3 text-sm"
        >
          <option value="">All courses</option>
          {courses.map((course) => (
            <option key={course.slug} value={course.slug}>
              {course.title}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold"
          type="submit"
        >
          Filter
        </Button>
      </form>
      {ordered.length === 0 ? (
        <EmptyState title="No mistakes to revisit." />
      ) : (
        <div className="space-y-8">
          {[...unitGroups.values()].map((group) => {
            if (!pageGroups.has(`${group.course}/${group.unit}`)) return null;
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
                <div className="space-y-3">
                  {group.topics
                    .filter((topic) =>
                      pageTopics.some(
                        (pageTopic) =>
                          pageTopic.topicId === topic.topicId &&
                          pageTopic.course === topic.course,
                      ),
                    )
                    .map((topic) => (
                      <details
                        key={topic.topicId}
                        open={
                          page === 1 &&
                          topic.course === pageTopics[0]?.course &&
                          topic.topicId === pageTopics[0]?.topicId
                        }
                        className="rounded-panel border border-line bg-paper p-4"
                      >
                        <summary className="min-h-11 cursor-pointer py-2 font-display text-lg font-bold">
                          {topic.topicId} · {topic.title}{' '}
                          <span className="text-sm font-normal text-muted">
                            ({topic.questions.length})
                          </span>
                        </summary>
                        <PracticeSet
                          questions={topic.questions}
                          course={group.course}
                          topicId={topic.topicId}
                        />
                      </details>
                    ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {ordered.length > pageSize && (
        <nav
          aria-label="Mistake pages"
          className="mt-6 flex items-center justify-between"
        >
          <span className="text-sm text-muted">
            Page {page} of {pageCount}
          </span>
          <div className="flex gap-2">
            {page > 1 && (
              <Link
                className="inline-flex min-h-11 items-center rounded-control border border-line px-4 font-semibold"
                href={mistakePageHref(query.course, page - 1)}
              >
                Previous
              </Link>
            )}
            {page < pageCount && (
              <Link
                className="inline-flex min-h-11 items-center rounded-control border border-line px-4 font-semibold"
                href={mistakePageHref(query.course, page + 1)}
              >
                Next
              </Link>
            )}
          </div>
        </nav>
      )}
    </div>
  );
}
