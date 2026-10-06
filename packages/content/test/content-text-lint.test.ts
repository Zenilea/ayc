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
    expect(
      findUnsupportedFigureClaims(
        'The graph below is discussed; the FIGURE explains it. It is pictured.',
      ),
    ).toEqual(['The graph below', 'the FIGURE', 'pictured']);
    expect(
      findUnsupportedFigureClaims('The model $y=2x$ is shown in the equation.'),
    ).toEqual(['is shown']);
    expect(
      findUnsupportedFigureClaims('The phrase $the figure$ is math.'),
    ).toEqual([]);
  });
});
