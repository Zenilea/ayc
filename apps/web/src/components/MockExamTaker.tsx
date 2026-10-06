'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useRouter } from 'next/navigation';
import {
  mockExamTimeWarning,
  beginMockExamSubmit,
  remainingMockTime,
  shouldAutoSubmitMockExam,
  startMockExamClock,
} from '@/lib/mock-exam-time';

type Question = {
  id: string;
  stem: string;
  difficulty: 1 | 2 | 3;
  kind: 'mcq';
  options: { key: string; text: string }[];
};
type ExamState = {
  id: string;
  kind?: 'mock' | 'unit' | 'challenge';
  questions: Question[];
  answers: Record<string, string>;
  answerSequences: Record<string, number>;
  flags: string[];
  deadlineAt: string | Date | null;
  startedAt: string | Date;
  serverNow: string | Date;
};

function questionStatusLabel(
  number: number,
  flagged: boolean,
  answered: boolean,
) {
  return `Question ${number}${flagged ? ', flagged' : ''}${answered ? ', answered' : ', unanswered'}`;
}

function gridQuestionClass(
  questionId: string,
  answers: Record<string, string>,
  flags: Set<string>,
) {
  return [
    'w-full text-sm',
    answers[questionId] ? 'bg-[var(--course-tint)]' : '',
    flags.has(questionId) ? 'font-extrabold underline' : '',
  ].join(' ');
}

export function MockExamTaker({
  course,
  exam,
}: {
  course: string;
  exam: ExamState;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState(exam.answers);
  const [active, setActive] = useState(0);
  const [flags, setFlags] = useState<Set<string>>(() => new Set(exam.flags));
  const [savingFlag, setSavingFlag] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [timeWarning, setTimeWarning] = useState('');
  const [hydrated, setHydrated] = useState(false);
  const pendingSaves = useRef<Promise<void>[]>([]);
  const answerSequences = useRef<Record<string, number>>(exam.answerSequences);
  const submitted = useRef(false);
  const announcedThresholds = useRef(new Set<number>());
  const dialog = useRef<HTMLDialogElement>(null);
  const gridDialog = useRef<HTMLDialogElement>(null);
  const question = exam.questions[active];
  const remaining = exam.deadlineAt
    ? remainingMockTime(exam.deadlineAt, exam.serverNow, elapsedMs)
    : Number.POSITIVE_INFINITY;
  const unanswered = exam.questions.length - Object.keys(answers).length;
  const label = useMemo(
    () =>
      `${Math.floor(remaining / 60000)}:${String(Math.floor((remaining % 60000) / 1000)).padStart(2, '0')}`,
    [remaining],
  );
  useEffect(() => {
    return startMockExamClock(setElapsedMs);
  }, []);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    const warning = mockExamTimeWarning(remaining, announcedThresholds.current);
    if (!warning) return;
    warning.thresholds.forEach((threshold) =>
      announcedThresholds.current.add(threshold),
    );
    setAnnouncement(warning.message);
    setTimeWarning(warning.message);
  }, [remaining]);

  const answer = async (option: string) => {
    if (!question) return;
    setAnswers((old) => ({ ...old, [question.id]: option }));
    const sequence = (answerSequences.current[question.id] ?? 0) + 1;
    answerSequences.current[question.id] = sequence;
    setSaving(true);
    setError('');
    const pending = (async () => {
      try {
        const response = await fetch(`/api/mock-exams/${exam.id}/answers`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            questionId: question.id,
            answer: option,
            sequence,
          }),
        });
        if (!response.ok)
          setError(
            'Your answer could not be saved. Check your connection and try again.',
          );
      } catch {
        setError(
          'Your answer could not be saved. Check your connection and try again.',
        );
      } finally {
        setSaving(false);
      }
    })();
    pendingSaves.current.push(pending);
    void pending.finally(() => {
      pendingSaves.current = pendingSaves.current.filter(
        (item) => item !== pending,
      );
    });
  };

  const toggleFlag = async () => {
    if (!question || savingFlag) return;
    const flagged = !flags.has(question.id);
    setSavingFlag(true);
    setError('');
    try {
      const response = await fetch(`/api/mock-exams/${exam.id}/flags`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId: question.id, flagged }),
      });
      if (!response.ok) throw new Error('Flag request failed');
      setFlags((current) => {
        const next = new Set(current);
        if (flagged) next.add(question.id);
        else next.delete(question.id);
        return next;
      });
    } catch {
      setError(
        'Your flag could not be saved. Check your connection and try again.',
      );
    } finally {
      setSavingFlag(false);
    }
  };

  const submit = useCallback(async () => {
    if (!beginMockExamSubmit(submitted)) return;
    dialog.current?.close();
    await Promise.all(pendingSaves.current);
    try {
      const response = await fetch(`/api/mock-exams/${exam.id}/submit`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error('Submit request failed');
      router.push(`/c/${course}/mock-exam/${exam.id}`);
    } catch {
      submitted.current = false;
      setError('The exam could not be submitted. Try again.');
    }
  }, [course, exam.id, router]);

  useEffect(() => {
    if (shouldAutoSubmitMockExam(exam.deadlineAt, remaining)) void submit();
  }, [remaining, exam.deadlineAt, submit]);

  const openSubmitDialog = () => dialog.current?.showModal();
  if (!question) return <p>No questions are available for this exam.</p>;
  return (
    <div
      data-exam-hydrated={hydrated ? 'true' : 'false'}
      className="grid gap-6 pb-20 lg:grid-cols-[minmax(0,1fr)_16rem] lg:pb-0"
    >
      <section className="rounded-panel border border-line bg-paper p-6 shadow-card">
        <div className="sticky top-16 z-10 mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line bg-paper py-3">
          <p className="font-semibold">
            Question {active + 1} of {exam.questions.length}
          </p>
          {exam.deadlineAt && (
            <p aria-live="off" className="text-muted">
              Time left: {label}
            </p>
          )}
        </div>
        {exam.deadlineAt && (
          <>
            <p className="sr-only" role="status" aria-live="polite">
              {announcement}
            </p>
            {timeWarning && remaining > 0 && (
              <p className="mb-4 rounded-control bg-soft p-3 text-sm font-semibold">
                {timeWarning}
              </p>
            )}
          </>
        )}
        <fieldset className="space-y-3">
          <legend className="mb-6 text-xl font-semibold leading-8">
            {question.stem}
          </legend>
          {question.options.map((option) => {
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
                  onChange={() => void answer(option.key)}
                  className="mt-1 size-4 accent-[var(--course-accent)]"
                />
                <span className="font-bold">{option.key}</span>
                <span>{option.text}</span>
              </label>
            );
          })}
        </fieldset>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            type="button"
            onClick={() => void toggleFlag()}
            disabled={savingFlag}
          >
            {savingFlag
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
        {saving && <p className="mt-3 text-sm text-muted">Saving answer...</p>}
        {error && (
          <p role="alert" className="mt-3 text-sm text-muted">
            {error}
          </p>
        )}
      </section>
      <aside className="hidden h-fit rounded-panel border border-line bg-paper p-6 shadow-card lg:block">
        <h2 className="mb-4 font-display text-xl font-extrabold">
          Question grid
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {exam.questions.map((item, i) => (
            <Button
              variant={answers[item.id] ? 'quiet' : 'secondary'}
              size="icon"
              key={item.id}
              aria-label={questionStatusLabel(
                i + 1,
                flags.has(item.id),
                Boolean(answers[item.id]),
              )}
              aria-current={active === i ? 'step' : undefined}
              onClick={() => setActive(i)}
              className={gridQuestionClass(item.id, answers, flags)}
            >
              {i + 1}
            </Button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">
          {Object.keys(answers).length} answered · {flags.size} flagged
        </p>
        <Button
          type="button"
          onClick={openSubmitDialog}
          size="large"
          className="mt-6 w-full"
        >
          Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
        </Button>
      </aside>
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t border-line bg-paper p-3 shadow-card lg:hidden">
        <p className="text-sm font-semibold">
          {Object.keys(answers).length} of {exam.questions.length} answered
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => gridDialog.current?.showModal()}
          >
            Question list
          </Button>
          <Button type="button" onClick={openSubmitDialog}>
            Submit
          </Button>
        </div>
      </div>
      <dialog
        ref={gridDialog}
        aria-labelledby="mobile-grid-title"
        className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-panel border border-line bg-paper p-6 shadow-card backdrop:bg-ink/30"
      >
        <h2
          id="mobile-grid-title"
          className="mb-4 font-display text-xl font-extrabold"
        >
          Question list
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {exam.questions.map((item, index) => (
            <Button
              type="button"
              key={item.id}
              variant={answers[item.id] ? 'quiet' : 'secondary'}
              size="icon"
              aria-label={questionStatusLabel(
                index + 1,
                flags.has(item.id),
                Boolean(answers[item.id]),
              )}
              aria-current={active === index ? 'step' : undefined}
              onClick={() => {
                setActive(index);
                gridDialog.current?.close();
              }}
            >
              {index + 1}
            </Button>
          ))}
        </div>
      </dialog>
      <dialog
        ref={dialog}
        aria-labelledby="submit-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-line bg-paper p-6 shadow-card backdrop:bg-ink/30"
      >
        <h2 id="submit-title" className="font-display text-2xl font-extrabold">
          Submit your {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}?
        </h2>
        <p className="mt-3 leading-7 text-muted">
          {unanswered === 0
            ? 'You have answered every question.'
            : `${unanswered} ${unanswered === 1 ? 'question is' : 'questions are'} unanswered.`}{' '}
          You cannot change answers after submitting.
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
            Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
