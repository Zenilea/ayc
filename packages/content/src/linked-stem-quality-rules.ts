import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import type { ContentQualityFinding } from './content-quality-config';
import type { Question, Stimulus } from './schema';

type LinkedStem = {
  questionId: string;
  stimulusId: string;
  skeleton: string;
};

function mcqs(questions: Question[]): Extract<Question, { kind: 'mcq' }>[] {
  return questions.filter((question) => question.kind === 'mcq');
}

function normalizeExactStem(text: string): string {
  return text
    .toLowerCase()
    .replace(/\$\$?[\s\S]*?\$\$?/g, (match) => match.replace(/\$/g, ''))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function contentWordTokens(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/\d+/gu, ' # ')
      .match(/#|\p{L}+/gu) ?? []
  );
}

export function stripContextTokens(text: string, contexts: string[]): string[] {
  const contextTokens = new Set(contexts.flatMap(contentWordTokens));
  return contentWordTokens(text).filter((token) => !contextTokens.has(token));
}

function skeletonForStem(stem: string, stimulusBody: string): string {
  return stripContextTokens(stem, [stimulusBody]).join(' ');
}

function questionIds(stems: LinkedStem[]): string[] {
  return [...new Set(stems.map((item) => item.questionId))].sort();
}

function exactStemFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const groups = new Map<string, Set<string>>();
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    const stem = normalizeExactStem(question.stem);
    const ids = groups.get(stem) ?? new Set<string>();
    ids.add(question.id);
    groups.set(stem, ids);
  }
  return [...groups]
    .filter(
      ([, ids]) =>
        ids.size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumQuestions,
    )
    .map(([stem, ids]) => {
      const matchingIds = [...ids].sort();
      return {
        rule: 'repeated-linked-stem',
        course,
        questionId: matchingIds[0]!,
        questionIds: matchingIds,
        message: `normalized stimulus-linked stem appears in ${matchingIds.length} MCQs: "${stem}"`,
      };
    });
}

function eligibleLinkedStems(
  questions: Question[],
  stimuli: Stimulus[],
): LinkedStem[] {
  const stimulusById = new Map(
    stimuli.map((stimulus) => [stimulus.id, stimulus]),
  );
  const result: LinkedStem[] = [];
  for (const question of mcqs(questions)) {
    if (!question.stimulusId) continue;
    const stimulus = stimulusById.get(question.stimulusId);
    if (!stimulus) continue;
    const skeleton = skeletonForStem(question.stem, stimulus.body);
    if (
      skeleton.split(' ').filter(Boolean).length <
      CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumSkeletonTokens
    ) {
      continue;
    }
    result.push({
      questionId: question.id,
      stimulusId: question.stimulusId,
      skeleton,
    });
  }
  return result;
}

function sharedSkeletonFindings(
  course: string,
  stems: LinkedStem[],
): ContentQualityFinding[] {
  const groups = new Map<string, LinkedStem[]>();
  for (const stem of stems) {
    groups.set(stem.skeleton, [...(groups.get(stem.skeleton) ?? []), stem]);
  }
  return [...groups]
    .filter(
      ([, items]) =>
        new Set(items.map((item) => item.questionId)).size >=
        CONTENT_QUALITY_THRESHOLDS.repeatedLinkedStem.minimumQuestions,
    )
    .map(([skeleton, items]) => {
      const ids = questionIds(items);
      return {
        rule: 'repeated-linked-stem',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        stimulusIds: [...new Set(items.map((item) => item.stimulusId))].sort(),
        message: `stem skeleton appears in ${ids.length} linked MCQs: "${skeleton}"`,
      };
    });
}

function repeatedSequenceFindings(
  course: string,
  stems: LinkedStem[],
): ContentQualityFinding[] {
  const sets = new Map<string, LinkedStem[]>();
  for (const stem of stems) {
    sets.set(stem.stimulusId, [...(sets.get(stem.stimulusId) ?? []), stem]);
  }
  const sequences = new Map<string, LinkedStem[][]>();
  for (const set of sets.values()) {
    const sequence = JSON.stringify(set.map((item) => item.skeleton));
    sequences.set(sequence, [...(sequences.get(sequence) ?? []), set]);
  }
  return [...sequences]
    .filter(
      ([, matchingSets]) =>
        matchingSets.length >=
        CONTENT_QUALITY_THRESHOLDS.repeatedStimulusSequence.minimumSets,
    )
    .map(([sequence, matchingSets]) => {
      const items = matchingSets.flat();
      const ids = questionIds(items);
      const stimulusIds = matchingSets.map((set) => set[0]!.stimulusId).sort();
      return {
        rule: 'repeated-stimulus-sequence',
        course,
        questionId: ids[0]!,
        questionIds: ids,
        stimulusIds,
        message: `ordered stem skeleton sequence is shared by ${matchingSets.length} stimulus sets: ${sequence}`,
      };
    });
}

export function checkLinkedStemQuality(
  course: string,
  questions: Question[],
  stimuli: Stimulus[],
): ContentQualityFinding[] {
  const stems = eligibleLinkedStems(questions, stimuli);
  return [
    ...exactStemFindings(course, questions),
    ...sharedSkeletonFindings(course, stems),
    ...repeatedSequenceFindings(course, stems),
  ];
}
