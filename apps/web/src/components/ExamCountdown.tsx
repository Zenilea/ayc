import type { Course } from '@ayc/content';
import { examLine } from '@/lib/exam';

/** One compact list; the course order follows the exam calendar. */
export function ExamCountdown({
  courses,
  now,
}: {
  courses: Course[];
  now: Date;
}) {
  const ordered = [...courses].sort((a, b) =>
    a.exam.date.localeCompare(b.exam.date),
  );
  return (
    <section aria-labelledby="exams-title">
      <h2
        id="exams-title"
        className="mb-4 font-display text-2xl font-extrabold sm:mb-6 sm:text-3xl"
      >
        Exam countdown
      </h2>
      <ul className="grid grid-cols-2 gap-2 sm:gap-3">
        {ordered.map((course) => (
          <li
            key={course.slug}
            className={[
              `course-${course.slug}`,
              'rounded-panel border border-line bg-paper p-3',
              'text-xs font-semibold sm:p-4 sm:text-sm',
            ].join(' ')}
          >
            {examLine(course.title, course.exam, now)}
          </li>
        ))}
      </ul>
    </section>
  );
}
