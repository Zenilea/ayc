import {
  answeredQuestionIds,
  courseProgress,
  ensureUser,
  findCard,
  topicSummaries,
} from '@ayc/db';
import { describe, expect, it } from 'vitest';
import { recordAnswer } from './attempts';

describe('recordAnswer sources', () => {
  it('keeps tutor tool attempts out of practice progress and review selection', async () => {
    const user = await ensureUser(`tutor-attempt-${crypto.randomUUID()}@test`);
    const result = await recordAnswer({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      answer: 'A',
      source: 'tutor',
    });

    expect(result.attempt.source).toBe('tutor');
    expect(result.progress).toBeNull();
    expect(await courseProgress(user.id, 'biology')).toEqual({
      started: 0,
      mastered: 0,
    });
    expect(await topicSummaries(user.id, 'biology')).toEqual([]);
    expect(await answeredQuestionIds(user.id, 'biology')).toEqual([]);
    expect(await findCard(user.id, 'biology-1.1-q01')).toBeNull();
  });
});
