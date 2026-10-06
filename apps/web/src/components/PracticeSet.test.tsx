import { describe, expect, it } from 'vitest';
import { shuffleOptions } from './PracticeSet';

describe('shuffleOptions', () => {
  it('preserves every option and changes the order for repeated review', () => {
    const options = ['A', 'B', 'C', 'D'];
    const shuffled = shuffleOptions(options, () => 0);

    expect(shuffled).toHaveLength(4);
    expect([...shuffled].sort()).toEqual(options);
    expect(shuffled).not.toEqual(options);
    expect(options).toEqual(['A', 'B', 'C', 'D']);
  });
});
