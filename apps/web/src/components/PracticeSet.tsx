'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  answerOutcomeFromResume,
  shuffleOptions,
  type FrqResumedAnswer,
  type McqResumedAnswer,
  type PracticeAnswerOutcome,
  type PracticeQuestion,
  type ResumedAnswer,
  type McqItemData,
  type FrqItemData,
} from '@/lib/practice-types';
import { McqItem } from './McqItem';
import { FrqItem } from './FrqItem';

function resumedMcq(answer?: ResumedAnswer): McqResumedAnswer | undefined {
  if (answer?.reveal.kind !== 'mcq') return undefined;
  return { ...answer, reveal: answer.reveal };
}

function resumedFrq(answer?: ResumedAnswer): FrqResumedAnswer | undefined {
  if (answer?.reveal.kind !== 'frq') return undefined;
  return { ...answer, reveal: answer.reveal };
}

export function PracticeSet({
  questions,
  course,
  topicId,
  unitNumber,
  resumed = [],
}: {
  questions: PracticeQuestion[];
  course: string;
  topicId: string;
  unitNumber: number;
  resumed?: ResumedAnswer[];
}) {
  const byId = useMemo(
    () => new Map(resumed.map((item) => [item.questionId, item])),
    [resumed],
  );
  const [answered, setAnswered] = useState<
    Record<string, PracticeAnswerOutcome>
  >(
    // Seeded from the server so the counter matches what is already on record.
    () =>
      Object.fromEntries(
        resumed.map((item) => [item.questionId, answerOutcomeFromResume(item)]),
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
    (value) => value.kind === 'mcq' && value.correct,
  ).length;
  const gradable = Object.values(answered).filter(
    (value) => value.kind === 'mcq',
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
        <Progress
          value={done}
          max={questions.length}
          label="Questions answered"
          className="mt-3 w-full"
        />
        <details className="mt-3 rounded-control border border-line px-4">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">
            Practice options
          </summary>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pb-3">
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
              <label className="pointer-coarse:hidden flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={keyboardShortcuts}
                  onChange={(event) =>
                    setKeyboardShortcuts(event.target.checked)
                  }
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
        </details>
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
                  ...question,
                  options:
                    round === 0
                      ? question.options
                      : shuffleOptions(
                          question.options,
                          `${question.id}:${round}`,
                        ),
                  course,
                  topicId,
                  unitNumber,
                }}
                resumed={resumedMcq(roundResume.get(question.id))}
                keyboardShortcuts={oneAtATime && keyboardShortcuts}
                onAnswered={(id, outcome) =>
                  setAnswered((current) => ({ ...current, [id]: outcome }))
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
                question={{ ...question, course, topicId, unitNumber }}
                resumed={resumedFrq(roundResume.get(question.id))}
                onAnswered={(id) =>
                  setAnswered((current) => ({
                    ...current,
                    [id]: { kind: 'frq' },
                  }))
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
