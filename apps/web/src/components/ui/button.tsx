import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
type ButtonProps = React.ComponentProps<'button'> & { href?: string };
export function Button({ href, className, ...props }: ButtonProps) {
  const classes = cn(
    'inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-5 py-2 font-medium text-primary-foreground hover:bg-ink',
    className,
  );
  if (href)
    return (
      <Link href={href} className={classes}>
        {props.children}
      </Link>
    );
  return <button className={classes} {...props} />;
}
