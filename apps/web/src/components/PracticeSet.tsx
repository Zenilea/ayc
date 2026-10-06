'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { McqItem } from './McqItem';
import { FrqItem } from './FrqItem';
import type {
  PracticeQuestion,
  ResumedAnswer,
  McqItemData,
  FrqItemData,
} from './practice-types';
export { McqItem } from './McqItem';
export { shuffleOptions } from './practice-types';
export type {
  FrqGradeDisplay,
  FrqItemData,
  McqItemData,
  PracticeQuestion,
  ResumedAnswer,
  Reveal,
} from './practice-types';

function optionRank(questionId: string, round: number, key: string): number {
  const source = `${questionId}:${round}:${key}`;
  let hash = 2166136261;
  for (let index = 0; index < source.length; index++) {
    hash = globalThis.Math.imul(hash ^ source.charCodeAt(index), 16777619);
  }
  return hash >>> 0;
}

function shuffleForRound(question: McqItemData, round: number): McqItemData {
  if (round === 0) return question;
  const options = [...question.options].sort(
    (left, right) =>
      optionRank(question.id, round, left.key) -
      optionRank(question.id, round, right.key),
  );
  if (
    options.every(
      (option, index) => option.key === question.options[index]?.key,
    )
  ) {
    const first = options.shift();
    if (first) options.push(first);
  }
  return {
    ...question,
    options,
  };
}

export function PracticeSet({
  questions,
  course,
  topicId,
  resumed = [],
}: {
  questions: PracticeQuestion[];
  course: string;
  topicId: string;
  resumed?: ResumedAnswer[];
}) {
  const byId = useMemo(
    () => new Map(resumed.map((item) => [item.questionId, item])),
    [resumed],
  );
  const [answered, setAnswered] = useState<Record<string, boolean | null>>(
    // Seeded from the server so the counter matches what is already on record.
    () =>
      Object.fromEntries(
        resumed.map((item) => [item.questionId, item.correct]),
      ),
  );
  const [flagCount, setFlagCount] = useState(0);
  const [round, setRound] = useState(0);
  const [oneAtATime, setOneAtATime] = useState(true);
  const [keyboardShortcuts, setKeyboardShortcuts] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const countReport = useCallback(
    () => setFlagCount((current) => current + 1),
    [],
  );

  const graded = useMemo(
    () => questions.filter((q): q is McqItemData => q.kind === 'mcq'),
    [questions],
  );
  const freeResponse = useMemo(
    () => questions.filter((q): q is FrqItemData => q.kind === 'frq'),
    [questions],
  );
  const done = Object.keys(answered).length;
  const correct = Object.values(answered).filter(
    (value) => value === true,
  ).length;
  const gradable = Object.values(answered).filter(
    (value) => value !== null && value !== undefined,
  ).length;
  const currentQuestion = questions[activeIndex];
  const visible = (id: string) => !oneAtATime || currentQuestion?.id === id;
  const visibleMcq = graded.filter((question) => visible(question.id));
  const visibleFrq = freeResponse.filter((question) => visible(question.id));
  const roundResume = round === 0 ? byId : new Map<string, ResumedAnswer>();
  const resetSet = () => {
    setRound((value) => value + 1);
    setAnswered({});
    setActiveIndex(0);
  };

  return (
    <div className="space-y-8" data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="rounded-card border border-line bg-paper p-6 shadow-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold">
            {questions.length} questions
          </h2>
          <p className="text-sm text-muted">{done} answered</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={!oneAtATime}
              onChange={(event) => setOneAtATime(!event.target.checked)}
              className="size-4 accent-[var(--color-ink)]"
            />
            All questions
          </label>
          {oneAtATime && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={keyboardShortcuts}
                onChange={(event) => setKeyboardShortcuts(event.target.checked)}
                className="size-4 accent-[var(--color-ink)]"
              />
              Keyboard answer shortcuts
            </label>
          )}
          {done > 0 && questions.length > 0 && (
            <Button variant="secondary" type="button" onClick={resetSet}>
              Practise again
            </Button>
          )}
        </div>
        {oneAtATime && currentQuestion && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <Button
              variant="secondary"
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((index) => index - 1)}
              className="disabled:text-muted"
            >
              Previous
            </Button>
            <p className="text-sm font-semibold" aria-live="polite">
              Question {activeIndex + 1} of {questions.length}
            </p>
            <Button
              variant="secondary"
              type="button"
              disabled={activeIndex === questions.length - 1}
              onClick={() => setActiveIndex((index) => index + 1)}
              className="disabled:text-muted"
            >
              Next
            </Button>
          </div>
        )}
        <div
          className="mt-3 h-2 w-full overflow-hidden rounded-full bg-soft"
          role="progressbar"
          aria-valuenow={done}
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-label="Questions answered"
        >
          <div
            className="h-full rounded-full bg-ink"
            style={{
              width: `${questions.length === 0 ? 0 : (done / questions.length) * 100}%`,
            }}
          />
        </div>
        {gradable > 0 && (
          <p className="mt-3 text-sm text-muted">
            {correct} of {gradable} multiple-choice questions right so far.
            Free-response answers are saved. You can also ask AYC to grade them
            against a rubric.
          </p>
        )}
      </div>

      {visibleMcq.length > 0 && (
        <section aria-labelledby="mcq-heading">
          <h2
            id="mcq-heading"
            className="mb-3 font-display text-2xl font-extrabold"
          >
            Multiple choice
          </h2>
          <div className="space-y-4">
            {visibleMcq.map((question) => (
              <McqItem
                key={`${question.id}-${round}`}
                question={{
                  ...shuffleForRound(question, round),
                  course,
                  topicId,
                }}
                resumed={roundResume.get(question.id)}
                keyboardShortcuts={oneAtATime && keyboardShortcuts}
                onAnswered={(id, correct) =>
                  setAnswered((current) => ({ ...current, [id]: correct }))
                }
                onReported={countReport}
              />
            ))}
          </div>
        </section>
      )}

      {visibleFrq.length > 0 && (
        <section aria-labelledby="frq-heading">
          <h2
            id="frq-heading"
            className="mb-3 font-display text-2xl font-extrabold"
          >
            Free response
          </h2>
          <div className="space-y-4">
            {visibleFrq.map((question) => (
              <FrqItem
                key={`${question.id}-${round}`}
                question={{ ...question, course, topicId }}
                resumed={roundResume.get(question.id)}
                onAnswered={(id, correct) =>
                  setAnswered((current) => ({ ...current, [id]: correct }))
                }
                onReported={countReport}
              />
            ))}
          </div>
        </section>
      )}

      {flagCount > 0 && (
        <p className="text-sm text-muted">
          Thanks. You reported {flagCount} question{flagCount === 1 ? '' : 's'}{' '}
          for review.
        </p>
      )}
    </div>
  );
}
