import Link from 'next/link';
import type { Topic } from '@ayc/content';
import type { TopicProgress } from '@/lib/progress';

export function TopicList({
  topics,
  course,
  unit,
  progress,
}: {
  topics: Topic[];
  course: string;
  unit: number;
  progress: TopicProgress[];
}) {
  const byId = new Map(progress.map((item) => [item.topicId, item]));
  return (
    <ol className="grid gap-3">
      {topics.map((topic) => {
        const item = byId.get(topic.id);
        const status =
          item?.mastery === 1
            ? 'Mastered'
            : item?.started
              ? 'Started'
              : 'Not started';
        const mastery = Math.round((item?.mastery ?? 0) * 100);
        return (
          <li key={topic.id}>
            <Link
              href={`/c/${course}/u/${unit}/t/${topic.id}`}
              className={[
                'flex min-h-20 items-center gap-4 rounded-panel border border-line',
                'bg-paper p-4 shadow-card transition-colors',
                'hover:border-[var(--course-accent)]',
              ].join(' ')}
            >
              <span
                className={[
                  'flex size-11 shrink-0 items-center justify-center rounded-full',
                  'bg-[var(--course-tint)] text-sm font-bold text-ink',
                ].join(' ')}
              >
                {topic.id}
              </span>
              <span className="flex-1">
                <span className="block font-semibold">{topic.title}</span>
                <span className="mt-1 block text-sm text-muted">
                  {status} · {mastery}% mastery
                </span>
              </span>
              <span aria-hidden="true" className="text-muted">
                →
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
