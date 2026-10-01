import type { Topic } from '@ayc/content';
import { EmptyState } from './EmptyState';

export function PracticeShell({ topic }: { topic: Topic }) {
  return <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
    <section aria-labelledby="practice-set-heading" className="order-2 lg:order-1">
      <h2 id="practice-set-heading" className="mb-4 font-display text-2xl font-extrabold">Your practice set</h2>
      <EmptyState title="Your questions are taking shape">Try a few official questions while this practice set is being prepared.</EmptyState>
    </section>
    <aside className="order-1 h-fit rounded-card border border-line bg-paper p-5 shadow-sm lg:order-2" aria-labelledby="official-heading">
      <h2 id="official-heading" className="font-display text-lg font-bold">Official practice</h2>
      <p className="mt-1 text-sm leading-6 text-muted">Keep learning with these trusted resources.</p>
      {topic.practice.official.length > 0 ? <ul className="mt-3 divide-y divide-line">
        {topic.practice.official.map((link) => <li key={link.url}><a className="flex min-h-12 items-center justify-between gap-2 py-2 text-sm font-semibold hover:underline" href={link.url} target="_blank" rel="noreferrer">{link.label}<span aria-hidden="true">↗</span><span className="sr-only"> (opens in a new tab)</span></a></li>)}
      </ul> : <p className="mt-3 text-sm text-muted">Official links will appear here.</p>}
    </aside>
  </div>;
}
