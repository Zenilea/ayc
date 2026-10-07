'use client';

import { Button } from '@/components/ui/button';
import { renderFrqStem } from '@/components/PracticeItemShared';
import { frqDisplayLabel } from '@/lib/frq-label';
import type { RefObject } from 'react';

export function MockExamFrqSection({
  question,
  partLabel,
  hasNextPart,
  continueLabel,
  answer,
  index,
  total,
  timeLeft,
  hasDeadline,
  hydrated,
  error,
  saving,
  timeWarning,
  onAnswerChange,
  onPrevious,
  onNext,
  onSubmit,
  onConfirmSubmit,
  dialog,
}: {
  question: { id: string; stem: string; frqType?: string; points: number };
  partLabel: string;
  hasNextPart: boolean;
  continueLabel: string;
  answer: string;
  index: number;
  total: number;
  timeLeft: string;
  hasDeadline: boolean;
  hydrated: boolean;
  error: string;
  saving: boolean;
  timeWarning: string;
  onAnswerChange: (value: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSubmit: () => void;
  onConfirmSubmit: () => void;
  dialog: RefObject<HTMLDialogElement | null>;
}) {
  return (
    <section
      aria-label={partLabel}
      className="rounded-panel border border-line bg-paper p-6 pb-24 shadow-card lg:pb-6"
      data-exam-hydrated={hydrated ? 'true' : 'false'}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
        <p className="font-semibold">
          {partLabel} · Question {index + 1} of {total}
        </p>
        {hasDeadline && (
          <p className="hidden text-muted lg:block">Time left: {timeLeft}</p>
        )}
      </div>
      {timeWarning && (
        <p
          role="status"
          aria-live="polite"
          className="mb-4 rounded-control bg-soft p-3 text-sm font-semibold"
        >
          {timeWarning}
        </p>
      )}
      <p className="mb-2 text-sm text-muted">
        {frqDisplayLabel(question.frqType, question.points)}
      </p>
      <div
        role="heading"
        aria-level={2}
        className="text-xl font-semibold leading-8"
      >
        {renderFrqStem(question.stem)}
      </div>
      <label className="mt-6 block font-semibold" htmlFor="frq-answer">
        Your response
      </label>
      <textarea
        id="frq-answer"
        value={answer}
        onChange={(event) => onAnswerChange(event.target.value)}
        rows={14}
        maxLength={20_000}
        className="mt-2 min-h-72 w-full rounded-control border border-line bg-paper p-4 leading-7"
      />
      {saving && <p className="mt-2 text-sm text-muted">Saving response...</p>}
      <div className="mt-5 flex flex-wrap justify-between gap-3">
        <Button variant="secondary" disabled={index === 0} onClick={onPrevious}>
          Previous FRQ
        </Button>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            disabled={index === total - 1}
            onClick={onNext}
          >
            Next FRQ
          </Button>
          <Button className="hidden lg:inline-flex" onClick={onSubmit}>
            Submit exam
          </Button>
        </div>
      </div>
      <div
        className={[
          'fixed inset-x-0 bottom-0 z-20 flex items-center justify-between',
          'border-t border-line bg-paper p-3 shadow-card lg:hidden',
        ].join(' ')}
      >
        {hasDeadline && <p className="font-semibold">Time left: {timeLeft}</p>}
        <Button onClick={onSubmit}>Submit exam</Button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="submit-frq-title"
        className={[
          'm-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-line',
          'bg-paper p-6 shadow-card backdrop:bg-ink/30',
        ].join(' ')}
      >
        <h2
          id="submit-frq-title"
          className="font-display text-2xl font-extrabold"
        >
          {hasNextPart ? `Continue from ${partLabel}?` : 'Submit Section II?'}
        </h2>
        <p className="mt-3 leading-7 text-muted">
          This part locks when you submit it. You cannot change responses
          afterward.
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="secondary"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Keep working
          </Button>
          <Button type="button" onClick={onConfirmSubmit}>
            {hasNextPart ? continueLabel : 'Submit exam'}
          </Button>
        </div>
      </dialog>
      {error && (
        <p role="alert" className="mt-3 text-sm text-muted">
          {error}
        </p>
      )}
    </section>
  );
}
