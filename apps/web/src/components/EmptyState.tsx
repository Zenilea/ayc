export function EmptyState({
  title,
  children,
  compact = false,
  pageHeading = false,
}: {
  title: string;
  children?: React.ReactNode;
  compact?: boolean;
  pageHeading?: boolean;
}) {
  const Heading = pageHeading ? 'h1' : 'h2';
  if (compact) return <p className="text-sm text-muted">{title}</p>;
  return (
    <section
      className="rounded-card border border-dashed border-line bg-paper p-6 text-center shadow-card"
      aria-label={title}
    >
      <div
        className="mx-auto mb-6 flex size-16 items-center justify-center rounded-full bg-soft"
        aria-hidden="true"
      >
        <svg viewBox="0 0 48 48" className="size-9 text-muted" fill="none">
          <path
            d="M12 34V18a12 12 0 0 1 24 0v16M9 34h30M18 19h.01M30 19h.01M19 27c3 3 7 3 10 0"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <Heading className="font-display text-xl font-bold">{title}</Heading>
      {children && (
        <p className="mx-auto mt-2 max-w-lg leading-7 text-muted">{children}</p>
      )}
    </section>
  );
}
