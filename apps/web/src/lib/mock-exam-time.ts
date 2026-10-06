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

export function shouldAutoSubmitMockExam(
  deadlineAt: Date | string | null,
  remainingMs: number,
): boolean {
  return deadlineAt !== null && remainingMs === 0;
}

export function beginMockExamSubmit(state: { current: boolean }): boolean {
  if (state.current) return false;
  state.current = true;
  return true;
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

export function startMockExamClock(onElapsed: (milliseconds: number) => void) {
  const started = performance.now();
  const timer = setInterval(() => onElapsed(performance.now() - started), 1000);
  return () => clearInterval(timer);
}

export function mockExamTimeWarning(
  remainingMs: number,
  announced: ReadonlySet<number>,
): { message: string; thresholds: number[] } | null {
  if (remainingMs <= 60_000 && !announced.has(60)) {
    return {
      message: 'One minute remaining.',
      thresholds: [300, 60],
    };
  }
  if (remainingMs <= 300_000 && !announced.has(300)) {
    return {
      message: 'Five minutes remaining.',
      thresholds: [300],
    };
  }
  return null;
}
