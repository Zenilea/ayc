import type { Question, Topic } from '@ayc/content';
import { usableQuestions } from '@/lib/practice-questions';
import type { ResumedAnswer } from '@/lib/practice-types';
import { EmptyState } from './EmptyState';
import { PracticeSet } from './PracticeSet';

export function PracticeShell({
  topic,
  course,
  unitNumber,
  questions,
  stimuli,
  resumed,
}: {
  topic: Topic;
  course: string;
  unitNumber: number;
  questions: Question[];
  stimuli: { id: string; title: string; body: string; note?: string }[];
  resumed: ResumedAnswer[];
}) {
  const usable = usableQuestions(questions, stimuli);
  return (
    <div className="space-y-8">
      <section aria-labelledby="practice-set-heading">
        <h2
          id="practice-set-heading"
          className="mb-4 font-display text-2xl font-extrabold"
        >
          Your practice set
        </h2>
        {usable.length === 0 ? (
          <EmptyState title="No questions here yet">
            This topic does not have a written practice set yet. Try a few
            official questions in the meantime.
          </EmptyState>
        ) : (
          <PracticeSet
            questions={usable}
            course={course}
            topicId={topic.id}
            unitNumber={unitNumber}
            resumed={resumed}
          />
        )}
      </section>
      <aside
        className="rounded-card border border-line bg-paper p-6 shadow-card"
        aria-labelledby="official-heading"
      >
        <h2 id="official-heading" className="font-display text-lg font-bold">
          Official practice
        </h2>
        <p className="mt-1 text-sm leading-6 text-muted">
          Keep learning with these trusted resources.
        </p>
        {topic.practice.official.length > 0 ? (
          <ul className="mt-3 divide-y divide-line">
            {topic.practice.official.map((link) => (
              <li key={link.url}>
                <a
                  className={[
                    'flex min-h-12 items-center justify-between gap-2 py-2 text-sm',
                    'font-semibold hover:underline',
                  ].join(' ')}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {link.label}
                  <span aria-hidden="true">↗</span>
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">
            Official links will appear here.
          </p>
        )}
      </aside>
    </div>
  );
}
