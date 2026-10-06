'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { QuestionStem } from '@/components/PracticeItemShared';
import { useRouter } from 'next/navigation';

export type FlagRow = {
  id: string;
  course: string;
  topicId: string;
  reason: string;
  createdAt: string;
  stem: string | null;
  kind: string | null;
  keyed: string | null;
  options: Array<{ key: string; text: string }> | null;
};

/**
 * Triage for reported questions. The stem and options are shown inline because a
 * report is only actionable next to the item it is about, and the keyed option is
 * shown so the owner can judge it without opening another tab.
 */
export function FlagReview({ flags }: { flags: FlagRow[] }) {
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function resolve(flagId: string) {
    setError('');
    const response = await fetch('/api/flags/resolve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ flagId }),
    });
    if (!response.ok) {
      setError('That report could not be marked as handled. Try again.');
      return;
    }
    router.refresh();
  }

  return (
    <>
      {error && (
        <p
          role="alert"
          className="mb-3 text-sm font-semibold text-[var(--color-not-yet)]"
        >
          {error}
        </p>
      )}
      <ul className="space-y-3">
        {flags.map((flag) => {
          const open = openId === flag.id;
          return (
            <li
              key={flag.id}
              className="rounded-panel border border-line bg-paper p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-muted">
                    {flag.course} · {flag.topicId}
                    {flag.kind ? ` · ${flag.kind}` : ''}
                  </p>
                  <p className="mt-1 leading-6">{flag.reason}</p>
                </div>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => void resolve(flag.id)}
                  className={[
                    'min-h-11 shrink-0 rounded-control border border-line px-4 text-sm',
                    'font-semibold hover:border-ink',
                  ].join(' ')}
                >
                  Mark handled
                </Button>
              </div>
              {flag.stem === null ? (
                <p className="mt-2 text-sm text-muted">
                  That question is no longer in the bank.
                </p>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => setOpenId(open ? null : flag.id)}
                    aria-expanded={open}
                    className="mt-2 min-h-11 text-sm font-semibold underline underline-offset-2 hover:text-ink"
                  >
                    {open ? 'Hide the question' : 'Show the question'}
                  </Button>
                  {open && (
                    <div className="mt-2 rounded-control bg-soft p-4">
                      <div className="font-semibold">
                        <QuestionStem stem={flag.stem} />
                      </div>
                      {flag.options && (
                        <ul className="mt-3 space-y-1">
                          {flag.options.map((option) => (
                            <li
                              key={option.key}
                              className="flex gap-2 text-sm leading-6"
                            >
                              <span className="shrink-0 font-bold">
                                {option.key}
                              </span>
                              <span>{option.text}</span>
                              {option.key === flag.keyed && (
                                <span className="font-bold"> (keyed)</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                      {!flag.options && (
                        <p className="mt-2 text-sm text-muted">
                          Free response. The rubric is in the bank file.
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
