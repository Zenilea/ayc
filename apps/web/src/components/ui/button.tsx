import * as React from 'react';
import { cn } from '@/lib/utils';
export function Button({
  className,
  ...props
}: React.ComponentProps<'button'>) {
  return (
    <button
      className={cn(
        'inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 py-2 font-medium text-primary-foreground hover:bg-slate-700',
        className,
      )}
      {...props}
    />
  );
}
