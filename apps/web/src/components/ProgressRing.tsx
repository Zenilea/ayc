'use client';

import { motion } from 'framer-motion';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';

export function ProgressRing({
  value = 0,
  label = 'Progress',
}: {
  value?: number;
  label?: string;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const clamped = Math.max(0, Math.min(100, value));
  const circumference = 2 * Math.PI * 17;
  return (
    <span
      data-reduced-motion={reduceMotion ? 'true' : 'false'}
      className="motion-safe-only relative inline-flex size-12 shrink-0 items-center justify-center"
      role="img"
      aria-label={`${label}: ${clamped}%`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 40 40"
        className="size-12 -rotate-90"
      >
        <circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke="var(--color-line)"
          strokeWidth="4"
        />
        <motion.circle
          cx="20"
          cy="20"
          r="17"
          fill="none"
          stroke="var(--course-accent, var(--color-course-physics))"
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: circumference * (1 - clamped / 100) }}
          transition={
            reduceMotion ? { duration: 0 } : { duration: 0.8, ease: 'easeOut' }
          }
        />
      </svg>
      <span className="absolute text-[10px] font-bold text-muted">
        {clamped}%
      </span>
    </span>
  );
}
