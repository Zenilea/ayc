'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Math } from './Math';
import { Button } from './ui/button';
import {
  displayedOptionLetter,
  translateOptionReferences,
} from '@/lib/option-display';

export type McqOption = { key: string; text: string };
export type RubricCriterion = { points: number; criterion: string };
export type FrqGradeDisplay = {
  criteria: Array<{ awarded: number; max: number; feedback: string }>;
  total: number;
  max: number;
  summary: string;
  model?: string;
};

type BaseItem = {
  id: string;
  stem: string;
  difficulty: number;
};

export type McqItemData = BaseItem & { kind: 'mcq'; options: McqOption[] };
export type FrqItemData = BaseItem & { kind: 'frq' };
export type PracticeQuestion = McqItemData | FrqItemData;

export function shuffleOptions<T>(
  options: readonly T[],
  random: () => number = globalThis.Math.random,
): T[] {
  const shuffled = [...options];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = globalThis.Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  if (
    shuffled.length > 1 &&
    shuffled.every((option, index) => option === options[index])
  ) {
    const first = shuffled.shift();
    if (first !== undefined) shuffled.push(first);
  }
  return shuffled;
}

/**
 * What the server reveals once an attempt is saved. Nothing here is part of the page
 * payload for an unanswered question; it arrives only in the POST /api/attempts
 * response (or, for a question already answered, in the page the server renders).
 */
export type McqReveal = {
  kind: 'mcq';
  correct: boolean;
  answer: string;
  rationales: Record<string, string>;
  attemptId?: string;
};
export type FrqReveal = {
  kind: 'frq';
  rubric: RubricCriterion[];
  attemptId?: string;
  grade?: FrqGradeDisplay | null;
};
export type Reveal = McqReveal | FrqReveal;

/**
 * The last recorded answer for one question, read from the database when the page
 * loads. `correct` is null for free response, which is how a restored free-text
 * answer is told apart from a restored multiple-choice one.
 */
export type ResumedAnswer = {
  attemptId?: string;
  questionId: string;
  answer: string;
  correct: boolean | null;
  /** Present only for an answered multiple-choice question, built on the server. */
  reveal?: Reveal;
  grade?: FrqGradeDisplay | null;
  answerTruncated?: boolean;
};

/** A question plus where it lives, so a child component can record its own answer. */
type Located<T> = T & { course: string; topicId: string };

/** Where a save stands. `failed` keeps the student's work on screen and offers a retry. */
type SaveState = 'saving' | 'saved' | 'failed';

/**
 * Send one answer and return the server's reveal. `keepalive` lets the request finish if the student navigates away
 * straight after answering, and only a 2xx counts as saved, so a 500 or a dropped
 * connection can never be mistaken for a recorded answer.
 */
async function saveAttempt(
  body: Record<string, unknown>,
): Promise<{ reveal: Reveal; attemptId?: string } | null> {
  try {
    const response = await fetch('/api/attempts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    });
    if (!response.ok) return null;
    const data = (await response.json()) as {
      reveal?: Reveal;
      attemptId?: string;
    };
    return data.reveal
      ? { reveal: data.reveal, attemptId: data.attemptId }
      : null;
  } catch {
    return null;
  }
}

function TutorQuestionLink({
  course,
  topicId,
  questionId,
  stem,
}: {
  course: string;
  topicId: string;
  questionId: string;
  stem: string;
}) {
  const unit = topicId.split('.')[0];
  return (
    <Link
      className="text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink"
      href={`/c/${course}/u/${unit}/t/${topicId}?questionId=${encodeURIComponent(questionId)}&questionExcerpt=${encodeURIComponent(stem.slice(0, 180))}`}
    >
      Ask the tutor about this
    </Link>
  );
}

export function RetrySave({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="mt-3 flex flex-wrap items-center gap-3 text-sm"
    >
      <span className="font-semibold text-muted">Not saved.</span>
      <button
        type="button"
        onClick={onRetry}
        className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
      >
        Try again
      </button>
    </div>
  );
}

/**
 * "Report a problem" expands in place rather than opening a dialog, so the reason
 * sits next to the question it is about and the student can see what they typed
 * before sending it.
 */
function FlagForm({
  course,
  topicId,
  questionId,
  onReported,
}: {
  course: string;
  topicId: string;
  questionId: string;
  onReported: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function send() {
    if (reason.trim().length === 0) return;
    setState('sending');
    setError('');
    try {
      const response = await fetch('/api/flags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          course,
          topicId,
          questionId,
          reason: reason.trim(),
        }),
      });
      if (!response.ok) throw new Error('Report request failed');
      setState('sent');
      onReported();
    } catch {
      setState('idle');
      setError(
        'Could not send the report. Check your connection and try again.',
      );
    }
  }

  if (state === 'sent')
    return (
      <p className="text-xs font-semibold text-muted">Reported. Thank you.</p>
    );

  return open ? (
    <div className="ml-auto w-full max-w-sm">
      <label className="block">
        <span className="sr-only">What looks wrong with this question</span>
        <textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
          rows={2}
          autoFocus
          placeholder="What looks wrong with this question?"
          className="w-full rounded-control border border-line bg-paper px-3 py-2 text-xs leading-5"
        />
      </label>
      <div className="mt-2 flex gap-2">
        <Button
          type="button"
          onClick={() => void send()}
          disabled={reason.trim().length === 0 || state === 'sending'}
          className="px-3 text-xs font-semibold disabled:opacity-50"
        >
          Send report
        </Button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setReason('');
            setError('');
          }}
          className="min-h-9 rounded-control border border-line px-3 text-xs font-semibold hover:border-ink"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-[var(--color-not-yet)]">
          {error}
        </p>
      )}
    </div>
  ) : (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="ml-auto text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink"
    >
      Report a problem
    </button>
  );
}

/**
 * One multiple-choice item: pick an option, then see why the keyed one is right and
 * why each alternative is not. Answers are revealed one at a time so the student
 * reads the reasoning instead of guessing through eight in a row.
 */
export function McqItem({
  question,
  resumed,
  onAnswered,
  onReported,
  keyboardShortcuts = false,
  shuffleOnMount = false,
}: {
  question: Located<McqItemData>;
  resumed?: ResumedAnswer;
  onAnswered: (id: string, correct: boolean) => void;
  onReported: () => void;
  keyboardShortcuts?: boolean;
  shuffleOnMount?: boolean;
}) {
  // A previously recorded answer is restored on load, so a reload does not silently
  // mark the item unanswered and let the student re-answer what they already did.
  const restored =
    resumed && resumed.correct !== null && resumed.reveal ? resumed : undefined;
  const [picked, setPicked] = useState<string | null>(
    restored ? restored.answer : null,
  );
  const [reveal, setReveal] = useState<McqReveal | null>(
    restored?.reveal?.kind === 'mcq' ? restored.reveal : null,
  );
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [displayOptions, setDisplayOptions] = useState(question.options);

  useEffect(() => {
    if (!shuffleOnMount) return;
    setDisplayOptions((current) => shuffleOptions(current));
  }, [question.id, shuffleOnMount]);

  async function save(key: string) {
    setSaveState('saving');
    const result = await saveAttempt({
      course: question.course,
      topicId: question.topicId,
      questionId: question.id,
      answer: key,
    });
    if (result?.reveal.kind === 'mcq') {
      setReveal(result.reveal);
      setSaveState('saved');
      onAnswered(question.id, result.reveal.correct);
    } else {
      setSaveState('failed');
    }
  }

  function choose(key: string) {
    if (picked) return;
    // The pick stays on screen even if the save fails, so the student is never made to
    // answer twice and the retry re-sends this same answer. Feedback waits for the server.
    setPicked(key);
    void save(key);
  }

  useEffect(() => {
    if (!keyboardShortcuts || picked !== null || saveState === 'saving') return;
    function onKeyDown(event: KeyboardEvent) {
      if (
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        (event.target instanceof HTMLElement &&
          (['TEXTAREA', 'SELECT'].includes(event.target.tagName) ||
            event.target.isContentEditable ||
            (event.target instanceof HTMLInputElement &&
              ['text', 'search', 'email', 'url', 'password', 'number'].includes(
                event.target.type,
              ))))
      )
        return;
      const index = Number(event.key) - 1;
      if (index < 0 || index > 3 || !displayOptions[index]) return;
      event.preventDefault();
      choose(displayOptions[index].key);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [displayOptions, keyboardShortcuts, picked, question.options, saveState]);

  return (
    <article
      className="rounded-panel border border-line bg-paper p-5 shadow-sm"
      aria-labelledby={`${question.id}-stem`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-muted">
          {difficultyLabel(question.difficulty)}
        </span>
        <FlagForm
          course={question.course}
          topicId={question.topicId}
          questionId={question.id}
          onReported={onReported}
        />
      </div>
      <p
        id={`${question.id}-stem`}
        className="mb-4 text-base font-semibold leading-7"
      >
        <Math>{question.stem}</Math>
      </p>
      {keyboardShortcuts && (
        <p className="pointer-coarse:hidden mb-2 text-xs text-muted">
          Choose an answer with 1-4.
        </p>
      )}
      <fieldset disabled={picked !== null} className="space-y-2">
        <legend className="sr-only">Choose one answer</legend>
        {displayOptions.map((option) => {
          const displayLetter = displayedOptionLetter(
            displayOptions,
            option.key,
          );
          const isKey = reveal !== null && option.key === reveal.answer;
          const isPicked = picked === option.key;
          const tone =
            reveal && isKey
              ? 'border-[var(--color-success)] bg-[var(--color-success)]/10'
              : reveal && isPicked
                ? 'border-[var(--color-not-yet)] bg-[var(--color-not-yet)]/10'
                : 'border-line bg-paper hover:border-ink';
          return (
            <div key={option.key}>
              <label
                className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border px-4 py-3 ${tone}`}
              >
                <input
                  type="radio"
                  name={question.id}
                  value={option.key}
                  checked={isPicked}
                  onChange={() => choose(option.key)}
                  className="mt-1 size-4 accent-[var(--color-ink)]"
                />
                <span
                  className="text-sm font-semibold"
                  data-option-letter={displayLetter}
                >
                  {displayLetter}
                </span>
                <span className="text-sm leading-6">
                  <Math>{option.text}</Math>
                </span>
                {reveal && isPicked && isKey && (
                  <span className="ml-auto shrink-0 text-sm font-semibold text-[var(--color-success)]">
                    Your answer · Correct answer
                  </span>
                )}
                {reveal && isPicked && !isKey && (
                  <span className="ml-auto shrink-0 text-sm font-semibold text-[var(--color-not-yet)]">
                    Your answer
                  </span>
                )}
                {reveal && !isPicked && isKey && (
                  <span className="ml-auto shrink-0 text-sm font-semibold text-[var(--color-success)]">
                    Correct answer
                  </span>
                )}
              </label>
              {reveal !== null && (
                <p className="mt-1 pl-4 text-sm leading-6 text-muted">
                  <Math>
                    {translateOptionReferences(
                      reveal.rationales[option.key] ?? '',
                      displayOptions,
                    )}
                  </Math>
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      {picked !== null && saveState === 'failed' && (
        <RetrySave onRetry={() => void save(picked)} />
      )}
      {picked !== null && saveState === 'saving' && (
        <p role="status" className="mt-4 text-sm text-muted">
          Saving your answer…
        </p>
      )}
      {reveal !== null && (
        <p className="mt-4 text-sm font-semibold">
          {reveal.correct ? (
            'Correct. Read the notes above, then carry on.'
          ) : (
            <>
              Not quite. The answer is{' '}
              {displayedOptionLetter(displayOptions, reveal.answer)}. Read the
              notes above, then try the next one.
            </>
          )}
        </p>
      )}
      {reveal !== null && (
        <div className="mt-4">
          <TutorQuestionLink
            course={question.course}
            topicId={question.topicId}
            questionId={question.id}
            stem={question.stem}
          />
        </div>
      )}
    </article>
  );
}

/** A free-response item with rubric review and an optional AI grade for a saved answer. */
function FrqItem({
  question,
  resumed,
  onAnswered,
  onReported,
}: {
  question: Located<FrqItemData>;
  resumed?: ResumedAnswer;
  onAnswered: (id: string, correct: boolean | null) => void;
  onReported: () => void;
}) {
  const [draft, setDraft] = useState(resumed?.answer ?? '');
  // A completed AI grade restores with its rubric; saved drafts stay closed until checked.
  const [revealed, setRevealed] = useState(Boolean(resumed?.grade));
  const [saveState, setSaveState] = useState<SaveState | null>(
    resumed ? 'saved' : null,
  );
  const [rubric, setRubric] = useState<RubricCriterion[] | null>(
    resumed?.reveal?.kind === 'frq' ? resumed.reveal.rubric : null,
  );
  const [attemptId, setAttemptId] = useState<string | undefined>(
    resumed?.attemptId ??
      (resumed?.reveal?.kind === 'frq' ? resumed.reveal.attemptId : undefined),
  );
  const [grade, setGrade] = useState<FrqGradeDisplay | null>(
    resumed?.grade ??
      (resumed?.reveal?.kind === 'frq' ? (resumed.reveal.grade ?? null) : null),
  );
  const [grading, setGrading] = useState(false);
  const [gradeProblem, setGradeProblem] = useState('');
  const [answerTruncated, setAnswerTruncated] = useState(
    Boolean(resumed?.answerTruncated),
  );
  // The text that was actually sent, so a retry re-sends it even if the box was edited since.
  const [sent, setSent] = useState(resumed?.answer ?? '');

  async function save(answer: string) {
    setSaveState('saving');
    const result = await saveAttempt({
      course: question.course,
      topicId: question.topicId,
      questionId: question.id,
      answer,
    });
    if (result?.reveal.kind === 'frq') {
      setRubric(result.reveal.rubric);
      setAttemptId(result.attemptId);
      setGrade(result.reveal.grade ?? null);
      setAnswerTruncated(false);
      setGradeProblem('');
      setSaveState('saved');
      onAnswered(question.id, null);
    } else {
      setSaveState('failed');
    }
  }

  async function gradeAnswer() {
    if (!attemptId || grading) return;
    setGrading(true);
    setGradeProblem('');
    try {
      const response = await fetch('/api/frq-grades', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ attemptId }),
      });
      const data = (await response.json()) as {
        grade?: FrqGradeDisplay;
        answerTruncated?: boolean;
        error?: string;
      };
      if (!response.ok || !data.grade) {
        setGradeProblem(
          data.error ?? 'The grader could not grade this answer. Try again.',
        );
      } else {
        setGrade(data.grade);
        setAnswerTruncated(Boolean(data.answerTruncated));
      }
    } catch {
      setGradeProblem('The grader could not grade this answer. Try again.');
    } finally {
      setGrading(false);
    }
  }

  function submit(reveal: boolean) {
    if (draft.trim().length === 0) return;
    setRevealed(reveal);
    setSent(draft);
    void save(draft);
  }

  return (
    <article
      className="rounded-panel border border-line bg-paper p-5 shadow-sm"
      aria-labelledby={`${question.id}-stem`}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-muted">
          {difficultyLabel(question.difficulty)}
        </span>
        <span className="text-xs text-muted">Free response</span>
        <FlagForm
          course={question.course}
          topicId={question.topicId}
          questionId={question.id}
          onReported={onReported}
        />
      </div>
      <p
        id={`${question.id}-stem`}
        className="mb-4 text-base font-semibold leading-7"
      >
        <Math>{question.stem}</Math>
      </p>
      <label className="block">
        <span className="mb-1 block text-sm font-semibold">Your answer</span>
        <textarea
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            setAttemptId(undefined);
            setGrade(null);
            setAnswerTruncated(false);
          }}
          rows={6}
          className="w-full rounded-control border border-line bg-paper px-4 py-3 text-sm leading-6"
          placeholder="Write your working here."
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-3">
        <Button
          type="button"
          disabled={draft.trim().length === 0}
          onClick={() => submit(true)}
          className="text-sm font-semibold disabled:opacity-50"
        >
          Check my answer
        </Button>
        <button
          type="button"
          disabled={draft.trim().length === 0}
          onClick={() => submit(false)}
          className="min-h-11 rounded-control border border-line px-5 text-sm font-semibold hover:border-ink"
        >
          Save and check later
        </button>
      </div>
      {revealed && saveState === 'saving' && (
        <p role="status" className="mt-4 text-sm text-muted">
          Saving your answer…
        </p>
      )}
      {revealed && rubric !== null && saveState === 'saved' && (
        <div className="mt-4 rounded-control bg-soft p-4">
          <h3 className="mb-2 text-sm font-bold">
            What a full-credit answer shows
          </h3>
          <ul className="space-y-2">
            {rubric.map((criterion, index) => (
              <li key={index} className="flex gap-2 text-sm leading-6">
                <span className="shrink-0 font-bold">
                  {criterion.points} pt
                </span>
                <span>
                  <Math>{criterion.criterion}</Math>
                </span>
              </li>
            ))}
          </ul>
          {grade ? (
            <section
              className="mt-6 border-t border-line pt-4"
              aria-labelledby={`${question.id}-ai-grade`}
            >
              <h3
                id={`${question.id}-ai-grade`}
                className="font-display text-lg font-extrabold"
              >
                AI grade
              </h3>
              <p
                data-testid="ai-grade-total"
                className="mt-1 text-sm font-bold"
              >
                {grade.total} of {grade.max} points
              </p>
              <ul className="mt-3 space-y-3">
                {grade.criteria.map((criterion, index) => (
                  <li key={index} className="text-sm leading-6">
                    <p className="font-semibold">
                      {rubric?.[index]?.criterion ?? 'Criterion'}:{' '}
                      {criterion.awarded} of {criterion.max} points
                    </p>
                    <p>{criterion.feedback}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm leading-6">{grade.summary}</p>
              {answerTruncated && (
                <p className="mt-2 text-sm text-muted">
                  This grade uses the first 8,000 characters of your answer.
                </p>
              )}
              <p className="mt-3 text-xs text-muted">
                AI grading can be wrong. Check it against the rubric.
              </p>
            </section>
          ) : (
            <div className="mt-4">
              <Button
                type="button"
                onClick={() => void gradeAnswer()}
                disabled={!attemptId || grading}
                className="px-4 text-sm font-semibold disabled:opacity-50"
              >
                {grading ? 'Grading' : 'Grade my answer'}
              </Button>
              {gradeProblem && (
                <p
                  role="alert"
                  className="mt-2 text-sm font-semibold text-[var(--color-not-yet)]"
                >
                  {gradeProblem}
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {saveState === 'saved' && (
        <div className="mt-4">
          <TutorQuestionLink
            course={question.course}
            topicId={question.topicId}
            questionId={question.id}
            stem={question.stem}
          />
        </div>
      )}
      {saveState === 'failed' && <RetrySave onRetry={() => void save(sent)} />}
      {saveState === 'saved' && !revealed && (
        <p className="mt-3 text-sm text-muted">
          Saved. Come back when you want to compare it with the rubric.
        </p>
      )}
    </article>
  );
}

function difficultyLabel(difficulty: number): string {
  if (difficulty <= 1) return 'Getting started';
  if (difficulty === 2) return 'Stretching';
  return 'Challenge';
}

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
  const [oneAtATime, setOneAtATime] = useState(false);
  const [keyboardShortcuts, setKeyboardShortcuts] = useState(false);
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
  const roundResume = round === 0 ? byId : new Map<string, ResumedAnswer>();
  const resetSet = () => {
    setRound((value) => value + 1);
    setAnswered({});
    setActiveIndex(0);
  };

  return (
    <div className="space-y-8" data-hydrated={hydrated ? 'true' : 'false'}>
      <div className="rounded-card border border-line bg-paper p-5 shadow-sm">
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
              checked={oneAtATime}
              onChange={(event) => setOneAtATime(event.target.checked)}
              className="size-4 accent-[var(--color-ink)]"
            />
            One question at a time
          </label>
          {oneAtATime && (
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input
                type="checkbox"
                checked={keyboardShortcuts}
                onChange={(event) => setKeyboardShortcuts(event.target.checked)}
                className="size-4 accent-[var(--color-ink)]"
              />
              1-4 answer shortcuts
            </label>
          )}
          {done > 0 && questions.length > 0 && (
            <button
              type="button"
              onClick={resetSet}
              className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
            >
              Practise again
            </button>
          )}
        </div>
        {oneAtATime && currentQuestion && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((index) => index - 1)}
              className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold disabled:text-muted"
            >
              Previous
            </button>
            <p className="text-sm font-semibold" aria-live="polite">
              Question {activeIndex + 1} of {questions.length}
            </p>
            <button
              type="button"
              disabled={activeIndex === questions.length - 1}
              onClick={() => setActiveIndex((index) => index + 1)}
              className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold disabled:text-muted"
            >
              Next
            </button>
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

      <section aria-labelledby="mcq-heading">
        <h2
          id="mcq-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Multiple choice
        </h2>
        <div className="space-y-4">
          {graded
            .filter((question) => visible(question.id))
            .map((question) => (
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

      <section aria-labelledby="frq-heading">
        <h2
          id="frq-heading"
          className="mb-3 font-display text-2xl font-extrabold"
        >
          Free response
        </h2>
        <div className="space-y-4">
          {freeResponse
            .filter((question) => visible(question.id))
            .map((question) => (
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

      {flagCount > 0 && (
        <p className="text-sm text-muted">
          Thanks. You reported {flagCount} question{flagCount === 1 ? '' : 's'}{' '}
          for review.
        </p>
      )}
    </div>
  );
}
