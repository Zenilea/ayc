'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

const REFRESH_MS = 4_000;
const MAX_REFRESH_MS = 3 * 60_000;

export function MockExamGradeProgress({ pendingAt }: { pendingAt: string[] }) {
  const router = useRouter();
  const pendingKey = pendingAt.join('|');

  useEffect(() => {
    const values = pendingKey ? pendingKey.split('|') : [];
    if (values.length === 0) return;
    const earliestPending = Math.min(
      ...values.map((value) => Date.parse(value)),
    );
    const remainingMs = Math.max(
      0,
      MAX_REFRESH_MS - (Date.now() - earliestPending),
    );
    const interval = window.setInterval(() => router.refresh(), REFRESH_MS);
    const deadline = window.setTimeout(() => {
      window.clearInterval(interval);
      router.refresh();
    }, remainingMs);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(deadline);
    };
  }, [pendingKey, router]);

  return null;
}
