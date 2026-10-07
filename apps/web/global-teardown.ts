import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { aggregateAxeSummaries, type AxeSummary } from './src/lib/axe-summary';

export default async function globalTeardown() {
  const resultsDirectory = path.join(process.cwd(), 'test-results');
  const summariesDirectory = path.join(resultsDirectory, 'axe-summaries');
  const outputPath = path.join(resultsDirectory, 'axe-summary.json');
  const groups: AxeSummary[][] = [];

  for (const project of await readDirectories(summariesDirectory)) {
    const projectDirectory = path.join(summariesDirectory, project);
    for (const filename of await readJsonFiles(projectDirectory)) {
      const source = path.join(projectDirectory, filename);
      const summaries: unknown = JSON.parse(await readFile(source, 'utf8'));
      if (!Array.isArray(summaries))
        throw new Error(`Expected an array in ${source}.`);
      groups.push(summaries as AxeSummary[]);
    }
  }

  const summaries = aggregateAxeSummaries(groups);
  await mkdir(resultsDirectory, { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(summaries, null, 2)}\n`);
  console.info(`Aggregated ${summaries.length} axe states into ${outputPath}.`);
}

async function readDirectories(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return [];
    throw error;
  }
}

async function readJsonFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name);
}
