import { expect, test } from '@playwright/test';
const courses = [
  ['physics-1', 8], ['biology', 8], ['calculus-bc', 10], ['psychology', 5],
] as const;
test('home shows four course cards', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Ace Your Classes' })).toBeVisible();
  await expect(page.getByRole('link').filter({ hasText: 'AP ' })).toHaveCount(4);
});
for (const [slug, count] of courses) {
  test(`${slug} lists its units and opens the first unit`, async ({ page }) => {
    await page.goto(`/c/${slug}`);
    await expect(page.locator('ol li')).toHaveCount(count);
    await page.goto(`/c/${slug}/u/1`);
    await expect(page.getByRole('heading', { name: /Unit 1:/ })).toBeVisible();
    await expect(page.getByText('Topics arrive in Phase 2')).toBeVisible();
  });
}
