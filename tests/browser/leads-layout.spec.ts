import { test, expect } from '@playwright/test';

test('Leads uses compact contact columns and keeps evidence and explanations accessible', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.clock.setFixedTime(new Date('2026-12-05T09:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: /Try a sample/ }).click();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await expect(page.getByRole('columnheader', { name: 'Fit score', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Confidence', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await expect(page.getByRole('columnheader', { name: 'Confidence', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Simulate Incoming Signal/ })).toBeVisible();
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
  await page.locator('.leads-help > summary').first().click();
  await expect(page.getByText('Find the person. Understand the timing. Read the proof.', { exact: true })).toBeVisible();
  await page.locator('.leads-help > summary').first().click();
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'test-results/leads-layout.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
