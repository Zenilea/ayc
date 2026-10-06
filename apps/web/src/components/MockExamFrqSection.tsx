'use client';

import { Button } from '@/components/ui/button';
import { Math } from '@/components/Math';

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
}) {
  const prompt = splitFrqStem(question.stem);
  return (
    <section
      className="rounded-panel border border-line bg-paper p-6 shadow-card"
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
          <Button onClick={onSubmit}>Submit Section II</Button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-muted">
          {error}
        </p>
      )}
    </section>
  );
}
