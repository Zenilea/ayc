import { describe, expect, it, vi } from 'vitest';
import type { Question, Unit } from '@ayc/content';
import { allocateUnitCounts, devMockCount, scoreAnswers, selectMockQuestions, unitWeights } from './mock-exam';
import { acceptsMockAnswer, remainingMockTime } from './mock-exam-time';

const units: Unit[] = [
  { number: 1, title: 'One', examWeight: '8–11%' },
  { number: 2, title: 'Two', examWeight: '20%' },
  { number: 3, title: 'Three' },
];
const question = (id: string, topicId: string, answer = 'A'): Question => ({ id, topicId, kind: 'mcq', stem: id, options: [{ key: 'A', text: 'a', rationale: 'a' }], answer, difficulty: 1, source: 'generated' });

describe('mock exam allocation and scoring', () => {
  it('uses the midpoint of ranges, shares unweighted remainder and rounds allocations to count', () => {
    expect(unitWeights(units)).toEqual({ 1: 9.5, 2: 20, 3: 70.5 });
    const counts = allocateUnitCounts(units, 11);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(11);
    expect(counts).toEqual({ 1: 1, 2: 2, 3: 8 });
  });
  it('selects unique questions and prefers unseen questions', () => {
    const bank = [question('a', '1.1'), question('b', '1.2'), question('c', '2.1'), question('d', '3.1'), question('e', '3.2')];
    const selected = selectMockQuestions(units, bank, 4, new Set(['a']), () => 0.8);
    expect(new Set(selected.map((item) => item.id)).size).toBe(4);
    expect(selected.map((item) => item.id)).not.toContain('a');
  });
  it('scores answers and applies score bands at their edges', () => {
    const ids = Array.from({ length: 20 }, (_, i) => `q${i}`);
    const bank = new Map(ids.map((id) => [id, question(id, '1.1')]));
    const score = (correct: number) => scoreAnswers(ids, Object.fromEntries(ids.slice(0, correct).map((id) => [id, 'A'])), bank).estimatedAp;
    expect(score(15)).toBe(5); expect(score(12)).toBe(4); expect(score(9)).toBe(3); expect(score(6)).toBe(2); expect(score(5)).toBe(1);
  });
  it('restores remaining time from server deadline across client clock skew and elapsed time', () => {
    const serverNow = '2026-10-05T12:00:00Z';
    const deadline = '2026-10-05T12:30:00Z';
    expect(remainingMockTime(deadline, serverNow)).toBe(30 * 60_000);
    expect(remainingMockTime(deadline, serverNow, 5 * 60_000)).toBe(25 * 60_000);
    expect(remainingMockTime(serverNow, serverNow, 1000)).toBe(0);
  });
  it('accepts answers through the 30 second grace period only', () => {
    const deadline = new Date('2026-10-05T12:00:00Z');
    expect(acceptsMockAnswer(deadline, deadline.getTime() + 30_000)).toBe(true);
    expect(acceptsMockAnswer(deadline, deadline.getTime() + 30_001)).toBe(false);
  });
  it('ignores dev question count overrides in production', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(devMockCount(new Request('https://ayc.test', { headers: { 'x-ayc-dev-mock-count': '3' } }), 20)).toBe(20);
    vi.unstubAllEnvs();
  });
});
