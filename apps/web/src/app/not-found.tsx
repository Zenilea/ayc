import Link from 'next/link';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-2xl">
      <EmptyState pageHeading title="We couldn’t find that page">
        The link may be out of date, or the page may have moved.
      </EmptyState>
      <div className="mt-5 flex flex-wrap justify-center gap-3">
        <Button href="/">Go to Today</Button>
        <Link
          className="inline-flex min-h-12 items-center rounded-control border border-line px-5 font-semibold"
          href="/me"
        >
          My learning
        </Link>
      </div>
    </div>
  );
}
