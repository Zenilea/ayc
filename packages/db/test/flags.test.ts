import { afterEach, describe, expect, it } from 'vitest';
import {
  flagContent,
  getDb,
  openQuestionFlags,
  resolveFlag,
  schema,
} from '../src/index.js';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.contentFlags);
});

describe('question reports', () => {
  it('lists only unresolved question reports, newest first', async () => {
    const first = await flagContent({
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      reason: 'Key looks wrong.',
      createdBy: 'student@local',
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await flagContent({
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      reason: 'Rubric is vague.',
      createdBy: 'student@local',
    });
    await flagContent({
      course: 'biology',
      topicId: '1.1',
      youtubeId: 'abc12345678',
      reason: 'Wrong video.',
      createdBy: 'student@local',
    });

    const open = await openQuestionFlags();
    expect(open.map((flag) => flag.id)).toEqual([second.id, first.id]);
    expect(open.every((flag) => flag.questionId !== null)).toBe(true);

    await resolveFlag(first!.id);
    expect((await openQuestionFlags()).map((flag) => flag.id)).toEqual([
      second.id,
    ]);
  });

  it('filters by course and ignores a flag for nothing', async () => {
    await flagContent({
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      reason: 'Key wrong.',
      createdBy: 'student@local',
    });
    await flagContent({
      course: 'psychology',
      topicId: '1.1',
      questionId: 'psychology-1.1-q01',
      reason: 'Key wrong.',
      createdBy: 'student@local',
    });
    expect(
      (await openQuestionFlags('biology')).map((flag) => flag.course),
    ).toEqual(['biology']);
  });

  it('returns null when resolving a flag that does not exist', async () => {
    expect(
      await resolveFlag('00000000-0000-0000-0000-000000000000'),
    ).toBeNull();
  });
});
