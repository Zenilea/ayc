import type { ReactElement, ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { practiceOptionIndex } from '@/lib/practice-types';
import { renderFrqStem } from './PracticeItemShared';

describe('practice item rendering helpers', () => {
  it('maps number and letter keys to visible option positions', () => {
    expect(['1', '2', '3', '4'].map(practiceOptionIndex)).toEqual([0, 1, 2, 3]);
    expect(['A', 'b', 'C', 'd'].map(practiceOptionIndex)).toEqual([0, 1, 2, 3]);
    expect(practiceOptionIndex('Enter')).toBeNull();
    expect(practiceOptionIndex('5')).toBeNull();
  });

  it('renders FRQ lead-ins as a paragraph and parts as an ordered list', () => {
    const result = renderFrqStem(
      'Use $f(x)$ to answer the questions. (a) Find $f(2)$. (b) Explain your result.',
    ) as ReactElement<{ children: ReactNode[] }>;
    const [lead, list] = result.props.children;

    expect(lead).toMatchObject({ type: 'p' });
    expect(list).toMatchObject({ type: 'ol' });
    expect(
      (list as ReactElement<{ children: ReactNode[] }>).props.children,
    ).toHaveLength(2);
  });
});
