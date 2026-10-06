import type { Question, Topic } from '@ayc/content';
import { revealFor, usableQuestions } from '@/lib/practice-questions';
import { EmptyState } from './EmptyState';
import { PracticeSet, type ResumedAnswer } from './PracticeSet';

export function PracticeShell({
  topic,
  course,
  questions,
  resumed,
}: {
  topic: Topic;
  course: string;
  questions: Question[];
  resumed: ResumedAnswer[];
}) {
  const usable = usableQuestions(questions);
  // A question that already has an attempt may show its key again: the reveal is
  // built here, on the server, only for those.
  const byId = new Map(questions.map((question) => [question.id, question]));
  const revealed = resumed.map((item): ResumedAnswer => {
    const source = byId.get(item.questionId);
    const reveal = source
      ? revealFor(source, item.correct, item.attemptId, item.grade)
      : null;
    return reveal ? { ...item, reveal } : item;
  });
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <section
        aria-labelledby="practice-set-heading"
        className="order-2 lg:order-1"
      >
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
            resumed={revealed}
          />
        )}
      </section>
      <aside
        className="order-1 h-fit rounded-card border border-line bg-paper p-6 shadow-card lg:order-2"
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
                  className="flex min-h-12 items-center justify-between gap-2 py-2 text-sm font-semibold hover:underline"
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
