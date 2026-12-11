import { test, expect } from '@playwright/test';

test('enriched company links and provenance appear on the profile without invented contacts or buying evidence', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('acction-preview-v2', JSON.stringify({ companies: [{ companyId: 'pdl:1', name: 'Nairobi Foods', domain: 'nairobi-foods.test', website: 'https://nairobi-foods.test/about', linkedinUrl: 'https://linkedin.com/company/nairobi-foods', industry: 'food production', employeeCount: 100, description: 'Makes chilled food products', headquarters: 'Nairobi, Kenya', country: 'kenya', foundedYear: 2005, vertical: 'Unclassified', isSampleData: false, enrichmentSource: { provider: 'People Data Labs', recordId: '1', retrievedAt: '2026-12-10' } }], contacts: [], signals: [], reviews: [], issueBindings: {}, knowledge: { pages: [], rules: [{ key: 'industries', values: ['Food Production'], pageId: 'confirmed', pageTitle: 'Confirmed ICP', isSampleData: false }], bytes: 0, warnings: [], indexedAt: '2026-12-10' } })));
  await page.route('**/spending/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('**/loans/**', route => route.fulfill({ json: [] }));
  await page.route('**/permits/**', route => route.fulfill({ json: [] }));
  await page.reload();
  await page.getByRole('textbox', { name: 'Ask your signal analyst' }).fill('Find me 12 leads in my ICP');
  await page.getByRole('button', { name: 'Send command' }).click();
  await expect(page.getByRole('region', { name: 'Lead search results' })).toContainText('1 stored prospects match');
  await page.getByRole('button', { name: 'Nairobi Foods', exact: true }).click();
  const profile = page.getByRole('region', { name: 'Company enrichment' });
  await expect(profile.getByRole('link', { name: 'Website' })).toHaveAttribute('href', 'https://nairobi-foods.test/about');
  await expect(profile.getByRole('link', { name: 'Company LinkedIn' })).toHaveAttribute('href', 'https://linkedin.com/company/nairobi-foods');
  await expect(profile).toContainText('Nairobi, Kenya'); await expect(profile).toContainText('2005');
  await expect(profile).toContainText('People Data Labs');
  await expect(page.getByText('Makes chilled food products')).toBeVisible();
  await expect(page.getByText('Watchlist', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('A decision maker has not yet been identified.')).toBeVisible();
});

test('localhost connection settings never collect or save a discovery key', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'Connections and setup' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('region', { name: 'Worldwide company discovery', exact: true })).toBeVisible();
  await expect(dialog).toContainText('Connect in the installed Forge app');
  await expect(page.getByLabel('PDL API key')).toHaveCount(0);
});
