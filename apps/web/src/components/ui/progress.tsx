import * as React from 'react';
import { cn } from '@/lib/utils';
export function Progress({
  value = 0,
  max = 100,
  label = 'Progress',
  className,
}: {
  value?: number;
  max?: number;
  label?: string;
  className?: string;
}) {
  const percentage =
    max <= 0 ? 0 : Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={value}
      aria-valuemin={0}
      aria-valuemax={max}
      className={cn('h-2 overflow-hidden rounded-full bg-soft', className)}
    >
      <div
        className="h-full rounded-full bg-success transition-all"
        style={{ width: `${percentage}%` }}
      />
    </div>
  );
}
