import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { findExampleSpoilers } from '../src/lesson-lint.js';
import { TopicSchema } from '../src/schema.js';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const coursesDirectory = path.join(packageRoot, 'courses');

async function topicFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory()
          ? topicFiles(file)
          : /\/topics\/.*\.ya?ml$/.test(file)
            ? [file]
            : [];
      }),
    )
  ).flat();
}

describe('lesson example spoiler lint', () => {
  it('detects a math expression repeated in the explanation', () => {
    const spoiled = {
      id: '2.5',
      lesson: {
        explanation: String.raw`For $f(x)=4x^3-2x^2+5x-7$, differentiate each term.`,
        example: {
          prompt: String.raw`Find the derivative of $f(x)=4x^3-2x^2+5x-7$.`,
          solution: 'Apply the power rule.',
        },
      },
    };

    expect(findExampleSpoilers(spoiled)).toHaveLength(1);
  });

  it('accepts an explanation that demonstrates the method on another function', () => {
    const clean = {
      id: '2.5',
      lesson: {
        explanation: String.raw`For $g(x)=x^4+3x$, differentiate each term.`,
        example: {
          prompt: String.raw`Find the derivative of $f(x)=4x^3-2x^2+5x-7$.`,
          solution: 'Apply the power rule.',
        },
      },
    };

    expect(findExampleSpoilers(clean)).toEqual([]);
  });

  it('finds no spoiled examples across every course topic', async () => {
    const courses = await readdir(coursesDirectory, { withFileTypes: true });
    const findings: string[] = [];
    for (const course of courses.filter((entry) => entry.isDirectory())) {
      for (const file of await topicFiles(
        path.join(coursesDirectory, course.name),
      )) {
        const topic = TopicSchema.parse(
          YAML.parse(await readFile(file, 'utf8')),
        );
        findings.push(
          ...findExampleSpoilers(topic).map(
            (finding) => `${path.relative(coursesDirectory, file)}: ${finding}`,
          ),
        );
      }
    }
    expect(findings).toEqual([]);
  });
});
