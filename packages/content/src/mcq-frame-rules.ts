import { mcqs, type Mcq } from './mcq-shared';
import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import { isRealContentWord } from './content-real-words';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import type { Question, Stimulus } from './schema';

type RationaleDocument = { id: string; questionId: string; text: string };

const MATH_OPTION_TOKENS = new Set([
  'arctan',
  'cos',
  'dx',
  'exp',
  'int',
  'ln',
  'log',
  'pi',
  'sin',
  'sqrt',
  'tan',
]);

const PHRASE_FUNCTION_WORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'by',
  'for',
  'from',
  'in',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
]);

function rationaleDocuments(questions: Question[]): RationaleDocument[] {
  return mcqs(questions).flatMap((question) =>
    question.options.map((option, index) => ({
      id: `${question.id}:${index}`,
      questionId: question.id,
      text: option.rationale.replace(/^(?:correct|not quite):\s*/i, ''),
    })),
  );
}

function optionFrameText(text: string): string {
  // Formula tokens are content answers, not prose frames to compare.
  const withoutInlineMath = text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' ');
  const words = contentWordTokens(withoutInlineMath).filter(
    (token) => token.length > 1 && !MATH_OPTION_TOKENS.has(token),
  );
  return words.length >=
    CONTENT_QUALITY_THRESHOLDS.identicalOptionSet.minimumOptionWords
    ? words.join(' ')
    : '';
}

function optionSetSkeletonFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const items = mcqs(questions);
  const documents = items.flatMap((question) =>
    question.options.map((option, index) => ({
      id: `${question.id}:${index}`,
      text: optionFrameText(option.text),
      wordCount: contentWordTokens(optionFrameText(option.text)).length,
    })),
  );
  const skeletonById = new Map(
    frameSkeletons(
      documents,
      items.map((question) =>
        question.options.map((option) => option.text).join(' '),
      ),
    ).map((document) => [
      document.id,
      { skeleton: document.skeleton, wordCount: document.wordCount },
    ]),
  );
  const threshold = CONTENT_QUALITY_THRESHOLDS.identicalOptionSet;
  const optionSets = items
    .map((question) => ({
      question,
      options: question.options
        .map((_, index) => skeletonById.get(`${question.id}:${index}`))
        .filter((option): option is NonNullable<typeof option> =>
          Boolean(option && option.wordCount >= threshold.minimumOptionWords),
        ),
    }))
    .filter((set) => set.options.length >= threshold.minimumLongOptions);
  const neighborSets = optionSets.map((optionSet) => ({
    ...optionSet,
    skeletonNeighbors: new Set<string>(),
    exactNeighbors: new Set<string>(),
  }));
  for (let left = 0; left < optionSets.length; left++) {
    for (let right = left + 1; right < optionSets.length; right++) {
      const leftSet = neighborSets[left];
      const rightSet = neighborSets[right];
      if (!leftSet || !rightSet) continue;
      const leftId = leftSet.question.id;
      const rightId = rightSet.question.id;
      if (exactOptionSet(leftSet.question, rightSet.question)) {
        leftSet.exactNeighbors.add(rightId);
        rightSet.exactNeighbors.add(leftId);
        continue;
      }
      if (
        sharedOptionFrames(leftSet.options, rightSet.options) <
        threshold.minimumLongOptions
      ) {
        continue;
      }
      leftSet.skeletonNeighbors.add(rightId);
      rightSet.skeletonNeighbors.add(leftId);
    }
  }
  const skeletonNeighbors = new Map(
    neighborSets.map(({ question, skeletonNeighbors }) => [
      question.id,
      skeletonNeighbors,
    ]),
  );
  const exactNeighbors = new Map(
    neighborSets.map(({ question, exactNeighbors }) => [
      question.id,
      exactNeighbors,
    ]),
  );
  return [
    ...optionSetFindings(
      course,
      exactNeighbors,
      threshold.minimumExactQuestions,
      'exact option text sets',
    ),
    ...optionSetFindings(
      course,
      skeletonNeighbors,
      threshold.minimumSkeletonQuestions,
      'unordered option skeletons',
    ),
  ];
}

function exactOptionSet(left: Mcq, right: Mcq): boolean {
  const texts = (question: Mcq) =>
    question.options
      .map((option) => option.text.trim().replace(/\s+/gu, ' ').toLowerCase())
      .sort();
  return JSON.stringify(texts(left)) === JSON.stringify(texts(right));
}

function optionSetFindings(
  course: string,
  neighbors: Map<string, Set<string>>,
  minimumQuestions: number,
  description: string,
): ContentQualityFinding[] {
  return completeQuestionGroups(neighbors, minimumQuestions).flatMap((ids) => {
    const questionId = ids[0];
    return questionId
      ? [
          {
            rule: 'identical-option-set' as const,
            course,
            questionId,
            questionIds: ids,
            message: `${description} match across ${ids.length} MCQs`,
          },
        ]
      : [];
  });
}

function skeletonSimilarity(left: string[], right: string[]): number {
  const leftTokens = new Set(left.filter((token) => token !== '_'));
  const rightTokens = new Set(right.filter((token) => token !== '_'));
  const union = new Set([...leftTokens, ...rightTokens]);
  if (union.size === 0) return 0;
  return (
    [...leftTokens].filter((token) => rightTokens.has(token)).length /
    union.size
  );
}

function sharedOptionFrames(
  left: { skeleton: string[]; wordCount: number }[],
  right: { skeleton: string[]; wordCount: number }[],
): number {
  const minimumSimilarity =
    CONTENT_QUALITY_THRESHOLDS.identicalOptionSet.minimumSkeletonSimilarity;
  const candidates = left.map((leftOption) =>
    right
      .map((rightOption, rightIndex) => ({
        rightIndex,
        similarity: skeletonSimilarity(
          leftOption.skeleton,
          rightOption.skeleton,
        ),
      }))
      .filter((candidate) => candidate.similarity >= minimumSimilarity)
      .sort((a, b) => b.similarity - a.similarity),
  );
  const leftOrder = left
    .map((_, index) => index)
    .sort((a, b) => {
      const leftOption = left[a];
      const rightOption = left[b];
      if (!leftOption || !rightOption) return a - b;
      const leftCount = leftOption.skeleton.filter(
        (token) => token !== '_',
      ).length;
      const rightCount = rightOption.skeleton.filter(
        (token) => token !== '_',
      ).length;
      return rightCount - leftCount;
    });
  const matchedByRight = new Map<number, number>();
  const assign = (leftIndex: number, seen: Set<number>): boolean => {
    for (const candidate of candidates[leftIndex] ?? []) {
      if (seen.has(candidate.rightIndex)) continue;
      seen.add(candidate.rightIndex);
      const previous = matchedByRight.get(candidate.rightIndex);
      if (previous === undefined || assign(previous, seen)) {
        matchedByRight.set(candidate.rightIndex, leftIndex);
        return true;
      }
    }
    return false;
  };
  for (const leftIndex of leftOrder) assign(leftIndex, new Set());
  const matches = [...matchedByRight.values()];
  const substantialMatches = matches.filter((index) => {
    const option = left[index];
    return (
      option !== undefined &&
      option.skeleton.filter((token) => token !== '_').length >= 2
    );
  });
  return substantialMatches.length >= 2 ? matches.length : 0;
}

function completeQuestionGroups(
  neighbors: Map<string, Set<string>>,
  minimumQuestions: number,
): string[][] {
  const assigned = new Set<string>();
  const groups: string[][] = [];
  const ordered = [...neighbors.keys()].sort((left, right) => {
    const degreeDifference =
      (neighbors.get(right)?.size ?? 0) - (neighbors.get(left)?.size ?? 0);
    return degreeDifference || left.localeCompare(right);
  });
  for (const seed of ordered) {
    if (assigned.has(seed)) continue;
    const group = [seed];
    for (const candidate of [...(neighbors.get(seed) ?? [])].sort()) {
      if (
        assigned.has(candidate) ||
        !group.every((member) => neighbors.get(member)?.has(candidate))
      )
        continue;
      group.push(candidate);
    }
    if (group.length < minimumQuestions) continue;
    group.sort();
    group.forEach((id) => assigned.add(id));
    groups.push(group);
  }
  return groups;
}

function rationaleSkeletonFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const skeletonGroups = new Map<string, Set<string>>();
  const documents = rationaleDocuments(questions);
  const rationaleCorpus = mcqs(questions).map((question) =>
    question.options
      .map((option) =>
        option.rationale.replace(/^(?:correct|not quite):\s*/i, ''),
      )
      .join(' '),
  );
  for (const document of frameSkeletons(documents, rationaleCorpus)) {
    const frameTokens = document.skeleton.filter((token) => token !== '_');
    if (
      frameTokens.length <
      CONTENT_QUALITY_THRESHOLDS.optionRationaleFrame.minimumFrameTokens
    )
      continue;
    const key = skeletonKey(document.skeleton);
    skeletonGroups.set(
      key,
      (skeletonGroups.get(key) ?? new Set()).add(document.questionId),
    );
  }
  return [...skeletonGroups].flatMap(([skeleton, ids]) =>
    ids.size >= CONTENT_QUALITY_THRESHOLDS.optionRationaleFrame.minimumQuestions
      ? [
          {
            rule: 'stripped-rationale' as const,
            course,
            questionId: [...ids].sort()[0],
            questionIds: [...ids].sort(),
            message: `option rationale skeleton appears in ${ids.size} MCQs: ${skeleton}`,
          },
        ]
      : [],
  );
}

function wordWindows(tokens: string[], width: number): string[] {
  return Array.from(
    { length: Math.max(0, tokens.length - width + 1) },
    (_, i) => tokens.slice(i, i + width).join(' '),
  );
}

function phraseMatches(
  documents: RationaleDocument[],
  subjectWords: Map<string, Set<string>>,
): Map<string, Set<string>> {
  const matches = new Map<string, Set<string>>();
  const width = CONTENT_QUALITY_THRESHOLDS.rationalePhrase.words;
  for (const document of documents) {
    const phrases = new Set(
      wordWindows(contentWordTokens(document.text), width).filter(
        (phrase) =>
          isReusableRationaleFrame(phrase) &&
          !namesItemSubject(phrase, document.questionId, subjectWords),
      ),
    );
    for (const phrase of phrases) {
      matches.set(
        phrase,
        (matches.get(phrase) ?? new Set()).add(document.questionId),
      );
    }
  }
  return matches;
}

function namesItemSubject(
  phrase: string,
  questionId: string,
  subjectWords: Map<string, Set<string>>,
): boolean {
  const contentWords = phrase
    .split(' ')
    .filter(
      (word) => isRealContentWord(word, 2) && !PHRASE_FUNCTION_WORDS.has(word),
    );
  const itemWords = subjectWords.get(questionId);
  return (
    contentWords.length > 0 &&
    contentWords.every((word) => itemWords?.has(word) === true)
  );
}

function isReusableRationaleFrame(phrase: string): boolean {
  const tokens = phrase.split(' ');
  return (
    tokens.filter((token) => isRealContentWord(token, 2)).length >=
    CONTENT_QUALITY_THRESHOLDS.rationalePhrase.minimumRealWords
  );
}

function rationalePhraseFindings(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const documents = mcqs(questions).flatMap((question) =>
    question.options
      .filter((option) => option.key !== question.answer)
      .map((option, index) => ({
        id: `${question.id}:d${index}`,
        questionId: question.id,
        text: option.rationale.replace(/^(?:correct|not quite):\s*/iu, ''),
      })),
  );
  const rationaleMatches = phraseMatches(
    documents,
    itemSubjectWords(questions, stimuli),
  );
  const minimum = CONTENT_QUALITY_THRESHOLDS.rationalePhrase.minimumQuestions;
  return [...rationaleMatches].flatMap(([phrase, rationaleIds]) => {
    const ids = [...rationaleIds].sort();
    return ids.length >= minimum
      ? [
          {
            rule: 'rationale-phrase-frame' as const,
            course,
            questionId: ids[0],
            questionIds: ids,
            message: `four-word distractor rationale phrase appears in ${ids.length} MCQs: "${phrase}"`,
          },
        ]
      : [];
  });
}

function itemSubjectWords(
  questions: Question[],
  stimuli: Stimulus[],
): Map<string, Set<string>> {
  const stimuliById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  return new Map(
    mcqs(questions).map((question) => {
      const stimulus = question.stimulusId
        ? stimuliById.get(question.stimulusId)
        : undefined;
      const text = [question.stem, stimulus?.title, stimulus?.body]
        .filter((part): part is string => Boolean(part))
        .join(' ');
      const words = contentWordTokens(text).filter((word) =>
        isRealContentWord(word, 2),
      );
      return [question.id, new Set(words)];
    }),
  );
}

export function checkMcqFrameQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[] = [],
): ContentQualityFinding[] {
  return [
    ...optionSetSkeletonFindings(course, questions),
    ...rationaleSkeletonFindings(course, questions),
    ...rationalePhraseFindings(course, questions, stimuli),
  ];
}
