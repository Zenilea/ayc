import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { decide, enqueueVideo, flagContent, getDb, schema } from '@ayc/db';
import {
  buildVideoQuery,
  discover,
  rankCandidates,
} from '../bin/discover-videos.js';
import { promote } from '../bin/promote.js';

beforeEach(() => {
  process.env.AYC_DATA_DIR = 'memory';
});
afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.contentFlags);
  await db.delete(schema.curationQueue);
});

describe('video curation scripts', () => {
  it('builds queries and ranks candidates by allowlist priority before API relevance', () => {
    expect(buildVideoQuery('AP Biology', 'Water', 'Chemistry of Life')).toBe(
      'AP Biology Water AP Chemistry of Life',
    );
    const ranked = rankCandidates(
      [
        {
          id: { videoId: 'laterfirst' },
          snippet: { channelTitle: 'Amoeba Sisters' },
        },
        {
          id: { videoId: 'priorityfirst' },
          snippet: { channelTitle: 'Bozeman Science' },
        },
        {
          id: { videoId: 'badsource' },
          snippet: { channelTitle: 'Other Channel' },
        },
      ],
      [
        { name: 'Bozeman Science', channelId: '', courses: ['biology'] },
        { name: 'Amoeba Sisters', channelId: '', courses: ['biology'] },
      ],
    );
    expect(ranked.map((item) => item.youtubeId)).toEqual([
      'priorityfirst',
      'laterfirst',
    ]);
  });

  it('returns code 2 without an API key and makes no request', async () => {
    const fetcher = vi.fn();
    const lines: string[] = [];
    expect(
      await discover({
        course: 'psychology',
        dryRun: true,
        key: '',
        fetcher: fetcher as typeof fetch,
        log: (line) => lines.push(line),
      }),
    ).toBe(2);
    expect(fetcher).not.toHaveBeenCalled();
    expect(lines.join('\n')).toContain('YOUTUBE_API_KEY');
  });

  it('uses the requested search parameters and honors the 100-call maximum', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const db = await getDb();
    await db.delete(schema.contentFlags);
    await db.delete(schema.curationQueue);
    const urls: URL[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      urls.push(url);
      return Response.json({ items: [] });
    }) as unknown as typeof fetch;
    const logs: string[] = [];
    expect(
      await discover({
        course: 'calculus-bc',
        key: 'test-key',
        dryRun: true,
        fetcher,
        log: (line) => logs.push(line),
      }),
    ).toBe(0);
    expect(urls).toHaveLength(100);
    expect(urls[0]?.searchParams.get('type')).toBe('video');
    expect(urls[0]?.searchParams.get('videoEmbeddable')).toBe('true');
    expect(urls[0]?.searchParams.get('safeSearch')).toBe('strict');
    expect(urls[0]?.searchParams.get('maxResults')).toBe('6');
    expect(urls[0]?.searchParams.get('relevanceLanguage')).toBe('en');
    expect(urls[0]?.searchParams.get('q')).toContain('AP');
    expect(logs.at(-1)).toContain('100 search call(s)');
  });

  it('promotes approved unflagged videos once and only in the selected course', async () => {
    process.env.AYC_DATA_DIR = 'memory';
    const db = await getDb();
    await db.delete(schema.contentFlags);
    await db.delete(schema.curationQueue);
    const root = await mkdtemp(path.join(os.tmpdir(), 'ayc-promote-'));
    try {
      const biology = path.join(root, 'biology');
      const physics = path.join(root, 'physics-1');
      for (const [dir, slug] of [
        [biology, 'biology'],
        [physics, 'physics-1'],
      ] as const) {
        await mkdir(path.join(dir, 'units/1/topics'), { recursive: true });
        await writeFile(
          path.join(dir, 'course.yaml'),
          [
            `slug: ${slug}`,
            `title: ${slug}`,
            'accent: teal',
            'exam:',
            '  date: "2027-05-03"',
            '  session: morning',
            '  sourceUrl: https://example.com',
            'mockExam:',
            '  sectionI:',
            '    weight: 0.5',
            '    parts:',
            '      - { id: section-i, kind: multiple-choice, questionCount: 60, minutes: 90 }',
            '  sectionII:',
            '    weight: 0.5',
            '    parts:',
            '      - id: section-ii',
            '        kind: free-response',
            '        minutes: 90',
            '        slots:',
            '          - { frqType: analyze-data, points: 4 }',
            '  sourceUrl: https://example.com/mock',
            '  scoreBands:',
            '    - { minRatio: 0, score: 1 }',
            '    - { minRatio: 0.3, score: 2 }',
            '    - { minRatio: 0.45, score: 3 }',
            '    - { minRatio: 0.6, score: 4 }',
            '    - { minRatio: 0.75, score: 5 }',
            'units:',
            '  - number: 1',
            '    title: Unit one',
            '    examWeight: { min: 1, max: 2 }',
          ].join('\n') + '\n',
        );
        await writeFile(
          path.join(dir, 'units/1/topics/1.1.yaml'),
          [
            'id: "1.1"',
            'title: Topic',
            'objectives: []',
            'cedUrl: https://example.com',
            'keyIdeas: []',
            'videos: []',
            'practice:',
            '  official: []',
          ].join('\n') + '\n',
        );
      }
      const approved = await enqueueVideo({
        course: 'biology',
        topicId: '1.1',
        payload: {
          youtubeId: 'approvedid1',
          source: 'manual',
          startSeconds: 12,
        },
      });
      await flagContent({
        course: 'biology',
        topicId: '1.1',
        youtubeId: 'flaggedid01',
        reason: 'broken',
        createdBy: 'owner',
      });
      await enqueueVideo({
        course: 'biology',
        topicId: '1.1',
        payload: { youtubeId: 'flaggedid01', source: 'manual' },
        status: 'approved',
      });
      await enqueueVideo({
        course: 'biology',
        topicId: '1.1',
        payload: { youtubeId: 'rejectedid1', source: 'manual' },
        status: 'rejected',
      });
      await enqueueVideo({
        course: 'physics-1',
        topicId: '1.1',
        payload: { youtubeId: 'untouched01', source: 'manual' },
        status: 'approved',
      });
      await decide(approved.id, 'approved', 'owner');
      const first = await promote({
        course: 'biology',
        coursesRoot: root,
        log: () => undefined,
      });
      expect(first).toMatchObject({
        videos: 1,
        files: ['biology/units/1/topics/1.1.yaml'],
      });
      const text = await readFile(
        path.join(biology, 'units/1/topics/1.1.yaml'),
        'utf8',
      );
      expect(text).toContain('youtubeId: approvedid1');
      expect(text).not.toContain('rejectedid1');
      expect(text).not.toContain('flaggedid01');
      expect(
        await readFile(path.join(physics, 'units/1/topics/1.1.yaml'), 'utf8'),
      ).toContain('videos: []');
      expect(
        await promote({
          course: 'biology',
          coursesRoot: root,
          log: () => undefined,
        }),
      ).toMatchObject({ videos: 0, files: [] });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
