import { eq, and } from 'drizzle-orm';
import { getDb, schema } from '@ayc/db';

/** Mark fixture rows as submitted without keeping a test-only production API. */
export async function markMockExamSubmitted(userId: string, examId: string) {
  const database = await getDb();
  await database
    .update(schema.mockExams)
    .set({ submittedAt: new Date() })
    .where(
      and(eq(schema.mockExams.userId, userId), eq(schema.mockExams.id, examId)),
    );
}
