import { EmptyState } from '@/components/EmptyState';

export default function Page() { return <div className="mx-auto max-w-3xl"><header className="mb-7"><p className="mb-2 text-sm font-bold uppercase tracking-wider text-muted">Your learning space</p><h1 className="font-display text-4xl font-extrabold">My learning</h1></header><EmptyState title="Your learning journey starts here">Choose any course and begin with a topic that interests you. Your progress will be waiting here in a future update.</EmptyState></div>; }
