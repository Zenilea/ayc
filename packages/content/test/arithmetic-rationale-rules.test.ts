import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Question } from '../src/schema.js';
import { checkArithmeticRationales } from '../src/arithmetic-rationale-rules.js';

const fixtures = JSON.parse(
  readFileSync(
    new URL(
      './fixtures/rationale-arithmetic-regressions.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  real: { id: string; stem: string; correct: string; answer: string };
  broken: { id: string; stem: string; correct: string; answer: string };
};

function question(
  fixture: typeof fixtures.real | typeof fixtures.broken,
): Extract<Question, { kind: 'mcq' }> {
  return {
    id: fixture.id,
    topicId: '1.1',
    kind: 'mcq',
    stem: fixture.stem,
    difficulty: 2,
    source: 'generated',
    options: [
      {
        key: 'A',
        text: fixture.answer,
        rationale: fixture.correct,
      },
      {
        key: 'B',
        text: '12 N',
        rationale: 'Not quite: The values do not support this magnitude.',
      },
    ],
    answer: 'A',
  };
}

describe('rationale arithmetic checks', () => {
  it('evaluates real arithmetic in a correct rationale', () => {
    const result = checkArithmeticRationales('physics-1', [
      question(fixtures.real),
    ]);
    expect(result.equalitiesChecked).toBe(1);
    expect(result.findings).toHaveLength(0);
  });

  it('reports a deliberately broken copy and ignores variable equations', () => {
    const broken = question(fixtures.broken);
    broken.options[0]!.rationale += ' Also, $x+2=3$.';
    const result = checkArithmeticRationales('physics-1', [broken]);
    expect(result.equalitiesChecked).toBe(1);
    expect(result.findings).toEqual([
      expect.objectContaining({
        rule: 'rationale-arithmetic',
        questionId: fixtures.broken.id,
      }),
    ]);

    const wrongAnswer = question(fixtures.real);
    wrongAnswer.options[0]!.text = '12 N';
    wrongAnswer.options[0]!.rationale = 'Correct: $\\sqrt{5.0^2+12^2}=13$.';
    const answerResult = checkArithmeticRationales('physics-1', [wrongAnswer]);
    expect(answerResult.findings[0]?.message).toContain(
      'last result 13 does not match answer 12 N',
    );
  });

  it('evaluates fractions and percentages while respecting shown rounding', () => {
    const arithmetic = question(fixtures.real);
    arithmetic.options[0]!.text = '1';
    arithmetic.options[0]!.rationale =
      'Correct: $\\pi=3.14159$ and $\\frac{1}{2}+50\\%=1$.';
    const result = checkArithmeticRationales('physics-1', [arithmetic]);
    expect(result.equalitiesChecked).toBe(2);
    expect(result.findings).toHaveLength(0);
  });

  it('uses half a unit in the final displayed place for rounding tolerance', () => {
    const checkRoundedResult = (displayed: string) => {
      const arithmetic = question(fixtures.real);
      arithmetic.options[0]!.text = displayed;
      arithmetic.options[0]!.rationale = 'Correct: $0.63^8=0.0248156$.';
      return checkArithmeticRationales('calculus-bc', [arithmetic]);
    };

    for (const displayed of ['0.0248', '0.02482']) {
      const result = checkRoundedResult(displayed);
      expect(result.equalitiesChecked).toBe(1);
      expect(result.findings).toEqual([]);
    }

    const tooPrecise = checkRoundedResult('0.024815');
    expect(tooPrecise.equalitiesChecked).toBe(1);
    expect(tooPrecise.findings).toEqual([
      expect.objectContaining({ rule: 'rationale-arithmetic' }),
    ]);
  });
});

describe('distractor rationales recompute to their own option', () => {
  it('checks a distractor equality against the distractor value, not the key', () => {
    const q: Extract<Question, { kind: 'mcq' }> = {
      id: 'calculus-bc-3.5-q13',
      topicId: '3.5',
      kind: 'mcq',
      stem: 'centred difference rate',
      difficulty: 2,
      source: 'generated',
      answer: 'B',
      options: [
        { key: 'A', text: '$-1.000$', rationale: 'Correct: not.' },
        {
          key: 'B',
          text: '$-1.500$',
          rationale: 'Correct: $(204.8-205.1)/(0.6-0.4)=-1.500$.',
        },
        {
          key: 'C',
          text: '$-0.500$',
          rationale:
            'Not quite: Dividing by the input value $0.6$ gives $(204.8-205.1)/0.6=-0.500$.',
        },
      ],
    };
    // Both rationales state true equalities and match their own option values.
    const ok = checkArithmeticRationales('calculus-bc', [q]);
    expect(ok.findings).toHaveLength(0);
    expect(ok.equalitiesChecked).toBeGreaterThanOrEqual(2);
  });

  it('flags a distractor whose stated result contradicts its own value', () => {
    const q: Extract<Question, { kind: 'mcq' }> = {
      id: 'broken',
      topicId: '3.5',
      kind: 'mcq',
      stem: 'centred difference rate',
      difficulty: 2,
      source: 'generated',
      answer: 'B',
      options: [
        { key: 'A', text: '$-1.000$', rationale: 'Correct: not.' },
        {
          key: 'B',
          text: '$-1.500$',
          rationale: 'Correct: $(204.8-205.1)/(0.6-0.4)=-1.500$.',
        },
        {
          key: 'C',
          // states the key's arithmetic ($-1.500$) but lists -0.500 as its value
          text: '$-0.500$',
          rationale:
            'Not quite: Dividing by the input value $0.6$ gives $(204.8-205.1)/0.6=-1.500$.',
        },
      ],
    };
    const bad = checkArithmeticRationales('calculus-bc', [q]);
    expect(bad.findings.length).toBeGreaterThanOrEqual(1);
  });
});
