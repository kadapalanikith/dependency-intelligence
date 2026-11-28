import { expect, test } from '@playwright/test';

test('dashboard requires authentication', async ({ page }) => {
  await page.goto('/dashboard/dependencies');
  await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fdependencies/);
});

test('new user journey: register → organization → project → dependency → service', async ({ page }) => {
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E User');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a-very-long-e2e-password');
  await page.getByRole('button', { name: 'Create account' }).click();

  await expect(page.getByRole('heading', { name: 'Create your organization' })).toBeVisible();
  await page.getByLabel('Organization name').fill('E2E Org');
  await page.getByRole('button', { name: 'Create organization' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  // Overview must render real (empty) data for a new organization, not stay in a loading state.
  await expect(page.getByText('No projects yet')).toBeVisible();

  await page.getByRole('link', { name: 'Projects', exact: true }).click();
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Name').fill('Checkout');
  await page.getByRole('button', { name: 'Create project' }).click();
  await expect(page.getByRole('link', { name: 'Checkout' })).toBeVisible();

  await page.getByRole('link', { name: 'Dependencies', exact: true }).click();
  await page.getByRole('button', { name: 'Register dependency' }).click();
  await page.getByLabel('Package name').fill('lodash');
  await page.getByLabel('Installed version').fill('4.17.20');
  await page.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByRole('link', { name: 'lodash' })).toBeVisible();

  await page.getByRole('link', { name: 'Monitoring', exact: true }).click();
  await page.getByRole('button', { name: 'Register service' }).click();
  await page.getByLabel('Name').fill('Metadata probe');
  await page.getByLabel('Health endpoint').fill('http://169.254.169.254/latest/meta-data/');
  await page.getByRole('button', { name: 'Register service' }).last().click();
  await expect(page.getByRole('alert')).toContainText('Endpoint not allowed');

  await page.getByLabel('Name').fill('GitHub API');
  await page.getByLabel('Health endpoint').fill('https://api.github.com/zen');
  await page.getByRole('button', { name: 'Register service' }).last().click();
  await expect(page.getByRole('button', { name: 'GitHub API' })).toBeVisible();

  // The worker performs a real check shortly after registration.
  await page.getByRole('button', { name: 'GitHub API' }).click();
  await expect(page.getByText(/Checks passing|Latest check failed/)).toBeVisible({ timeout: 45_000 });
});

test('seeded sample org shows real ingested data', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@example.com');
  await page.getByLabel('Password').fill('demo-password-change-me');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await page.getByLabel('Organization').selectOption({ label: 'Sample Org (development data)' });
  await page.getByRole('link', { name: 'Vulnerabilities', exact: true }).click();
  await expect(page.getByText(/GHSA-/).first()).toBeVisible();
  await page.getByText(/GHSA-/).first().click();
  await expect(page.getByText(/Impact in your organization/)).toBeVisible();
});
