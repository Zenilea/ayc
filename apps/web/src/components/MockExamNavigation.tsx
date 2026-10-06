'use client';

import { useRef } from 'react';
import { Button } from '@/components/ui/button';

type Question = { id: string };

function questionStatusLabel(
  number: number,
  flagged: boolean,
  answered: boolean,
) {
  return `Question ${number}${flagged ? ', flagged' : ''}${answered ? ', answered' : ', unanswered'}`;
}

function gridQuestionClass(
  questionId: string,
  answers: Record<string, string>,
  flags: Set<string>,
) {
  return [
    'w-full text-sm',
    answers[questionId] ? 'bg-[var(--course-tint)]' : '',
    flags.has(questionId) ? 'font-extrabold underline' : '',
  ].join(' ');
}

export function MockExamNavigation({
  questions,
  answers,
  flags,
  active,
  kind,
  onSelect,
  onSubmit,
  timeLeft,
  hasDeadline,
  submitLabel: customSubmitLabel,
}: {
  questions: Question[];
  answers: Record<string, string>;
  flags: Set<string>;
  active: number;
  kind: 'mock' | 'unit' | 'challenge' | undefined;
  onSelect: (index: number) => void;
  onSubmit: () => void;
  timeLeft?: string;
  hasDeadline?: boolean;
  submitLabel?: string;
}) {
  const gridDialog = useRef<HTMLDialogElement>(null);
  const count = Object.keys(answers).length;
  const submitLabel =
    customSubmitLabel ?? (kind === 'mock' ? 'Submit Section I' : 'Submit');
  return (
    <>
      <aside
        aria-label="Question navigation"
        className="hidden h-fit rounded-panel border border-line bg-paper p-6 shadow-card lg:block"
      >
        <h2 className="mb-4 font-display text-xl font-extrabold">
          Question grid
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {questions.map((item, index) => (
            <Button
              variant={answers[item.id] ? 'quiet' : 'secondary'}
              size="icon"
              key={item.id}
              aria-label={questionStatusLabel(
                index + 1,
                flags.has(item.id),
                Boolean(answers[item.id]),
              )}
              aria-current={active === index ? 'step' : undefined}
              onClick={() => onSelect(index)}
              className={gridQuestionClass(item.id, answers, flags)}
            >
              {index + 1}
            </Button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">
          {count} answered · {flags.size} flagged
        </p>
        <Button
          type="button"
          onClick={onSubmit}
          size="large"
          className="mt-6 w-full"
        >
          {kind === 'mock'
            ? submitLabel
            : `Submit ${kind === 'challenge' ? 'challenge' : 'test'}`}
        </Button>
      </aside>
      <div
        role="region"
        aria-label="Exam controls"
        className={[
          'fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3',
          'border-t border-line bg-paper p-3 shadow-card lg:hidden',
        ].join(' ')}
      >
        <p className="text-sm font-semibold">
          {hasDeadline ? (
            <span role="timer" aria-label="Time remaining">
              {timeLeft}
            </span>
          ) : (
            `${count} of ${questions.length} answered`
          )}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => gridDialog.current?.showModal()}
          >
            Question list
          </Button>
          <Button type="button" onClick={onSubmit}>
            {submitLabel}
          </Button>
        </div>
      </div>
      <dialog
        ref={gridDialog}
        aria-labelledby="mobile-grid-title"
        className={[
          'm-auto w-[calc(100%-2rem)] max-w-sm rounded-panel border border-line',
          'bg-paper p-6 shadow-card backdrop:bg-ink/30',
        ].join(' ')}
      >
        <h2
          id="mobile-grid-title"
          className="mb-4 font-display text-xl font-extrabold"
        >
          Question list
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {questions.map((item, index) => (
            <Button
              type="button"
              key={item.id}
              variant={answers[item.id] ? 'quiet' : 'secondary'}
              size="icon"
              aria-label={questionStatusLabel(
                index + 1,
                flags.has(item.id),
                Boolean(answers[item.id]),
              )}
              aria-current={active === index ? 'step' : undefined}
              onClick={() => {
                onSelect(index);
                gridDialog.current?.close();
              }}
            >
              {index + 1}
            </Button>
          ))}
        </div>
      </dialog>
    </>
  );
}
