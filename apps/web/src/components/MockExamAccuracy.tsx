import Link from 'next/link';
import { unitOf } from '@ayc/content';
import { Button } from '@/components/ui/button';
import { hasEnoughQuestions } from '@/lib/mock-report';

type AccuracyRow = {
  correct: number;
  total: number;
  answered: number;
  percent: number;
};
type UnitRow = AccuracyRow & {
  number: number;
  unitTitle: string;
};
type TopicRow = AccuracyRow & {
  id: string;
  topic?: { title: string };
};

export function MockExamAccuracy({
  slug,
  kind,
  unit,
  units,
  topics,
  weakestTopic,
  mostAnsweredTopic,
  answeredCount,
}: {
  slug: string;
  kind: 'mock' | 'unit' | 'challenge';
  unit: number | null;
  units: UnitRow[];
  topics: TopicRow[];
  weakestTopic?: TopicRow;
  mostAnsweredTopic?: TopicRow;
  answeredCount: number;
}) {
  return (
    <>
      <section className="mt-8">
        <h2 className="mb-4 font-display text-2xl font-extrabold">
          Accuracy by {kind === 'unit' ? 'topic' : 'unit'}
        </h2>
        <ul className="space-y-3">
          {kind === 'unit'
            ? topics.map((topic) => (
                <li
                  key={topic.id}
                  className="flex flex-wrap justify-between gap-2 rounded-panel border border-line bg-paper p-4"
                >
                  <Link
                    href={`/c/${slug}/u/${unit}/t/${topic.id}`}
                    className="font-semibold underline"
                  >
                    {topic.topic?.title ?? `Topic ${topic.id}`}
                  </Link>
                  <span>{formatAccuracy(topic)}</span>
                </li>
              ))
            : units.map((row) => (
                <li
                  key={row.number}
                  className="flex flex-wrap justify-between gap-2 rounded-panel border border-line bg-paper p-4"
                >
                  <Link
                    href={`/c/${slug}/u/${row.number}`}
                    className="font-semibold underline"
                  >
                    Unit {row.number}: {row.unitTitle}
                  </Link>
                  <span>{formatAccuracy(row)}</span>
                </li>
              ))}
        </ul>
      </section>
      {weakestTopic ? (
        <p className="mt-6">
          <Button
            href={`/c/${slug}/u/${unitOf(weakestTopic.id)}/t/${weakestTopic.id}/practice`}
          >
            Practise your weakest topic
          </Button>
        </p>
      ) : null}
      {!weakestTopic && mostAnsweredTopic ? (
        <p className="mt-6 text-sm text-muted">
          {answeredCount === 0
            ? 'You have not answered any questions yet. No topic comparison is available.'
            : `Answer ${Math.max(
                1,
                3 - mostAnsweredTopic.answered,
              )} more questions in ${
                mostAnsweredTopic.topic?.title ??
                `Topic ${mostAnsweredTopic.id}`
              } to estimate a weakest topic.`}
        </p>
      ) : null}
    </>
  );
}

function formatAccuracy(row: AccuracyRow) {
  return `${row.correct}/${row.total} correct${
    hasEnoughQuestions(row.answered)
      ? ` · ${row.percent}% from ${row.answered} answers`
      : ` · ${row.answered} answered`
  }`;
}
