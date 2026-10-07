'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { TutorMarkdown } from './TutorMarkdown';
import type { Reveal } from '@/lib/practice-types';
import { attemptResponseSchema } from '@/lib/api-schemas';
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
    const data = attemptResponseSchema.parse(await response.json());
    return { reveal: data.reveal, attemptId: data.attemptId };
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

export function QuestionStem({
  stem,
  label,
}: {
  stem: string;
  label?: string;
}) {
  return <TutorMarkdown text={stem} label={label} />;
}

export function renderFrqStem(stem: string) {
  const parts = frqPartMarkers(stem);
  if (parts.length < 2) return <QuestionStem stem={stem} />;
  const lead = stem.slice(0, parts[0]!.start).trim();
  const items = parts.map((part, index) => {
    const end = parts[index + 1]?.start ?? stem.length;
    return stem.slice(part.end, end).trim();
  });
  return (
    <>
      {lead && (
        <div className="mb-3">
          <QuestionStem stem={lead} />
        </div>
      )}
      <ol className="list-none space-y-2 font-normal">
        {items.map((item, index) => (
          <li key={index}>
            <QuestionStem
              stem={`${stem.slice(parts[index]!.start, parts[index]!.end)} ${item}`}
            />
          </li>
        ))}
      </ol>
    </>
  );
}

type FrqPartMarker = { start: number; end: number };

function frqPartMarkers(stem: string): FrqPartMarker[] {
  const protectedRanges = [...tableRanges(stem), ...mathRanges(stem)];
  const markers: FrqPartMarker[] = [];
  const pattern = /(?:^|\s)(\([a-z]\))\s*/gi;
  for (const match of stem.matchAll(pattern)) {
    const labelOffset = match[0].indexOf(match[1]!);
    const start = (match.index ?? 0) + labelOffset;
    if (protectedRanges.some(([from, to]) => start >= from && start < to))
      continue;
    markers.push({ start, end: start + match[1]!.length });
  }
  return markers;
}

function tableRanges(stem: string): Array<[number, number]> {
  const lines = stem.split('\n');
  const offsets: number[] = [];
  let offset = 0;
  for (const line of lines) {
    offsets.push(offset);
    offset += line.length + 1;
  }
  const ranges: Array<[number, number]> = [];
  for (let index = 0; index < lines.length - 1; index++) {
    if (!lines[index]!.includes('|') || !isTableDivider(lines[index + 1]!))
      continue;
    const start = offsets[index]!;
    index += 2;
    while (index < lines.length && lines[index]!.includes('|')) index++;
    const end = index < lines.length ? offsets[index]! : stem.length;
    ranges.push([start, end]);
    index--;
  }
  return ranges;
}

function isTableDivider(line: string): boolean {
  const cells = line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|');
  return (
    cells.length > 0 && cells.every((cell) => /^\s*:?-{3,}:?\s*$/.test(cell))
  );
}

function mathRanges(stem: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const pattern = /(\${1,2})([\s\S]*?)\1/g;
  for (const match of stem.matchAll(pattern)) {
    const start = match.index ?? 0;
    ranges.push([start, start + match[0].length]);
  }
  return ranges;
}

export function questionLabel(questionId: string): string {
  const match = /q(\d+)$/.exec(questionId);
  return match ? `question ${match[1]}` : questionId;
}

export function QuestionStimulus({
  stimulus,
  forQuestion,
  headingLevel = 3,
}: {
  stimulus?: { title: string; body: string; note?: string };
  forQuestion: string;
  headingLevel?: 2 | 3;
}) {
  if (!stimulus) return null;
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <section
      className="mb-4 rounded-control bg-soft p-4"
      aria-label={`Question stimulus for ${forQuestion}`}
    >
      <Heading className="mb-2 font-semibold">{stimulus.title}</Heading>
      <TutorMarkdown
        text={stimulus.body}
        label={`stimulus for ${forQuestion}`}
      />
      {stimulus.note && (
        <p className="mt-2 text-xs leading-5 text-muted">{stimulus.note}</p>
      )}
    </section>
  );
}

export function difficultyLabel(difficulty: number): string {
  if (difficulty <= 1) return 'Getting started';
  if (difficulty === 2) return 'Stretching';
  return 'Challenge';
}
