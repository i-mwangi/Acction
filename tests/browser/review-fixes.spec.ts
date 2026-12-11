import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-10T09:00:00Z'));
  await page.route('**/spending/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('**/loans/**', route => route.fulfill({ json: [] }));
  await page.route('**/permits/**', route => route.fulfill({ json: [] }));
});

test('uploaded library, draft edits and original download survive navigation and reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Knowledge Base/ }).click();
  const content = 'Target industries: Manufacturing\nCompany sizes: 51-200\nBuyer roles: Plant Manager';
  await page.getByLabel('Upload files', { exact: true }).setInputFiles({ name: 'Sales Playbook.md', mimeType: 'text/markdown', buffer: Buffer.from(content) });
  await expect(page.getByText('Sales Playbook.md', { exact: true })).toBeVisible();
  await page.getByLabel('Buyer roles', { exact: true }).fill('Chief Operating Officer');
  await expect(page.getByRole('status')).toContainText('Library saved in this browser');
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: /Knowledge Base/ }).click();
  await expect(page.getByText('Sales Playbook.md', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Buyer roles', { exact: true })).toHaveValue('Chief Operating Officer');
  await page.reload();
  await page.getByRole('button', { name: /Knowledge Base/ }).click();
  await expect(page.getByText('Sales Playbook.md', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Playbook notes')).toHaveValue(content);
  await expect(page.getByLabel('Buyer roles', { exact: true })).toHaveValue('Chief Operating Officer');
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Sales Playbook.md' }).click({ force: true });
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('Sales Playbook.md');
  const stream = await download.createReadStream();
  const chunks: Buffer[] = []; for await (const chunk of stream!) chunks.push(Buffer.from(chunk));
  expect(Buffer.concat(chunks).toString()).toBe(content);
  await page.getByRole('button', { name: 'Remove Sales Playbook.md' }).click({ force: true });
  await expect(page.getByRole('status')).toContainText('Library saved in this browser');
  await page.reload(); await page.getByRole('button', { name: /Knowledge Base/ }).click();
  await expect(page.getByText('Sales Playbook.md', { exact: true })).toHaveCount(0);
});

test('failed public checks show errors, retry succeeds, and permit linking requires reviewed buyer', async ({ page }) => {
  await page.route('**/spending/**', route => route.fulfill({ status: 503, json: { error: 'offline' } }));
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('acction-preview-v2', JSON.stringify({ companies: [{ companyId: 'buyer', name: 'Actual Foods', vertical: 'Manufacturing', isSampleData: false }], signals: [], contacts: [], reviews: [], issueBindings: {}, knowledge: { pages: [], rules: [{ key: 'industries', values: ['Manufacturing'], pageId: 'confirmed-icp', pageTitle: 'Confirmed ICP', isSampleData: false }], bytes: 0, indexedAt: '2026-12-10', warnings: [] }, permitCandidates: [{ permitId: 'PERMIT123', contractorName: 'Installer LLC', date: '2026-12-09', title: 'Expansion refrigeration permit', sourceUrl: 'https://abc.austintexas.gov/permit/123' }] })));
  await page.reload();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await page.locator('.leads-help > summary').first().click();
  const checks = page.getByRole('region', { name: 'Public record checks' });
  // Named sections with headings are exposed as regions.
  await expect(checks.getByRole('alert')).toContainText('US contract awards unavailable');
  await page.route('**/spending/**', route => route.fulfill({ json: { results: [] } }));
  await checks.getByRole('button', { name: 'Check public records / retry' }).click();
  await expect(checks).toContainText('Last successful check: 2026-12-10');
  await expect(checks.getByRole('alert')).toHaveCount(0);
  await page.locator('.leads-help > summary').first().click();
  const inbox = page.getByRole('region', { name: 'Permit evidence inbox' });
  await expect(inbox).toContainText('Contractor: Installer LLC');
  await expect(inbox.getByRole('button', { name: 'Link permit evidence' })).toBeDisabled();
  await inbox.getByLabel('Buyer for PERMIT123').selectOption('buyer');
  await expect(inbox.getByRole('button', { name: 'Link permit evidence' })).toBeDisabled();
  await inbox.getByRole('checkbox').check();
  await inbox.getByRole('button', { name: 'Link permit evidence' }).click();
  await expect(inbox).toHaveCount(0);
  await page.getByRole('button', { name: 'Actual Foods', exact: true }).click();
  await page.getByRole('tab', { name: 'Signals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Expansion refrigeration permit', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Draft Signal-Grounded Email' })).toBeDisabled();
});

test('a delayed public refresh preserves a lead added while the requests are running', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let started!: () => void;
  const requestStarted = new Promise<void>(resolve => { started = resolve; });
  await page.route('**/spending/**', async route => {
    started(); await gate;
    await route.fulfill({ json: { results: [{ 'Award ID': 'NEW123', 'Recipient Name': 'Public Award Recipient', 'Start Date': '2026-12-09', generated_internal_id: 'NEW123', Description: 'Equipment contract' }] } });
  });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('acction-preview-v2', JSON.stringify({ companies: [], signals: [], contacts: [], reviews: [], issueBindings: {}, knowledge: { pages: [], rules: [{ key: 'industries', values: ['Manufacturing'], pageId: 'confirmed-icp', pageTitle: 'Confirmed ICP', isSampleData: false }], bytes: 0, indexedAt: '2026-12-10', warnings: [] } })));
  await page.reload(); await requestStarted;
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await page.getByRole('button', { name: 'Add lead', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Company', exact: true }).fill('Concurrent Buyer');
  await dialog.getByRole('textbox', { name: 'Company domain' }).fill('concurrent.test');
  await dialog.getByRole('textbox', { name: 'Person', exact: true }).fill('Pat Lee');
  await dialog.getByRole('textbox', { name: 'Job title' }).fill('COO');
  await dialog.getByRole('textbox', { name: 'Work email' }).fill('pat@concurrent.test');
  await dialog.getByRole('button', { name: 'Add lead', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  release();
  await expect(page.getByRole('button', { name: 'Public Award Recipient', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Concurrent Buyer', exact: true })).toBeVisible();
  await page.reload(); await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await expect(page.getByRole('button', { name: 'Concurrent Buyer', exact: true })).toBeVisible();
});
