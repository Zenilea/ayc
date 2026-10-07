import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  expectMcqFeedback,
  gotoReady,
  reloadReady,
  saveAfter,
} from './helpers';

// Runs only in the `tailscale` project: the production build with AUTH_MODE=tailscale. The
// owner is identified purely by the Tailscale-User-Login header, which is how production works.
const OWNER = 'owner@e2e.test';

type BankItem = { id: string; kind: string; answer?: string };

async function bank(topic: string): Promise<BankItem[]> {
  const raw = await readFile(
    path.join(
      process.cwd(),
      '../../packages/content/questions/psychology',
      `${topic}.json`,
    ),
    'utf8',
  );
  return JSON.parse(raw) as BankItem[];
}

function url(topic: string) {
  return `/c/psychology/u/${topic.split('.')[0]}/t/${topic}`;
}

/** Answers the first multiple-choice item wrongly, so the question is queued for review. */
async function missFirst(page: import('@playwright/test').Page, topic: string) {
  await gotoReady(page, `${url(topic)}/practice`);
  const key = (await bank(topic)).find((item) => item.kind === 'mcq')!.answer!;
  const wrong = ['A', 'B', 'C', 'D'].find((letter) => letter !== key)!;
  const item = page
    .getByRole('region', { name: 'Multiple choice' })
    .getByRole('article')
    .first();
  await saveAfter(page, () =>
    item.locator(`input[type="radio"][value="${wrong}"]`).check(),
  );
  await expectMcqFeedback(item, wrong, key);
}

test.describe('without the owner header', () => {
  test('pages and writes are refused', async ({ request }) => {
    expect((await request.get('/')).status()).toBe(403);
    expect((await request.post('/api/attempts', { data: {} })).status()).toBe(
      403,
    );
  });

  test('a different email is refused', async ({ request }) => {
    const headers = { 'Tailscale-User-Login': 'someone-else@e2e.test' };
    expect((await request.get('/', { headers })).status()).toBe(403);
    expect(
      (await request.post('/api/attempts', { headers, data: {} })).status(),
    ).toBe(403);
  });

  test('the dev-user header does not authenticate', async ({ request }) => {
    expect(
      (
        await request.get('/', {
          headers: { 'x-ayc-dev-user': 'owner@e2e.test' },
        })
      ).status(),
    ).toBe(403);
  });

  test('the health check answers without a header', async ({ request }) => {
    expect((await request.get('/api/health')).status()).toBe(200);
  });
});

test.describe('as the owner', () => {
  test.use({ extraHTTPHeaders: { 'Tailscale-User-Login': OWNER } });

  test('an answer survives a reload and shows up on every progress screen', async ({
    page,
  }) => {
    // Every read here used to resolve to an empty user in production while writes used the owner.
    await missFirst(page, '5.1');

    await reloadReady(page);
    const item = page.locator('article').first();
    await expect(page.getByText('1 answered')).toBeVisible();
    // The chosen answer is locked, which only happens when it is restored from the database.
    await expect(item.getByRole('radio').first()).toBeDisabled();

    await gotoReady(page, '/me');
    await expect(
      page.getByRole('heading', { name: 'My learning' }),
    ).toBeVisible();
    await expect(
      page
        .getByRole('navigation', { name: 'Main navigation' })
        .getByRole('link', { name: 'My learning', exact: true }),
    ).toBeVisible();
    await expect(page.getByText('Nothing started yet')).toHaveCount(0);
    await expect(page.getByText('topics started').locator('..')).toContainText(
      '1',
    );

    await gotoReady(page, '/review');
    await expect(page.getByRole('region', { name: 'Coming up' })).toContainText(
      'tomorrow',
    );
    const queueCount = page
      .getByRole('region', { name: 'Review options' })
      .getByRole('group', { name: /in your review queue/ });
    await expect(queueCount).toHaveAccessibleName(
      /^[1-9]\d* questions? in your review queue$/,
    );
    await expect(page.getByText('Your queue is empty')).toHaveCount(0);

    await gotoReady(page, '/');
    await expect(
      page.getByRole('link', { name: /Keep practising/ }),
    ).toBeVisible();
  });
});
