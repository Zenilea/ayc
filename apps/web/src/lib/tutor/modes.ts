/**
 * The five tutor modes. Kept in their own module because the dock is a client
 * component and `@ayc/db` pulls in PGlite, which cannot be bundled for the browser.
 */

export const TUTOR_MODES = [
  'explain',
  'quiz',
  'walkthrough',
  'check_frq',
  'teach_back',
] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];

export const MODE_LABELS: Record<TutorMode, string> = {
  explain: 'Explain it',
  quiz: 'Quiz me',
  walkthrough: 'Walk me through this unit',
  check_frq: 'Check my FRQ',
  teach_back: 'Teach it back to me',
};

export function isTutorMode(value: unknown): value is TutorMode {
  return (
    typeof value === 'string' &&
    (TUTOR_MODES as readonly string[]).includes(value)
  );
}
