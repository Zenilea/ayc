export type MistakeGroupOrder = {
  course: string;
  unit: number;
  topicId: string;
};

/** Keeps nested mistake headings in curriculum order while pagination slices topics. */
export function sortMistakeGroups<T extends MistakeGroupOrder>(
  groups: readonly T[],
): T[] {
  return [...groups].sort(
    (a, b) =>
      a.course.localeCompare(b.course) ||
      a.unit - b.unit ||
      a.topicId.localeCompare(b.topicId, undefined, { numeric: true }),
  );
}
