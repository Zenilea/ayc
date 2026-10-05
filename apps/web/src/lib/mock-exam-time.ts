/** Deadline helpers shared by the server and browser without server-only imports. */
export function acceptsMockAnswer(deadlineAt: Date | string, now = Date.now()): boolean {
  return now <= new Date(deadlineAt).getTime() + 30_000;
}

export function mockExamExpired(deadlineAt: Date | string, now = Date.now()): boolean {
  return now > new Date(deadlineAt).getTime() + 30_000;
}

export function remainingMockTime(deadlineAt: Date | string, serverNow: Date | string, elapsedMs = 0): number {
  return Math.max(0, new Date(deadlineAt).getTime() - new Date(serverNow).getTime() - elapsedMs);
}
