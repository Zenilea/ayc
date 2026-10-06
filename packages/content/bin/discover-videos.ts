import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import { z } from 'zod';
import { TopicSchema, CourseSchema } from '../src/schema.js';
import { approvedVideos, blockedVideoIds, enqueueVideo } from '@ayc/db';

const root = fileURLToPath(new URL('../', import.meta.url));
const coursesRoot = path.join(root, 'courses');
const allowlistPath = path.join(root, 'curation/channels.yaml');
type Channel = { name: string; courses: string[]; channelId: string };
type SearchItem = {
  id?: { videoId?: string; channelId?: string };
  snippet?: { channelTitle?: string };
};
const searchResponseSchema = z.object({
  items: z
    .array(
      z.object({
        id: z
          .object({
            videoId: z.string().optional(),
            channelId: z.string().optional(),
          })
          .optional(),
        snippet: z.object({ channelTitle: z.string().optional() }).optional(),
      }),
    )
    .optional(),
});
const channelResponseSchema = z.object({
  items: z.array(z.object({ id: z.string().optional() })).optional(),
});

export function buildVideoQuery(
  courseTitle: string,
  topicTitle: string,
  unitTitle: string,
): string {
  return `${courseTitle} ${topicTitle} AP ${unitTitle}`;
}
function norm(value: string) {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
}

export function rankCandidates(items: SearchItem[], channels: Channel[]) {
  const priorities = new Map(
    channels.map((channel, index) => [norm(channel.name), { channel, index }]),
  );
  return items
    .flatMap((item, relevance) => {
      const youtubeId = item.id?.videoId;
      const display = item.snippet?.channelTitle ?? '';
      if (!youtubeId || !display) return [];
      const key = norm(display);
      const entry = [...priorities.entries()].find(
        ([name]) => key === name || key.includes(name) || name.includes(key),
      );
      return entry
        ? [
            {
              youtubeId,
              channelHint: entry[1].channel.name,
              priority: entry[1].index,
              relevance,
            },
          ]
        : [];
    })
    .sort((a, b) => a.priority - b.priority || a.relevance - b.relevance)
    .filter(
      (item, index, all) =>
        all.findIndex((other) => other.youtubeId === item.youtubeId) === index,
    )
    .map(({ youtubeId, channelHint }) => ({ youtubeId, channelHint }));
}

async function api<T>(
  endpoint: string,
  params: Record<string, string>,
  key: string,
  fetcher: typeof fetch,
  schema: z.ZodType<T>,
): Promise<T> {
  const url = new URL(`https://www.googleapis.com/youtube/v3/${endpoint}`);
  for (const [name, value] of Object.entries({ ...params, key }))
    url.searchParams.set(name, value);
  const response = await fetcher(url);
  if (!response.ok)
    throw new Error(`YouTube API ${endpoint} returned ${response.status}`);
  return schema.parse(await response.json());
}

export async function resolveChannels(
  channels: Channel[],
  key: string,
  fetcher: typeof fetch = fetch,
) {
  const resolved: Channel[] = [];
  for (const channel of channels) {
    if (channel.channelId) {
      resolved.push(channel);
      continue;
    }
    const search = await api(
      'search',
      { part: 'snippet', type: 'channel', q: channel.name, maxResults: '5' },
      key,
      fetcher,
      searchResponseSchema,
    );
    const exact =
      search.items?.find(
        (item) => norm(item.snippet?.channelTitle ?? '') === norm(channel.name),
      ) ?? search.items?.[0];
    const channelId = exact?.id?.channelId;
    if (!channelId) {
      resolved.push(channel);
      continue;
    }
    const details = await api(
      'channels',
      { part: 'snippet', id: channelId },
      key,
      fetcher,
      channelResponseSchema,
    );
    resolved.push({
      ...channel,
      channelId: details.items?.[0]?.id ?? channelId,
    });
  }
  return resolved;
}

export async function discover(options: {
  course: string;
  unit?: number;
  dryRun?: boolean;
  maxCalls?: number;
  key?: string;
  fetcher?: typeof fetch;
  log?: (line: string) => void;
}) {
  const log = options.log ?? console.log;
  const key = options.key ?? process.env.YOUTUBE_API_KEY;
  if (!key) {
    log(
      'YOUTUBE_API_KEY is required for video discovery. Set it in ayc.env and try again.',
    );
    return 2;
  }
  const config = YAML.parse(await readFile(allowlistPath, 'utf8')) as {
    channels: Channel[];
  };
  const plans: Array<{
    course: string;
    topicId: string;
    query: string;
    youtubeId: string;
    channelHint: string;
  }> = [];
  let calls = 0;
  const maxCalls = options.maxCalls ?? 100;
  const course = CourseSchema.parse(
    YAML.parse(
      await readFile(
        path.join(coursesRoot, options.course, 'course.yaml'),
        'utf8',
      ),
    ),
  );
  const allowed = config.channels.filter((channel) =>
    channel.courses.includes(options.course),
  );
  for (const unit of course.units.filter(
    (entry) => options.unit === undefined || entry.number === options.unit,
  )) {
    const topicDir = path.join(
      coursesRoot,
      options.course,
      'units',
      String(unit.number),
      'topics',
    );
    const topicFiles = (await readdir(topicDir))
      .filter((file) => /\.ya?ml$/.test(file))
      .sort();
    for (const file of topicFiles) {
      const topic = TopicSchema.parse(
        YAML.parse(await readFile(path.join(topicDir, file), 'utf8')),
      );
      const [approvals, blocked] = await Promise.all([
        approvedVideos(options.course, topic.id),
        blockedVideoIds(options.course, topic.id),
      ]);
      const approvedIds = new Set(
        [
          ...topic.videos.map((video) => video.youtubeId),
          ...approvals.map((row) => row.payload.youtubeId),
        ].filter((id) => !blocked.has(id)),
      );
      if (approvedIds.size >= 2 || calls >= maxCalls) continue;
      const query = buildVideoQuery(course.title, topic.title, unit.title);
      const items: SearchItem[] = [];
      const resolved = allowed.filter((channel) => channel.channelId);
      const requests = resolved.length ? resolved : [undefined];
      for (const channel of requests) {
        if (calls >= maxCalls) break;
        const searchQuery = channel
          ? query
          : `${query} ${allowed.map((entry) => entry.name).join(' OR ')}`;
        const response = await api(
          'search',
          {
            part: 'snippet',
            q: searchQuery,
            type: 'video',
            videoEmbeddable: 'true',
            safeSearch: 'strict',
            maxResults: '6',
            relevanceLanguage: 'en',
            ...(channel?.channelId ? { channelId: channel.channelId } : {}),
          },
          key,
          options.fetcher ?? fetch,
          searchResponseSchema,
        );
        calls++;
        items.push(...(response.items ?? []));
      }
      const remainingSlots = Math.max(0, 4 - approvedIds.size);
      for (const candidate of rankCandidates(items, allowed)
        .filter((candidate) => !approvedIds.has(candidate.youtubeId))
        .slice(0, remainingSlots))
        plans.push({
          course: options.course,
          topicId: topic.id,
          query,
          ...candidate,
        });
    }
  }
  if (options.dryRun)
    for (const plan of plans)
      log(
        `${plan.course} ${plan.topicId}: ${plan.youtubeId} · ${plan.channelHint} · ${plan.query}`,
      );
  else
    for (const plan of plans)
      await enqueueVideo({
        course: plan.course,
        topicId: plan.topicId,
        payload: {
          youtubeId: plan.youtubeId,
          startSeconds: 0,
          channelHint: plan.channelHint,
          source: 'api',
          query: plan.query,
        },
      });
  log(
    `${plans.length} candidate(s) ${options.dryRun ? 'planned' : 'queued'} using ${calls} search call(s).`,
  );
  return 0;
}

async function main() {
  const args = process.argv.slice(2);
  const value = (name: string) =>
    args.includes(name) ? args[args.indexOf(name) + 1] : undefined;
  if (args.includes('--resolve-channels')) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) {
      console.error(
        'YOUTUBE_API_KEY is required to resolve channels. Set it in ayc.env and try again.',
      );
      process.exitCode = 2;
      return;
    }
    const config = YAML.parse(await readFile(allowlistPath, 'utf8')) as {
      channels: Channel[];
    };
    config.channels = await resolveChannels(config.channels, key);
    await writeFile(allowlistPath, YAML.stringify(config), 'utf8');
    console.log(
      `Resolved ${config.channels.filter((channel) => channel.channelId).length} channel IDs.`,
    );
    return;
  }
  const course = value('--course');
  if (!course) {
    console.error(
      'Usage: pnpm curate:videos -- --course <slug> [--unit n] [--dry-run] [--max-calls n]',
    );
    process.exitCode = 2;
    return;
  }
  process.exitCode = await discover({
    course,
    unit: value('--unit') ? Number(value('--unit')) : undefined,
    dryRun: args.includes('--dry-run'),
    maxCalls: value('--max-calls') ? Number(value('--max-calls')) : undefined,
  });
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
)
  await main();
