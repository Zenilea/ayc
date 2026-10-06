'use client';

import { useEffect, useState } from 'react';
import { Math } from './Math';
import {
  displayedOptionLetter,
  translateOptionReferences,
} from '@/lib/option-display';
import {
  RetrySave,
  saveAttempt,
  TutorQuestionLink,
  difficultyLabel,
  type Located,
  type SaveState,
} from './PracticeItemShared';
import { FlagForm } from './FlagForm';
import {
  practiceOptionIndex,
  shuffleOptions,
  type McqItemData,
  type McqReveal,
  type ResumedAnswer,
} from './practice-types';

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
  const [showAllExplanations, setShowAllExplanations] = useState(false);
  const [keyboardChoice, setKeyboardChoice] = useState<string | null>(null);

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
      if (event.key === 'Enter' && keyboardChoice) {
        event.preventDefault();
        choose(keyboardChoice);
        setKeyboardChoice(null);
        return;
      }
      if (event.key === 'Escape') {
        setKeyboardChoice(null);
        return;
      }
      const index = practiceOptionIndex(event.key);
      if (index === null || !displayOptions[index]) return;
      event.preventDefault();
      setKeyboardChoice(displayOptions[index].key);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    displayOptions,
    keyboardChoice,
    keyboardShortcuts,
    picked,
    question.options,
    saveState,
  ]);

  return (
    <article
      className="rounded-panel border border-line bg-paper p-6 shadow-card"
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
          Choose an answer with 1-4 or A-D, then press Enter.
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
                  checked={
                    isPicked ||
                    (picked === null && keyboardChoice === option.key)
                  }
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
              {reveal !== null &&
                (isPicked || isKey || showAllExplanations) && (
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
            'Correct.'
          ) : (
            <>
              Not quite. The answer is{' '}
              {displayedOptionLetter(displayOptions, reveal.answer)}.
            </>
          )}
        </p>
      )}
      {reveal !== null && (
        <button
          type="button"
          className="mt-2 text-sm font-semibold underline underline-offset-2"
          aria-expanded={showAllExplanations}
          onClick={() => setShowAllExplanations((value) => !value)}
        >
          {showAllExplanations
            ? 'Hide other explanations'
            : 'Show all explanations'}
        </button>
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
