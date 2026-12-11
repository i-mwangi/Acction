import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  await page.route('**/spending/**', route => route.fulfill({ json: { results: [] } }));
  await page.route('**/loans/**', route => route.fulfill({ json: [] }));
  await page.route('**/permits/**', route => route.fulfill({ json: [] }));
  await page.clock.setFixedTime(new Date('2026-12-05T09:00:00Z'));
  await page.goto('/');
  await page.getByRole('button', { name: /Try a sample/ }).click();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await expect(page.getByRole('button', { name: 'Gorvelby Frozen Foods LLC' })).toBeVisible();
  await page.getByRole('button', { name: 'Add column', exact: true }).click();
});
test('live signal promotes account, persists reload, and opens an evidence-cited draft', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const row = page.getByRole('row').filter({ hasText: 'Gorvelby Frozen Foods LLC' });
  await expect(row.getByText('Watchlist', { exact: true })).toBeVisible();
  await expect(row.getByText('Low', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/command-center.png', fullPage: true });
  await row.getByRole('button', { name: 'Simulate Incoming Signal' }).click();
  await expect(row.getByText('Medium', { exact: true })).toBeVisible();
  await expect(row.getByText('Watchlist', { exact: true })).toHaveCount(0);
  await expect(row.getByText('Feb 3, 2027', { exact: false })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await expect(page.getByRole('button', { name: 'Simulate Incoming Signal' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Gorvelby Frozen Foods LLC' }).click();
  await page.getByRole('tab', { name: 'Signals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Chronological evidence timeline' })).toBeVisible();
  await page.getByRole('button', { name: 'Draft Signal-Grounded Email' }).click();
  const draft = page.getByRole('textbox', { name: 'Email draft with source citations' });
  await expect(draft).toHaveValue(/2026-12-05/);
  await expect(draft).toHaveValue(/https:\/\/records.example\/customs\/gorvelby-demo/);
  await expect(draft).toHaveValue(/Sample Data/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(errors).toEqual([]);
});
test('approve merge attaches held evidence; issue panel links correct company', async ({ page }) => {
  await page.getByRole('button', { name: /^(Tasks|Sequences)( \d+)?$/ }).click();
  await page.getByRole('button', { name: 'Approve merge' }).click();
  await expect(page.getByText('approved', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC' }).click();
  await page.getByRole('tab', { name: 'Signals', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Additional facility commissioning milestone', exact: true })).toBeVisible();
  await page.goto('/?surface=profile');
  await page.getByRole('button', { name: 'Farrowdene Foods Inc' }).click();
  await expect(page.getByRole('heading', { name: 'Farrowdene Foods Inc', exact: true })).toBeVisible();
});
test('reject merge leaves held record unattached', async ({ page }) => {
  await page.getByRole('button', { name: /^(Tasks|Sequences)( \d+)?$/ }).click();
  await page.getByRole('button', { name: 'Reject merge' }).click();
  await expect(page.getByText('rejected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^(Leads|Prospects)$/ }).click();
  await page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC' }).click();
  await expect(page.getByRole('heading', { name: 'Additional facility commissioning milestone', exact: true })).toHaveCount(0);
});
test('index changes recalculate context dimensions; calculator is interactive and ungated', async ({ page }) => {
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: /Knowledge Base/ }).click();
  await page.getByRole('button', { name: 'Clear index' }).click();
  await expect(page.getByText('No industries rule found', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Index Sample Pages' }).click();
  await expect(page.getByText('Context index cleared', { exact: false })).toHaveCount(0);
  await page.getByRole('tab', { name: '7-input team fit calculator' }).click();
  for (const choice of ['11–50', 'Series A', 'Founder-led', '$25K–$100K', 'Founder / CEO', 'Strong network']) await page.getByRole('button', { name: choice, exact: true }).click();
  await expect(page.locator('.big-score')).toContainText('90');
  await page.getByRole('button', { name: 'Low reply rates', exact: true }).click();
  await expect(page.locator('.big-score')).toContainText('92');
  await expect(page.getByText('Band S', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/fit-calculator.png', fullPage: true });
  await page.getByRole('button', { name: 'Reset selections' }).click();
  await expect(page.locator('.big-score')).toContainText('—');
});
test('small viewport keeps the page usable with a horizontally scrollable queue', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('heading', { name: /Leads 9 leads/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/mobile-command-center.png', fullPage: true });
});

test('Home command uses selected ICP and retains a recent conversation after reload', async ({ page }) => {
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await page.getByRole('combobox', { name: 'Primary ICP', exact: true }).click();
  await page.getByRole('option', { name: 'Fintech', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ask your signal analyst' }).fill('Find me 12 leads in my ICP');
  await page.getByRole('button', { name: 'Send command' }).click();
  await expect(page.getByRole('region', { name: 'Lead search results' })).toContainText('1 evidence-qualified prospect available in Fintech');
  await expect(page.getByRole('region', { name: 'Lead search results' })).toContainText('no additional accounts invented');
  await expect(page.getByRole('button', { name: 'Copperlane Payments', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC', exact: true })).toHaveCount(0);
  await page.getByText('Search results', { exact: true }).click();
  await page.getByRole('button', { name: 'Show all leads', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC', exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/home.png', fullPage: true });
  await page.reload();
  await expect(page.locator('.recent-list').getByRole('button', { name: 'Find me 12 leads in my ICP' })).toBeVisible();
  await page.locator('.recent-list').getByRole('button', { name: 'Find me 12 leads in my ICP' }).click();
  await expect(page.getByRole('region', { name: 'Lead search results' })).toBeVisible();
  await expect(page.getByText('Rovo opened separately', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Copperlane Payments', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Primary ICP', exact: true })).toHaveText('Fintech');
  await expect(page.locator('.command-answer')).toHaveCount(0);
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(page.locator('.command-answer')).toHaveCount(0);
});

test('legacy recent lead searches open stored leads without rerunning a search or showing a Home card', async ({ page }) => {
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('acction-preview-v2')!);
    state.recents = [{ prompt: 'Find me 12 leads from earlier', answer: 'Older saved response', date: '2026-12-04' }];
    localStorage.setItem('acction-preview-v2', JSON.stringify(state));
  });
  await page.reload();
  await page.getByRole('combobox', { name: 'Primary ICP', exact: true }).click();
  await page.getByRole('option', { name: 'Fintech', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ask your signal analyst' }).fill('Find me 12 leads in my ICP');
  await page.getByRole('button', { name: 'Send command' }).click();
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.locator('.command-answer')).toHaveCount(0);
  await page.locator('.recent-list').getByRole('button', { name: 'Find me 12 leads from earlier', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Leads 9 leads/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC', exact: true })).toBeVisible();
  await expect(page.getByRole('status')).toContainText('without running a new search');
  await expect(page.getByText('Rovo opened separately', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Home', exact: true }).click();
  await expect(page.locator('.command-answer')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('acction-preview-v2')!).recents.length)).toBe(2);
});

test('bulk selection creates a list and a draft sequence with enforced safeguards', async ({ page }) => {
  await page.getByRole('checkbox', { name: 'Select Sorrelwick Cold Storage LLC', exact: true }).check();
  await page.getByRole('button', { name: 'Add to list', exact: true }).click();
  await page.getByRole('textbox', { name: 'List name', exact: true }).fill('Priority buyers');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('combobox', { name: 'Filter by list' }).selectOption({ label: 'Priority buyers' });
  await expect(page.getByRole('row').filter({ hasText: 'Sorrelwick Cold Storage LLC' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Gorvelby Frozen Foods LLC' })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select Sorrelwick Cold Storage LLC', exact: true }).check();
  await page.getByRole('button', { name: 'Add to sequence', exact: true }).click();
  await page.getByRole('textbox', { name: 'Sequence name', exact: true }).fill('Commissioning outreach');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: /^(Tasks|Sequences)( \d+)?$/ }).click();
  await expect(page.getByRole('heading', { name: 'Commissioning outreach' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Automation for Commissioning outreach' })).toHaveValue('draft');
  await expect(page.getByRole('checkbox', { name: 'Enable sequence' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Auto-stop on reply' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Auto-stop on reply' })).toBeDisabled();
  await page.getByRole('button', { name: 'Record reply & stop' }).click();
  await expect(page.getByText('Stopped', { exact: true })).toBeVisible();
});

test('CSV import adds an unverified watchlist lead and CSV export downloads data', async ({ page }) => {
  const csv = 'company,domain,vertical,person,title,email,phone\nTest Forge Foods,test-forge.example,Manufacturing,Pat Demo,Plant Manager,pat@test-forge.example,+1-202-555-0100';
  await page.getByLabel('Import leads CSV').setInputFiles({ name: 'leads.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  const row = page.getByRole('row').filter({ hasText: 'Test Forge Foods' });
  await expect(row).toContainText('Watchlist');
  await expect(row).toContainText('Unverified');
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: /Export CSV/ }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('acction-prospects.csv');
  expect(await download.failure()).toBeNull();
});

test('deal outcomes feed sample attribution and remain separate from real outcomes', async ({ page }) => {
  await page.getByRole('button', { name: 'Sorrelwick Cold Storage LLC', exact: true }).click();
  await page.getByRole('button', { name: 'Closed Won', exact: true }).click();
  await expect(page.getByText('Closed Won recorded with a snapshot of its evidence.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Insights', exact: true }).click();
  await expect(page.locator('.outcome-row')).toContainText('Sorrelwick Cold Storage LLC');
  await expect(page.locator('.attribution-grid')).toContainText('100%');
  await expect(page.getByRole('button', { name: 'Apply to sample ICP' })).toBeDisabled();
  await page.getByRole('checkbox', { name: 'Sample outcomes only' }).uncheck();
  await expect(page.locator('.outcome-row')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Apply learned ICP weights' })).toBeDisabled();
});

test('Slack preview is downloadable and does not send a webhook', async ({ page }) => {
  const externalPosts: string[] = [];
  page.on('request', request => { if (request.method() === 'POST' && !request.url().startsWith('http://127.0.0.1')) externalPosts.push(request.url()); });
  await page.getByRole('button', { name: /^(Tasks|Sequences)( \d+)?$/ }).click();
  await page.getByRole('button', { name: 'Preview Slack digest' }).click();
  await expect(page.getByRole('dialog')).toContainText('No webhook has been called');
  await expect(page.getByRole('dialog').locator('pre')).toContainText('[Sample Data]');
  expect(externalPosts).toEqual([]);
});

test('lead validation errors stay visible inside the open dialog and can be corrected', async ({ page }) => {
  await page.getByRole('button', { name: 'Add lead', exact: false }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Company', exact: true }).fill('Check Foods');
  await dialog.getByRole('textbox', { name: 'Company domain', exact: true }).fill('not-a-domain');
  await dialog.getByRole('textbox', { name: 'Person', exact: true }).fill('Pat Demo');
  await dialog.getByRole('textbox', { name: 'Job title', exact: true }).fill('Plant Manager');
  await dialog.getByRole('textbox', { name: 'Work email', exact: true }).fill('pat@check-foods.example');
  await dialog.getByRole('button', { name: 'Add lead', exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('Enter a domain such as company.example');
  await dialog.getByRole('textbox', { name: 'Company domain', exact: true }).fill('check-foods.example');
  await dialog.getByRole('button', { name: 'Add lead', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Check Foods' })).toBeVisible();
});
