'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useHydrated } from '@/lib/use-hydrated';
import { mockExamStartResponseSchema } from '@/lib/api-schemas';
import { mockExamLaunchError } from '@/lib/mock-exam-launch';

async function requestExamStart(
  course: string,
  options: Record<string, unknown>,
  fallback: string,
): Promise<string | null> {
  try {
    const response = await fetch('/api/mock-exams', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ course, ...options }),
    });
    if (!response.ok) return mockExamLaunchError(response, fallback);
    mockExamStartResponseSchema.parse(await response.json());
    return null;
  } catch {
    return fallback;
  }
}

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
  const hydrated = useHydrated();
  const start = async () => {
    setError('');
    const failure = await requestExamStart(
      course,
      { kind, ...(unit === undefined ? {} : { unit }) },
      'Could not start this test.',
    );
    if (failure) return setError(failure);
    window.location.href =
      kind === 'unit'
        ? `/c/${course}/mock-exam?kind=unit&unit=${unit}`
        : `/c/${course}/mock-exam?kind=challenge`;
  };
  return (
    <div data-exam-launcher-hydrated={hydrated ? 'true' : 'false'}>
      <p className="mt-1 text-sm text-muted">
        Untimed multiple-choice practice with{' '}
        {kind === 'unit' ? `up to ${count}` : count} questions.
      </p>
      <Button type="button" onClick={() => void start()} className="mt-4">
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
  counts,
  frqCounts,
  minutes,
  sourceUrl,
}: {
  course: string;
  counts: { full: number; half: number };
  frqCounts: { full: number; half: number };
  minutes: { full: number; half: number };
  sourceUrl: string;
}) {
  const [error, setError] = useState('');
  const hydrated = useHydrated();
  const start = async (length: 'full' | 'half') => {
    setError('');
    const failure = await requestExamStart(
      course,
      { length },
      'Could not start this exam.',
    );
    if (failure) return setError(failure);
    window.location.reload();
  };
  return (
    <section
      className="mb-8 rounded-panel border border-line bg-paper p-6 shadow-card"
      data-exam-launcher-hydrated={hydrated ? 'true' : 'false'}
    >
      <h2 className="font-display text-2xl font-extrabold">
        Full-length mock: Section I + Section II
      </h2>
      <p className="mt-2 max-w-2xl leading-7 text-muted">
        Choose a full or half-length session. Exam format:{' '}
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
            size="large"
            variant={length === 'full' ? 'primary' : 'secondary'}
            aria-label={`Start ${length === 'full' ? 'full-length' : 'half-length'} exam`}
          >
            {length === 'full' ? 'Full-length mock' : 'Half-length mock'} (
            {counts[length]} MCQs + {frqCounts[length]} FRQs, {minutes[length]}{' '}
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
