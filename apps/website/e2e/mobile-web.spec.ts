import { devices, expect, test } from '@playwright/test';

/**
 * Exercises the Expo app's web target (apps/mobile `expo export --platform web`) against the API.
 * Runs only when MOBILE_WEB_URL points at a served export whose origin is in the API's CORS_ORIGINS.
 */
const url = process.env.MOBILE_WEB_URL;
test.use({ ...devices['Pixel 7'], ...(url ? { baseURL: url } : {}) });

test('mobile app signs in and shows real data', async ({ page }) => {
  test.skip(!url, 'MOBILE_WEB_URL not set');
  await page.goto('/');
  await page.getByLabel('Email').fill('demo@example.com');
  await page.getByLabel('Password').fill('demo-password-change-me');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Needs attention')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('tab', { name: /Security/ }).click();
  // Inactive tab screens stay mounted; Security rows are named "package@version advisory · …".
  const finding = page.getByRole('button', { name: /^[@\w./-]+@[\w.+-]+ (MALICIOUS · )?GHSA-/ }).first();
  await expect(finding).toBeVisible();
  await finding.click();
  await expect(page.getByText(/impact \(/i)).toBeVisible();
});
