import { afterEach, describe, expect, it } from 'vitest';
import {
  allCourseProgress,
  courseProgress,
  ensureUser,
  getDb,
  recentTopics,
  recordAttempt,
  schema,
  touchTopicProgress,
} from '../src/index.js';

async function student() {
  return await ensureUser('progress@local');
}

/** Four correct answers in one topic is what "mastered" means. */
async function master(userId: string, course: string, topicId: string) {
  for (let index = 0; index < 4; index += 1) {
    await recordAttempt({
      userId,
      course,
      topicId,
      questionId: `${topicId}-q${index}`,
      answer: 'A',
      correct: true,
    });
  }
  await touchTopicProgress(userId, course, topicId);
}

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

describe('course progress', () => {
  it('is zero before anything is answered', async () => {
    const user = await student();
    expect(await courseProgress(user.id, 'biology')).toEqual({
      started: 0,
      mastered: 0,
    });
    expect(await allCourseProgress(user.id)).toEqual({});
  });

  it('counts a started topic once anything has been answered in it', async () => {
    const user = await student();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'q',
      answer: 'A',
      correct: false,
    });
    await touchTopicProgress(user.id, 'biology', '1.1');
    expect(await courseProgress(user.id, 'biology')).toEqual({
      started: 1,
      mastered: 0,
    });
  });

  it('counts a free-response answer as progress without claiming mastery', async () => {
    const user = await student();
    await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'frq',
      answer: 'An essay.',
    });
    await touchTopicProgress(user.id, 'psychology', '1.1');
    expect(await courseProgress(user.id, 'psychology')).toEqual({
      started: 1,
      mastered: 0,
    });
  });

  it('separates courses', async () => {
    const user = await student();
    await master(user.id, 'biology', '1.1');
    await master(user.id, 'biology', '1.2');
    await master(user.id, 'physics-1', '1.1');
    expect(await courseProgress(user.id, 'biology')).toEqual({
      started: 2,
      mastered: 2,
    });
    expect(await courseProgress(user.id, 'psychology')).toEqual({
      started: 0,
      mastered: 0,
    });
    expect(await allCourseProgress(user.id)).toEqual({
      biology: { started: 2, mastered: 2 },
      'physics-1': { started: 1, mastered: 1 },
    });
  });

  it("does not report another student's progress", async () => {
    const mine = await student();
    const theirs = await ensureUser('other@local');
    await master(theirs.id, 'biology', '1.1');
    expect(await courseProgress(mine.id, 'biology')).toEqual({
      started: 0,
      mastered: 0,
    });
    expect(await allCourseProgress(mine.id)).toEqual({});
  });
});
describe('recent practice', () => {
  it('is empty before anything is answered', async () => {
    const user = await student();
    expect(await recentTopics(user.id)).toEqual([]);
  });

  it('lists the most recent topic first', async () => {
    const user = await student();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'q',
      answer: 'A',
      correct: true,
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '2.3',
      questionId: 'q',
      answer: 'A',
      correct: true,
    });
    const recent = await recentTopics(user.id);
    expect(recent.map((item) => `${item.course}/${item.topicId}`)).toEqual([
      'psychology/2.3',
      'biology/1.1',
    ]);
    expect(recent[0]!.lastAnsweredAt).toBeInstanceOf(Date);
  });

  it('reports one entry per topic rather than one per answer', async () => {
    const user = await student();
    for (const questionId of ['a', 'b', 'c']) {
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId,
        answer: 'A',
        correct: true,
      });
    }
    expect(await recentTopics(user.id)).toHaveLength(1);
  });

  it('honours the limit and never leaks another student', async () => {
    const mine = await student();
    const theirs = await ensureUser('other@local');
    for (let unit = 1; unit <= 4; unit += 1) {
      await recordAttempt({
        userId: theirs.id,
        course: 'calculus-bc',
        topicId: `1.${unit}`,
        questionId: 'q',
        answer: 'A',
        correct: true,
      });
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
    expect(await recentTopics(mine.id)).toEqual([]);
    expect(await recentTopics(theirs.id, 2)).toHaveLength(2);
  });
});
