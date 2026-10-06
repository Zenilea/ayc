import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { findMathProblems } from '../src/math-lint.js';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));

function collectProblems(
  value: unknown,
  field = '$',
  allowNewlines = false,
): string[] {
  if (typeof value === 'string') {
    return findMathProblems(value, { allowNewlines }).map(
      (problem) => `${field}: ${problem}`,
    );
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      collectProblems(entry, `${field}[${index}]`, allowNewlines),
    );
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, entry]) =>
      collectProblems(
        entry,
        field === '$' ? key : `${field}.${key}`,
        allowNewlines,
      ),
    );
  }
  return [];
}

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) => {
        const file = path.join(directory, entry.name);
        return entry.isDirectory() ? filesUnder(file) : [file];
      }),
    )
  ).flat();
}

describe('math lint', () => {
  it('finds an over-escaped command inside a math segment', () => {
    expect(findMathProblems(String.raw`Use $\\frac{x}{y}$ here.`)).toEqual([
      String.raw`over-escaped command in $\\frac{x}{y}$`,
    ]);
  });

  it('accepts correct commands, line breaks and text outside math', () => {
    expect(findMathProblems(String.raw`$\frac{x}{y}$`)).toEqual([]);
    expect(findMathProblems(String.raw`$a\\ b$ and $c\\2$`)).toEqual([]);
    expect(
      findMathProblems(String.raw`A \frac{x}{y} in ordinary text`),
    ).toEqual([]);
  });

  it('finds Unicode primes and control characters in content strings', () => {
    expect(findMathProblems(String.raw`$f′(x)$`)).toEqual([
      String.raw`Unicode prime in $f′(x)$`,
    ]);
    expect(findMathProblems('ordinary\ttext')).toEqual([
      'control character U+0009 at index 8',
    ]);
    expect(findMathProblems('line one\nline two')).toEqual([
      'control character U+000A at index 8',
    ]);
    expect(
      findMathProblems('line one\nline two', { allowNewlines: true }),
    ).toEqual([]);
  });

  it('flags an over-escaped segment added to a copied question', () => {
    const copy = { id: 'fixture-q01', stem: 'Find the derivative.' };
    copy.stem += String.raw` Evaluate $\\frac{dy}{dx}$.`;
    expect(collectProblems(copy)).toEqual([
      String.raw`stem: over-escaped command in $\\frac{dy}{dx}$`,
    ]);
  });

  it('finds no lint problems in real question or topic content', async () => {
    const courseDirectories = await readdir(path.join(packageRoot, 'courses'), {
      withFileTypes: true,
    });
    const problems: string[] = [];
    for (const course of courseDirectories.filter((entry) =>
      entry.isDirectory(),
    )) {
      const topicsDirectory = path.join(packageRoot, 'courses', course.name);
      for (const file of await filesUnder(topicsDirectory)) {
        if (!/\/topics\/.*\.ya?ml$/.test(file)) continue;
        const topic = YAML.parse(await readFile(file, 'utf8')) as unknown;
        problems.push(
          ...collectProblems(topic, '$', true).map(
            (problem) => `${file}: ${problem}`,
          ),
        );
      }

      const questionsDirectory = path.join(
        packageRoot,
        'questions',
        course.name,
      );
      let questionFiles: string[] = [];
      try {
        questionFiles = (await filesUnder(questionsDirectory)).filter((file) =>
          file.endsWith('.json'),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      for (const file of questionFiles) {
        const parsed = JSON.parse(await readFile(file, 'utf8')) as unknown;
        problems.push(
          ...collectProblems(parsed).map((problem) => `${file}: ${problem}`),
        );
      }
    }
    expect(problems).toEqual([]);
  });
});
