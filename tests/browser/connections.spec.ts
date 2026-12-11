import { test, expect } from '@playwright/test';

test('connections use compact cards with accessible info tooltips and no preview key inputs', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Connections and setup' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: 'API keys', exact: true })).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'People Data Labs', exact: true })).toBeVisible();
  await expect(dialog.getByRole('switch', { name: 'Use People Data Labs' })).toBeDisabled();
  await expect(dialog.getByRole('switch', { name: 'Use HubSpot', exact: true })).toBeDisabled();
  await expect(dialog.getByLabel('PDL API key', { exact: true })).toHaveCount(0);
  await expect(dialog.getByLabel('HubSpot service key', { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole('tooltip')).toHaveCount(0);
  const info = dialog.getByRole('button', { name: 'About Worldwide company discovery', exact: true });
  await info.focus();
  await expect(dialog.getByRole('tooltip')).toContainText('Worldwide company discovery adds profiles');
  await info.press('Escape');
  await expect(dialog.getByRole('tooltip')).toHaveCount(0);
  await dialog.getByRole('heading', { name: 'API keys', exact: true }).click();
  await dialog.getByRole('button', { name: 'About Confluence Playbook', exact: true }).hover();
  await expect(dialog.getByRole('tooltip')).toContainText('Only extracted rules');
  await page.mouse.move(1, 1);
  await expect(dialog.getByRole('tooltip')).toHaveCount(0);
  await dialog.getByRole('heading', { name: 'API keys', exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: 'test-results/connections-settings.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await dialog.getByRole('heading', { name: 'API keys', exact: true }).scrollIntoViewIfNeeded();
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/connections-mobile.png', fullPage: true });
});

test('saved connections retain their status and display checked read-only switches in preview', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('acction-preview-v2') ?? 'null') ?? { companies: [], contacts: [], signals: [], reviews: [], issueBindings: {}, knowledge: { pages: [], rules: [], warnings: [], bytes: 0, indexedAt: '' } };
    state.discovery = { connected: true, dailyCap: 25 };
    state.hubspot = { connected: true, portalId: '123' };
    localStorage.setItem('acction-preview-v2', JSON.stringify(state));
  });
  await page.reload(); await page.getByRole('button', { name: 'Connections and setup' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('switch', { name: 'Use People Data Labs' })).toHaveAttribute('aria-checked', 'true');
  await expect(dialog.getByRole('switch', { name: 'Use People Data Labs' })).toBeDisabled();
  await expect(dialog).toContainText('Secret saved');
  await expect(dialog.getByRole('switch', { name: 'Use HubSpot', exact: true })).toHaveAttribute('aria-checked', 'true');
});
