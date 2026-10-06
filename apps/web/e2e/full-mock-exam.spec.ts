import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { gotoReady } from './helpers';

test.use({ extraHTTPHeaders: { 'x-ayc-dev-user': 'full-mock-exam@e2e.test' } });

type BankQuestion = {
  id: string;
  topicId: string;
  kind: string;
  answer?: string;
};

async function postJson(
  request: APIRequestContext,
  url: string,
  data: unknown,
) {
  return request.post(url, {
    headers: {
      'content-type': 'application/json',
      'x-ayc-dev-user': 'full-mock-exam@e2e.test',
    },
    data,
  });
}

test('a full mock exam allocates and submits all 60 questions', async ({
  page,
  request,
}) => {
  await gotoReady(page, '/c/biology/mock-exam');
  const started = await postJson(request, '/api/mock-exams', {
    course: 'biology',
    length: 'full',
  });
  expect(started.status()).toBe(201);
  const exam = (await started.json()) as {
    id: string;
    questions: { id: string }[];
  };
  expect(exam.questions).toHaveLength(60);

  const questionDir = path.join(
    process.cwd(),
    '../../packages/content/questions/biology',
  );
  const answerFiles = await Promise.all(
    (await readdir(questionDir))
      .filter((file) => file.endsWith('.json'))
      .map((file) => readFile(path.join(questionDir, file), 'utf8')),
  );
  const answerById = new Map<string, string>();
  const topicById = new Map<string, string>();
  for (const source of answerFiles) {
    for (const question of JSON.parse(source) as BankQuestion[]) {
      topicById.set(question.id, question.topicId);
      if (question.answer) answerById.set(question.id, question.answer);
    }
  }
  const allocation = new Map<number, number>();
  for (const question of exam.questions) {
    const topicId = topicById.get(question.id);
    expect(topicId, `missing topic for ${question.id}`).toBeTruthy();
    const unit = Number(topicId!.split('.')[0]);
    allocation.set(unit, (allocation.get(unit) ?? 0) + 1);
  }
  expect([...allocation.keys()].sort((a, b) => a - b)).toEqual([
    1, 2, 3, 4, 5, 6, 7, 8,
  ]);
  expect([...allocation.values()].reduce((sum, value) => sum + value, 0)).toBe(
    60,
  );
  for (const question of exam.questions) {
    const answer = answerById.get(question.id);
    expect(answer, `missing keyed bank question ${question.id}`).toBeTruthy();
    const saved = await postJson(
      request,
      `/api/mock-exams/${exam.id}/answers`,
      { questionId: question.id, answer },
    );
    expect(saved.status()).toBe(200);
  }
  const submitted = await postJson(
    request,
    `/api/mock-exams/${exam.id}/submit`,
    {},
  );
  expect(submitted.status()).toBe(200);
  await gotoReady(page, `/c/biology/mock-exam/${exam.id}`);
  await expect(
    page.getByRole('heading', { name: 'Mock exam report' }),
  ).toBeVisible();
  await expect(page.getByText('60 of 60 correct')).toBeVisible();
});
