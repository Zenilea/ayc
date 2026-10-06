import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { Question, Stimulus } from './schema';

function normalizeText(text: string): string {
  return text
    .replace(/^(?:correct|not quite):\s*/i, '')
    .toLowerCase()
    .replace(/\d+/g, '#')
    .replace(/[^\p{L}\p{N}\s#+\-*/=^_<>≤≥≠∫∑√∞]/gu, ' ')
    .replace(/(?<=\p{L})-(?=\p{L})|(?<=#)-(?=\p{L})/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function mcqs(questions: Question[]): Extract<Question, { kind: 'mcq' }>[] {
  return questions.filter((question) => question.kind === 'mcq');
}

function repeatedRationaleFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const matches = new Map<string, Set<string>>();
  for (const question of mcqs(questions)) {
    for (const option of question.options) {
      const rationale = normalizeText(option.rationale);
      if (
        rationale.split(' ').length <
        CONTENT_QUALITY_THRESHOLDS.repeatedRationale.minimumWords
      ) {
        continue;
      }
      const questionIds = matches.get(rationale) ?? new Set<string>();
      questionIds.add(question.id);
      matches.set(rationale, questionIds);
    }
  }
  return [...matches]
    .filter(
      ([, ids]) =>
        ids.size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedRationale.minimumQuestions,
    )
    .map(([rationale, questionIds]) => {
      const ids = [...questionIds].sort();
      return {
        rule: 'repeated-rationale',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        message: `normalized rationale appears in ${ids.length} MCQs: "${rationale}"`,
      };
    });
}

type NumberLocation = {
  questionId?: string;
  stimulusId?: string;
  location: string;
  value: string;
};

function significantDigits(value: string): number {
  const mantissa = value.split(/[eE]/, 1)[0]!.replace(/,/g, '');
  const hasDecimal = mantissa.includes('.');
  let digits = mantissa.replace('.', '').replace(/^0+/, '');
  if (!hasDecimal) digits = digits.replace(/0+$/, '');
  return digits.length;
}

function numbersIn(text: string): string[] {
  return [
    ...text.matchAll(
      /(?<![\p{L}\p{N}])(?:\d[\d,]*(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/gu,
    ),
  ].map((match) => match[0]);
}

function questionNumberLocations(questions: Question[]): NumberLocation[] {
  const locations: NumberLocation[] = [];
  for (const question of mcqs(questions)) {
    for (const value of numbersIn(question.stem)) {
      locations.push({ questionId: question.id, location: 'stem', value });
    }
    for (const option of question.options) {
      for (const value of numbersIn(option.text)) {
        locations.push({
          questionId: question.id,
          location: `option ${option.key}`,
          value,
        });
      }
    }
  }
  return locations;
}

function precisionFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stimulusNumbers: NumberLocation[] = stimuli.flatMap((stimulus) =>
    numbersIn(stimulus.body).map((value) => ({
      stimulusId: stimulus.id,
      location: 'stimulus body',
      value,
    })),
  );
  const locations = [...questionNumberLocations(questions), ...stimulusNumbers];
  return locations
    .filter(
      ({ value }) =>
        significantDigits(value) >=
        CONTENT_QUALITY_THRESHOLDS.excessPrecision.minimumSignificantDigits,
    )
    .map(({ questionId, stimulusId, location, value }) => ({
      rule: 'excess-precision',
      course,
      ...(questionId ? { questionId } : {}),
      ...(stimulusId ? { stimulusIds: [stimulusId] } : {}),
      message:
        `number ${value} has at least ` +
        `${CONTENT_QUALITY_THRESHOLDS.excessPrecision.minimumSignificantDigits} ` +
        `significant digits in ${location}`,
    }));
}

function noteSentences(text: string): string[] {
  return text
    .split(/[.!?]+/u)
    .map(normalizeText)
    .filter(Boolean);
}

function copiedScoringSentenceFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const matches = new Map<string, Set<string>>();
  for (const question of questions) {
    if (question.kind !== 'frq') continue;
    for (const criterion of question.rubric) {
      for (const note of [
        ...(criterion.scoringNotes?.acceptable ?? []),
        ...(criterion.scoringNotes?.unacceptable ?? []),
      ]) {
        for (const sentence of noteSentences(note)) {
          if (
            sentence.split(' ').length <
            CONTENT_QUALITY_THRESHOLDS.copiedScoringNoteSentence.minimumWords
          ) {
            continue;
          }
          const questionIds = matches.get(sentence) ?? new Set<string>();
          questionIds.add(question.id);
          matches.set(sentence, questionIds);
        }
      }
    }
  }
  return [...matches]
    .filter(
      ([, ids]) =>
        ids.size >=
        CONTENT_QUALITY_THRESHOLDS.copiedScoringNoteSentence.minimumQuestions,
    )
    .map(([sentence, questionIds]) => {
      const ids = [...questionIds].sort();
      return {
        rule: 'copied-scoring-note-sentence',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        message: `scoring-note sentence appears in ${ids.length} FRQs: "${sentence}"`,
      };
    });
}

export function checkContentPatternQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  return [
    ...repeatedRationaleFindings(course, questions),
    ...precisionFindings(course, questions, stimuli),
    ...copiedScoringSentenceFindings(course, questions),
  ];
}
