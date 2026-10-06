import { describe, expect, it } from 'vitest';
import { selectFlashcardQueue } from './flashcards';

describe('selectFlashcardQueue', () => {
  const now = new Date('2026-10-05T12:00:00.000Z');

  it('separates due cards and prioritizes unseen cards from started topics', () => {
    const queue = selectFlashcardQueue(
      [
        { id: 'unseen-new', topicId: '2.1' },
        { id: 'unseen-started', topicId: '1.2' },
        { id: 'due-card', topicId: '1.1' },
        { id: 'future-card', topicId: '1.1' },
      ],
      [
        {
          cardId: 'due-card',
          dueAt: new Date('2026-10-04T12:00:00.000Z'),
          firstReviewedAt: new Date('2026-10-04T12:00:00.000Z'),
        },
        {
          cardId: 'future-card',
          dueAt: new Date('2026-10-06T12:00:00.000Z'),
          firstReviewedAt: new Date('2026-10-04T12:00:00.000Z'),
        },
      ],
      new Set(['1.2']),
      now,
    );

    expect(queue).toEqual({
      dueCount: 1,
      newCount: 2,
      cards: [
        { id: 'due-card', topicId: '1.1' },
        { id: 'unseen-started', topicId: '1.2' },
        { id: 'unseen-new', topicId: '2.1' },
      ],
    });
  });

  it('caps new cards at 20 a day and subtracts cards already reviewed today', () => {
    const cards = Array.from({ length: 30 }, (_, index) => ({
      id: `card-${index}`,
      topicId: '1.1',
    }));
    const progress = Array.from({ length: 6 }, (_, index) => ({
      cardId: `seen-${index}`,
      dueAt: new Date('2026-10-06T12:00:00.000Z'),
      firstReviewedAt: new Date('2026-10-05T09:00:00.000Z'),
    }));

    const queue = selectFlashcardQueue(cards, progress, new Set(), now);
    expect(queue.newCount).toBe(14);
    expect(queue.cards).toHaveLength(14);
  });

  it('does not count unseen cards as due or exceed the daily new limit', () => {
    const cards = Array.from({ length: 25 }, (_, index) => ({
      id: `card-${index}`,
      topicId: '1.1',
    }));
    const queue = selectFlashcardQueue(cards, [], new Set(), now);
    expect(queue.dueCount).toBe(0);
    expect(queue.newCount).toBe(20);
  });

  it('does not spend the new-card allowance on a due card reviewed before today', () => {
    const oldDueCards = Array.from({ length: 6 }, (_, index) => ({
      id: `old-${index}`,
      topicId: '1.1',
    }));
    const newCards = Array.from({ length: 22 }, (_, index) => ({
      id: `new-${index}`,
      topicId: '1.2',
    }));
    const progress = oldDueCards.map((card) => ({
      cardId: card.id,
      dueAt: new Date('2026-10-05T08:00:00.000Z'),
      firstReviewedAt: new Date('2026-10-04T08:00:00.000Z'),
    }));

    const queue = selectFlashcardQueue(
      [...oldDueCards, ...newCards],
      progress,
      new Set(),
      now,
    );
    expect(queue.dueCount).toBe(6);
    expect(queue.newCount).toBe(20);
  });
});
