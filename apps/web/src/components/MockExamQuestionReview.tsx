import type { Question, Stimulus } from '@ayc/content';
import { QuestionStem, QuestionStimulus } from './PracticeItemShared';

export function MockExamQuestionReview({
  questionIds,
  answers,
  byId,
  stimuli,
}: {
  questionIds: string[];
  answers: Record<string, string>;
  byId: Map<string, Question>;
  stimuli: Stimulus[];
}) {
  return (
    <section className="mt-8">
      <h2 className="mb-4 font-display text-2xl font-extrabold">
        Question review
      </h2>
      <ol className="space-y-4">
        {questionIds.map((id, index) => {
          const question = byId.get(id);
          if (!question || question.kind !== 'mcq') return null;
          const selected = answers[id];
          const resultTone =
            selected === question.answer
              ? 'text-[var(--color-success)]'
              : selected
                ? 'text-[var(--color-not-yet)]'
                : 'text-muted';
          return (
            <li
              key={id}
              className="rounded-panel border border-line bg-paper p-5"
            >
              <p className={`mb-2 font-semibold ${resultTone}`}>
                Question {index + 1} ·{' '}
                {selected === question.answer
                  ? 'Correct'
                  : selected
                    ? 'Incorrect'
                    : 'Unanswered'}
              </p>
              <QuestionStimulus
                stimulus={stimuli.find(
                  (item) => item.id === question.stimulusId,
                )}
              />
              <div className="font-semibold">
                <QuestionStem stem={question.stem} />
              </div>
              <p className="mt-3">
                Your answer:{' '}
                {selected
                  ? `${selected}. ${question.options.find((option) => option.key === selected)?.text}`
                  : 'Unanswered'}
              </p>
              <p className="mt-1">
                Answer: {question.answer}.{' '}
                {
                  question.options.find(
                    (option) => option.key === question.answer,
                  )?.text
                }
              </p>
              <ul className="mt-3 space-y-2 text-sm text-muted">
                {question.options.map((option) => (
                  <li key={option.key}>
                    <span className="font-semibold">{option.key}:</span>{' '}
                    {option.rationale}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
