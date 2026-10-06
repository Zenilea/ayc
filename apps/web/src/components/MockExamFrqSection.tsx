'use client';

import { Button } from '@/components/ui/button';
import { Math } from '@/components/Math';
import type { RefObject } from 'react';

function splitFrqStem(stem: string) {
  const parts = stem.split(/\s(?=\([a-z]\)\s)/i);
  return parts.length < 2
    ? { introduction: stem, parts: [] as string[] }
    : { introduction: parts[0]?.trim() ?? '', parts: parts.slice(1) };
}

export function MockExamFrqSection({
  question,
  answer,
  index,
  total,
  timeLeft,
  hasDeadline,
  hydrated,
  error,
  onAnswerChange,
  onAnswerBlur,
  onPrevious,
  onNext,
  onSubmit,
  onConfirmSubmit,
  dialog,
}: {
  question: { id: string; stem: string };
  answer: string;
  index: number;
  total: number;
  timeLeft: string;
  hasDeadline: boolean;
  hydrated: boolean;
  error: string;
  onAnswerChange: (value: string) => void;
  onAnswerBlur: (value: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSubmit: () => void;
  onConfirmSubmit: () => void;
  dialog: RefObject<HTMLDialogElement | null>;
}) {
  const prompt = splitFrqStem(question.stem);
  return (
    <section
      className="rounded-panel border border-line bg-paper p-6 pb-24 shadow-card lg:pb-6"
      data-exam-hydrated={hydrated ? 'true' : 'false'}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line py-3">
        <p className="font-semibold">
          Section II · Question {index + 1} of {total}
        </p>
        {hasDeadline && <p className="text-muted">Time left: {timeLeft}</p>}
      </div>
      <h2 className="text-xl font-semibold leading-8">
        <Math>{prompt.introduction}</Math>
      </h2>
      {prompt.parts.length > 0 && (
        <ol className="mt-4 list-[lower-alpha] space-y-2 pl-6 leading-7">
          {prompt.parts.map((part) => (
            <li key={part}>
              <Math>{part.replace(/^\([a-z]\)\s*/i, '')}</Math>
            </li>
          ))}
        </ol>
      )}
      <label className="mt-6 block font-semibold" htmlFor="frq-answer">
        Your response
      </label>
      <textarea
        id="frq-answer"
        value={answer}
        onChange={(event) => onAnswerChange(event.target.value)}
        onBlur={(event) => onAnswerBlur(event.target.value)}
        rows={14}
        maxLength={20_000}
        className="mt-2 min-h-72 w-full rounded-control border border-line bg-paper p-4 leading-7"
      />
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
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-paper p-3 shadow-card lg:hidden">
        <p className="text-sm font-semibold">
          Section II · Question {index + 1} of {total}
        </p>
        <Button onClick={onSubmit}>Submit exam</Button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="submit-frq-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-line bg-paper p-6 shadow-card backdrop:bg-ink/30"
      >
        <h2
          id="submit-frq-title"
          className="font-display text-2xl font-extrabold"
        >
          Submit Section II?
        </h2>
        <p className="mt-3 leading-7 text-muted">
          You cannot change your responses after submitting.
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
            Submit exam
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
