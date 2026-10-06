'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

/**
 * "Report a problem" expands in place rather than opening a dialog, so the reason
 * sits next to the question it is about and the student can see what they typed
 * before sending it.
 */
export function FlagForm({
  course,
  topicId,
  questionId,
  onReported,
}: {
  course: string;
  topicId: string;
  questionId: string;
  onReported: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');

  async function send() {
    if (reason.trim().length === 0) return;
    setState('sending');
    setError('');
    try {
      const response = await fetch('/api/flags', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          course,
          topicId,
          questionId,
          reason: reason.trim(),
        }),
      });
      if (!response.ok) throw new Error('Report request failed');
      setState('sent');
      onReported();
    } catch {
      setState('idle');
      setError(
        'Could not send the report. Check your connection and try again.',
      );
    }
  }

  if (state === 'sent')
    return (
      <p className="text-xs font-semibold text-muted">Reported. Thank you.</p>
    );

  return open ? (
    <div className="ml-auto w-full max-w-sm">
      <label className="block">
        <span className="sr-only">What looks wrong with this question</span>
        <textarea
          value={reason}
          onChange={(event) => {
            setReason(event.target.value);
            setError('');
          }}
          rows={2}
          autoFocus
          placeholder="What looks wrong with this question?"
          className="w-full rounded-control border border-line bg-paper px-3 py-2 text-xs leading-5"
        />
      </label>
      <div className="mt-2 flex gap-2">
        <Button
          type="button"
          onClick={() => void send()}
          disabled={reason.trim().length === 0 || state === 'sending'}
          className="text-xs"
        >
          Send report
        </Button>
        <Button
          variant="secondary"
          type="button"
          onClick={() => {
            setOpen(false);
            setReason('');
            setError('');
          }}
          size="compact"
        >
          Cancel
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-[var(--color-not-yet)]">
          {error}
        </p>
      )}
    </div>
  ) : (
    <Button
      variant="secondary"
      type="button"
      onClick={() => setOpen(true)}
      className="ml-auto text-xs font-semibold text-muted underline underline-offset-2 hover:text-ink"
    >
      Report a problem
    </Button>
  );
}
