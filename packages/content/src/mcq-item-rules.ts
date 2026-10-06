import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import type { Question } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;

const VARIATION_WORDS = new Set([
  'decrease',
  'decreased',
  'decreases',
  'decreasing',
  'fall',
  'falls',
  'fell',
  'lower',
  'lowered',
  'lowers',
  'increase',
  'increased',
  'increases',
  'increasing',
  'rise',
  'rose',
  'rises',
  'rising',
  'higher',
  'greater',
  'greatest',
  'less',
  'least',
  'more',
  'most',
  'fewer',
  'fewest',
  'larger',
  'largest',
  'smaller',
  'smallest',
  'faster',
  'fastest',
  'slower',
  'slowest',
  'longer',
  'longest',
  'shorter',
  'shortest',
  'stronger',
  'strongest',
  'weaker',
  'weakest',
  'wider',
  'widest',
  'narrower',
  'narrowest',
  'earlier',
  'earliest',
  'later',
  'latest',
  'equal',
  'same',
  'opposite',
  'positive',
  'negative',
  'plus',
  'minus',
  'east',
  'west',
  'north',
  'south',
  'left',
  'right',
  'upward',
  'downward',
  'inward',
  'outward',
  'clockwise',
  'counterclockwise',
]);
const CLAIM_FILLER_WORDS = new Set([
  'a',
  'an',
  'at',
  'because',
  'be',
  'by',
  'during',
  'for',
  'from',
  'her',
  'is',
  'it',
  'its',
  'of',
  'on',
  'she',
  'so',
  'the',
  'their',
  'this',
  'to',
  'was',
  'were',
  'with',
  'gives',
  'give',
  'trip',
  'point',
  'runner',
]);

function mcqs(questions: Question[]): Mcq[] {
  return questions.filter(
    (question): question is Mcq => question.kind === 'mcq',
  );
}

function proseTokens(text: string): string[] {
  return contentWordTokens(text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' '));
}

function variantComparisonTokens(text: string): string[] {
  const prose = text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' ');
  const withoutMeasurements = prose.replace(
    /[+-]?\d+(?:\.\d+)?\s*(?:m\s*\/\s*s|m\/s\^2|kg|cm|mm|km|mol|ml|m|s|g|n|j|w|hz|l)?/giu,
    '#',
  );
  return contentWordTokens(withoutMeasurements);
}

function jaccard(left: Set<string>, right: Set<string>): number {
  const union = new Set([...left, ...right]);
  if (!union.size) return 0;
  return [...left].filter((word) => right.has(word)).length / union.size;
}

function normalizedClaimTokens(text: string): string[] {
  return proseTokens(text)
    .filter((token) => token !== '#' && !CLAIM_FILLER_WORDS.has(token))
    .map((token) =>
      token === 'halfway' || token === 'midpoint' ? 'middle' : token,
    );
}

function claimSimilarity(leftText: string, rightText: string): number {
  // Ignore an added subordinate explanation when both choices assert the
  // same main claim, as in the two helicase distractors.
  const splitClaim = (text: string) =>
    text.split(/\s+(?:after|whereas|while)\b|,\s*so\b/iu);
  const left = splitClaim(leftText).map(normalizedClaimTokens);
  const right = splitClaim(rightText).map(normalizedClaimTokens);
  return Math.max(
    0,
    ...left.flatMap((leftClaim) =>
      right.map((rightClaim) =>
        jaccard(new Set(leftClaim), new Set(rightClaim)),
      ),
    ),
  );
}

function differsOnlyByKnownVariants(
  left: string[],
  right: string[],
  leftText: string,
  rightText: string,
): boolean {
  const withoutVariants = (tokens: string[]) =>
    tokens.filter((token) => token !== '#' && !VARIATION_WORDS.has(token));
  const baseLeft = withoutVariants(left).sort();
  const baseRight = withoutVariants(right).sort();
  return (
    JSON.stringify(baseLeft) === JSON.stringify(baseRight) &&
    leftText.toLowerCase().trim() !== rightText.toLowerCase().trim()
  );
}

function nearDuplicateFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const threshold = CONTENT_QUALITY_THRESHOLDS.nearDuplicateOption;
  return mcqs(questions).flatMap((question) => {
    const findings: ContentQualityFinding[] = [];
    for (let left = 0; left < question.options.length; left++) {
      for (let right = left + 1; right < question.options.length; right++) {
        const first = question.options[left];
        const second = question.options[right];
        if (!first || !second) continue;
        const firstTokens = proseTokens(first.text);
        const secondTokens = proseTokens(second.text);
        if (
          Math.max(firstTokens.length, secondTokens.length) <
            threshold.minimumWords ||
          differsOnlyByKnownVariants(
            variantComparisonTokens(first.text),
            variantComparisonTokens(second.text),
            first.text,
            second.text,
          )
        )
          continue;
        const similarity = Math.max(
          jaccard(new Set(firstTokens), new Set(secondTokens)),
          claimSimilarity(first.text, second.text),
        );
        if (similarity < threshold.minimumJaccard) continue;
        findings.push({
          rule: 'near-duplicate-option',
          course,
          questionId: question.id,
          message: `options ${first.key} and ${second.key} contain a near-duplicate claim`,
        });
      }
    }
    return findings;
  });
}

function normalizeRationale(text: string): string {
  return text
    .replace(/^(?:correct|not quite):\s*/iu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

function duplicateRationaleFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return mcqs(questions).flatMap((question) => {
    const findings: ContentQualityFinding[] = [];
    for (let left = 0; left < question.options.length; left++) {
      for (let right = left + 1; right < question.options.length; right++) {
        const first = question.options[left];
        const second = question.options[right];
        if (
          !first ||
          !second ||
          normalizeRationale(first.rationale) !==
            normalizeRationale(second.rationale)
        )
          continue;
        findings.push({
          rule: 'duplicate-rationale-in-item',
          course,
          questionId: question.id,
          message: `options ${first.key} and ${second.key} have the same rationale`,
        });
      }
    }
    return findings;
  });
}

/** Check answer choices and feedback for duplication inside each MCQ. */
export function checkMcqItemQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return [
    ...nearDuplicateFindings(course, questions),
    ...duplicateRationaleFindings(course, questions),
  ];
}
