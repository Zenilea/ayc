'use client';

import { useRef } from 'react';

export function TutorDock() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <div className="fixed bottom-4 right-4 z-40">
    <button type="button" onClick={() => dialog.current?.showModal()} className="inline-flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-float hover:bg-slate-700 focus-visible:outline-offset-4"><span aria-hidden="true">✦</span>Ask the tutor</button>
    <dialog ref={dialog} className="tutor-dialog">
      <div className="flex items-start justify-between gap-4"><div><span className="mb-3 inline-flex size-10 items-center justify-center rounded-full bg-soft" aria-hidden="true">✦</span><h2 className="font-display text-2xl font-extrabold">A little help is on the way</h2></div><button type="button" autoFocus onClick={() => dialog.current?.close()} className="min-h-11 min-w-11 rounded-full bg-soft text-xl" aria-label="Close tutor panel">×</button></div>
      <p className="mt-3 leading-7 text-muted">The tutor arrives in Phase 5.</p>
    </dialog>
  </div>;
}
