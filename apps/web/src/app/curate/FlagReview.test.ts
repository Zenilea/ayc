import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { FlagReview, type FlagRow } from './FlagReview';

describe('FlagReview', () => {
  it('shows the exam format label for a reported FRQ', () => {
    const flag: FlagRow = {
      id: 'flag-1',
      course: 'physics-1',
      topicId: '1.1',
      reason: 'The prompt is unclear.',
      createdAt: '2026-10-06T12:00:00.000Z',
      stem: 'Explain the result.',
      kind: 'frq',
      keyed: null,
      options: null,
      frqLabel: 'Exam FRQ: Mathematical routines, 10 points',
    };
    const markup = renderToStaticMarkup(
      createElement(FlagReview, { flags: [flag] }),
    );

    expect(markup).toContain('Exam FRQ: Mathematical routines, 10 points');
  });
});
