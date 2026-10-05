import { describe, expect, it } from 'vitest';
import { topicMastery, unitMasteryPercent } from '../src/lib/progress';

const bank = ['q1', 'q2', 'q3', 'q4'];

describe('topic mastery', () => {
  it('is the share of multiple-choice questions whose latest attempt is correct', () => {
    expect(topicMastery(bank, new Set())).toBe(0);
    expect(topicMastery(bank, new Set(['q1']))).toBe(0.25);
    expect(topicMastery(bank, new Set(bank))).toBe(1);
  });

  it('ignores correct ids that are not in the bank, so it never passes 1', () => {
    expect(topicMastery(['q1'], new Set(['q1', 'retired', 'frq-1']))).toBe(1);
  });

  it('is zero for a topic with no multiple-choice questions', () => {
    expect(topicMastery([], new Set(['q1']))).toBe(0);
  });
});

describe('unit mastery', () => {
  it('is the mean over every topic, untouched topics counting zero', () => {
    expect(unitMasteryPercent([1, 0, 0, 0])).toBe(25);
    expect(unitMasteryPercent([0.25, 0, 0.5, 0])).toBe(19);
  });

  it('reads 100 only when every topic is fully mastered', () => {
    expect(unitMasteryPercent([1, 1, 1])).toBe(100);
    expect(unitMasteryPercent([1, 1, 0.9])).toBeLessThan(100);
  });

  it('is zero for a unit with no topics', () => {
    expect(unitMasteryPercent([])).toBe(0);
  });
});
