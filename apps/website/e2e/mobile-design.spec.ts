import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mockApi, type Mode } from './mock-api';

/**
 * Design validation of the Expo app through its web target, against fixtures. This exercises the
 * same components, layout and copy as the native apps, but not native navigation, fonts scaling,
 * gestures or screen readers. Set MOBILE_WEB_URL to a served `expo export --platform web`.
 */
const url = process.env.MOBILE_WEB_URL;
test.skip(!url, 'MOBILE_WEB_URL not set');

const SIZES = { small: [360, 640], phone: [390, 844], large: [430, 932], tablet: [820, 1180], landscape: [1180, 820] } as const;
type Size = keyof typeof SIZES;

async function signIn(page: Page, o: { size: Size; dark?: boolean; mode?: Mode }) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const [width, height] = SIZES[o.size];
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: o.dark ? 'dark' : 'light', reducedMotion: 'reduce' });
  const api = await mockApi(page, o.mode ?? 'data');
  await page.goto(url!);
  await page.getByLabel('Email').fill('mira@northwind.example');
  await page.getByLabel('Password').fill('a-long-test-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('tab', { name: 'Overview' })).toBeVisible();
  return { errors, ...api };
}

async function review(page: Page, name: string, errors: string[]) {
  await page.waitForTimeout(500);
  if (process.env.DESIGN_SHOTS) await page.screenshot({ path: `${process.env.DESIGN_SHOTS}/app-${name}.png` });
  expect(errors, 'uncaught errors').toEqual([]);
  // Nothing visible may extend past the viewport unless it is inside a horizontal scroller.
  const over = await page.evaluate(() => {
    const w = window.innerWidth;
    const scroller = (e: Element | null): boolean => !!e && (['auto', 'scroll'].includes(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth <= w ? true : scroller(e.parentElement));
    return [...document.querySelectorAll('#root [dir="auto"], #root input, #root [role="button"]')].flatMap((e) => {
      const r = e.getBoundingClientRect();
      return r.width && r.bottom > 0 && r.top < window.innerHeight && r.right > w + 1 && r.left < w && !scroller(e.parentElement) ? [`${e.textContent?.slice(0, 40)} right=${Math.round(r.right)}`] : [];
    });
  });
  expect(over, 'clipped at the right edge').toEqual([]);
  const small = await page.evaluate(() => [...document.querySelectorAll('[role="button"], [role="tab"], [role="radio"]')].flatMap((e) => {
    const r = e.getBoundingClientRect();
    return r.width && r.height && r.height < 44 && e.checkVisibility() ? [`${e.getAttribute('aria-label') ?? e.textContent?.slice(0, 30)} ${Math.round(r.height)}px`] : [];
  }));
  expect(small, 'touch targets under 44px').toEqual([]);
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => `${n.html.slice(0, 160)} ${n.any[0]?.message ?? n.all[0]?.message ?? ''}`).join(' | ')}`)).toEqual([]);
}

/** Rows in inactive tabs stay mounted but inert. */
const live = (page: Page, name: RegExp | string) => page.getByRole('button', { name }).and(page.locator(':not([inert] *)')).last();
const tab = async (page: Page, name: string) => {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
  await page.waitForTimeout(250); // the previous tab becomes inert after the switch
};
const SCREENS: [string, (p: Page) => Promise<unknown>][] = [
  ['overview', async () => undefined],
  ['projects', (p) => tab(p, 'Inventory')],
  ['dependencies', async (p) => { await tab(p, 'Inventory'); await p.getByRole('radio', { name: 'Dependencies' }).click(); }],
  ['monitoring', (p) => tab(p, 'Monitoring')],
  ['incidents', (p) => tab(p, 'Incidents')],
  ['security', (p) => tab(p, 'Security')],
  ['project', async (p) => { await tab(p, 'Inventory'); await live(p, /^checkout-web/).click(); await expect(p.getByText('Risk history')).toBeVisible(); }],
  ['project-edit', async (p) => { await tab(p, 'Inventory'); await p.getByRole('button', { name: 'Create a project' }).click(); await expect(p.getByLabel('Description')).toBeVisible(); }],
  ['dependency', async (p) => { await tab(p, 'Inventory'); await p.getByRole('radio', { name: 'Dependencies' }).click(); await live(p, /^lodash/).click(); await expect(p.getByText('Where it is used')).toBeVisible(); }],
  ['service', async (p) => { await tab(p, 'Monitoring'); await live(p, /^Stripe API/).click(); await expect(p.getByText('Recent checks')).toBeVisible(); }],
  ['incident', async (p) => { await tab(p, 'Incidents'); await live(p, /^Stripe API outage/).click(); await expect(p.getByText('What it reaches')).toBeVisible(); }],
  ['advisory', async (p) => { await tab(p, 'Security'); await live(p, /^lodash@/).click(); await expect(p.getByText(/^Impact \(/)).toBeVisible(); }],
  ['notifications', async (p) => { await live(p, /^Notifications/).click(); await expect(p.getByRole('button', { name: 'Mark all read' })).toBeVisible(); }],
  ['settings', async (p) => { await p.getByRole('button', { name: 'Settings' }).first().click(); await expect(p.getByText('Alerts', { exact: true })).toBeVisible(); }],
  ['organization', async (p) => { await p.getByRole('button', { name: 'Settings' }).first().click(); await p.getByRole('button', { name: /Members and/ }).click(); await expect(p.getByText('Pending invitations')).toBeVisible(); }],
];

for (const [name, go] of SCREENS) {
  for (const size of Object.keys(SIZES) as Size[])
    test(`app ${name} ${size}`, async ({ page }) => {
      const { errors } = await signIn(page, { size });
      await go(page);
      await review(page, `${name}-${size}`, errors);
    });
  test(`app ${name} dark`, async ({ page }) => {
    const { errors } = await signIn(page, { size: 'phone', dark: true });
    await go(page);
    await review(page, `${name}-dark`, errors);
  });
}
for (const [name, go] of SCREENS.slice(0, 6)) {
  for (const mode of ['empty', 'error', 'loading'] as const)
    test(`app ${name} ${mode}`, async ({ page }) => {
      const { errors } = await signIn(page, { size: 'phone', mode });
      await go(page);
      await review(page, `${name}-${mode}`, errors);
    });
}
for (const size of ['small', 'phone', 'tablet'] as const)
  for (const screen of ['login', 'register', 'forgot'] as const)
    test(`app ${screen} ${size}`, async ({ page }) => {
      const [width, height] = SIZES[size];
      await page.setViewportSize({ width, height });
      await mockApi(page);
      await page.goto(url!);
      await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
      if (screen === 'register') await page.getByRole('link', { name: /Create an account/ }).click();
      if (screen === 'forgot') await page.getByRole('link', { name: /Forgot/ }).click();
      await review(page, `${screen}-${size}`, []);
    });

test('app detail error shows the message and recovers on retry', async ({ page }) => {
  const s = await signIn(page, { size: 'phone' });
  await tab(page, 'Security');
  await expect(page.getByRole('button', { name: /^lodash@/ })).toBeVisible();
  s.setMode('error');
  await page.getByRole('button', { name: /^lodash@/ }).click();
  await expect(page.getByText('The API is not reachable right now.')).toBeVisible();
  await review(page, 'advisory-error', s.errors);
  s.setMode('data');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText(/^Impact \(/)).toBeVisible();
});

test('app keeps loaded data on screen when a refresh fails', async ({ page }) => {
  await page.clock.install();
  const s = await signIn(page, { size: 'phone' });
  await expect(page.getByText(/carries the most risk/)).toBeVisible();
  s.setMode('error');
  await page.clock.fastForward(65_000);
  await expect(page.getByText(/Can’t reach the server/)).toBeVisible();
  await expect(page.getByText(/carries the most risk/)).toBeVisible();
  await page.clock.resume();
  await review(page, 'stale', s.errors);
});

test('app walks vulnerability to package to project', async ({ page }) => {
  await signIn(page, { size: 'phone' });
  await tab(page, 'Security');
  await page.getByRole('button', { name: /^lodash@/ }).click();
  await live(page, /^checkout-web/).click();
  await expect(page.getByText('Risk history')).toBeVisible();
  await page.getByRole('button', { name: 'View dependencies' }).click();
  await expect(page.getByLabel('Search packages').last()).toBeVisible();
});

test('app search with no match offers to clear', async ({ page }) => {
  const s = await signIn(page, { size: 'phone' });
  await tab(page, 'Inventory');
  await page.getByRole('radio', { name: 'Dependencies' }).click();
  await expect(page.getByRole('button', { name: /^lodash/ })).toBeVisible();
  s.setMode('empty');
  await page.getByLabel('Search packages').fill('zzz');
  await expect(page.getByText('Nothing matches')).toBeVisible();
  s.setMode('data');
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByRole('button', { name: /^lodash/ })).toBeVisible();
});

test('app signs out', async ({ page }) => {
  await signIn(page, { size: 'phone' });
  await page.getByRole('button', { name: 'Settings' }).first().click();
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});
