import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkMathDelimiterQuality } from '../src/math-delimiters-rules.js';

type DelimiterFixture = {
  id: string;
  course: string;
  path: string;
  value: string;
  fixed: string;
};

const fixtures = JSON.parse(
  readFileSync(
    new URL('./fixtures/math-delimiter-defects.json', import.meta.url),
    'utf8',
  ),
) as DelimiterFixture[];

function checkFixtureValues(key: 'value' | 'fixed') {
  const courses = new Map<string, DelimiterFixture[]>();
  for (const fixture of fixtures) {
    const courseFixtures = courses.get(fixture.course) ?? [];
    courseFixtures.push(fixture);
    courses.set(fixture.course, courseFixtures);
  }
  return [...courses].flatMap(([course, courseFixtures]) =>
    checkMathDelimiterQuality(course, [], [], {
      questions: courseFixtures.map((fixture) => ({
        id: fixture.id,
        sample: fixture[key],
      })),
      stimuli: [],
    }),
  );
}

describe('math delimiter quality', () => {
  it('finds the copied delimiter, command, and literal escape defects', () => {
    const findings = checkFixtureValues('value');

    expect(findings.map((finding) => finding.questionId)).toEqual(
      fixtures.slice(0, -1).map((fixture) => fixture.id),
    );
    expect(
      findings.find((finding) => finding.questionId === fixtures[0]?.id)
        ?.message,
    ).toContain('TeX command outside math delimiters');
    expect(
      findings.find((finding) => finding.questionId === fixtures[1]?.id)
        ?.message,
    ).toContain('TeX command outside math delimiters');
    expect(
      findings.find((finding) => finding.questionId === fixtures[5]?.id)
        ?.message,
    ).toContain('unbalanced math dollar delimiter');
    expect(
      findings.find((finding) => finding.questionId === fixtures[6]?.id)
        ?.message,
    ).toContain('literal \\n or \\t sequence outside math');
  });

  it('accepts each repaired real string and the real currency string', () => {
    expect(checkFixtureValues('fixed')).toEqual([]);
  });
});
