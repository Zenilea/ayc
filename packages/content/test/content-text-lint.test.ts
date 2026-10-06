import { describe, expect, it } from 'vitest';
import {
  findHtmlTagsOutsideMath,
  findUnsupportedFigureClaims,
} from '../src/content-text-lint.js';

describe('content text lint', () => {
  it('rejects HTML tags outside math while allowing math comparisons', () => {
    expect(findHtmlTagsOutsideMath('Compare $a<b$ and $x>y$.')).toEqual([]);
    expect(
      findHtmlTagsOutsideMath('Read <table><tr><td>data</td></tr></table>'),
    ).toEqual(['<table>', '<tr>', '<td>', '</td>', '</tr>', '</table>']);
    expect(findHtmlTagsOutsideMath('Use <br> or <sup> here.')).toEqual([
      '<br>',
      '<sup>',
    ]);
  });

  it('finds figure claims outside math without flagging math text', () => {
    expect(findUnsupportedFigureClaims('Which pattern is shown?')).toEqual([]);
    expect(
      findUnsupportedFigureClaims(
        'What pattern is shown by the dark-allele frequency?',
      ),
    ).toEqual([]);
    expect(
      findUnsupportedFigureClaims('A patient is shown ambiguous inkblots.'),
    ).toEqual([]);
    expect(
      findUnsupportedFigureClaims(
        'The graph of $f$ is shown for $x$ in $[0,1]$.',
      ),
    ).toEqual(['The graph of is shown for in .']);
    expect(findUnsupportedFigureClaims('Use the figure below.')).toEqual([
      'Use the figure below.',
    ]);
    expect(findUnsupportedFigureClaims('Something is shown below.')).toEqual([
      'shown below',
    ]);
    expect(findUnsupportedFigureClaims('See the graph.')).toEqual([
      'See the graph',
    ]);
    expect(
      findUnsupportedFigureClaims(
        'The graph of f′ crosses the x-axis from above to below.',
      ),
    ).toEqual([]);
    expect(
      findUnsupportedFigureClaims(
        'A velocity graph is above the time axis for 0≤t≤3.',
      ),
    ).toEqual([]);
    expect(
      findUnsupportedFigureClaims('The phrase $the figure$ is math.'),
    ).toEqual([]);
  });
});
