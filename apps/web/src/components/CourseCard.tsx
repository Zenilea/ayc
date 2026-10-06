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
}: {
  course: CourseCardData;
  mastery?: number;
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
        <div className="flex min-h-40 items-center justify-between gap-4 p-5 sm:p-6">
          <div>
            <span className="mb-2 inline-flex rounded-full bg-soft px-3 py-1 text-xs font-bold text-muted">
              {course.units.length} units
            </span>
            <h2 className="font-display text-xl font-extrabold tracking-tight group-hover:underline sm:text-2xl">
              {course.title}
            </h2>
            <p className="mt-2 text-sm text-muted">
              {mastery}% mastery across the course
            </p>
          </div>
          <ProgressRing value={mastery} label={`${course.title} mastery`} />
        </div>
      </Link>
    </motion.div>
  );
}
