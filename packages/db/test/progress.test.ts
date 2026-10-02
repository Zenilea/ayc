import { afterEach, describe, expect, it } from 'vitest';
import { allCourseProgress, courseProgress, ensureUser, getDb, recordAttempt, schema, touchTopicProgress } from '../src/index.js';

async function student() {
  return await ensureUser('progress@local');
}

/** Four correct answers in one topic is what "mastered" means. */
async function master(userId: string, course: string, topicId: string) {
  for (let index = 0; index < 4; index += 1) {
    await recordAttempt({ userId, course, topicId, questionId: `${topicId}-q${index}`, answer: 'A', correct: true });
  }
  await touchTopicProgress(userId, course, topicId);
}

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.users);
});

describe('course progress', () => {
  it('is zero before anything is answered', async () => {
    const user = await student();
    expect(await courseProgress(user.id, 'biology')).toEqual({ started: 0, mastered: 0 });
    expect(await allCourseProgress(user.id)).toEqual({});
  });

  it('counts a started topic once anything has been answered in it', async () => {
    const user = await student();
    await recordAttempt({ userId: user.id, course: 'biology', topicId: '1.1', questionId: 'q', answer: 'A', correct: false });
    await touchTopicProgress(user.id, 'biology', '1.1');
    expect(await courseProgress(user.id, 'biology')).toEqual({ started: 1, mastered: 0 });
  });

  it('counts a free-response answer as progress without claiming mastery', async () => {
    const user = await student();
    await recordAttempt({ userId: user.id, course: 'psychology', topicId: '1.1', questionId: 'frq', answer: 'An essay.' });
    await touchTopicProgress(user.id, 'psychology', '1.1');
    expect(await courseProgress(user.id, 'psychology')).toEqual({ started: 1, mastered: 0 });
  });

  it('separates courses', async () => {
    const user = await student();
    await master(user.id, 'biology', '1.1');
    await master(user.id, 'biology', '1.2');
    await master(user.id, 'physics-1', '1.1');
    expect(await courseProgress(user.id, 'biology')).toEqual({ started: 2, mastered: 2 });
    expect(await courseProgress(user.id, 'psychology')).toEqual({ started: 0, mastered: 0 });
    expect(await allCourseProgress(user.id)).toEqual({
      biology: { started: 2, mastered: 2 },
      'physics-1': { started: 1, mastered: 1 },
    });
  });

  it('does not report another student\'s progress', async () => {
    const mine = await student();
    const theirs = await ensureUser('other@local');
    await master(theirs.id, 'biology', '1.1');
    expect(await courseProgress(mine.id, 'biology')).toEqual({ started: 0, mastered: 0 });
    expect(await allCourseProgress(mine.id)).toEqual({});
  });
});