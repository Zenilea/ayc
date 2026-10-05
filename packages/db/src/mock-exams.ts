import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { getDb, type AycDb } from './index.js';
import { mockExams } from './schema.js';

export type MockExamLength = 'full' | 'half';
export async function activeMockExam(userId: string, course: string, db?: AycDb) {
  const database = db ?? await getDb();
  const [row] = await database.select().from(mockExams).where(and(eq(mockExams.userId, userId), eq(mockExams.course, course), isNull(mockExams.submittedAt))).orderBy(desc(mockExams.startedAt)).limit(1);
  return row;
}
export async function mockExamById(userId: string, id: string, db?: AycDb) {
  const database = db ?? await getDb();
  const [row] = await database.select().from(mockExams).where(and(eq(mockExams.userId, userId), eq(mockExams.id, id))).limit(1);
  return row;
}
export async function listMockExams(userId: string, course: string, db?: AycDb) {
  const database = db ?? await getDb();
  return database.select().from(mockExams).where(and(eq(mockExams.userId, userId), eq(mockExams.course, course))).orderBy(desc(mockExams.startedAt));
}
export async function createMockExam(input: { userId: string; course: string; length: MockExamLength; questionIds: string[]; minutes: number }, db?: AycDb) {
  const database = db ?? await getDb();
  const startedAt = new Date();
  const [row] = await database.insert(mockExams).values({ userId: input.userId, course: input.course, length: input.length, questionIds: input.questionIds, answers: {}, total: input.questionIds.length, startedAt, deadlineAt: new Date(startedAt.getTime() + input.minutes * 60_000) }).returning();
  return row!;
}
export async function saveMockExamAnswer(userId: string, id: string, questionId: string, answer: string, db?: AycDb) {
  const database = db ?? await getDb();
  const patch = JSON.stringify({ [questionId]: answer });
  const [row] = await database.update(mockExams).set({ answers: sql`${mockExams.answers} || ${patch}::jsonb` }).where(and(eq(mockExams.id, id), eq(mockExams.userId, userId), isNull(mockExams.submittedAt))).returning();
  return row;
}
/** Atomically claims an open exam before its answers are recorded as attempts. */
export async function claimMockExam(userId: string, id: string, db?: AycDb) {
  const database = db ?? await getDb();
  const [row] = await database.update(mockExams).set({ submittedAt: new Date() })
    .where(and(eq(mockExams.id, id), eq(mockExams.userId, userId), isNull(mockExams.submittedAt)))
    .returning();
  return row;
}

/** Store the score after the winning submit request has recorded each answer. */
export async function saveMockExamScore(userId: string, id: string, correct: number, db?: AycDb) {
  const database = db ?? await getDb();
  const [row] = await database.update(mockExams).set({ correct })
    .where(and(eq(mockExams.id, id), eq(mockExams.userId, userId)))
    .returning();
  return row;
}
