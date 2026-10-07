import { useId } from 'react';
import type { Question, Stimulus } from '@ayc/content';
import { mockExamOptions } from '@/lib/mock-exam';
import { QuestionStem, QuestionStimulus } from './PracticeItemShared';

function ReviewStimulus({
  stimulusId,
  stimuli,
  stimulusAnchorId,
  firstQuestionIndex,
  currentIndex,
}: {
  stimulusId: string;
  stimuli: Stimulus[];
  stimulusAnchorId: string;
  firstQuestionIndex: number;
  currentIndex: number;
}) {
  const stimulus = stimuli.find((item) => item.id === stimulusId);
  if (!stimulus) return null;

  if (firstQuestionIndex === currentIndex) {
    return (
      <div id={stimulusAnchorId}>
        <QuestionStimulus stimulus={stimulus} />
      </div>
    );
  }

  return (
    <details className="mb-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        This question shares a stimulus with Question {firstQuestionIndex + 1}.{' '}
        Show it again
      </summary>
      <div className="mt-3">
        <QuestionStimulus stimulus={stimulus} />
      </div>
    </details>
  );
}

export function MockExamQuestionReview({
  questionIds,
  examId,
  answers,
  byId,
  stimuli,
}: {
  questionIds: string[];
  examId: string;
  answers: Record<string, string>;
  byId: Map<string, Question>;
  stimuli: Stimulus[];
}) {
  const reviewId = useId();
  const firstQuestionByStimulus = new Map<string, number>();
  questionIds.forEach((id, index) => {
    const question = byId.get(id);
    if (question?.kind === 'mcq' && question.stimulusId)
      firstQuestionByStimulus.set(
        question.stimulusId,
        firstQuestionByStimulus.get(question.stimulusId) ?? index,
      );
  });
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
          const options = mockExamOptions(question, examId);
          const displayLetter = (key: string) => {
            const index = options.findIndex((option) => option.key === key);
            return String.fromCharCode(65 + index);
          };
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
              {question.stimulusId && (
                <ReviewStimulus
                  stimulusId={question.stimulusId}
                  stimuli={stimuli}
                  stimulusAnchorId={`stimulus-${reviewId}-${question.stimulusId}`}
                  firstQuestionIndex={
                    firstQuestionByStimulus.get(question.stimulusId) ?? index
                  }
                  currentIndex={index}
                />
              )}
              <div className="font-semibold">
                <QuestionStem stem={question.stem} />
              </div>
              <p className="mt-3">
                Your answer:{' '}
                {selected
                  ? `${displayLetter(selected)}. ${options.find((option) => option.key === selected)?.text}`
                  : 'Unanswered'}
              </p>
              <p className="mt-1">
                Answer: {displayLetter(question.answer)}.{' '}
                {options.find((option) => option.key === question.answer)?.text}
              </p>
              <ul className="mt-3 space-y-2 text-sm text-muted">
                {options.map((option, optionIndex) => (
                  <li key={option.key}>
                    <span className="font-semibold">
                      {String.fromCharCode(65 + optionIndex)}:
                    </span>{' '}
                    <span className="font-semibold">{option.text}</span>
                    {' · '}
                    {option.key === selected && (
                      <span className="font-semibold">Your answer. </span>
                    )}
                    {option.key === question.answer && (
                      <span className="font-semibold">Correct answer. </span>
                    )}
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
