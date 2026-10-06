import type { ContentQualityFinding } from './content-quality-config';
import { CONTENT_QUALITY_THRESHOLDS } from './content-quality-config';
import { isRealContentWord } from './content-real-words';
import { contentWordTokens } from './content-word-tokens';
import type { Question } from './schema';

type Mcq = Extract<Question, { kind: 'mcq' }>;

function mcqs(questions: Question[]): Mcq[] {
  return questions.filter(
    (question): question is Mcq => question.kind === 'mcq',
  );
}

function optionWords(text: string, stemWords: Set<string>): Set<string> {
  const prose = text.replace(/\$\$?[\s\S]*?\$\$?/gu, ' ');
  return new Set(
    contentWordTokens(prose).filter(
      (token) => isRealContentWord(token, 2) && !stemWords.has(token),
    ),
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

export function checkRepeatedOptionIdeaFindings(
  course: string,
  questions: Question[],
): ContentQualityFinding[] {
  const items = mcqs(questions).map((question) => ({
    question,
    optionWords: question.options.map((option) =>
      optionWords(
        option.text,
        new Set(
          contentWordTokens(question.stem).filter((token) =>
            isRealContentWord(token, 2),
          ),
        ),
      ),
    ),
  }));
  const neighbors = new Map(
    items.map(({ question }) => [question.id, new Set<string>()]),
  );
  const strongNeighbors = new Map(
    items.map(({ question }) => [question.id, new Set<string>()]),
  );
  const threshold = CONTENT_QUALITY_THRESHOLDS.repeatedOptionIdeas;
  const minimumJaccard = threshold.minimumJaccard;
  for (let left = 0; left < items.length; left++) {
    const leftItem = items[left];
    if (!leftItem) continue;
    for (let right = left + 1; right < items.length; right++) {
      const rightItem = items[right];
      if (!rightItem) continue;
      const matchesAtThreshold = maximumOptionMatches(
        leftItem.optionWords,
        rightItem.optionWords,
        minimumJaccard,
      );
      if (matchesAtThreshold < threshold.minimumSharedOptions) continue;
      const leftId = leftItem.question.id;
      const rightId = rightItem.question.id;
      neighbors.get(leftId)?.add(rightId);
      neighbors.get(rightId)?.add(leftId);
      if (
        maximumOptionMatches(
          leftItem.optionWords,
          rightItem.optionWords,
          threshold.minimumSmallClusterJaccard,
        ) < threshold.minimumSharedOptions
      )
        continue;
      strongNeighbors.get(leftId)?.add(rightId);
      strongNeighbors.get(rightId)?.add(leftId);
    }
  }
  const questionById = new Map(
    items.map(({ question }) => [question.id, question]),
  );
  const largeGroups = denseGroups(
    neighbors,
    threshold.minimumQuestions,
    threshold.minimumNeighborCount,
    threshold.minimumNeighborShare,
  );
  const smallGroups = completeGroups(
    strongNeighbors,
    threshold.minimumQuestions,
  ).filter((ids) => ids.length === threshold.minimumQuestions);
  const groups = [
    ...largeGroups.filter(
      (large) =>
        large.length > threshold.minimumQuestions ||
        smallGroups.some(
          (small) =>
            large.length === small.length &&
            large.every((id) => small.includes(id)),
        ),
    ),
    ...smallGroups.filter(
      (small) =>
        !largeGroups.some((large) => small.every((id) => large.includes(id))),
    ),
  ];
  return groups
    .filter(
      (ids) =>
        new Set(ids.map((id) => questionById.get(id)?.topicId)).size >=
        threshold.minimumTopics,
    )
    .map((ids) => ({
      rule: 'repeated-option-ideas',
      course,
      questionId: ids[0],
      questionIds: ids,
      message:
        `at least ${threshold.minimumSharedOptions} option ideas recur across ` +
        `${ids.length} MCQs in ${new Set(ids.map((id) => questionById.get(id)?.topicId)).size} topics ` +
        `(content-word Jaccard >= ${minimumJaccard})`,
    }));
}

function denseGroups(
  neighbors: Map<string, Set<string>>,
  minimumSize: number,
  minimumNeighborCount: number,
  minimumNeighborShare: number,
): string[][] {
  const groups: string[][] = [];
  for (const component of graphComponents(
    neighbors,
    new Set(neighbors.keys()),
  )) {
    const active = new Set(component);
    let removed = true;
    while (removed) {
      removed = false;
      // Peel sparse bridges so one weak match cannot join unrelated option sets.
      const shareThreshold = Math.ceil(
        Math.max(0, active.size - 1) * minimumNeighborShare,
      );
      const requiredNeighbors = Math.max(minimumNeighborCount, shareThreshold);
      for (const id of active) {
        const degree = [...(neighbors.get(id) ?? [])].filter((neighbor) =>
          active.has(neighbor),
        ).length;
        if (degree < requiredNeighbors) {
          active.delete(id);
          removed = true;
        }
      }
    }

    for (const group of graphComponents(neighbors, active)) {
      if (group.length >= minimumSize) groups.push(group.sort());
    }
  }
  return groups;
}

function graphComponents(
  neighbors: Map<string, Set<string>>,
  active: Set<string>,
): string[][] {
  const visited = new Set<string>();
  const groups: string[][] = [];
  for (const seed of [...active].sort()) {
    if (visited.has(seed)) continue;
    const group: string[] = [];
    const pending = [seed];
    while (pending.length > 0) {
      const id = pending.pop();
      if (!id || visited.has(id)) continue;
      visited.add(id);
      group.push(id);
      pending.push(
        ...[...(neighbors.get(id) ?? [])].filter((neighbor) =>
          active.has(neighbor),
        ),
      );
    }
    groups.push(group);
  }
  return groups;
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
