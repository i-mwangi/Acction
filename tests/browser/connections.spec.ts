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

test('settings sidebar search and hidden-scrollbar content stay usable',async({page})=>{
 await page.setViewportSize({width:1920,height:1080});await page.goto('/');await page.getByRole('button',{name:'Connections and setup',exact:true}).click();
 const dialog=page.getByRole('dialog'),content=page.getByRole('region',{name:'Connection settings',exact:true});
 await expect(dialog).toHaveCSS('border-radius','28px');await expect(dialog).toHaveCSS('overflow','hidden');await expect(content).toHaveCSS('scrollbar-width','none');
 expect(await content.evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);await content.press('End');await expect.poll(()=>content.evaluate(el=>el.scrollTop)).toBeGreaterThan(0);await content.press('Home');
 const nav=page.getByRole('navigation',{name:'Connection settings sections',exact:true});await nav.getByRole('button',{name:'Workspace integrations',exact:true}).click();
 await expect(page.locator('.connections-page-title')).toHaveText('Workspace integrations');await expect(dialog.getByRole('heading',{name:'People Data Labs',exact:true})).toHaveCount(0);
 await page.getByRole('textbox',{name:'Search connection settings'}).fill('Slack');await expect(dialog.getByText('Slack',{exact:true})).toBeVisible();await expect(dialog.getByText('Granola',{exact:true})).toHaveCount(0);
 await page.getByRole('textbox',{name:'Search connection settings'}).fill('no-such-setting');await expect(dialog.getByRole('status')).toContainText('No settings match');
 await nav.getByRole('button',{name:'API keys',exact:true}).click();await expect(page.getByRole('textbox',{name:'Search connection settings'})).toHaveValue('');await expect(dialog.getByRole('heading',{name:'People Data Labs',exact:true})).toBeVisible();
 await page.setViewportSize({width:390,height:844});expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);await expect(content).toHaveCSS('scrollbar-width','none');await page.getByRole('button',{name:'Close dialog',exact:true}).click();await expect(dialog).not.toBeVisible();
});
