import Link from 'next/link';

export function TopicHeader({
  course,
  courseTitle,
  unit,
  topic,
}: {
  course: string;
  courseTitle: string;
  unit: number;
  topic: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className="mb-8">
      <ol className="flex min-h-11 flex-wrap items-center gap-2 text-sm font-semibold text-muted">
        <li>
          <Link
            className="inline-flex min-h-11 items-center rounded px-1 hover:text-ink"
            href={`/c/${course}`}
          >
            {courseTitle}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li>
          <Link
            className="inline-flex min-h-11 items-center rounded px-1 hover:text-ink"
            href={`/c/${course}/u/${unit}`}
          >
            Unit {unit}
          </Link>
        </li>
        <li aria-hidden="true">›</li>
        <li aria-current="page" className="px-1 py-2 text-ink">
          {topic}
        </li>
      </ol>
    </nav>
  );
}
