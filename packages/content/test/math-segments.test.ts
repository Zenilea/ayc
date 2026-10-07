import { describe, expect, it } from 'vitest';
import { splitMathSegments } from '../src/math-segments.js';

describe('splitMathSegments', () => {
  it('recognizes display math across lines', () => {
    expect(splitMathSegments('Before $$x +\ny$$ after')).toEqual({
      segments: [
        { kind: 'text', text: 'Before ', start: 0 },
        { kind: 'math', text: 'x +\ny', start: 7, delimiter: '$$' },
        { kind: 'text', text: ' after', start: 16 },
      ],
      unmatchedDelimiters: [],
    });
  });

  it('keeps escaped dollars in text', () => {
    const result = splitMathSegments(String.raw`Prices use \$10 and \$20.`);

    expect(result.segments).toEqual([
      {
        kind: 'text',
        text: String.raw`Prices use \$10 and \$20.`,
        start: 0,
      },
    ]);
    expect(result.unmatchedDelimiters).toEqual([]);
  });

  it('keeps a lone currency amount in text', () => {
    expect(splitMathSegments('Volunteers received $10.')).toEqual({
      segments: [{ kind: 'text', text: 'Volunteers received $10.', start: 0 }],
      unmatchedDelimiters: [],
    });
  });

  it('allows an inline expression to span one line break', () => {
    const result = splitMathSegments('Before $x +\ny$ after');

    expect(result.segments).toEqual([
      { kind: 'text', text: 'Before ', start: 0 },
      { kind: 'math', text: 'x +\ny', start: 7, delimiter: '$' },
      { kind: 'text', text: ' after', start: 14 },
    ]);
    expect(result.unmatchedDelimiters).toEqual([]);
  });

  it('reports an unclosed inline delimiter', () => {
    const result = splitMathSegments('Before $x + 1');

    expect(result.segments).toEqual([
      { kind: 'text', text: 'Before $x + 1', start: 0 },
    ]);
    expect(result.unmatchedDelimiters).toEqual([7]);
  });

  it('does not accept a power as an unclosed currency amount', () => {
    expect(
      splitMathSegments('The lost markup is $10^2.').unmatchedDelimiters,
    ).toEqual([19]);
  });
});
