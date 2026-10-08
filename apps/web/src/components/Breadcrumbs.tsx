import Link from 'next/link';

export type BreadcrumbItem = { label: string; href?: string };

export function Breadcrumbs({
  items,
  className = 'mb-6',
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex min-h-11 flex-wrap items-center gap-2 text-sm text-muted">
        {items.map((item, index) => (
          <li
            key={`${item.label}-${index}`}
            className="flex min-w-0 items-center gap-2"
          >
            {index > 0 && <span aria-hidden="true">›</span>}
            {item.href ? (
              <Link
                className={[
                  // min-h-11 and min-w-11 keep every crumb a 44px target, so a
                  // short label never drops under the 24px minimum.
                  'inline-flex min-h-11 min-w-11 max-w-56 items-center py-3',
                  'font-semibold underline underline-offset-2 hover:text-ink',
                  'sm:max-w-72',
                ].join(' ')}
                href={item.href}
              >
                <span className="truncate">{item.label}</span>
              </Link>
            ) : (
              <span
                aria-current="page"
                className="max-w-56 truncate font-semibold text-ink sm:max-w-72"
              >
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
