'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { courseAccentVars } from '@/lib/course-view';
import { usePrefersReducedMotion } from '@/lib/use-prefers-reduced-motion';
import { ProgressRing } from './ProgressRing';

type CourseCardData = { slug: string; title: string; units: unknown[] };

export function CourseCard({
  course,
  mastery = 0,
  compact = false,
}: {
  course: CourseCardData;
  mastery?: number;
  compact?: boolean;
}) {
  const reduceMotion = usePrefersReducedMotion();
  const contentClassName = compact
    ? 'flex min-h-24 flex-col items-start gap-2 p-3 sm:min-h-28 sm:p-4'
    : 'flex min-h-40 items-center justify-between gap-4 p-5 sm:p-6';
  const titleClassName = compact
    ? 'text-balance text-lg'
    : 'text-xl sm:text-2xl';
  return (
    <motion.div
      className="motion-safe-only"
      whileHover={reduceMotion ? undefined : { y: -4 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
    >
      <Link
        href={`/c/${course.slug}`}
        aria-label={`${course.title}, ${mastery}% mastery, ${course.units.length} units`}
        className={[
          'group block h-full overflow-hidden rounded-card border border-line',
          'bg-paper shadow-card focus-visible:outline-offset-4',
        ].join(' ')}
      >
        <div
          className="h-2"
          style={{ backgroundColor: courseAccentVars[course.slug] }}
        />
        <div className={contentClassName}>
          <div className={compact ? 'w-full min-w-0' : ''}>
            <h2
              className={`font-display font-extrabold tracking-tight group-hover:underline ${titleClassName}`}
            >
              {course.title}
            </h2>
            {!compact && (
              <p className="mt-1 text-sm text-muted">
                {course.units.length} units
              </p>
            )}
            {!compact && (
              <p className="mt-2 text-sm text-muted">
                {mastery}% mastery across the course
              </p>
            )}
          </div>
          {compact ? (
            <div className="flex w-full min-w-0 items-center justify-between gap-2">
              <p data-course-card-meta className="min-w-0 text-xs text-muted">
                {course.units.length} units · {mastery}% mastery
              </p>
              <span className="scale-75">
                <ProgressRing
                  value={mastery}
                  label={`${course.title} mastery`}
                />
              </span>
            </div>
          ) : (
            <ProgressRing value={mastery} label={`${course.title} mastery`} />
          )}
        </div>
      </Link>
    </motion.div>
  );
}
