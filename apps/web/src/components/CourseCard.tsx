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
  return (
    <motion.div
      className="motion-safe-only"
      whileHover={reduceMotion ? undefined : { y: -4 }}
      transition={reduceMotion ? { duration: 0 } : { duration: 0.18 }}
    >
      <Link
        href={`/c/${course.slug}`}
        aria-label={`${course.title}, ${mastery}% mastery, ${course.units.length} units`}
        className="group block h-full overflow-hidden rounded-card border border-line bg-paper shadow-card focus-visible:outline-offset-4"
      >
        <div
          className="h-2"
          style={{ backgroundColor: courseAccentVars[course.slug] }}
        />
        <div
          className={`flex items-center justify-between gap-3 ${compact ? 'min-h-24 p-3 sm:min-h-28 sm:p-4' : 'min-h-40 gap-4 p-5 sm:p-6'}`}
        >
          <div>
            <h2
              className={`font-display font-extrabold tracking-tight group-hover:underline ${compact ? 'text-lg' : 'text-xl sm:text-2xl'}`}
            >
              {course.title}
            </h2>
            <p
              className={`${compact ? 'mt-1 text-xs' : 'mt-1 text-sm'} text-muted`}
            >
              {course.units.length} units
            </p>
            <p
              className={`${compact ? 'mt-1 text-xs' : 'mt-2 text-sm'} text-muted`}
            >
              {mastery}% mastery across the course
            </p>
          </div>
          <span className={compact ? 'scale-75' : ''}>
            <ProgressRing value={mastery} label={`${course.title} mastery`} />
          </span>
        </div>
      </Link>
    </motion.div>
  );
}
