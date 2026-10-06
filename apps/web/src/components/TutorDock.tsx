'use client';

import { useEffect, useRef } from 'react';
import { TutorChat } from './TutorChat';
import { Button } from './ui/button';

export function TutorDock({
  course,
  topicId,
  topicTitle,
  questionId,
  questionExcerpt,
}: {
  course: string;
  topicId: string;
  topicTitle: string;
  questionId?: string;
  questionExcerpt?: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (questionId && !dialog.current?.open) dialog.current?.showModal();
  }, [questionId]);

  return (
    <div className="fixed bottom-4 right-4 z-40">
      <Button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="min-h-12 gap-2 rounded-full shadow-float focus-visible:outline-offset-4"
      >
        Ask the tutor
      </Button>
      <dialog
        ref={dialog}
        className="tutor-dialog"
        aria-labelledby="tutor-heading"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="tutor-heading"
              className="font-display text-xl font-extrabold"
            >
              {topicTitle}
            </h2>
          </div>
          <button
            type="button"
            autoFocus
            onClick={() => dialog.current?.close()}
            className="min-h-11 min-w-11 rounded-full bg-soft text-xl"
            aria-label="Close tutor panel"
          >
            ×
          </button>
        </div>
        <TutorChat
          key={`${course}/${topicId}`}
          course={course}
          topicId={topicId}
          topicTitle={topicTitle}
          questionExcerpt={questionExcerpt}
        />
      </dialog>
    </div>
  );
}
