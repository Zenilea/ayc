'use client';

import { useEffect, useRef } from 'react';

export type QueueCard = {
  id: string;
  title: string;
  channel: string;
  youtubeId: string;
  startSeconds: number;
  course: string;
  topicId: string;
  unitTitle: string;
  topicTitle: string;
};

export function QueueControls({
  candidates,
  decideCandidate,
}: {
  candidates: QueueCard[];
  decideCandidate: (
    id: string,
    status: 'approved' | 'rejected',
  ) => Promise<void>;
}) {
  const cards = useRef<Array<HTMLElement | null>>([]);
  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (
        event.target instanceof HTMLElement &&
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)
      )
        return;
      const index = cards.current.findIndex((card) =>
        card?.contains(document.activeElement),
      );
      const current = index < 0 ? 0 : index;
      if (event.key === 'j' || event.key === 'k') {
        event.preventDefault();
        cards.current[
          Math.min(
            candidates.length - 1,
            Math.max(0, current + (event.key === 'j' ? 1 : -1)),
          )
        ]?.focus();
      }
      if (event.key === 'a' || event.key === 'r') {
        const button = cards.current[current]?.querySelector<HTMLButtonElement>(
          `button[data-decision="${event.key === 'a' ? 'approved' : 'rejected'}"]`,
        );
        if (button) {
          event.preventDefault();
          button.click();
        }
      }
    }
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [candidates.length]);

  return (
    <div className="space-y-5">
      {candidates.map((candidate, index) => (
        <div key={candidate.id}>
          {(index === 0 ||
            candidates[index - 1]?.course !== candidate.course) && (
            <h3 className="mb-2 mt-6 font-display text-xl font-extrabold">
              {candidate.course}
            </h3>
          )}
          {(index === 0 ||
            candidates[index - 1]?.course !== candidate.course ||
            candidates[index - 1]?.unitTitle !== candidate.unitTitle) && (
            <h4 className="mb-3 text-sm font-semibold text-muted">
              Unit {candidate.topicId.split('.')[0]} · {candidate.unitTitle}
            </h4>
          )}
          <article
            tabIndex={-1}
            ref={(node) => {
              cards.current[index] = node;
            }}
            className="rounded-card border border-line bg-paper p-4 shadow-card outline-primary focus:outline focus:outline-2"
          >
            <div className="mb-3">
              <p className="text-xs font-bold uppercase tracking-wide text-muted">
                {candidate.course} · Unit {candidate.topicId.split('.')[0]} ·
                Topic {candidate.topicId}
              </p>
              <h3 className="font-display text-xl font-extrabold">
                {candidate.topicTitle}
              </h3>
              <p className="text-sm text-muted">{candidate.unitTitle}</p>
            </div>
            <div className="aspect-video overflow-hidden rounded-panel bg-ink">
              <iframe
                className="size-full"
                src={`https://www.youtube-nocookie.com/embed/${encodeURIComponent(candidate.youtubeId)}?start=${candidate.startSeconds}`}
                title={candidate.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                referrerPolicy="strict-origin-when-cross-origin"
                allowFullScreen
              />
            </div>
            <h4 className="mt-3 font-bold">{candidate.title}</h4>
            <p className="text-sm text-muted">{candidate.channel}</p>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                data-decision="approved"
                onClick={() => void decideCandidate(candidate.id, 'approved')}
                className="min-h-11 rounded-control bg-primary px-5 font-semibold text-primary-foreground"
              >
                Approve <kbd className="ml-2 rounded bg-white/20 px-1">a</kbd>
              </button>
              <button
                type="button"
                data-decision="rejected"
                onClick={() => void decideCandidate(candidate.id, 'rejected')}
                className="min-h-11 rounded-control border border-line px-5 font-semibold"
              >
                Reject <kbd className="ml-2 rounded bg-soft px-1">r</kbd>
              </button>
            </div>
          </article>
        </div>
      ))}
    </div>
  );
}
