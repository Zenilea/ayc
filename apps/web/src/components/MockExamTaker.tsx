'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { MockExamNavigation } from '@/components/MockExamNavigation';
import { MockExamFrqSection } from '@/components/MockExamFrqSection';
import {
  QuestionStimulus,
  renderFrqStem,
} from '@/components/PracticeItemShared';
import { useRouter } from 'next/navigation';
import { useSequencedSaves } from '@/lib/use-sequenced-saves';
import { mockExamSubmitResponseSchema } from '@/lib/api-schemas';
import { useHydrated } from '@/lib/use-hydrated';
import {
  mockExamTimeWarning,
  remainingMockTime,
  startMockExamClock,
} from '@/lib/mock-exam-time';

type Question = {
  id: string;
  stem: string;
  difficulty: 1 | 2 | 3;
  kind: 'mcq';
  options: { key: string; text: string }[];
  stimulus?: { title: string; body: string };
};
type ExamState = {
  id: string;
  partIndex: number;
  kind?: 'mock' | 'unit' | 'challenge';
  questions: Question[];
  frqQuestions: { id: string; stem: string; difficulty: 1 | 2 | 3 }[];
  section: 'mcq' | 'frq';
  frqAnswers: Record<string, string>;
  frqAnswerSequences: Record<string, number>;
  frqDeadlineAt: string | Date | null;
  answers: Record<string, string>;
  answerSequences: Record<string, number>;
  flags: string[];
  deadlineAt: string | Date | null;
  startedAt: string | Date;
  serverNow: string | Date;
  partLabel?: string;
  hasNextPart?: boolean;
  hasNextInSection?: boolean;
  nextPartLabel?: string;
};

export function MockExamTaker({
  course,
  exam,
}: {
  course: string;
  exam: ExamState;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(exam.answers);
  const [frqAnswers, setFrqAnswers] = useState(exam.frqAnswers);
  const [activeFrq, setActiveFrq] = useState(0);
  const [active, setActive] = useState(0);
  const [flags, setFlags] = useState<Set<string>>(() => new Set(exam.flags));
  const [clock, setClock] = useState({ deadlineAt: 0, elapsedMs: 0 });
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState({ at: 0, text: '' });
  const [timeWarning, setTimeWarning] = useState({ at: 0, text: '' });
  const hydrated = useHydrated();
  const { saveAnswer, saveFlag, flush, isSaving, errorFor } = useSequencedSaves(
    exam.id,
    {
      ...exam.answerSequences,
      ...exam.frqAnswerSequences,
    },
  );
  const submitted = useRef(false);
  const submittedPart = useRef(exam.partIndex);
  const announcedThresholds = useRef(new Set<number>());
  const warningDeadline = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const question = exam.questions[active];
  const frqQuestion = exam.frqQuestions[activeFrq];
  const currentDeadline =
    exam.section === 'frq' ? exam.frqDeadlineAt : exam.deadlineAt;
  const deadlineAt = currentDeadline ? new Date(currentDeadline).getTime() : 0;
  useEffect(() => {
    if (submittedPart.current === exam.partIndex) return;
    submittedPart.current = exam.partIndex;
    submitted.current = false;
    setError('');
  }, [exam.partIndex]);
  const currentAnnouncement =
    announcement.at === deadlineAt ? announcement.text : '';
  const currentTimeWarning =
    timeWarning.at === deadlineAt ? timeWarning.text : '';
  const elapsedMs = clock.deadlineAt === deadlineAt ? clock.elapsedMs : 0;
  const remaining = currentDeadline
    ? remainingMockTime(currentDeadline, exam.serverNow, elapsedMs)
    : Number.POSITIVE_INFINITY;
  const unanswered = exam.questions.filter((item) => !answers[item.id]).length;
  const label = useMemo(
    () =>
      `${Math.floor(remaining / 60000)}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0')}`,
    [remaining],
  );
  useEffect(() => {
    const warning = mockExamTimeWarning(remaining, announcedThresholds.current);
    if (!warning) return;
    warning.thresholds.forEach((threshold) =>
      announcedThresholds.current.add(threshold),
    );
    setAnnouncement({ at: deadlineAt, text: warning.message });
    setTimeWarning({ at: deadlineAt, text: warning.message });
  }, [deadlineAt, remaining]);

  const answer = (option: string) => {
    if (!question) return;
    setAnswers((old) => ({ ...old, [question.id]: option }));
    setError('');
    void saveAnswer(question.id, option);
  };

  const toggleFlag = () => {
    if (!question || isSaving('flag', question.id)) return;
    const flagged = !flags.has(question.id);
    setError('');
    void saveFlag(question.id, flagged).then((saved) => {
      if (!saved) return;
      setFlags((current) => {
        const next = new Set(current);
        if (flagged) next.add(question.id);
        else next.delete(question.id);
        return next;
      });
    });
  };

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    dialog.current?.close();
    try {
      if (!(await flush())) {
        submitted.current = false;
        setError('Your latest answer could not be saved. Try again.');
        return;
      }
      const response = await fetch(`/api/mock-exams/${exam.id}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          section: exam.section,
          partIndex: exam.partIndex,
        }),
      });
      if (response.status === 409) {
        const current = mockExamSubmitResponseSchema.parse(
          await response.json(),
        );
        if (current.submitted) {
          router.push(`/c/${course}/mock-exam/${exam.id}`);
          return;
        }
        setError('');
        router.refresh();
        return;
      }
      if (!response.ok) throw new Error('Submit request failed');
      const result = mockExamSubmitResponseSchema.parse(await response.json());
      if (result.section && !result.submitted) {
        router.refresh();
        return;
      }
      router.push(`/c/${course}/mock-exam/${exam.id}`);
    } catch {
      submitted.current = false;
      setError('The exam could not be submitted. Try again.');
    }
  }, [course, exam.id, exam.partIndex, exam.section, flush, router]);

  useEffect(
    () =>
      startMockExamClock((elapsedMs) => {
        if (warningDeadline.current !== deadlineAt) {
          warningDeadline.current = deadlineAt;
          announcedThresholds.current.clear();
        }
        setClock({ deadlineAt, elapsedMs });
        const currentRemaining = currentDeadline
          ? remainingMockTime(currentDeadline, exam.serverNow, elapsedMs)
          : Number.POSITIVE_INFINITY;
        if (currentDeadline && currentRemaining <= 0) void submit();
      }),
    [currentDeadline, deadlineAt, exam.serverNow, submit],
  );

  const openSubmitDialog = () => dialog.current?.showModal();
  if (exam.section === 'frq') {
    if (!frqQuestion) return <p>No free-response questions are available.</p>;
    return (
      <MockExamFrqSection
        question={frqQuestion}
        hasNextPart={exam.hasNextInSection ?? false}
        continueLabel={`Continue to ${exam.nextPartLabel ?? 'the next part'}`}
        answer={frqAnswers[frqQuestion.id] ?? ''}
        index={activeFrq}
        total={exam.frqQuestions.length}
        timeLeft={label}
        partLabel={exam.partLabel ?? 'Section II'}
        hasDeadline={Boolean(currentDeadline)}
        hydrated={hydrated}
        error={error || errorFor('answer', frqQuestion.id)}
        saving={isSaving('answer', frqQuestion.id)}
        timeWarning={
          currentTimeWarning && remaining > 0 ? currentTimeWarning : ''
        }
        onAnswerChange={(value) => {
          setFrqAnswers((old) => ({ ...old, [frqQuestion.id]: value }));
          void saveAnswer(frqQuestion.id, value, 800);
        }}
        onPrevious={() => setActiveFrq(activeFrq - 1)}
        onNext={() => setActiveFrq(activeFrq + 1)}
        onSubmit={() => dialog.current?.showModal()}
        onConfirmSubmit={() => void submit()}
        dialog={dialog}
      />
    );
  }
  if (!question) return <p>No questions are available for this exam.</p>;
  return (
    <div
      data-exam-hydrated={hydrated ? 'true' : 'false'}
      className="grid gap-6 pb-20 lg:grid-cols-[minmax(0,1fr)_16rem] lg:pb-0"
    >
      <section
        aria-label={exam.partLabel ?? 'Section I'}
        className="rounded-panel border border-line bg-paper p-6 shadow-card"
      >
        {exam.kind === 'mock' && (
          <p className="mb-2 text-sm font-semibold">
            {exam.partLabel ?? 'Section I · Multiple choice'}
          </p>
        )}
        <div className="sticky top-28 z-10 mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper py-3">
          <p className="font-semibold">
            Question {active + 1} of {exam.questions.length}
          </p>
          {currentDeadline && (
            <p
              role="timer"
              aria-label="Time remaining"
              aria-live="off"
              className="hidden text-muted lg:block"
            >
              Time left: {label}
            </p>
          )}
        </div>
        {currentDeadline && (
          <>
            <p className="sr-only" role="status" aria-live="polite">
              {currentAnnouncement}
            </p>
            {currentTimeWarning && remaining > 0 && (
              <p className="mb-4 rounded-control bg-soft p-3 text-sm font-semibold">
                {currentTimeWarning}
              </p>
            )}
          </>
        )}
        <QuestionStimulus stimulus={question.stimulus} />
        <fieldset className="space-y-3">
          <legend className="mb-6 text-xl font-semibold leading-8">
            {renderFrqStem(question.stem)}
          </legend>
          {question.options.map((option, index) => {
            const selected = answers[question.id] === option.key;
            const choiceState = selected
              ? 'border-[var(--course-accent)] bg-[var(--course-tint)]'
              : 'border-line';
            return (
              <label
                key={option.key}
                className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-control border p-4 hover:border-ink ${choiceState}`}
              >
                <input
                  type="radio"
                  name={`exam-${question.id}`}
                  value={option.key}
                  checked={answers[question.id] === option.key}
                  onChange={() => answer(option.key)}
                  className="mt-1 size-4 accent-[var(--course-accent)]"
                />
                <span className="font-bold" data-option-letter>
                  {String.fromCharCode(65 + index)}
                </span>
                <span>{option.text}</span>
              </label>
            );
          })}
        </fieldset>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            type="button"
            onClick={toggleFlag}
            disabled={isSaving('flag', question.id)}
          >
            {isSaving('flag', question.id)
              ? 'Saving flag…'
              : flags.has(question.id)
                ? 'Flagged for review'
                : 'Flag for review'}
          </Button>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={active === 0}
              onClick={() => setActive(active - 1)}
              className="disabled:text-muted"
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={active === exam.questions.length - 1}
              onClick={() => setActive(active + 1)}
              className="disabled:text-muted"
            >
              Next
            </Button>
          </div>
        </div>
        {isSaving('answer', question.id) && (
          <p className="mt-3 text-sm text-muted">Saving answer...</p>
        )}
        {(error ||
          errorFor('answer', question.id) ||
          errorFor('flag', question.id)) && (
          <p role="alert" className="mt-3 text-sm text-muted">
            {error ||
              errorFor('answer', question.id) ||
              errorFor('flag', question.id)}
          </p>
        )}
      </section>
      <MockExamNavigation
        questions={exam.questions}
        answers={answers}
        flags={flags}
        active={active}
        kind={exam.kind}
        onSelect={setActive}
        onSubmit={openSubmitDialog}
        timeLeft={label}
        hasDeadline={Boolean(currentDeadline)}
        submitLabel={
          exam.hasNextInSection
            ? `Continue to ${exam.nextPartLabel ?? 'the next part'}`
            : undefined
        }
      />
      <dialog
        ref={dialog}
        aria-labelledby="submit-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-line bg-paper p-6 shadow-card backdrop:bg-ink/30"
      >
        <h2 id="submit-title" className="font-display text-2xl font-extrabold">
          {exam.kind === 'mock' && exam.hasNextInSection
            ? `Continue from ${exam.partLabel ?? 'this part'}?`
            : exam.kind === 'mock' && exam.section === 'mcq'
              ? 'Submit Section I?'
              : `Submit your ${exam.kind === 'challenge' ? 'challenge' : 'test'}?`}
        </h2>
        <p className="mt-3 leading-7 text-muted">
          {unanswered === 0
            ? 'You have answered every question.'
            : `${unanswered} ${unanswered === 1 ? 'question is' : 'questions are'} unanswered.`}{' '}
          {exam.kind === 'mock' && exam.hasNextPart
            ? 'This part locks when you continue. You cannot change its answers afterward.'
            : exam.kind === 'mock' && exam.section === 'mcq'
              ? 'This part locks when you continue. You cannot change its answers afterward.'
              : 'You cannot change answers after submitting.'}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="secondary"
            type="button"
            onClick={() => dialog.current?.close()}
          >
            Keep working
          </Button>
          <Button type="button" onClick={() => void submit()}>
            {exam.kind === 'mock' && exam.hasNextInSection
              ? `Continue to ${exam.nextPartLabel ?? 'the next part'}`
              : exam.kind === 'mock' && exam.section === 'mcq'
                ? 'Continue to Section II'
                : exam.kind === 'mock'
                  ? 'Submit exam'
                  : `Submit ${exam.kind === 'challenge' ? 'challenge' : 'test'}`}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
