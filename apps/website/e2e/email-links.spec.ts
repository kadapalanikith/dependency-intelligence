import { expect, test, type Page } from '@playwright/test';

/**
 * Account email links end to end: website, API, worker, SMTP. Needs the full stack and Mailpit, and
 * leaves one `e2e-…@example.com` account behind, so it only runs when MAILPIT_URL is set.
 */
const mailpit = process.env.MAILPIT_URL;
test.skip(!mailpit, 'MAILPIT_URL not set');

async function link(page: Page, to: string, path: string) {
  let found = '';
  await expect(async () => {
    const list = await (await page.request.get(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:${to}`)}`)).json();
    for (const m of list.messages) {
      const { Text } = await (await page.request.get(`${mailpit}/api/v1/message/${m.ID}`)).json();
      found ||= Text.match(new RegExp(`https?://[^ ]+/${path}#[A-Za-z0-9_-]+`))?.[0] ?? '';
    }
    expect(found).not.toBe('');
  }).toPass({ timeout: 20_000 });
  return found;
}

test('email confirmation and password reset', async ({ page, browser }) => {
  test.setTimeout(90_000);
  const email = `e2e-${Date.now()}@example.com`;
  const [oldPassword, newPassword] = ['first-e2e-password-1', 'second-e2e-password-2'];
  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E Email');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(oldPassword);
  await page.getByRole('button', { name: /Create account/ }).click();
  await expect(page).toHaveURL(/dashboard/);

  const confirm = await link(page, email, 'verify-email');
  await page.goto(confirm);
  await expect(page).not.toHaveURL(/#/); // the token does not stay in the address bar
  await page.getByRole('button', { name: /Confirm/ }).click();
  await expect(page.getByText(/confirmed/i).first()).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  await other.goto('/forgot-password');
  await other.getByLabel('Email').fill(email);
  await other.getByRole('button').last().click();
  const reset = await link(other, email, 'reset-password');
  await other.goto(reset);
  await other.getByLabel(/password/i).first().fill(newPassword);
  await other.getByRole('button').last().click();
  await expect(other.getByText(/password (has been |was )?(changed|reset|updated)/i).first()).toBeVisible();

  // The reset ended the session that was signed in.
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/login/, { timeout: 15_000 });

  const login = async (password: string) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /Sign in/ }).click();
  };
  await login(oldPassword);
  await expect(page.getByText(/invalid email or password/i)).toBeVisible();
  await login(newPassword);
  await expect(page).toHaveURL(/dashboard/);

  // Used links are refused.
  await other.goto('about:blank');
  await other.goto(reset);
  await other.getByLabel(/password/i).first().fill('third-e2e-password-3');
  await other.getByRole('button').last().click();
  await expect(other.getByText(/expired|already|invalid|no longer/i).first()).toBeVisible();
});
