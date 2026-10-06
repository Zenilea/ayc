import { contentWordTokens } from './content-word-tokens';

const VARIANT_WORDS = new Set([
  'after',
  'before',
  'break',
  'breaks',
  'broke',
  'broken',
  'decrease',
  'decreased',
  'decreases',
  'decreasing',
  'down',
  'downward',
  'east',
  'fall',
  'falls',
  'fell',
  'fewer',
  'fewest',
  'gain',
  'gains',
  'gained',
  'gaining',
  'form',
  'forms',
  'formed',
  'forming',
  'greater',
  'greatest',
  'higher',
  'hydrolyze',
  'hydrolyzed',
  'hydrolysis',
  'increase',
  'increased',
  'increases',
  'increasing',
  'inward',
  'join',
  'joins',
  'joined',
  'joining',
  'larger',
  'largest',
  'later',
  'latest',
  'left',
  'less',
  'lose',
  'loses',
  'lost',
  'losing',
  'lower',
  'lowered',
  'lowers',
  'minus',
  'more',
  'most',
  'narrower',
  'narrowest',
  'negative',
  'north',
  'opposite',
  'outward',
  'plus',
  'positive',
  'release',
  'released',
  'releases',
  'releasing',
  'right',
  'rise',
  'rises',
  'rising',
  'rose',
  'same',
  'shorter',
  'shortest',
  'slower',
  'slowest',
  'smaller',
  'smallest',
  'stronger',
  'strongest',
  'used',
  'uses',
  'using',
  'up',
  'upward',
  'west',
  'weaker',
  'weakest',
  'wider',
  'widest',
  'upstream',
  'downstream',
  'new',
  'clockwise',
  'counterclockwise',
]);

const UNIT_WORDS = new Set([
  'cm',
  'g',
  'hz',
  'j',
  'kg',
  'km',
  'l',
  'm',
  'ml',
  'mm',
  'mol',
  'n',
  's',
  'w',
]);

export function optionVariantTokens(text: string): string[] {
  const prose = text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' ');
  return contentWordTokens(
    prose.replace(
      /[+-]?\d+(?:\.\d+)?\s*(?:m\s*\/\s*s|m\/s\^2|kg|cm|mm|km|mol|ml|m|s|g|n|j|w|hz|l)?/giu,
      ' # ',
    ),
  );
}

export function differsOnlyByOptionVariants(
  left: string,
  right: string,
): boolean {
  const leftTokens = new Set(optionVariantTokens(left));
  const rightTokens = new Set(optionVariantTokens(right));
  const difference = new Set([
    ...[...leftTokens].filter((token) => !rightTokens.has(token)),
    ...[...rightTokens].filter((token) => !leftTokens.has(token)),
  ]);
  return (
    left.trim().toLowerCase() !== right.trim().toLowerCase() &&
    isAllowedVariantDifference(difference)
  );
}

export function isAllowedVariantDifference(tokens: Set<string>): boolean {
  return [...tokens].every(
    (token) =>
      token === '#' || VARIANT_WORDS.has(token) || UNIT_WORDS.has(token),
  );
}

export function symmetricDifference(left: string, right: string): Set<string> {
  const leftTokens = new Set(contentWordTokens(left));
  const rightTokens = new Set(contentWordTokens(right));
  return new Set([
    ...[...leftTokens].filter((token) => !rightTokens.has(token)),
    ...[...rightTokens].filter((token) => !leftTokens.has(token)),
  ]);
}

export function identicalWordSets(left: string, right: string): boolean {
  return symmetricDifference(left, right).size === 0;
}

export function hasShortTupleShape(left: string, right: string): boolean {
  const structured = (text: string) => /[,;]/u.test(text);
  const short = (text: string) => optionVariantTokens(text).length <= 6;
  return (
    (structured(left) && structured(right)) || (short(left) && short(right))
  );
}
