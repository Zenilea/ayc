import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { contentWordTokens } from './content-word-tokens';
import { frameSkeletons, skeletonKey } from './frame-skeleton';
import { checkRepeatedOptionIdeaFindings } from './mcq-option-reuse-rules';
import type { Question } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;

function mcqs(questions: Question[]): Mcq[] {
  return questions.filter(
    (question): question is Mcq => question.kind === 'mcq',
  );
}

function jaccard(left: Set<string>, right: Set<string>): number {
  const union = new Set([...left, ...right]);
  if (union.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return shared / union.size;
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
    Math.max(
      CONTENT_QUALITY_THRESHOLDS.repeatedNonLinkedStemFrame.minimumQuestions,
      Math.ceil(
        items.length *
          CONTENT_QUALITY_THRESHOLDS.repeatedNonLinkedStemFrame
            .minimumCourseShare,
      ),
    ),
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
    ...checkRepeatedOptionIdeaFindings(course, questions),
    ...repeatedNonLinkedStemFindings(course, questions),
    ...rationaleOpenerFindings(course, questions),
  ];
}
