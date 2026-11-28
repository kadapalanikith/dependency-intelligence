import { expect, test } from '@playwright/test';

const pages = [
  ['/', /Know everything your software depends on/],
  ['/features', /From manifest to impact radius/],
  ['/pricing', /Start free/],
  ['/about', /other people’s software/],
  ['/security', /Built for teams/],
  ['/contact', /Talk to us/],
] as const;

for (const [path, heading] of pages) {
  test(`marketing ${path} renders with SEO metadata`, async ({ page }) => {
    const res = await page.goto(path);
    expect(res?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.+/);
    expect(await page.title()).toContain('Dependency Intelligence');
  });
}

test('robots and sitemap exclude the dashboard', async ({ request }) => {
  expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /dashboard');
  expect(await (await request.get('/sitemap.xml')).text()).toContain('/features');
});

// Desktop only: the endpoint allows 5 submissions per IP per hour by design.
test('contact form submits to the API', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'rate-limited endpoint; exercised once per run');
  await page.goto('/contact');
  await page.getByLabel('Name').fill('E2E Tester');
  await page.getByLabel('Work email').fill('e2e@example.com');
  await page.getByLabel('Message').fill('Hello from the end-to-end test suite.');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByText('Message received.')).toBeVisible();
});
