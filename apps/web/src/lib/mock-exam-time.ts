/** Deadline helpers shared by the server and browser without server-only imports. */
export function acceptsMockAnswer(
  deadlineAt: Date | string | null,
  now = Date.now(),
): boolean {
  if (deadlineAt === null) return true;
  return now <= new Date(deadlineAt).getTime() + 30_000;
}

export function mockExamExpired(
  deadlineAt: Date | string | null,
  now = Date.now(),
): boolean {
  if (deadlineAt === null) return false;
  return now > new Date(deadlineAt).getTime() + 30_000;
}

export function remainingMockTime(
  deadlineAt: Date | string | null,
  serverNow: Date | string,
  elapsedMs = 0,
): number {
  if (deadlineAt === null) return Number.POSITIVE_INFINITY;
  return Math.max(
    0,
    new Date(deadlineAt).getTime() - new Date(serverNow).getTime() - elapsedMs,
  );
}
