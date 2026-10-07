import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TutorMarkdown } from './TutorMarkdown';

describe('TutorMarkdown', () => {
  it('renders GFM tables with accessible column headers and inline math', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown
        text={'| Time | Count |\n| --- | ---: |\n| $t=1$ | 12 |'}
      />,
    );
    expect(html).toContain('<table');
    expect(html).toContain('scope="col"');
    expect(html).toContain('Time');
    expect(html).toContain('Count');
    expect(html).toContain('12');
  });

  it('makes tables keyboard reachable and names them from a heading when present', () => {
    const headedTable = renderToStaticMarkup(
      <TutorMarkdown
        text={'## Trial results\n\n| Time | Count |\n| --- | --- |\n| 1 | 12 |'}
      />,
    );
    const genericTable = renderToStaticMarkup(
      <TutorMarkdown text={'| Time | Count |\n| --- | --- |\n| 1 | 12 |'} />,
    );

    expect(headedTable).toContain('tabindex="0"');
    expect(headedTable).toContain('role="region"');
    expect(headedTable).toContain('aria-label="Trial results"');
    expect(headedTable).toContain('<h4');
    expect(headedTable).toContain('focus-visible:outline-3');
    expect(genericTable).toContain('aria-label="Scrollable table"');
  });

  it('keeps Markdown headings below the page heading outline', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown text={'# Tutor reply\n## Follow-up\n###### Detail'} />,
    );

    expect(html).toContain('<h3');
    expect(html).toContain('<h4');
    expect(html).toContain('<h6');
    expect(html).not.toContain('<h1');
    expect(html).not.toContain('<h2');
  });
  it('renders the supported safe subset and preserves math for the Math component', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown
        text={
          'A **bold** and *clear* idea with `code`.\n\n- First\n- Second\n\nUse $x^2$.'
        }
      />,
    );
    expect(html).toContain('<strong><span>bold</span></strong>');
    expect(html).toContain('<em><span>clear</span></em>');
    expect(html).toContain('<code');
    expect(html).toContain('<ul');
    expect(html).toContain('First');
    expect(html).toContain('katex');
  });

  it('renders a lone currency dollar as text', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown text="Volunteers received $10." />,
    );

    expect(html).toContain('Volunteers received $10.');
    expect(html).not.toContain('katex');
  });

  it('keeps model HTML as text rather than parsing it into markup', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown
        text={'<script>alert(1)</script>\n<img src=x onerror=alert(1)>'}
      />,
    );
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('<img');
  });

  it('renders blank-line-separated paragraphs as separate blocks', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown text={'First paragraph.\n\nSecond paragraph.'} />,
    );
    expect(html.match(/<p>/g)).toHaveLength(2);
    expect(html).toContain('<p><span>First paragraph.</span></p>');
    expect(html).toContain('<p><span>Second paragraph.</span></p>');
  });

  it('ends a list block at a blank line before a paragraph', () => {
    const html = renderToStaticMarkup(
      <TutorMarkdown text={'- First\n- Second\n\nAfter the list.'} />,
    );
    expect(html.indexOf('<ul')).toBeLessThan(html.indexOf('<p>'));
    expect(html).toContain('<p><span>After the list.</span></p>');
  });
});
