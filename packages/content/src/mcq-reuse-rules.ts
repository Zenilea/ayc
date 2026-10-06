import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import { isRealContentWord } from './content-real-words';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import type { Question } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;

function mcqs(questions: Question[]): Mcq[] {
  return questions.filter(
    (question): question is Mcq => question.kind === 'mcq',
  );
}

function optionWords(text: string): Set<string> {
  const prose = text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' ');
  return new Set(
    contentWordTokens(prose).filter((token) => isRealContentWord(token, 2)),
  );
}

function jaccard(left: Set<string>, right: Set<string>): number {
  const union = new Set([...left, ...right]);
  if (union.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return shared / union.size;
}

function maximumOptionMatches(
  leftOptions: Set<string>[],
  rightOptions: Set<string>[],
  minimumJaccard: number,
): number {
  const threshold = CONTENT_QUALITY_THRESHOLDS.repeatedOptionIdeas;
  const edges = leftOptions.map((leftWords) =>
    leftWords.size < threshold.minimumOptionWords
      ? []
      : rightOptions
          .map((rightWords, index) => ({
            index,
            similarity: jaccard(leftWords, rightWords),
          }))
          .filter(
            (candidate) =>
              rightOptions[candidate.index]?.size >=
                threshold.minimumOptionWords &&
              candidate.similarity >= minimumJaccard,
          )
          .sort((a, b) => b.similarity - a.similarity),
  );
  const assigned = new Map<number, number>();
  const assign = (leftIndex: number, visited: Set<number>): boolean => {
    const candidates = edges[leftIndex];
    if (!candidates) return false;
    for (const candidate of candidates) {
      if (visited.has(candidate.index)) continue;
      visited.add(candidate.index);
      const previous = assigned.get(candidate.index);
      if (previous === undefined || assign(previous, visited)) {
        assigned.set(candidate.index, leftIndex);
        return true;
      }
    }
    return false;
  };
  for (let index = 0; index < leftOptions.length; index++) {
    assign(index, new Set());
  }
  return assigned.size;
}

function repeatedOptionIdeaFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const items = mcqs(questions).map((question) => ({
    question,
    optionWords: question.options.map((option) => optionWords(option.text)),
  }));
  const neighbors = new Map(
    items.map(({ question }) => [question.id, new Set<string>()]),
  );
  const threshold = CONTENT_QUALITY_THRESHOLDS.repeatedOptionIdeas;
  const minimumJaccard =
    course === 'psychology'
      ? threshold.minimumJaccardByCourse.psychology
      : threshold.minimumJaccard;
  for (let left = 0; left < items.length; left++) {
    const leftItem = items[left];
    if (!leftItem) continue;
    for (let right = left + 1; right < items.length; right++) {
      const rightItem = items[right];
      if (!rightItem) continue;
      if (
        maximumOptionMatches(
          leftItem.optionWords,
          rightItem.optionWords,
          minimumJaccard,
        ) < threshold.minimumSharedOptions
      )
        continue;
      neighbors.get(leftItem.question.id)?.add(rightItem.question.id);
      neighbors.get(rightItem.question.id)?.add(leftItem.question.id);
    }
  }
  return completeGroups(neighbors, threshold.minimumQuestions).map((ids) => ({
    rule: 'repeated-option-ideas',
    course,
    questionId: ids[0],
    questionIds: ids,
    message:
      `at least ${threshold.minimumSharedOptions} option ideas recur across ` +
      `${ids.length} MCQs (content-word Jaccard >= ${minimumJaccard})`,
  }));
}

function completeGroups(
  neighbors: Map<string, Set<string>>,
  minimumSize: number,
): string[][] {
  const assigned = new Set<string>();
  const groups: string[][] = [];
  const ordered = [...neighbors.keys()].sort((left, right) => {
    const degree =
      (neighbors.get(right)?.size ?? 0) - (neighbors.get(left)?.size ?? 0);
    return degree || left.localeCompare(right);
  });
  for (const seed of ordered) {
    if (assigned.has(seed)) continue;
    const group = [seed];
    for (const candidate of [...(neighbors.get(seed) ?? [])].sort()) {
      if (
        !assigned.has(candidate) &&
        group.every((member) => neighbors.get(member)?.has(candidate))
      ) {
        group.push(candidate);
      }
    }
    if (group.length < minimumSize) continue;
    group.sort();
    group.forEach((id) => assigned.add(id));
    groups.push(group);
  }
  return groups;
}

function normalizeStemFrame(text: string): string {
  return text
    .toLowerCase()
    .replace(/\bgeneraliz(?:e|es|ed|ing|ation|ations)\b/gu, 'generalize')
    .replace(/\bextend(?:s|ed|ing|ion|ions)\b/gu, 'extend')
    .replace(/\blimits?\b/gu, 'limit');
}

function repeatedNonLinkedStemFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const items = mcqs(questions).filter((question) => !question.stimulusId);
  const documents = items.map((question) => ({
    id: question.id,
    text: normalizeStemFrame(question.stem),
  }));
  const skeletons = frameSkeletons(documents).map((document) => ({
    id: document.id,
    frame: skeletonKey(document.skeleton),
    tokenCount: document.skeleton.filter((token) => token !== '_').length,
  }));
  const byId = new Map<string, { frame: string; tokenCount: number }>();
  for (const document of skeletons) {
    if (
      document.tokenCount <
      CONTENT_QUALITY_THRESHOLDS.repeatedNonLinkedStemFrame.minimumFrameTokens
    )
      continue;
    byId.set(document.id, document);
  }
  const neighbors = new Map(
    [...byId.keys()].map((id) => [id, new Set<string>()]),
  );
  const threshold =
    CONTENT_QUALITY_THRESHOLDS.repeatedNonLinkedStemFrame
      .minimumSkeletonSimilarity;
  const ids = [...byId.keys()];
  for (let left = 0; left < ids.length; left++) {
    const leftId = ids[left];
    const leftDocument = leftId === undefined ? undefined : byId.get(leftId);
    if (!leftId || !leftDocument) continue;
    for (let right = left + 1; right < ids.length; right++) {
      const rightId = ids[right];
      const rightDocument =
        rightId === undefined ? undefined : byId.get(rightId);
      if (!rightId || !rightDocument) continue;
      if (
        jaccard(
          new Set(
            leftDocument.frame.split(' ').filter((token) => token !== '_'),
          ),
          new Set(
            rightDocument.frame.split(' ').filter((token) => token !== '_'),
          ),
        ) < threshold
      )
        continue;
      neighbors.get(leftId)?.add(rightId);
      neighbors.get(rightId)?.add(leftId);
    }
  }
  const groups = completeGroups(
    neighbors,
    CONTENT_QUALITY_THRESHOLDS.repeatedNonLinkedStemFrame.minimumQuestions,
  );
  return groups.flatMap((questionIds) => {
    const first = questionIds[0];
    const sampleFrame = first ? byId.get(first)?.frame : undefined;
    return first && sampleFrame
      ? [
          {
            rule: 'repeated-non-linked-stem-frame' as const,
            course,
            questionId: first,
            questionIds,
            message:
              `non-linked stem frame appears in ${questionIds.length} MCQs: ` +
              sampleFrame,
          },
        ]
      : [];
  });
}

function rationaleOpenerFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const rationales = mcqs(questions).flatMap((question) =>
    question.options.map((option) => ({
      questionId: question.id,
      text: option.rationale.replace(/^(?:correct|not quite):\s*/iu, ''),
    })),
  );
  const width = CONTENT_QUALITY_THRESHOLDS.rationaleOpener.words;
  const counts = new Map<string, { count: number; questionIds: Set<string> }>();
  for (const rationale of rationales) {
    const opener = contentWordTokens(rationale.text).slice(0, width).join(' ');
    if (opener.split(' ').length !== width) continue;
    const group = counts.get(opener) ?? { count: 0, questionIds: new Set() };
    group.count++;
    group.questionIds.add(rationale.questionId);
    counts.set(opener, group);
  }
  return [...counts]
    .filter(
      ([, group]) =>
        group.count / Math.max(1, rationales.length) >
        CONTENT_QUALITY_THRESHOLDS.rationaleOpener.maximumShare,
    )
    .map(([opener, group]) => ({
      rule: 'rationale-opener-share',
      course,
      questionId: [...group.questionIds].sort()[0],
      questionIds: [...group.questionIds].sort(),
      message:
        `rationale opener "${opener}" occurs in ${group.count}/${rationales.length} ` +
        `rationales (${((group.count / rationales.length) * 100).toFixed(1)}%)`,
    }));
}

export function checkMcqReuseQuality(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  return [
    ...repeatedOptionIdeaFindings(course, questions),
    ...repeatedNonLinkedStemFindings(course, questions),
    ...rationaleOpenerFindings(course, questions),
  ];
}
