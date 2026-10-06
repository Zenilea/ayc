'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

export function MockExamGradeRetry({
  examId,
  questionId,
}: {
  examId: string;
  questionId: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function retry() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/mock-exams/${examId}/grade`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId }),
      });
      if (!response.ok) throw new Error('Retry failed');
      window.location.reload();
    } catch {
      setError('Grading could not be retried. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div>
      <Button variant="secondary" disabled={busy} onClick={() => void retry()}>
        {busy ? 'Retrying…' : 'Retry grading'}
      </Button>
      {error && (
        <p role="alert" className="mt-2 text-sm text-muted">
          {error}
        </p>
      )}
    </div>
  );
}
