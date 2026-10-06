import { describe, expect, it } from 'vitest';
import { sortMistakeGroups } from './mistakes';

describe('sortMistakeGroups', () => {
  it('orders by course, unit, and numeric topic id', () => {
    const groups = [
      { course: 'psychology', unit: 2, topicId: '2.10' },
      { course: 'biology', unit: 4, topicId: '4.1' },
      { course: 'biology', unit: 1, topicId: '1.10' },
      { course: 'biology', unit: 1, topicId: '1.2' },
    ];

    expect(sortMistakeGroups(groups).map((group) => group.topicId)).toEqual([
      '1.2',
      '1.10',
      '4.1',
      '2.10',
    ]);
  });
});
