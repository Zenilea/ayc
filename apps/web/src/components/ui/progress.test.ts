import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Progress } from './progress';

describe('Progress', () => {
  it('uses the shared success fill and keeps the supplied value scale', () => {
    const markup = renderToStaticMarkup(
      createElement(Progress, {
        value: 3,
        max: 8,
        label: 'Questions answered',
      }),
    );

    expect(markup).toContain('aria-label="Questions answered"');
    expect(markup).toContain('aria-valuenow="3"');
    expect(markup).toContain('aria-valuemax="8"');
    expect(markup).toContain('bg-success');
    expect(markup).toContain('width:37.5%');
  });
});
