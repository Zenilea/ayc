import { afterEach, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import {
  ensureUser,
  createMockExam,
  getDb,
  mockExamById,
  schema,
} from '@ayc/db';
import { POST } from './route';

afterEach(async () => {
  const db = await getDb();
  await db.delete(schema.mockExams);
  await db.delete(schema.users);
});

describe('mock exam part submission', () => {
  it.each([
    { section: 'mcq' as const, partIndex: 0, nextIndex: 1 },
    { section: 'frq' as const, partIndex: 2, nextIndex: 3 },
  ])(
    'rejects a duplicate submit for $section part index $partIndex',
    async ({ section, partIndex, nextIndex }) => {
      const email = `mock-submit-${crypto.randomUUID()}@e2e.test`;
      const user = await ensureUser(email);
      const exam = await createMockExam({
        userId: user.id,
        course: 'calculus-bc',
        length: 'half',
        questionIds: [],
        minutes: 31,
        frqMinutes: 15,
        examPlan: [
          { section: 'mcq', id: 'part-a', minutes: 31, questionIds: [] },
          { section: 'mcq', id: 'part-b', minutes: 19, questionIds: [] },
          { section: 'frq', id: 'part-a', minutes: 15, questionIds: [] },
          { section: 'frq', id: 'part-b', minutes: 30, questionIds: [] },
        ],
      });
      if (partIndex > 0) {
        await (
          await getDb()
        )
          .update(schema.mockExams)
          .set({ partIndex, section })
          .where(eq(schema.mockExams.id, exam.id));
      }
      const request = () =>
        new Request(`http://localhost/api/mock-exams/${exam.id}/submit`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-ayc-dev-user': email,
          },
          body: JSON.stringify({ section, partIndex }),
        });
      const context = { params: Promise.resolve({ id: exam.id }) };

      const first = await POST(request(), context);
      expect(first.status, await first.clone().text()).toBe(200);
      expect(await first.json()).toMatchObject({
        section,
        partIndex: nextIndex,
      });
      const duplicate = await POST(request(), context);
      expect(duplicate.status).toBe(409);
      expect(await duplicate.json()).toMatchObject({
        section: nextIndex === 1 ? 'mcq' : 'frq',
        partIndex: nextIndex,
        deadlineAt: expect.any(String),
      });
      expect((await mockExamById(user.id, exam.id))?.partIndex).toBe(nextIndex);
    },
  );
});
