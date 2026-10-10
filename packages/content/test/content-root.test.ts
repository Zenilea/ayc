import { describe, expect, it } from 'vitest';
import path from 'node:path';
import { resolveContentRoot } from '../src/content-root.js';

describe('resolveContentRoot', () => {
  it('uses the default root when no arguments are given', () => {
    expect(resolveContentRoot([], '/content')).toEqual({ root: '/content' });
  });

  it('resolves --root values to absolute paths', () => {
    expect(resolveContentRoot(['--root', 'content'], '/default')).toEqual({
      root: path.resolve('content'),
    });
    expect(resolveContentRoot(['--root=content'], '/default')).toEqual({
      root: path.resolve('content'),
    });
  });

  it('reports missing values and unknown arguments', () => {
    expect(resolveContentRoot(['--root'], '/default')).toHaveProperty('error');
    expect(resolveContentRoot(['--unknown'], '/default')).toHaveProperty(
      'error',
    );
  });

  it('recognizes --help', () => {
    expect(resolveContentRoot(['--help'], '/default')).toEqual({ help: true });
  });
});
