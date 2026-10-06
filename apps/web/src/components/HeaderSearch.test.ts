import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HeaderSearchForm } from './HeaderSearch';

describe('HeaderSearchForm', () => {
  it('submits the current input value as a GET query without hydration', () => {
    const markup = renderToStaticMarkup(
      createElement(HeaderSearchForm, {
        initialQuery: 'Interaction of Heredity and Environment',
      }),
    );

    expect(markup).toContain('action="/search"');
    expect(markup).toContain('method="get"');
    expect(markup).toMatch(
      /<input[^>]*name="q"[^>]*value="Interaction of Heredity and Environment"/,
    );
    expect(markup).toMatch(/<button[^>]*type="submit"[^>]*>Go<\/button>/);
  });
});
