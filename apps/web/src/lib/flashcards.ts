export type FlashcardQueueItem = { id: string; topicId: string };
export type FlashcardProgressItem = {
  cardId: string;
  dueAt: Date;
  firstReviewedAt: Date;
};

export type FlashcardQueue<T extends FlashcardQueueItem = FlashcardQueueItem> =
  {
    dueCount: number;
    newCount: number;
    cards: T[];
  };

const DAILY_NEW_LIMIT = 20;

/** Select due cards first, then today's capped new cards from started topics first. */
export function selectFlashcardQueue<T extends FlashcardQueueItem>(
  allCards: readonly T[],
  progress: readonly FlashcardProgressItem[],
  startedTopicIds: ReadonlySet<string>,
  now = new Date(),
): FlashcardQueue<T> {
  const saved = new Map(progress.map((item) => [item.cardId, item]));
  const dayStart = new Date(now);
  dayStart.setUTCHours(0, 0, 0, 0);
  const reviewedToday = progress.filter(
    (item) => item.firstReviewedAt >= dayStart && item.firstReviewedAt <= now,
  ).length;
  const remainingNew = Math.max(0, DAILY_NEW_LIMIT - reviewedToday);
  const due = allCards
    .filter((card) => {
      const item = saved.get(card.id);
      return item !== undefined && item.dueAt <= now;
    })
    .sort((left, right) => {
      const leftDueAt = saved.get(left.id)?.dueAt.getTime() ?? 0;
      const rightDueAt = saved.get(right.id)?.dueAt.getTime() ?? 0;
      return leftDueAt - rightDueAt || left.id.localeCompare(right.id);
    });
  const unseen = [...allCards]
    .filter((card) => !saved.has(card.id))
    .sort((left, right) => {
      const startedDifference =
        Number(startedTopicIds.has(right.topicId)) -
        Number(startedTopicIds.has(left.topicId));
      return (
        startedDifference ||
        left.topicId.localeCompare(right.topicId) ||
        left.id.localeCompare(right.id)
      );
    })
    .slice(0, remainingNew);
  return {
    dueCount: due.length,
    newCount: unseen.length,
    cards: [...due, ...unseen],
  };
}
