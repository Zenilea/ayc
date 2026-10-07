import { getCourse, getQuestionBank } from '@ayc/content';
import { answeredQuestionIds, type AycDb } from '@ayc/db';

export function devMockCount(
  request: Request,
  normal: number,
  maximum = normal,
): number {
  if (process.env.NODE_ENV === 'production') return normal;
  const raw = request.headers.get('x-ayc-dev-mock-count');
  if (!raw || !/^\d{1,3}$/.test(raw)) return normal;
  const count = Number(raw);
  return count > 0 ? Math.min(count, maximum) : normal;
}

export function devMockFirstQuestionId(
  request: Request,
  pool: { id: string }[],
): string | undefined {
  if (process.env.NODE_ENV === 'production') return undefined;
  const requested = request.headers.get('x-ayc-dev-mock-first-question');
  return requested && pool.some((question) => question.id === requested)
    ? requested
    : undefined;
}

export function putMockQuestionFirst<T extends { id: string }>(
  questions: T[],
  requestedId: string | undefined,
  pool: T[],
): T[] {
  if (!requestedId) return questions;
  const requested = pool.find((question) => question.id === requestedId);
  if (!requested || questions.length === 0) return questions;
  return [
    requested,
    ...questions.filter((question) => question.id !== requestedId),
  ].slice(0, questions.length);
}

export async function loadMockBank(courseSlug: string) {
  const course = await getCourse(courseSlug);
  if (!course) return undefined;
  const bank = await getQuestionBank(course);
  if (!bank) return undefined;
  return { course, ...bank };
}

export async function unseenQuestionIds(
  userId: string,
  course: string,
  db?: AycDb,
) {
  return new Set(await answeredQuestionIds(userId, course, db));
}
