'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Math } from './Math';
import { TutorMarkdown } from './TutorMarkdown';
import type { Reveal } from '@/lib/practice-types';
export type Located<T> = T & {
  course: string;
  topicId: string;
  unitNumber: number;
};
export type SaveState = 'saving' | 'saved' | 'failed';

/**
 * Send one answer and return the server's reveal. `keepalive` lets the request finish if the student navigates away
 * straight after answering, and only a 2xx counts as saved, so a 500 or a dropped
 * connection can never be mistaken for a recorded answer.
 */
export async function saveAttempt(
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

export function TutorQuestionLink({
  course,
  topicId,
  unitNumber,
  questionId,
  stem,
}: {
  course: string;
  topicId: string;
  unitNumber: number;
  questionId: string;
  stem: string;
}) {
  const params = new URLSearchParams({
    questionId,
    questionExcerpt: stem.slice(0, 180),
  });
  return (
    <Link
      className="text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink"
      href={`/c/${course}/u/${unitNumber}/t/${topicId}?${params}`}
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
      <Button variant="secondary" type="button" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function renderFrqStem(stem: string) {
  const parts = [...stem.matchAll(/(?:^|\s)(\([a-z]\))\s*/gi)];
  if (parts.length < 2) return <Math>{stem}</Math>;
  const lead = stem.slice(0, parts[0].index).trim();
  const items = parts.map((part, index) => {
    const start = (part.index ?? 0) + part[0].length;
    const end = parts[index + 1]?.index ?? stem.length;
    return stem.slice(start, end).trim();
  });
  return (
    <>
      {lead && (
        <p className="mb-3">
          <Math>{lead}</Math>
        </p>
      )}
      <ol className="list-inside list-[lower-alpha] space-y-2 font-normal">
        {items.map((item, index) => (
          <li key={index}>
            <Math>{item}</Math>
          </li>
        ))}
      </ol>
    </>
  );
}

export function QuestionStimulus({
  stimulus,
}: {
  stimulus?: { title: string; body: string };
}) {
  if (!stimulus) return null;
  return (
    <section
      className="mb-4 rounded-control bg-soft p-4"
      aria-label="Question stimulus"
    >
      <h3 className="mb-2 font-semibold">{stimulus.title}</h3>
      <TutorMarkdown text={stimulus.body} />
    </section>
  );
}

export function difficultyLabel(difficulty: number): string {
  if (difficulty <= 1) return 'Getting started';
  if (difficulty === 2) return 'Stretching';
  return 'Challenge';
}
