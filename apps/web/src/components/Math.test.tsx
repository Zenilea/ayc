import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Math as MathText } from './Math';

describe('Math', () => {
  it('caps huge KaTeX rules at maxSize', () => {
    const markup = renderToStaticMarkup(
      <MathText>{'$\\rule{1000em}{1000em}$'}</MathText>,
    );
    const dimensions = [...markup.matchAll(/(?:height|width):([\d.]+)em/g)].map(
      (match) => Number(match[1]),
    );
    expect(dimensions.length).toBeGreaterThan(0);
    expect(Math.max(...dimensions)).toBeLessThanOrEqual(10);
  });
});
