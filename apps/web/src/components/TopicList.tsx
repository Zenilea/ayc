import Link from 'next/link';
import type { Topic } from '@ayc/content';

export function TopicList({
  topics,
  course,
  unit,
}: {
  topics: Topic[];
  course: string;
  unit: number;
}) {
  return (
    <ol className="grid gap-3">
      {topics.map((topic) => (
        <li key={topic.id}>
          <Link
            href={`/c/${course}/u/${unit}/t/${topic.id}`}
            className="flex min-h-[76px] items-center gap-4 rounded-panel border border-line bg-paper p-4 shadow-sm transition-colors hover:border-[var(--course-accent)]"
          >
            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--course-tint)] text-sm font-bold text-ink">
              {topic.id}
            </span>
            <span className="flex-1 font-semibold">{topic.title}</span>
            <span aria-hidden="true" className="text-muted">
              →
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
