import Link from 'next/link';
import { getCourse, getTopics, loadCourses } from '@ayc/content';
import { EmptyState } from '@/components/EmptyState';
import { MODE_LABELS, TUTOR_MODES } from '@/lib/tutor/modes';

export const dynamic = 'force-dynamic';

/**
 * The tutor's own page. The dock is the normal way in; this exists so the modes and
 * the guarantee behind them are visible somewhere with a URL, and so a student can
 * pick a course before starting.
 */
export default async function TutorPage() {
  const courses = await loadCourses();

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-7">
        <p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">
          Personal study support
        </p>
        <h1 className="font-display text-4xl font-extrabold">Tutor</h1>
        <p className="mt-3 max-w-2xl leading-7 text-muted">
          Ask from any topic page and the tutor answers with that topic in front
          of it. It reads your own practice questions and can score a
          free-response answer against the rubric.
        </p>
      </header>

      <section aria-labelledby="modes-heading" className="mb-8">
        <h2
          id="modes-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Five ways to work
        </h2>
        <dl className="space-y-3">
          {TUTOR_MODES.map((mode) => (
            <div
              key={mode}
              className="rounded-panel border border-line bg-paper p-4"
            >
              <dt className="font-display text-lg font-extrabold">
                {MODE_LABELS[mode]}
              </dt>
              <dd className="mt-1 text-sm leading-6 text-muted">
                {MODE_HINTS[mode]}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="start-heading">
        <h2
          id="start-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Start somewhere
        </h2>
        {courses.length === 0 ? (
          <EmptyState title="No courses yet">
            Add a course and the tutor will have something to talk about.
          </EmptyState>
        ) : (
          <ul className="space-y-2">
            {courses.map((course) => (
              <li key={course.slug}>
                <TopicLink course={course.slug} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

const MODE_HINTS: Record<(typeof TUTOR_MODES)[number], string> = {
  explain: 'Walks through the idea on your screen, one step at a time.',
  quiz: 'Asks one question at a time and climbs a hint ladder only if you need it.',
  walkthrough: 'Goes through the unit in order and asks before moving on.',
  check_frq: 'Scores your answer against the rubric, one criterion at a time.',
  teach_back: 'Asks you to explain it back in your own words, then corrects.',
};

/** Links to the first topic of a course, which is where the dock is available. */
async function TopicLink({ course }: { course: string }) {
  const record = await getCourse(course);
  const unitNumber = record?.units[0]?.number;
  const topics = unitNumber ? await getTopics(record!, unitNumber) : [];
  const first = topics[0];

  if (!record || unitNumber === undefined || !first) {
    return (
      <span className="flex min-h-12 items-center text-sm font-semibold text-muted">
        {record?.title ?? course}
      </span>
    );
  }
  return (
    <Link
      href={`/c/${record.slug}/u/${unitNumber}/t/${first.id}`}
      className="flex min-h-12 items-center justify-between gap-3 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
    >
      {record.title}
      <span aria-hidden="true">→</span>
    </Link>
  );
}
