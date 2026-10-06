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
        },
        onAnswered: () => {},
        onReported: () => {},
      }),
    );

    expect(markup).not.toContain('Pick an answer first.');
    expect(markup).toMatch(
      /<button[^>]*disabled[^>]*>Check my answer<\/button>/,
    );
  });
});
