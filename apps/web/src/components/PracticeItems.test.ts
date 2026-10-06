import { createElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { practiceOptionIndex } from '@/lib/practice-types';
import { QuestionStem, renderFrqStem } from './PracticeItemShared';

describe('practice item rendering helpers', () => {
  it('maps number and letter keys to visible option positions', () => {
    expect(['1', '2', '3', '4'].map(practiceOptionIndex)).toEqual([0, 1, 2, 3]);
    expect(['A', 'b', 'C', 'd'].map(practiceOptionIndex)).toEqual([0, 1, 2, 3]);
    expect(practiceOptionIndex('Enter')).toBeNull();
    expect(practiceOptionIndex('5')).toBeNull();
  });

  it('renders each FRQ part label inline at the start of its text', () => {
    const result = renderFrqStem(
      'Use $f(x)$ to answer the questions. (a) Find $f(2)$. (b) Explain your result.',
    ) as ReactElement<{ children: ReactNode[] }>;
    const [lead, list] = result.props.children;

    expect(lead).toMatchObject({ type: 'div' });
    expect(list).toMatchObject({ type: 'ol' });
    const html = renderToStaticMarkup(result);
    expect(html).toContain('<p><span>(a) Find ');
    expect(html).toContain('<p><span>(b) Explain ');
  });

  it('renders a question stem with a table, bold text, and inline math', () => {
    const html = renderToStaticMarkup(
      createElement(QuestionStem, {
        stem: "A **rate** is $f'(2)$.\n\n| Trial | Value |\n| --- | ---: |\n| 1 | 4 |",
      }),
    );

    expect(html).toContain('<strong><span>rate</span></strong>');
    expect(html).toContain('<table');
    expect(html).toContain('katex');
    expect(html).toContain('Trial');
  });

  it('keeps markers inside tables and math out of FRQ part splitting', () => {
    const html = renderToStaticMarkup(
      renderFrqStem(
        'Use **the table** and $g((a))$.\n\n| Label | Value |\n| --- | --- |\n' +
          '| (a) | 2 |\n\n(a) Find $f(2)$. (b) Explain the result.',
      ),
    );

    expect(html).toContain('<table');
    expect(html).toContain('<strong><span>the table</span></strong>');
    expect(html).toContain('katex');
    expect(html).toContain('<span>(a)</span>');
    expect(html.match(/<li>/g)).toHaveLength(2);
  });
});
