import { describe, expect, it } from 'vitest';
import {
  getAllQuestions,
  getQuestionBank,
  getQuestionCounts,
  getQuestions,
} from '../src/index.js';

describe('question bank loader', () => {
  it('loads the authored shape for one topic', async () => {
    const questions = await getQuestions('psychology', '1.1');
    expect(questions).toHaveLength(10);
    expect(questions.map((q) => q.id)).toEqual(
      questions.map(
        (_, index) => `psychology-1.1-q${String(index + 1).padStart(2, '0')}`,
      ),
    );
    expect(questions.filter((q) => q.kind === 'mcq')).toHaveLength(8);
    expect(questions.filter((q) => q.kind === 'frq')).toHaveLength(2);
    for (const question of questions) {
      expect(question.topicId).toBe('1.1');
      expect(question.source).toBe('generated');
      if (question.kind === 'mcq') {
        expect(question.options).toHaveLength(4);
        expect(question.options?.map((o) => o.key)).toEqual([
          'A',
          'B',
          'C',
          'D',
        ]);
        expect(['A', 'B', 'C', 'D']).toContain(question.answer);
      } else {
        expect(question.options).toBeUndefined();
        expect(question.rubric?.length).toBeGreaterThanOrEqual(3);
        expect(question.rubric?.length).toBeLessThanOrEqual(5);
      }
    }
  });

  it('returns nothing for an unknown topic or course', async () => {
    expect(await getQuestions('psychology', '99.99')).toEqual([]);
    expect(await getQuestions('not-a-course', '1.1')).toEqual([]);
  });

  it('counts every topic that has a bank', async () => {
    const counts = await getQuestionCounts('calculus-bc');
    expect(Object.keys(counts)).toHaveLength(111);
    expect(Object.values(counts).every((n) => n === 10)).toBe(true);
  });

  it('aggregates a whole course in topic order', async () => {
    const all = await getAllQuestions('calculus-bc');
    expect(all).toHaveLength(1110);
    const firstTopic = all[0]!.topicId;
    const lastTopic = all[all.length - 1]!.topicId;
    const order = (id: string) => {
      const [unit, topic] = id.split('.').map(Number);
      return unit! * 1000 + topic!;
    };
    expect(order(firstTopic)).toBeLessThan(order(lastTopic));
    expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
  });

  it('caches the validated course bank and its id index per process', async () => {
    const first = await getQuestionBank('biology');
    const second = await getQuestionBank('biology');
    expect(first).toBeDefined();
    expect(second).toBe(first);
    expect(first?.byId.get('biology-1.1-q01')).toBe(first?.all[0]);
  });

  it('covers all four courses with ten items per topic', async () => {
    for (const [slug, topics] of [
      ['biology', 60],
      ['physics-1', 43],
      ['psychology', 35],
      ['calculus-bc', 111],
    ] as const) {
      const all = await getAllQuestions(slug);
      expect(all, slug).toHaveLength(topics * 10);
    }
  });
});
