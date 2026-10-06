'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { apiErrorResponseSchema } from '@/lib/api-schemas';

export function MockExamGradeRetry({
  examId,
  questionId,
}: {
  examId: string;
  questionId: string;
}) {
  const router = useRouter();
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
      if (!response.ok) {
        const result = apiErrorResponseSchema.safeParse(await response.json());
        throw new Error(result.success ? result.data.error : 'Retry failed');
      }
      router.refresh();
    } catch (retryError) {
      setError(
        retryError instanceof Error
          ? retryError.message
          : 'Grading could not be retried. Try again.',
      );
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
