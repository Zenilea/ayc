import { describe, expect, it } from 'vitest';
import {
  assertVertexSpendAllowed,
  BudgetGuard,
  checkFrq,
  GRADE_COST_ESTIMATE,
  buildPrompt,
  classify,
  corruptKey,
  costOf,
  lostRows,
  originalKey,
  parseReply,
  presentOptions,
  summarizePilot,
  type McqQuestion,
  type Observation,
} from '../scripts/blind-solve-core';

const question = {
  id: 'physics-1-1.1-q01',
  topicId: '1.1',
  kind: 'mcq',
  stem: 'Pick the second one.',
  difficulty: 1,
  source: 'generated',
  answer: 'B',
  options: [
    { key: 'A', text: 'first', rationale: 'r' },
    { key: 'B', text: 'second', rationale: 'r' },
    { key: 'C', text: 'third', rationale: 'r' },
    { key: 'D', text: 'fourth', rationale: 'r' },
  ],
} as McqQuestion;

const usage = { input: 1000, output: 500, thinking: 1500 };
const obs = (
  answer: string | null,
  extra: Partial<Observation> = {},
): Observation => ({
  id: question.id,
  model: 'gemini-3.8-flash',
  pass: 0,
  answer,
  answerable: true,
  usage,
  cost: 0.01,
  ...extra,
});

describe('presented options', () => {
  it('keeps authored order on pass 0 and maps shown letters back', () => {
    const presented = presentOptions(question, 0);
    expect(presented.order).toEqual(['A', 'B', 'C', 'D']);
    expect(originalKey(presented, 'B')).toBe('B');
  });

  it('shuffles later passes deterministically and maps shown letters back', () => {
    const first = presentOptions(question, 1);
    expect(presentOptions(question, 1).order).toEqual(first.order);
    expect([...first.order].sort()).toEqual(['A', 'B', 'C', 'D']);
    for (const option of first.options)
      expect(originalKey(first, option.shown)).toBe(option.original);
    expect(originalKey(first, null)).toBeNull();
  });

  it('includes the stimulus and the missing-data instruction in the prompt', () => {
    const prompt = buildPrompt(question, presentOptions(question, 0), {
      id: 'physics-1-s01',
      title: 'Cart data',
      body: '| t | v |',
    });
    expect(prompt).toContain('Cart data');
    expect(prompt).toContain('| t | v |');
    expect(prompt).toContain('"answerable"');
  });
});

describe('reply parsing', () => {
  it('reads the answer and answerable flag', () => {
    expect(parseReply('{"answerable":true,"answer":"c"}')).toEqual({
      answerable: true,
      shown: 'C',
    });
    expect(parseReply('{"answerable":false,"answer":"A"}')?.answerable).toBe(
      false,
    );
  });

  it('rejects unusable replies', () => {
    expect(parseReply('not json')).toBeNull();
    expect(parseReply('{"answer":"Z"}')?.shown).toBeNull();
  });
});

describe('classification', () => {
  it('agrees only when every usable answer matches the key', () => {
    expect(classify('B', [obs('B'), obs('B', { pass: 1 })]).verdict).toBe(
      'agree',
    );
    expect(classify('B', [obs('B'), obs('C', { pass: 1 })]).verdict).toBe(
      'split',
    );
  });

  it('reports a consensus alternative when all answers pick the same other key', () => {
    expect(classify('B', [obs('C'), obs('C', { pass: 1 })])).toEqual({
      verdict: 'disagree',
      consensusAlternative: 'C',
    });
    expect(
      classify('B', [obs('C'), obs('D', { pass: 1 })]).consensusAlternative,
    ).toBeUndefined();
  });

  it('flags stems that models call unanswerable and ignores empty data', () => {
    expect(
      classify('B', [obs('B', { answerable: false }), obs('B', { pass: 1 })])
        .verdict,
    ).toBe('unanswerable');
    expect(classify('B', []).verdict).toBe('no-data');
    expect(classify('B', [obs(null)]).verdict).toBe('no-data');
  });
});

describe('cost and budget', () => {
  it('bills thinking tokens as output', () => {
    expect(costOf('gemini-3.8-flash', usage)).toBeCloseTo(
      (1000 * 0.75 + 2000 * 3.75) / 1_000_000,
    );
    expect(() => costOf('gemini-unknown', usage)).toThrow();
  });

  it('exhausts at the cap', () => {
    const guard = new BudgetGuard(1);
    guard.add(0.6);
    expect(guard.exhausted).toBe(false);
    guard.add(0.4);
    expect(guard.exhausted).toBe(true);
  });
});

describe('pilot', () => {
  it('never corrupts a key into the true key', () => {
    expect(corruptKey(question)).not.toBe('B');
  });

  it('counts caught wrong keys and false flags', () => {
    const items = [
      { id: 'a', trueKey: 'B', presentedKey: 'C' },
      { id: 'b', trueKey: 'B', presentedKey: 'D' },
      { id: 'c', trueKey: 'B', presentedKey: 'B' },
      { id: 'd', trueKey: 'B', presentedKey: 'B' },
    ];
    const summary = summarizePilot(
      items,
      [
        obs('B', { id: 'a' }),
        obs('D', { id: 'b' }),
        obs('B', { id: 'c' }),
        obs('A', { id: 'd' }),
      ],
      1000,
    );
    expect(summary).toMatchObject({
      corrupted: 2,
      caught: 1,
      catchRate: 0.5,
      clean: 2,
      falseFlags: 1,
      passed: true,
    });
    expect(summary.projectedFullBankCost).toBeCloseTo((0.04 / 4) * 1000);
  });
});

describe('FRQ rubric check', () => {
  it('lists the rubric rows an independent answer lost points on', () => {
    expect(
      lostRows({
        id: 'x',
        solver: 'gemini-3.1-pro-preview',
        awarded: [1, 0, 1, 0],
        max: [1, 1, 1, 1],
        answer: '',
        cost: 0,
      }),
    ).toEqual([2, 4]);
  });
});

describe('archived Vertex spend', () => {
  it('refuses to run without the explicit spend flag', () => {
    expect(() => assertVertexSpendAllowed(['node', 'frq-check.ts'])).toThrow(
      /--allow-vertex-spend/,
    );
    expect(() =>
      assertVertexSpendAllowed([
        'node',
        'frq-check.ts',
        '--allow-vertex-spend',
      ]),
    ).not.toThrow();
  });

  const question = {
    id: 'psychology-1.1-q09',
    kind: 'frq',
    stem: 'Explain.',
    rubric: [{ points: 1, criterion: 'Names encoding' }],
  } as unknown as Parameters<typeof checkFrq>[0];
  const usage = { input: 1_000_000, output: 0, thinking: 0 };

  it('counts the solve and grade spend when grading fails', async () => {
    const guard = new BudgetGuard(100);
    const outcome = await checkFrq(question, 'gemini-3.8-flash', guard, {
      solve: async () => ({ text: 'An answer.', usage }),
      grade: async () => {
        throw new Error('grader down');
      },
    });
    const solveCost = costOf('gemini-3.8-flash', usage);
    expect(solveCost).toBeGreaterThan(0);
    expect(outcome).toMatchObject({ ok: false, id: question.id });
    expect(outcome.ok ? 0 : outcome.cost).toBeCloseTo(
      solveCost + GRADE_COST_ESTIMATE,
    );
    expect(guard.spent).toBeCloseTo(solveCost + GRADE_COST_ESTIMATE);
  });

  it('counts nothing when the solve itself fails', async () => {
    const guard = new BudgetGuard(100);
    const outcome = await checkFrq(question, 'gemini-3.8-flash', guard, {
      solve: async () => {
        throw new Error('403');
      },
      grade: async () => ({ criteria: [] }),
    });
    expect(outcome).toMatchObject({ ok: false, cost: 0 });
    expect(guard.spent).toBe(0);
  });

  it('records the full cost on success', async () => {
    const guard = new BudgetGuard(100);
    const outcome = await checkFrq(question, 'gemini-3.8-flash', guard, {
      solve: async () => ({ text: 'An answer.', usage }),
      grade: async () => ({ criteria: [{ awarded: 1, max: 1 }] }),
    });
    expect(outcome.ok && outcome.observation.awarded).toEqual([1]);
    expect(guard.spent).toBeCloseTo(
      costOf('gemini-3.8-flash', usage) + GRADE_COST_ESTIMATE,
    );
  });
});
