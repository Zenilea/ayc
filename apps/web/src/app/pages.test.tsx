import { describe, expect, it } from 'vitest';
import { isValidElement, type ReactElement } from 'react';
import ErrorPage from './error';
import NotFound from './not-found';

function textOf(node: unknown): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (!isValidElement(node)) return '';
  const { title, children } = (
    node as ReactElement<{ title?: unknown; children?: unknown }>
  ).props;
  return textOf([title, children]);
}

describe('recovery pages', () => {
  it('renders branded not-found guidance and recovery links', () => {
    const page = NotFound();
    expect(textOf(page)).toContain('We couldn’t find that page');
    expect(textOf(page)).toContain('Go to Today');
    expect(textOf(page)).toContain('My learning');
  });

  it('renders error guidance and exposes the retry action', () => {
    const page = ErrorPage({
      error: new Error('hidden detail'),
      reset: () => {},
    });
    expect(textOf(page)).toContain('This page hit a snag');
    expect(textOf(page)).toContain('Your progress is safe.');
    expect(textOf(page)).toContain('Try again');
    expect(textOf(page)).toContain('Go to Today');
    expect(textOf(page)).not.toContain('hidden detail');
  });
});
