import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FrqItem } from './FrqItem';

describe('FrqItem', () => {
  it('keeps an empty draft quiet while disabling the check button', () => {
    const markup = renderToStaticMarkup(
      createElement(FrqItem, {
        question: {
          id: 'biology-1.1-q01',
          kind: 'frq',
          stem: 'Explain the result.',
          difficulty: 1,
          course: 'biology',
          topicId: '1.1',
          unitNumber: 1,
          frqLabel: 'Short-answer practice, 1 point',
        },
        onAnswered: () => {},
        onReported: () => {},
      }),
    );

    expect(markup).not.toContain('Pick an answer first.');
    expect(markup).toContain('Short-answer practice, 1 point');
    expect(markup).toMatch(
      /<button[^>]*disabled[^>]*>Check my answer<\/button>/,
    );
  });

  it('removes the rubric divider when a saved grade hides the rubric', () => {
    const markup = renderToStaticMarkup(
      createElement(FrqItem, {
        question: {
          id: 'biology-1.1-q01',
          kind: 'frq',
          stem: 'Explain the result.',
          difficulty: 1,
          course: 'biology',
          topicId: '1.1',
          unitNumber: 1,
          frqLabel: 'Short-answer practice, 1 point',
        },
        resumed: {
          questionId: 'biology-1.1-q01',
          answer: 'The result supports the hypothesis.',
          reveal: {
            kind: 'frq',
            rubric: [{ points: 1, criterion: 'Explain the result' }],
            grade: {
              criteria: [
                { awarded: 1, max: 1, feedback: 'Clear explanation.' },
              ],
              total: 1,
              max: 1,
              summary: 'Complete.',
            },
          },
        },
        onAnswered: () => {},
        onReported: () => {},
      }),
    );

    expect(markup).toMatch(
      /<section aria-labelledby="biology-1\.1-q01-ai-grade">/,
    );
  });
});
