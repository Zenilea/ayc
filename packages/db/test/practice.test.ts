import { afterEach, describe, expect, it } from 'vitest';
import {
  getDb,
  ensureUser,
  schema,
  recordAttempt,
  latestAttempts,
  latestWrongAttempts,
  topicSummaries,
  touchTopicProgress,
} from '../src/index.js';

async function owner() {
  return await ensureUser('practice@local');
}

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.attempts);
  await db.delete(schema.topicProgress);
  await db.delete(schema.flashcardProgress);
  await db.delete(schema.reviewCards);
  await db.delete(schema.users);
});

describe('practice attempts', () => {
  it('records a graded MCQ answer and counts it', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      answer: 'C',
      correct: true,
    });
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q02',
      answer: 'A',
      correct: false,
    });

    const summaries = await topicSummaries(user.id, 'biology');
    expect(summaries).toHaveLength(1);
    expect(summaries[0]).toMatchObject({
      topicId: '1.1',
      answered: 2,
      gradable: 2,
      correct: 1,
    });
    expect(summaries[0]!.lastAnsweredAt).toBeInstanceOf(Date);
  });

  it('keeps an FRQ attempt out of the correctness ratio', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q09',
      answer: 'My working is ...',
    });
    const [summary] = await topicSummaries(user.id, 'biology');
    expect(summary).toMatchObject({ answered: 1, gradable: 0, correct: 0 });
  });

  it('separates topics and courses', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'a',
      answer: 'A',
      correct: true,
    });
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.2',
      questionId: 'b',
      answer: 'A',
      correct: true,
    });
    await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '1.1',
      questionId: 'c',
      answer: 'A',
      correct: true,
    });
    expect(
      (await topicSummaries(user.id, 'biology')).map((s) => s.topicId),
    ).toEqual(['1.1', '1.2']);
    expect(await topicSummaries(user.id, 'psychology')).toHaveLength(1);
  });

  it('returns one row per question, newest wins when the clock allows it', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      answer: 'A',
      correct: false,
    });
    // PGlite's now() has millisecond resolution, so two inserts can share a timestamp and
    // the winner is decided by the uuid tiebreak. Wait a tick so "newest" is well defined.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q01',
      answer: 'D',
      correct: true,
    });
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q02',
      answer: 'B',
      correct: false,
    });

    const recent = await latestAttempts(user.id, 'biology', '1.1');
    expect(recent).toHaveLength(2);
    expect(recent.map((row) => row.questionId)).toEqual([
      'biology-1.1-q01',
      'biology-1.1-q02',
    ]);
    expect(recent[0]).toMatchObject({
      questionId: 'biology-1.1-q01',
      correct: true,
      answer: 'D',
    });
    expect(recent[0]!.createdAt).toBeInstanceOf(Date);
  });

  it('round-trips free text so a reload can restore what was written', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'biology-1.1-q09',
      answer: 'Because the membrane is selectively permeable.',
    });
    const [recent] = await latestAttempts(user.id, 'biology', '1.1');
    expect(recent).toMatchObject({
      answer: 'Because the membrane is selectively permeable.',
      correct: null,
    });
  });

  it('collapses a same-millisecond repeat to exactly one row', async () => {
    const user = await owner();
    for (const answer of ['A', 'B', 'C', 'D']) {
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: 'biology-1.1-q01',
        answer,
        correct: answer === 'C',
      });
    }
    const recent = await latestAttempts(user.id, 'biology', '1.1');
    expect(recent).toHaveLength(1);
    expect([true, false]).toContain(recent[0]!.correct);
  });

  it('never reports progress for another user', async () => {
    const mine = await owner();
    const theirs = await ensureUser('someone-else@local');
    await recordAttempt({
      userId: theirs.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'x',
      answer: 'A',
      correct: true,
    });
    expect(await topicSummaries(mine.id, 'biology')).toEqual([]);
  });

  it('returns only questions whose latest attempt is wrong, newest first', async () => {
    const user = await owner();
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'stays-wrong',
      answer: 'A',
      correct: false,
    });
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'now-right',
      answer: 'A',
      correct: false,
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'now-right',
      answer: 'B',
      correct: true,
    });
    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.2',
      questionId: 'frq',
      answer: 'text',
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    await recordAttempt({
      userId: user.id,
      course: 'psychology',
      topicId: '2.1',
      questionId: 'newest-wrong',
      answer: 'C',
      correct: false,
    });
    expect(await latestWrongAttempts(user.id)).toMatchObject([
      { course: 'psychology', questionId: 'newest-wrong' },
      { course: 'biology', questionId: 'stays-wrong' },
    ]);
  });
});

describe('topic progress', () => {
  it('is untouched with no answers, then in progress, then mastered at four correct', async () => {
    const user = await owner();
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'not_started',
    });

    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'q0',
      answer: 'A',
      correct: true,
    });
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'in_progress',
    });

    for (let index = 1; index < 4; index += 1) {
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: `q${index}`,
        answer: 'A',
        correct: true,
      });
    }
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'mastered',
    });
  });

  it('does not move a mastered topic backwards when a later replay scores worse', async () => {
    const user = await owner();
    for (let index = 0; index < 4; index += 1) {
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: `q${index}`,
        answer: 'A',
        correct: true,
      });
    }
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'mastered',
    });

    await recordAttempt({
      userId: user.id,
      course: 'biology',
      topicId: '1.1',
      questionId: 'replay',
      answer: 'B',
      correct: false,
    });
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'mastered',
    });
  });

  it('does not master on four free-text FRQ answers', async () => {
    const user = await owner();
    for (let index = 0; index < 4; index += 1) {
      await recordAttempt({
        userId: user.id,
        course: 'biology',
        topicId: '1.1',
        questionId: `frq${index}`,
        answer: 'essay',
      });
    }
    expect(await touchTopicProgress(user.id, 'biology', '1.1')).toMatchObject({
      status: 'in_progress',
    });
  });
});
