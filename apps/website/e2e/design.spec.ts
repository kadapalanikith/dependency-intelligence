import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockApi, type Mode } from './mock-api';

/**
 * Design validation (docs/design/design-system.md): every screen, at three widths, in both themes
 * and in each data state, must not scroll sideways, throw, or fail WCAG A/AA checks.
 * API responses are fixtures, so this needs only the website running.
 * Set DESIGN_SHOTS=<dir> to also write full-page screenshots.
 */
const SIZES = { desktop: [1440, 900], tablet: [820, 1180], mobile: [390, 844] } as const;
const APP: [string, string][] = [
  ['overview', '/dashboard'],
  ['projects', '/dashboard/projects'],
  ['project', '/dashboard/projects/p0'],
  ['dependencies', '/dashboard/dependencies'],
  ['dependency', '/dashboard/dependencies/d0'],
  ['vulnerabilities', '/dashboard/vulnerabilities'],
  ['advisory', '/dashboard/vulnerabilities/a1'],
  ['monitoring', '/dashboard/monitoring'],
  ['service', '/dashboard/monitoring?service=s0'],
  ['incidents', '/dashboard/incidents'],
  ['incident', '/dashboard/incidents/i0'],
  ['analytics', '/dashboard/analytics'],
  ['organization', '/dashboard/organizations'],
  ['settings', '/dashboard/settings'],
];
const PUBLIC: [string, string][] = [['home', '/'], ['features', '/features'], ['pricing', '/pricing'], ['security', '/security'], ['about', '/about'], ['contact', '/contact'], ['login', '/login'], ['register', '/register'], ['forgot', '/forgot-password'], ['reset', '/reset-password#sample-token-sample-token-sample'], ['reset-incomplete', '/reset-password'], ['verify', '/verify-email#sample-token-sample-token-sample'], ['invite', '/invite/sample'], ['not-found', '/nowhere']];

async function open(page: Page, url: string, o: { size: keyof typeof SIZES; dark?: boolean; mode?: Mode; anonymous?: boolean }) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [width, height] = SIZES[o.size];
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: o.dark ? 'dark' : 'light' });
  if (o.anonymous) await page.route('**/api/v1/**', (r) => r.fulfill({ status: 401, contentType: 'application/json', body: '{"title":"Unauthorized","status":401}' }));
  else await mockApi(page, o.mode ?? 'data');
  await page.goto(url);
  await expect(page.locator(o.mode === 'loading' ? '[aria-busy="true"], .skeleton' : 'h1').first()).toBeVisible();
  if (o.mode !== 'loading') await page.waitForTimeout(450); // charts measure themselves after mount
  return errors;
}

async function review(page: Page, name: string, errors: string[]) {
  if (process.env.DESIGN_SHOTS) await page.screenshot({ path: `${process.env.DESIGN_SHOTS}/${name}.png`, fullPage: true });
  expect(errors, 'uncaught errors').toEqual([]);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, 'horizontal overflow in px').toBeLessThanOrEqual(0);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]);
}

for (const [name, url] of APP) {
  for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
    test(`${name} ${size}`, async ({ page }) => review(page, `${name}-${size}`, await open(page, url, { size })));
  }
  test(`${name} dark`, async ({ page }) => review(page, `${name}-dark`, await open(page, url, { size: 'desktop', dark: true })));
  for (const mode of ['empty', 'error', 'loading'] as const) {
    test(`${name} ${mode}`, async ({ page }) => review(page, `${name}-${mode}`, await open(page, url, { size: 'desktop', mode })));
  }
}
for (const [name, url] of PUBLIC) {
  for (const size of Object.keys(SIZES) as (keyof typeof SIZES)[]) {
    test(`${name} ${size}`, async ({ page }) => review(page, `${name}-${size}`, await open(page, url, { size, anonymous: true })));
  }
  test(`${name} dark`, async ({ page }) => review(page, `${name}-dark`, await open(page, url, { size: 'desktop', dark: true, anonymous: true })));
}

test('command palette opens, filters and navigates by keyboard', async ({ page }) => {
  await open(page, '/dashboard', { size: 'desktop' });
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: /Search pages/ }).fill('fraud');
  await expect(page.getByRole('option', { name: 'fraud-scoring' })).toBeVisible();
  await review(page, 'palette', []);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/projects\/p3/);
});

test('mobile navigation traps focus, closes on Escape and navigates', async ({ page }) => {
  await open(page, '/dashboard', { size: 'mobile' });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('dialog', { name: 'Navigation' })).toBeVisible();
  await review(page, 'mobile-nav', []);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Incidents', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Incidents', level: 1 })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('filters live in the URL and can be cleared', async ({ page }) => {
  await open(page, '/dashboard/dependencies', { size: 'desktop' });
  await expect(page.getByRole('button', { name: 'Clear filters' })).toBeHidden();
  await page.getByLabel('Ecosystem').selectOption('npm');
  await expect(page).toHaveURL(/ecosystem=npm/);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).not.toHaveURL(/ecosystem/);
  await page.getByRole('button', { name: 'Installed' }).click();
  await expect(page.getByRole('columnheader', { name: 'Installed' })).toHaveAttribute('aria-sort', 'ascending');
  await page.getByRole('button', { name: 'Compact rows' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Compact rows' })).toHaveAttribute('aria-pressed', 'true');
});

test('load map reveals evidence on focus and opens a project', async ({ page }) => {
  await open(page, '/dashboard', { size: 'desktop' });
  await page.getByRole('button', { name: /^Known vulnerabilities:/ }).focus();
  await expect(page.getByText(/GHSA-35jh-r3h4-6jhm \(lodash\), GHSA/)).toBeVisible();
  await page.getByRole('button', { name: /^Open checkout-web/ }).click();
  await expect(page).toHaveURL(/projects\/p0/);
});

test('destructive actions ask first; cancel does nothing', async ({ page }) => {
  await open(page, '/dashboard/projects/p0', { size: 'desktop' });
  const deletes: string[] = [];
  page.on('request', (r) => r.method() === 'DELETE' && deletes.push(r.url()));
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('dialog', { name: /Delete checkout-web/ })).toBeVisible();
  await review(page, 'confirm', []);
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(deletes).toEqual([]);
});

test('dialogs fit small screens', async ({ page }) => {
  await open(page, '/dashboard/monitoring', { size: 'mobile' });
  await page.getByRole('button', { name: 'Register service' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await review(page, 'service-dialog-mobile', []);
});

test('notifications popover', async ({ page }) => {
  await open(page, '/dashboard', { size: 'desktop' });
  await page.getByRole('button', { name: /Notifications/ }).click();
  await expect(page.getByText('Stripe API outage confirmed')).toBeVisible();
  await review(page, 'notifications', []);
});

test('onboarding', async ({ page }) => {
  await page.route('**/api/v1/orgs', (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await mockApi(page);
  await page.route('**/api/v1/orgs', (r) => r.fulfill({ contentType: 'application/json', body: '[]' }));
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: 'Create your organization' })).toBeVisible();
  await review(page, 'onboarding', []);
});
