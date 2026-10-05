'use client';

import { useCallback, useMemo, useState } from 'react';
import { Math } from './Math';

export type McqOption = { key: string; text: string; rationale: string };
export type RubricCriterion = { points: number; criterion: string };

type BaseItem = {
  id: string;
  stem: string;
  difficulty: number;
};

export type McqItemData = BaseItem & { kind: 'mcq'; options: McqOption[]; answer: string };
export type FrqItemData = BaseItem & { kind: 'frq'; rubric: RubricCriterion[] };
export type PracticeQuestion = McqItemData | FrqItemData;

/**
 * The last recorded answer for one question, read from the database when the page
 * loads. `correct` is null for free response, which is how a restored free-text
 * answer is told apart from a restored multiple-choice one.
 */
export type ResumedAnswer = {
  questionId: string;
  answer: string;
  correct: boolean | null;
};

/** A question plus where it lives, so a child component can record its own answer. */
type Located<T> = T & { course: string; topicId: string };

type Choice = { picked: string; correct: boolean };

/** Where a save stands. `failed` keeps the student's work on screen and offers a retry. */
type SaveState = 'saving' | 'saved' | 'failed';

/**
 * Send one answer. `keepalive` lets the request finish if the student navigates away
 * straight after answering, and only a 2xx counts as saved, so a 500 or a dropped
 * connection can never be mistaken for a recorded answer.
 */
async function saveAttempt(body: Record<string, unknown>): Promise<boolean> {
  try {
    const response = await fetch('/api/attempts', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    });
    return response.ok;
  } catch {
    return false;
  }
}

export function RetrySave({ onRetry }: { onRetry: () => void }) {
  return <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
    <span className="font-semibold text-muted">Not saved.</span>
    <button
      type="button"
      onClick={onRetry}
      className="min-h-11 rounded-control border border-line px-4 text-sm font-semibold hover:border-ink"
    >
      Try again
    </button>
  </div>;
}

/**
 * "Report a problem" expands in place rather than opening a dialog, so the reason
 * sits next to the question it is about and the student can see what they typed
 * before sending it.
 */
function FlagForm({ course, topicId, questionId, onReported }: {
  course: string;
  topicId: string;
  questionId: string;
  onReported: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');

  async function send() {
    if (reason.trim().length === 0) return;
    setState('sending');
    const response = await fetch('/api/flags', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ course, topicId, questionId, reason: reason.trim() }),
    });
    setState(response.ok ? 'sent' : 'idle');
    if (response.ok) onReported();
  }

  if (state === 'sent') return <p className="text-xs font-semibold text-muted">Reported. Thank you.</p>;

  return open ? (
    <div className="ml-auto w-full max-w-sm">
      <label className="block">
        <span className="sr-only">What looks wrong with this question</span>
        <textarea
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          rows={2}
          autoFocus
          placeholder="What looks wrong with this question?"
          className="w-full rounded-control border border-line bg-paper px-3 py-2 text-xs leading-5"
        />
      </label>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          onClick={() => void send()}
          disabled={reason.trim().length === 0 || state === 'sending'}
          className="min-h-9 rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground disabled:opacity-50"
        >
          Send report
        </button>
        <button
          type="button"
          onClick={() => { setOpen(false); setReason(''); }}
          className="min-h-9 rounded-control border border-line px-3 text-xs font-semibold hover:border-ink"
        >
          Cancel
        </button>
      </div>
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
export function McqItem({ question, resumed, onAnswered, onReported }: {
  question: Located<McqItemData>;
  resumed?: ResumedAnswer;
  onAnswered: (id: string, correct: boolean) => void;
  onReported: () => void;
}) {
  // A previously recorded answer is restored on load, so a reload does not silently
  // mark the item unanswered and let the student re-answer what they already did.
  const [choice, setChoice] = useState<Choice | null>(
    resumed && resumed.correct !== null ? { picked: resumed.answer, correct: resumed.correct } : null,
  );
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const keyed = question.options.find((option) => option.key === question.answer);

  async function save(picked: string, correct: boolean) {
    setSaveState('saving');
    const ok = await saveAttempt({
      course: question.course,
      topicId: question.topicId,
      questionId: question.id,
      answer: picked,
      correct,
    });
    setSaveState(ok ? 'saved' : 'failed');
    if (ok) onAnswered(question.id, correct);
  }

  function choose(key: string) {
    if (choice) return;
    const correct = key === question.answer;
    // The choice and its feedback stay on screen even if the save fails, so the
    // student is never made to answer twice and the retry re-sends this same answer.
    setChoice({ picked: key, correct });
    void save(key, correct);
  }

  return <article className="rounded-panel border border-line bg-paper p-5 shadow-sm" aria-labelledby={`${question.id}-stem`}>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-muted">{difficultyLabel(question.difficulty)}</span>
      <FlagForm course={question.course} topicId={question.topicId} questionId={question.id} onReported={onReported} />
    </div>
    <p id={`${question.id}-stem`} className="mb-4 text-base font-semibold leading-7"><Math>{question.stem}</Math></p>
    <fieldset disabled={choice !== null} className="space-y-2">
      <legend className="sr-only">Choose one answer</legend>
      {question.options.map((option) => {
        const isKey = option.key === question.answer;
        const isPicked = choice?.picked === option.key;
        const tone = choice !== null && isKey ? 'border-ink bg-soft' : 'border-line bg-paper hover:border-ink';
        return <div key={option.key}>
          <label className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-control border px-4 py-3 ${tone}`}>
            <input
              type="radio"
              name={question.id}
              value={option.key}
              checked={isPicked}
              onChange={() => choose(option.key)}
              className="mt-1 size-4 accent-[var(--color-ink)]"
            />
            <span className="text-sm font-semibold">{option.key}</span>
            <span className="text-sm leading-6"><Math>{option.text}</Math></span>
          </label>
          {choice !== null && (
            <p className="mt-1 pl-4 text-sm leading-6 text-muted"><Math>{option.rationale}</Math></p>
          )}
        </div>;
      })}
    </fieldset>
    {choice !== null && saveState === 'failed' && <RetrySave onRetry={() => void save(choice.picked, choice.correct)} />}
    {choice !== null && (
      <p className="mt-4 text-sm font-semibold">
        {choice.correct
          ? 'Correct. Read the notes above, then carry on.'
          : <>Not quite. The answer is {keyed?.key}. Read the notes above, then try the next one.</>}
      </p>
    )}
  </article>;
}

/**
 * A free-response item. There is no grader yet, so the student writes their working and
 * then reveals the rubric to self-check against it. "Check later" saves the attempt
 * without showing the criteria, which is the honest thing to offer when nobody is
 * marking it.
 */
function FrqItem({ question, resumed, onAnswered, onReported }: {
  question: Located<FrqItemData>;
  resumed?: ResumedAnswer;
  onAnswered: (id: string, correct: boolean | null) => void;
  onReported: () => void;
}) {
  const [draft, setDraft] = useState(resumed?.answer ?? '');
  // A restored answer was deliberately left unchecked, so it stays un-revealed.
  const [revealed, setRevealed] = useState(false);
  const [saveState, setSaveState] = useState<SaveState | null>(resumed ? 'saved' : null);
  // The text that was actually sent, so a retry re-sends it even if the box was edited since.
  const [sent, setSent] = useState(resumed?.answer ?? '');

  async function save(answer: string) {
    setSaveState('saving');
    const ok = await saveAttempt({
      course: question.course,
      topicId: question.topicId,
      questionId: question.id,
      answer,
    });
    setSaveState(ok ? 'saved' : 'failed');
    if (ok) onAnswered(question.id, null);
  }

  function submit(reveal: boolean) {
    if (draft.trim().length === 0) return;
    setRevealed(reveal);
    setSent(draft);
    void save(draft);
  }

  return <article className="rounded-panel border border-line bg-paper p-5 shadow-sm" aria-labelledby={`${question.id}-stem`}>
    <div className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-muted">{difficultyLabel(question.difficulty)}</span>
      <span className="text-xs text-muted">Free response</span>
      <FlagForm course={question.course} topicId={question.topicId} questionId={question.id} onReported={onReported} />
    </div>
    <p id={`${question.id}-stem`} className="mb-4 text-base font-semibold leading-7"><Math>{question.stem}</Math></p>
    <label className="block">
      <span className="mb-1 block text-sm font-semibold">Your answer</span>
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={6}
        className="w-full rounded-control border border-line bg-paper px-4 py-3 text-sm leading-6"
        placeholder="Write your working here."
      />
    </label>
    <div className="mt-3 flex flex-wrap gap-3">
      <button
        type="button"
        disabled={draft.trim().length === 0}
        onClick={() => submit(true)}
        className="min-h-11 rounded-control bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
      >
        Check my answer
      </button>
      <button
        type="button"
        disabled={draft.trim().length === 0}
        onClick={() => submit(false)}
        className="min-h-11 rounded-control border border-line px-5 text-sm font-semibold hover:border-ink"
      >
        Save and check later
      </button>
    </div>
    {revealed && (
      <div className="mt-4 rounded-control bg-soft p-4">
        <h3 className="mb-2 text-sm font-bold">What a full-credit answer shows</h3>
        <ul className="space-y-2">
          {question.rubric.map((criterion, index) => (
            <li key={index} className="flex gap-2 text-sm leading-6">
              <span className="shrink-0 font-bold">{criterion.points} pt</span>
              <span><Math>{criterion.criterion}</Math></span>
            </li>
          ))}
        </ul>
      </div>
    )}
    {saveState === 'failed' && <RetrySave onRetry={() => void save(sent)} />}
    {saveState === 'saved' && !revealed && (
      <p className="mt-3 text-sm text-muted">Saved. Come back when you want to compare it with the rubric.</p>
    )}
  </article>;
}

function difficultyLabel(difficulty: number): string {
  if (difficulty <= 1) return 'Getting started';
  if (difficulty === 2) return 'Stretching';
  return 'Challenge';
}

export function PracticeSet({ questions, course, topicId, resumed = [] }: {
  questions: PracticeQuestion[];
  course: string;
  topicId: string;
  resumed?: ResumedAnswer[];
}) {
  const byId = useMemo(() => new Map(resumed.map((item) => [item.questionId, item])), [resumed]);
  const [answered, setAnswered] = useState<Record<string, boolean | null>>(
    // Seeded from the server so the counter matches what is already on record.
    () => Object.fromEntries(resumed.map((item) => [item.questionId, item.correct])),
  );
  const [flagCount, setFlagCount] = useState(0);
  const countReport = useCallback(() => setFlagCount((current) => current + 1), []);

  const graded = useMemo(() => questions.filter((q): q is McqItemData => q.kind === 'mcq'), [questions]);
  const freeResponse = useMemo(() => questions.filter((q): q is FrqItemData => q.kind === 'frq'), [questions]);
  const done = Object.keys(answered).length;
  const correct = Object.values(answered).filter((value) => value === true).length;
  const gradable = Object.values(answered).filter((value) => value !== null && value !== undefined).length;

  

  return <div className="space-y-8">
    <div className="rounded-card border border-line bg-paper p-5 shadow-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-xl font-extrabold">{questions.length} questions</h2>
        <p className="text-sm text-muted">{done} answered</p>
      </div>
      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-soft" role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={questions.length} aria-label="Questions answered">
        <div className="h-full rounded-full bg-ink" style={{ width: `${questions.length === 0 ? 0 : (done / questions.length) * 100}%` }} />
      </div>
      {gradable > 0 && (
        <p className="mt-3 text-sm text-muted">
          {correct} of {gradable} multiple-choice questions right so far. Free-response answers are saved for you to check yourself.
        </p>
      )}
    </div>

    <section aria-labelledby="mcq-heading">
      <h2 id="mcq-heading" className="mb-3 font-display text-2xl font-extrabold">Multiple choice</h2>
      <div className="space-y-4">
        {graded.map((question) => (
          <McqItem
            key={question.id}
            question={{ ...question, course, topicId }}
            resumed={byId.get(question.id)}
            onAnswered={(id, correct) => setAnswered((current) => ({ ...current, [id]: correct }))}
            onReported={countReport}
          />
        ))}
      </div>
    </section>

    <section aria-labelledby="frq-heading">
      <h2 id="frq-heading" className="mb-3 font-display text-2xl font-extrabold">Free response</h2>
      <div className="space-y-4">
        {freeResponse.map((question) => (
          <FrqItem
            key={question.id}
            question={{ ...question, course, topicId }}
            resumed={byId.get(question.id)}
            onAnswered={(id, correct) => setAnswered((current) => ({ ...current, [id]: correct }))}
            onReported={countReport}
          />
        ))}
      </div>
    </section>

    {flagCount > 0 && (
      <p className="text-sm text-muted">Thanks. You reported {flagCount} question{flagCount === 1 ? '' : 's'} for review.</p>
    )}
  </div>;
}