'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <section className="mx-auto max-w-2xl rounded-card border border-line bg-paper p-6 text-center shadow-card">
      <h1 className="font-display text-3xl font-extrabold">
        This page hit a snag
      </h1>
      <p className="mt-3 leading-7 text-muted">
        Your progress is safe. Try the page again or return to Today.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        <Link
          className="inline-flex min-h-12 items-center rounded-control border border-line px-5 font-semibold"
          href="/"
        >
          Go to Today
        </Link>
      </div>
    </section>
  );
}
