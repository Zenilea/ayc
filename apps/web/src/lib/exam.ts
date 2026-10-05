import type { Exam } from '@ayc/content';

export type Countdown = {
  state: 'future' | 'tomorrow' | 'today' | 'past';
  days: number;
};

function parts(date: string): [number, number, number] {
  const [year, month, day] = date.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return [year, month, day];
}

/** Whole calendar days from the local date of `now` to the exam date, DST-proof. */
export function daysToExam(examDate: string, now: Date = new Date()): number {
  const [year, month, day] = parts(examDate);
  const exam = Date.UTC(year, month - 1, day);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((exam - today) / 86_400_000);
}

export function countdown(examDate: string, now: Date = new Date()): Countdown {
  const days = daysToExam(examDate, now);
  if (days < 0) return { state: 'past', days: 0 };
  if (days === 0) return { state: 'today', days };
  if (days === 1) return { state: 'tomorrow', days };
  return { state: 'future', days };
}

/** "Mon, May 3 2027, afternoon", formatted from the date parts so no zone applies. */
export function examWhen(exam: Exam): string {
  const [year, month, day] = parts(exam.date);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = date.toLocaleDateString('en-US', {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const monthName = date.toLocaleDateString('en-US', {
    month: 'long',
    timeZone: 'UTC',
  });
  return `${weekday}, ${monthName} ${day} ${year}, ${exam.session}`;
}

export function examLine(
  title: string,
  exam: Exam,
  now: Date = new Date(),
): string {
  const result = countdown(exam.date, now);
  if (result.state === 'past')
    return `${title} exam has happened · ${examWhen(exam)}`;
  const when =
    result.state === 'today'
      ? 'today'
      : result.state === 'tomorrow'
        ? 'tomorrow'
        : `in ${result.days} days`;
  return `${title} exam ${when} · ${examWhen(exam)}`;
}
