'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { remainingMockTime } from '@/lib/mock-exam-time';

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
    <div>
      <p className="mt-1 text-sm text-muted">
        Untimed multiple-choice practice with{' '}
        {kind === 'unit' ? `up to ${count}` : count} questions.
      </p>
      <button
        onClick={() => void start()}
        className="mt-4 inline-flex min-h-12 items-center rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700"
      >
        Start {title}
      </button>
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
    <section className="mb-8 rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7">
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
      <div className="mt-5 flex flex-wrap gap-3">
        {(['full', 'half'] as const).map((length) => (
          <button
            key={length}
            onClick={() => void start(length)}
            className="min-h-12 rounded-control bg-primary px-5 font-semibold text-primary-foreground hover:bg-slate-700"
          >
            Start {length} ({counts[length]} questions, {minutes[length]}{' '}
            minutes)
          </button>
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
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [elapsedMs, setElapsedMs] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  const pendingSaves = useRef<Promise<void>[]>([]);
  const submitted = useRef(false);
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
  useEffect(() => {
    if (exam.deadlineAt && remaining === 0) void submit();
  }, [remaining, exam.deadlineAt]);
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
  const submit = async () => {
    if (submitted.current) return;
    submitted.current = true;
    await Promise.all(pendingSaves.current);
    const response = await fetch(`/api/mock-exams/${exam.id}/submit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    });
    if (response.ok) router.push(`/c/${course}/mock-exam/${exam.id}`);
    else {
      submitted.current = false;
      setError('The exam could not be submitted. Try again.');
    }
  };
  if (!question) return <p>No questions are available for this exam.</p>;
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <section className="rounded-panel border border-line bg-paper p-5 shadow-card sm:p-7">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="font-semibold">
            Question {active + 1} of {exam.questions.length}
          </p>
          {exam.deadlineAt && (
            <p aria-live="off" className="text-muted">
              Time left: {label}
            </p>
          )}
        </div>
        <h1 className="mb-6 font-display text-2xl font-extrabold leading-tight">
          {question.stem}
        </h1>
        <div className="space-y-3">
          {question.options.map((option) => (
            <button
              key={option.key}
              onClick={() => void answer(option.key)}
              aria-pressed={answers[question.id] === option.key}
              className="flex min-h-12 w-full items-start gap-3 rounded-control border border-line p-4 text-left hover:border-ink aria-pressed:border-[var(--course-accent)] aria-pressed:bg-[var(--course-tint)]"
            >
              <span className="font-bold">{option.key}</span>
              <span>{option.text}</span>
            </button>
          ))}
        </div>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() =>
              setFlags((old) => {
                const next = new Set(old);
                if (next.has(question.id)) next.delete(question.id);
                else next.add(question.id);
                return next;
              })
            }
            className="min-h-11 rounded-control border border-line px-4"
          >
            {flags.has(question.id) ? 'Flagged for review' : 'Flag for review'}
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
              aria-label={`Question ${i + 1}${flags.has(item.id) ? ', flagged for review' : ''}${answers[item.id] ? ', answered' : ', unanswered'}`}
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
        <button
          onClick={() => setConfirm(true)}
          className="mt-5 min-h-12 w-full rounded-control bg-primary px-4 font-semibold text-primary-foreground hover:bg-slate-700"
        >
          Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
        </button>
      </aside>
      {confirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submit-title"
          className="fixed inset-0 z-50 grid place-items-center bg-black/30 p-4"
        >
          <div className="w-full max-w-md rounded-panel border border-line bg-paper p-6 shadow-card">
            <h2
              id="submit-title"
              className="font-display text-2xl font-extrabold"
            >
              Submit your {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
              ?
            </h2>
            <p className="mt-3 leading-7 text-muted">
              {unanswered === 0
                ? 'You have answered every question.'
                : `${unanswered} ${unanswered === 1 ? 'question is' : 'questions are'} unanswered.`}{' '}
              You cannot change answers after submitting.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                onClick={() => setConfirm(false)}
                className="min-h-11 rounded-control border border-line px-4"
              >
                Keep working
              </button>
              <button
                onClick={() => void submit()}
                className="min-h-11 rounded-control bg-primary px-4 font-semibold text-primary-foreground"
              >
                Submit {exam.kind === 'mock' || !exam.kind ? 'exam' : 'test'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
