'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  mockExamTimeWarning,
  remainingMockTime,
  shouldAutoSubmitMockExam,
} from '@/lib/mock-exam-time';
import { Button } from './ui/button';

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
  flags: string[];
  deadlineAt: string | Date | null;
  startedAt: string | Date;
  serverNow: string | Date;
};

export function PracticeTestLauncher({
  course,
  kind,
  unit,
  title,
  count,
}: {
  course: string;
  kind: 'unit' | 'challenge';
  unit?: number;
  title: string;
  count: number;
}) {
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const start = async () => {
    setError('');
    const response = await fetch('/api/mock-exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        course,
        kind,
        ...(unit === undefined ? {} : { unit }),
      }),
    });
    const data = await response.json();
    if (!response.ok)
      return setError(data.error ?? 'Could not start this test.');
    if (kind === 'unit')
      window.location.href = `/c/${course}/mock-exam?kind=unit&unit=${unit}`;
    else window.location.href = `/c/${course}/mock-exam?kind=challenge`;
  };
  return (
    <div data-exam-launcher-hydrated={hydrated ? 'true' : 'false'}>
      <p className="mt-1 text-sm text-muted">
        Untimed multiple-choice practice with{' '}
        {kind === 'unit' ? `up to ${count}` : count} questions.
      </p>
      <Button
        type="button"
        onClick={() => void start()}
        className="mt-4 min-h-12 font-semibold"
      >
        Start {title}
      </Button>
      {error && (
        <p role="alert" className="mt-3 text-sm text-muted">
          {error}
        </p>
      )}
    </div>
  );
}

export function MockExamLauncher({
  course,
  title,
  counts,
  minutes,
  sourceUrl,
}: {
  course: string;
  title: string;
  counts: { full: number; half: number };
  minutes: { full: number; half: number };
  sourceUrl: string;
}) {
  const [error, setError] = useState('');
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const start = async (length: 'full' | 'half') => {
    setError('');
    const response = await fetch('/api/mock-exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ course, length }),
    });
    const data = await response.json();
    if (!response.ok)
      return setError(data.error ?? 'Could not start this exam.');
    window.location.reload();
  };
  return (
    <section
      className="mb-8 rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7"
      data-exam-launcher-hydrated={hydrated ? 'true' : 'false'}
    >
      <h2 className="font-display text-2xl font-extrabold">Mock exam</h2>
      <p className="mt-2 max-w-2xl leading-7 text-muted">
        Practice the multiple-choice section for {title}. Choose a full or
        half-length session. Exam format:{' '}
        <a
          className="underline"
          href={sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          College Board
        </a>
        .
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        {(['full', 'half'] as const).map((length) => (
          <Button
            type="button"
            key={length}
            onClick={() => void start(length)}
            className="min-h-12 font-semibold"
          >
            Start {length} ({counts[length]} questions, {minutes[length]}{' '}
            minutes)
          </Button>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-muted">
          {error}
        </p>
      )}
    </section>
  );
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
  const [hydrated, setHydrated] = useState(false);
  const pendingSaves = useRef<Promise<void>[]>([]);
  const submitted = useRef(false);
  const announcedThresholds = useRef(new Set<number>());
  const dialog = useRef<HTMLDialogElement>(null);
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
    const started = performance.now();
    const timer = setInterval(
      () => setElapsedMs(performance.now() - started),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  useEffect(() => setHydrated(true), []);
  useEffect(() => {
    const warning = mockExamTimeWarning(remaining, announcedThresholds.current);
    if (!warning) return;
    warning.thresholds.forEach((threshold) =>
      announcedThresholds.current.add(threshold),
    );
    setAnnouncement(warning.message);
  }, [remaining]);

  const answer = async (option: string) => {
    if (!question) return;
    setAnswers((old) => ({ ...old, [question.id]: option }));
    setSaving(true);
    setError('');
    const pending = (async () => {
      try {
        const response = await fetch(`/api/mock-exams/${exam.id}/answers`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ questionId: question.id, answer: option }),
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
    if (submitted.current) return;
    submitted.current = true;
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
      className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]"
      data-exam-hydrated={hydrated ? 'true' : 'false'}
    >
      <section className="rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7">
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
          <p className="sr-only" role="status" aria-live="polite">
            {announcement}
          </p>
        )}
        <fieldset className="space-y-3">
          <legend className="mb-6 text-xl font-semibold leading-8">
            {question.stem}
          </legend>
          {question.options.map((option) => (
            <label
              key={option.key}
              className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-control border p-4 hover:border-ink ${answers[question.id] === option.key ? 'border-[var(--course-accent)] bg-[var(--course-tint)]' : 'border-line'}`}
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
          ))}
        </fieldset>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void toggleFlag()}
            disabled={savingFlag}
            className="min-h-11 rounded-control border border-line px-4"
          >
            {savingFlag
              ? 'Saving flag…'
              : flags.has(question.id)
                ? 'Flagged for review'
                : 'Flag for review'}
          </button>
          <div className="flex gap-2">
            <button
              disabled={active === 0}
              onClick={() => setActive(active - 1)}
              className="min-h-11 rounded-control border border-line px-4 disabled:text-muted"
            >
              Previous
            </button>
            <button
              disabled={active === exam.questions.length - 1}
              onClick={() => setActive(active + 1)}
              className="min-h-11 rounded-control border border-line px-4 disabled:text-muted"
            >
              Next
            </button>
          </div>
        </div>
        {saving && <p className="mt-3 text-sm text-muted">Saving answer...</p>}
        {error && (
          <p role="alert" className="mt-3 text-sm text-muted">
            {error}
          </p>
        )}
      </section>
      <aside className="h-fit rounded-panel border border-line bg-paper p-5 shadow-card">
        <h2 className="mb-4 font-display text-xl font-extrabold">
          Question grid
        </h2>
        <div className="grid grid-cols-5 gap-2">
          {exam.questions.map((item, i) => (
            <button
              key={item.id}
              aria-label={`Question ${i + 1}${flags.has(item.id) ? ', flagged' : ''}${answers[item.id] ? ', answered' : ', unanswered'}`}
              aria-current={active === i ? 'step' : undefined}
              onClick={() => setActive(i)}
              className={`min-h-11 rounded-control border border-line text-sm ${answers[item.id] ? 'bg-[var(--course-tint)]' : 'bg-paper'} ${flags.has(item.id) ? 'font-extrabold underline' : ''}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">
          {Object.keys(answers).length} answered · {flags.size} flagged
        </p>
        <Button
          type="button"
          onClick={openSubmitDialog}
          className="mt-6 min-h-12 w-full px-4 font-semibold"
        >
          Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
        </Button>
      </aside>
      <dialog
        ref={dialog}
        aria-labelledby="submit-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-panel border border-line bg-paper p-6 shadow-card backdrop:bg-black/30"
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
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="min-h-11 rounded-control border border-line px-4"
          >
            Keep working
          </button>
          <Button type="button" onClick={() => void submit()}>
            Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
          </Button>
        </div>
      </dialog>
    </div>
  );
}
