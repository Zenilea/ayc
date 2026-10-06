import { contentWordTokens } from './content-word-tokens';

const LATEX_COMMANDS = new Set([
  'approx',
  'begin',
  'cdot',
  'cos',
  'delta',
  'dx',
  'end',
  'exp',
  'frac',
  'ge',
  'infty',
  'int',
  'langle',
  'le',
  'left',
  'lim',
  'ln',
  'log',
  'mathbb',
  'mathbf',
  'mathrm',
  'neq',
  'pi',
  'pm',
  'right',
  'rangle',
  'sin',
  'sqrt',
  'sum',
  'theta',
  'tfrac',
  'vec',
]);

export function isRealContentWord(token: string, minimumLength = 3): boolean {
  return (
    token.length >= minimumLength &&
    /^[a-z]+$/u.test(token) &&
    !LATEX_COMMANDS.has(token)
  );
}

export function realContentWords(text: string, minimumLength = 3): string[] {
  // Strip commands first so ordinary prose such as "four times" remains words.
  const withoutLatexCommands = text.replace(/\\[a-z]+/giu, ' ');
  return contentWordTokens(withoutLatexCommands).filter((token) =>
    isRealContentWord(token, minimumLength),
  );
}
