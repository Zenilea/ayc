import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { approvedVideos } from '@ayc/db';
import { TopicSchema, CourseSchema } from '../src/schema.js';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function promote(
  options: {
    course?: string;
    coursesRoot?: string;
    dryRun?: boolean;
    log?: (line: string) => void;
  } = {},
) {
  const coursesRoot = options.coursesRoot ?? path.join(root, 'courses');
  const log = options.log ?? console.log;
  const slugs = options.course
    ? [options.course]
    : (await readdir(coursesRoot, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
  const changed: string[] = [];
  let count = 0;
  for (const slug of slugs) {
    const course = CourseSchema.parse(
      YAML.parse(
        await readFile(path.join(coursesRoot, slug, 'course.yaml'), 'utf8'),
      ),
    );
    for (const unit of course.units) {
      const directory = path.join(
        coursesRoot,
        slug,
        'units',
        String(unit.number),
        'topics',
      );
      let files: string[];
      try {
        files = (await readdir(directory))
          .filter((file) => /\.ya?ml$/.test(file))
          .sort();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
        throw error;
      }
      for (const file of files) {
        const filePath = path.join(directory, file);
        const source = await readFile(filePath, 'utf8');
        const document = YAML.parseDocument(source);
        const topic = TopicSchema.parse(document.toJS());
        const approved = await approvedVideos(slug, topic.id);
        const existing = new Set(topic.videos.map((video) => video.youtubeId));
        const additions = approved.filter(
          (row) => !existing.has(row.payload.youtubeId),
        );
        if (!additions.length) continue;
        const videos = document.get('videos', true);
        if (!YAML.isSeq(videos))
          throw new Error(`Topic videos must be a YAML sequence: ${filePath}`);
        for (const row of additions) {
          videos.add({
            youtubeId: row.payload.youtubeId,
            ...(row.payload.startSeconds
              ? { startSeconds: row.payload.startSeconds }
              : {}),
          });
          existing.add(row.payload.youtubeId);
          count++;
        }
        if (!options.dryRun)
          await writeFile(filePath, document.toString(), 'utf8');
        changed.push(path.relative(coursesRoot, filePath));
      }
    }
  }
  log(
    changed.length
      ? `${options.dryRun ? 'Would promote' : 'Promoted'} ${count} video(s) ` +
          `in ${changed.length} file(s):\n${changed.join('\n')}`
      : 'No content files changed.',
  );
  return { files: changed, videos: count };
}

async function main() {
  const args = process.argv.slice(2);
  const course = args.includes('--course')
    ? args[args.indexOf('--course') + 1]
    : undefined;
  await promote({ course, dryRun: args.includes('--dry-run') });
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
)
  await main();
