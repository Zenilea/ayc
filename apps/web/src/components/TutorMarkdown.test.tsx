import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TutorMarkdown } from './TutorMarkdown';

describe('TutorMarkdown', () => {
  it('renders the supported safe subset and preserves math for the Math component', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown
        text={
          'A **bold** and *clear* idea with `code`.\n\n- First\n- Second\n\nUse $x^2$.'
        }
      />,
    );
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<em>clear</em>');
    expect(html).toContain('<code');
    expect(html).toContain('<ul');
    expect(html).toContain('First');
    expect(html).toContain('katex');
  });

  it('keeps model HTML as text rather than parsing it into markup', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown text={'<img src=x onerror=alert(1)>'} />,
    );
    expect(html).toContain('&lt;img');
    expect(html).not.toContain('<img');
  });
});
