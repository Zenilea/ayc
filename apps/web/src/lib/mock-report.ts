export const MIN_QUESTIONS_FOR_ACCURACY = 3;

export function hasEnoughQuestions(total: number): boolean {
  return total >= MIN_QUESTIONS_FOR_ACCURACY;
}

export function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  if (minutesPart === 0) return `${secondsPart} s`;
  if (secondsPart === 0) return `${minutesPart} min`;
  return `${minutesPart} min ${secondsPart} s`;
}
