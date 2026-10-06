'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Math } from './Math';
import {
  RetrySave,
  saveAttempt,
  TutorQuestionLink,
  difficultyLabel,
  renderFrqStem,
  type Located,
  type SaveState,
} from './PracticeItemShared';
import { FlagForm } from './FlagForm';
import type {
  FrqGradeDisplay,
  FrqItemData,
  ResumedAnswer,
  RubricCriterion,
} from './practice-types';

/** A free-response item with rubric review and an optional AI grade for a saved answer. */
export function FrqItem({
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
      className="rounded-panel border border-line bg-paper p-6 shadow-card"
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
        {renderFrqStem(question.stem)}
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
          className="text-sm font-semibold"
        >
          Check my answer
        </Button>
        <Button
          variant="secondary"
          type="button"
          disabled={draft.trim().length === 0}
          onClick={() => submit(false)}
          size="large"
          className="text-sm"
        >
          Save and check later
        </Button>
      </div>
      {draft.trim().length === 0 && (
        <p className="mt-2 text-sm text-muted">Pick an answer first.</p>
      )}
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
                {grade.total} of {grade.max}{' '}
                {grade.max === 1 ? 'point' : 'points'}
              </p>
              <ul className="mt-3 space-y-3">
                {grade.criteria.map((criterion, index) => (
                  <li
                    key={index}
                    className="grid gap-2 text-sm leading-6 sm:grid-cols-[minmax(0,1fr)_auto]"
                  >
                    <p className="font-semibold">
                      {(rubric?.[index]?.criterion ?? 'Criterion').replace(
                        /[.:]+$/,
                        '',
                      )}
                    </p>
                    <p className="font-semibold">
                      {criterion.awarded} of {criterion.max}{' '}
                      {criterion.max === 1 ? 'point' : 'points'}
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
                className="text-sm"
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
