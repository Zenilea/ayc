import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { describe, expect, it } from 'vitest';
import { findMathProblems } from '../src/math-lint.js';
import { isQuestionDataFile } from '../src/question-files.js';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));

function collectProblems(
  value: unknown,
  field = '$',
  allowLineFeedsAt: string | boolean = false,
): string[] {
  if (typeof value === 'string') {
    return findMathProblems(value, {
      allowLineFeeds: allowLineFeedsAt === true || field === allowLineFeedsAt,
    }).map((problem) => `${field}: ${problem}`);
  }
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) =>
      collectProblems(entry, `${field}[${index}]`, allowLineFeedsAt),
    );
  }
  if (value && typeof value === 'object') {
    return Object.entries(value).flatMap(([key, entry]) =>
      collectProblems(
        entry,
        field === '$' ? key : `${field}.${key}`,
        allowLineFeedsAt,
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
      findMathProblems('line one\nline two', { allowLineFeeds: true }),
    ).toEqual([]);
    expect(
      findMathProblems('line one\r\nline two', { allowLineFeeds: true }),
    ).toEqual(['control character U+000D at index 8']);
  });

  it('allows line feeds in stimulus bodies and question stems only', () => {
    const stimulus = {
      id: 'physics-1-s01',
      title: 'A table',
      body: '| Time | Speed |\n| --- | --- |\n| 1 s | 2 m/s |',
    };
    expect(collectProblems(stimulus, '$', 'body')).toEqual([]);
    const tabProblems = collectProblems(
      { ...stimulus, body: `${stimulus.body}\t` },
      '$',
      'body',
    );
    expect(tabProblems).toHaveLength(1);
    expect(tabProblems[0]).toContain('control character U+0009');
    expect(collectProblems({ stem: 'line one\nline two' })).toEqual([
      'stem: control character U+000A at index 8',
    ]);
    expect(
      collectProblems({ stem: '| Rate | Value |\n| --- | --- |' }, '$', 'stem'),
    ).toEqual([]);
    expect(
      collectProblems({ stem: 'line one\tline two' }, '$', 'stem'),
    ).toEqual(['stem: control character U+0009 at index 8']);
    expect(isQuestionDataFile('stimuli.json')).toBe(false);
    expect(isQuestionDataFile('1.1.json')).toBe(true);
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
          isQuestionDataFile(path.basename(file)),
        );
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
      for (const file of questionFiles) {
        const parsed = JSON.parse(await readFile(file, 'utf8')) as unknown;
        const values = Array.isArray(parsed) ? parsed : [parsed];
        values.forEach((value, index) => {
          problems.push(
            ...collectProblems(value, `$[${index}]`, `$[${index}].stem`).map(
              (problem) => `${file}: ${problem}`,
            ),
          );
        });
      }
      try {
        const stimuliFile = path.join(questionsDirectory, 'stimuli.json');
        const stimuli = JSON.parse(
          await readFile(stimuliFile, 'utf8'),
        ) as unknown;
        if (Array.isArray(stimuli)) {
          stimuli.forEach((stimulus, index) => {
            problems.push(
              ...collectProblems(
                stimulus,
                `$[${index}]`,
                `$[${index}].body`,
              ).map((problem) => `${stimuliFile}: ${problem}`),
            );
          });
        } else {
          problems.push(`${stimuliFile}: stimuli must be an array`);
        }
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
    expect(problems).toEqual([]);
  });
});
