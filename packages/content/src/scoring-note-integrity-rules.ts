import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { realContentWords } from './content-real-words';
import {
  identicalWordSets,
  isAllowedVariantDifference,
  symmetricDifference,
} from './option-variation-words';
import type { Question } from './schema';

type Note = {
  questionId: string;
  criterion: string;
  acceptable: string[];
  text: string;
  kind: 'acceptable' | 'unacceptable';
  row: number;
};

const NOTE_JACCARD_STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'how',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'the',
  'that',
  'to',
  'was',
  'while',
  'with',
]);

function notes(questions: Question[]): Note[] {
  return questions.flatMap((question) => {
    if (question.kind !== 'frq') return [];
    return question.rubric.flatMap((row, index) => {
      const acceptable = row.scoringNotes?.acceptable ?? [];
      const base = {
        questionId: question.id,
        criterion: row.criterion,
        acceptable,
        row: index + 1,
      };
      return [
        ...acceptable.map((text) => ({
          ...base,
          text,
          kind: 'acceptable' as const,
        })),
        ...(row.scoringNotes?.unacceptable ?? []).map((text) => ({
          ...base,
          text,
          kind: 'unacceptable' as const,
        })),
      ];
    });
  });
}

function normalize(text: string): string[] {
  // Function words add overlap without showing that a note repeats a scoring idea.
  return realContentWords(text)
    .filter((token) => !NOTE_JACCARD_STOP_WORDS.has(token))
    .map((token) => {
      if (token.length >= 6 && token.endsWith('ing')) return token.slice(0, -3);
      if (token.length >= 5 && token.endsWith('ed')) return token.slice(0, -2);
      if (token.length >= 4 && token.endsWith('s')) return token.slice(0, -1);
      return token;
    });
}

function startsFirstPerson(text: string): boolean {
  return /^(?:i|my|me|we|our)\b/i.test(text.trim());
}

function noteFrameFindings(
  course: string,
  allNotes: Note[],
): ContentQualityFinding[] {
  const findings: ContentQualityFinding[] = allNotes
    .filter((note) => startsFirstPerson(note.text))
    .map((note) => ({
      rule: 'note-frame' as const,
      course,
      questionId: note.questionId,
      message: `scoring note row ${note.row} starts in first person; scoring notes describe student work`,
    }));

  const threshold = CONTENT_QUALITY_THRESHOLDS.noteOpening;
  if (allNotes.length < threshold.minimumNotes) return findings;
  const groups = new Map<string, { count: number; ids: Set<string> }>();
  for (const note of allNotes) {
    const opening = normalize(note.text).slice(0, 2);
    if (opening.length < 2) continue;
    const key = opening.join(' ');
    const group = groups.get(key) ?? { count: 0, ids: new Set<string>() };
    group.count++;
    group.ids.add(note.questionId);
    groups.set(key, group);
  }
  const qualifying = [...groups].filter(
    ([, group]) =>
      group.count >= threshold.minimumNotes &&
      group.count / allNotes.length > threshold.maximumShare,
  );
  for (const [opening, group] of qualifying) {
    const ids = [...group.ids].sort();
    findings.push({
      rule: 'note-frame',
      course,
      questionId: ids[0],
      questionIds: ids,
      message: `normalized note opening "${opening}" appears in ${group.count}/${allNotes.length} notes`,
    });
  }
  return findings;
}

function jaccard(leftText: string, rightText: string): number {
  const minimumWords =
    CONTENT_QUALITY_THRESHOLDS.noteSimilarity.minimumRealWords;
  if (
    realContentWords(leftText).length < minimumWords ||
    realContentWords(rightText).length < minimumWords
  )
    return 0;
  const left = new Set(normalize(leftText));
  const right = new Set(normalize(rightText));
  const union = new Set([...left, ...right]);
  if (union.size === 0) return 0;
  return [...left].filter((token) => right.has(token)).length / union.size;
}

function hasOpposingMagnitude(text: string, comparison: string): boolean {
  // Reciprocal claims share domain nouns but do not act as corrective echoes.
  const normalizedText = ` ${realContentWords(text).join(' ')} `;
  const normalizedComparison = ` ${realContentWords(comparison).join(' ')} `;
  const oppositePairs = [
    ['one quarter', 'four times'],
    ['one quarter', 'larger'],
    ['one quarter', 'greater'],
  ];
  return oppositePairs.some(
    ([left, right]) =>
      (normalizedText.includes(` ${left} `) &&
        normalizedComparison.includes(` ${right} `)) ||
      (normalizedText.includes(` ${right} `) &&
        normalizedComparison.includes(` ${left} `)),
  );
}

function correctionFindings(
  course: string,
  allNotes: Note[],
): ContentQualityFinding[] {
  const correctionLanguage = new RegExp(
    `\\b(?:${[
      'the correct',
      'should be',
      'should have',
      'instead of',
      'actually',
      'the right answer',
    ].join('|')})\\b`,
    'i',
  );
  const followUpLanguage = /\b(?:only|rather than|may be|can be followed)\b/i;
  const minimumWords =
    CONTENT_QUALITY_THRESHOLDS.noteSimilarity.minimumRealWords;
  return allNotes.flatMap((note) => {
    if (note.kind !== 'unacceptable') return [];
    const clauses = note.text.split(/;|(?<!\d)\.(?!\d)/u).slice(1);
    const comparedTexts = [note.criterion, ...note.acceptable];
    const hasAppendedCorrection = clauses.some((clause) => {
      if (realContentWords(clause).length < minimumWords) return false;
      return (
        followUpLanguage.test(clause) ||
        comparedTexts.some(
          (text) =>
            !hasOpposingMagnitude(clause, text) &&
            jaccard(clause, text) >=
              CONTENT_QUALITY_THRESHOLDS.noteCorrection.minimumJaccard,
        )
      );
    });
    if (!correctionLanguage.test(note.text) && !hasAppendedCorrection)
      return [];
    return [
      {
        rule: 'note-correction' as const,
        course,
        questionId: note.questionId,
        message: `unacceptable note row ${note.row} includes correction language or a correct follow-up clause`,
      },
    ];
  });
}

function unacceptableSimilarityFindings(
  course: string,
  allNotes: Note[],
): ContentQualityFinding[] {
  const minimumWords =
    CONTENT_QUALITY_THRESHOLDS.unacceptableCloseToAcceptable.minimumWords;
  const threshold =
    CONTENT_QUALITY_THRESHOLDS.unacceptableCloseToAcceptable.minimumJaccard;
  const normalizedSymbols = (text: string) =>
    text
      .toLowerCase()
      .replace(/\band\b/gu, '')
      .replace(/[^\p{L}\p{N}]/gu, '');
  return allNotes.flatMap((note) => {
    if (note.kind !== 'unacceptable') return [];
    const close = note.acceptable.some(
      (text) =>
        (!identicalWordSets(note.text, text) &&
          !isAllowedVariantDifference(symmetricDifference(note.text, text)) &&
          realContentWords(note.text).length >= minimumWords &&
          realContentWords(text).length >= minimumWords &&
          jaccard(note.text, text) >= threshold) ||
        (normalizedSymbols(note.text).length >= 16 &&
          normalizedSymbols(note.text) === normalizedSymbols(text)),
    );
    return close
      ? [
          {
            rule: 'unacceptable-close-to-acceptable' as const,
            course,
            questionId: note.questionId,
            message: `unacceptable note row ${note.row} closely matches an acceptable note`,
            advisory: true,
          },
        ]
      : [];
  });
}

function lowercaseFindings(
  course: string,
  allNotes: Note[],
): ContentQualityFinding[] {
  return allNotes.flatMap((note) => {
    const text = note.text.trim();
    if (
      !/^[a-z]/u.test(text) ||
      /^[$\\]/u.test(text) ||
      /^[a-z]\s*(?:=|[+*/^])/u.test(text)
    )
      return [];
    return [
      {
        rule: 'note-case' as const,
        course,
        questionId: note.questionId,
        message: `${note.kind} note row ${note.row} starts with lowercase prose`,
      },
    ];
  });
}

export function checkScoringNoteIntegrity(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const allNotes = notes(questions);
  return [
    ...noteFrameFindings(course, allNotes),
    ...correctionFindings(course, allNotes),
    ...unacceptableSimilarityFindings(course, allNotes),
    ...lowercaseFindings(course, allNotes),
  ];
}
