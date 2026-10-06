import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TutorChat } from './TutorChat';

describe('TutorChat', () => {
  it('does not show answer guidance when no practice question is pending', () => {
    const markup = renderToStaticMarkup(
      createElement(TutorChat, {
        course: 'biology',
        topicId: '1.1',
        topicTitle: 'Structure of Water',
      }),
    );

    expect(markup).not.toContain('Pick an answer first.');
  });

  it('renders a linked question excerpt as markdown context', () => {
    const markup = renderToStaticMarkup(
      createElement(TutorChat, {
        course: 'biology',
        topicId: '1.1',
        topicTitle: 'Structure of Water',
        questionExcerpt:
          'A **rate** is $f(x)$.\n\n| Trial | Value |\n| --- | ---: |\n| 1 | 4 |',
      }),
    );

    expect(markup).toContain('aria-label="Question context"');
    expect(markup).toContain('<strong><span>rate</span></strong>');
    expect(markup).toContain('<table');
    expect(markup).toContain('katex');
  });
});
