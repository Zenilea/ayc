import { getQuestionBank, getTopics, loadCourses } from '@ayc/content';
import katex from 'katex';
import { describe, expect, it } from 'vitest';

function checkValue(value: unknown, itemId: string, field = '$'): string[] {
  if (typeof value === 'string') {
    const findings: string[] = [];
    for (const match of value.matchAll(/\$([^$]+)\$/g)) {
      const segment = match[0];
      const warnings: string[] = [];
      try {
        const html = katex.renderToString(match[1] ?? '', {
          throwOnError: true,
          strict: (code) => {
            warnings.push(code);
            return 'ignore';
          },
        });
        if (html.includes('newline')) {
          findings.push(`${itemId} ${field} ${segment}: KaTeX newline render`);
        }
      } catch (error) {
        findings.push(
          `${itemId} ${field} ${segment}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
      for (const warning of warnings) {
        findings.push(
          `${itemId} ${field} ${segment}: KaTeX strict warning ${warning}`,
        );
      }
    }
    return findings;
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      checkValue(entry, itemId, `${field}[${index}]`),
    );
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, entry]) =>
      checkValue(entry, itemId, field === '$' ? key : `${field}.${key}`),
    );
  }
  return [];
}

describe('content math rendering', () => {
  it('strictly renders every math segment in every course question and topic', async () => {
    const findings: string[] = [];
    for (const course of await loadCourses()) {
      for (const unit of course.units) {
        for (const topic of await getTopics(course, unit.number)) {
          findings.push(
            ...checkValue(topic, `${course.slug} topic ${topic.id}`),
          );
        }
      }
      const questionBank = await getQuestionBank(course);
      for (const question of questionBank?.all ?? []) {
        findings.push(...checkValue(question, question.id));
      }
    }
    expect(findings).toEqual([]);
  }, 60_000);
});
