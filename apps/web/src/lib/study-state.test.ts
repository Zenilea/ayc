import { describe, expect, it } from 'vitest';
import { getCourse } from '@ayc/content';
import { loadStudyState } from './study-state';

describe('course study state', () => {
  it('loads plan topics, mastery, start state, and the new-card quota together', async () => {
    const course = await getCourse('biology');
    if (!course) throw new Error('Biology course is missing');
    const state = await loadStudyState(
      { id: '00000000-0000-4000-8000-000000000001' },
      course,
      new Date(2026, 9, 5),
    );

    expect(state.topics).toHaveLength(60);
    expect(state.topics.every((topic) => topic.started === false)).toBe(true);
    expect(state.topics.every((topic) => topic.mastery === 0)).toBe(true);
    expect(state.topics[0]).toMatchObject({
      id: '1.1',
      unit: 1,
      unitTitle: 'Chemistry of Life',
    });
    expect(state.flashcardQueue).toMatchObject({
      newCount: 20,
      dueCount: 0,
    });
  });
});
