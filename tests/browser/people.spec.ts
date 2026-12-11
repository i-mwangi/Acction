import { test, expect } from '@playwright/test';

test('real stored buyer fields and website icons appear; enrichment requires explicit credit confirmation', async ({ page }) => {
  await page.route('https://www.google.com/s2/favicons?**', route => route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><rect width="24" height="24" fill="red"/></svg>' }));
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('acction-preview-v2', JSON.stringify({ companies:[{companyId:'real1',name:'Stored Buyer Company',domain:'company.com',vertical:'Unclassified',isSampleData:false}],contacts:[{contactId:'pdl-person:1',companyId:'real1',name:'Stored Buyer',title:'Plant Manager',email:'buyer@company.com',phone:'+12025550123',linkedin:'https://linkedin.com/in/stored-buyer',emailVerified:false,phoneVerified:false,isSampleData:false,enrichmentSource:{provider:'People Data Labs',recordId:'1',retrievedAt:'2026-12-11'}}],signals:[],reviews:[],issueBindings:{},knowledge:{pages:[],rules:[],bytes:0,warnings:[]} })));
  await page.reload();await page.getByRole('button',{name:/^(Leads|Prospects)$/}).click();
  const row=page.getByRole('row').filter({hasText:'Stored Buyer Company'});
  await expect(row).toContainText('Stored Buyer');await expect(row).toContainText('Plant Manager');await expect(row).toContainText('buyer@company.com');await expect(row).toContainText('+12025550123');
  await expect(row.getByRole('link',{name:'LinkedIn',exact:false})).toHaveAttribute('href','https://linkedin.com/in/stored-buyer');
  const logo=row.getByRole('img',{name:'Stored Buyer Company website icon'});await expect(logo).toBeVisible();await expect.poll(()=>logo.evaluate((i:HTMLImageElement)=>i.complete && i.naturalWidth>0)).toBe(true);
  await row.getByRole('checkbox').check();await page.getByRole('button',{name:'Enrich…',exact:true}).click();const dialog=page.getByRole('dialog');await expect(dialog).toContainText('may consume PDL Person Search credits');await expect(dialog.getByRole('button',{name:/Enrich 1 companies using PDL credits/})).toBeVisible();
  await dialog.getByRole('button',{name:/Enrich 1 companies using PDL credits/}).click();await expect(dialog.getByRole('alert')).toContainText('requires the installed Forge app');
});

test('website icon failures fall back to company initials',async({page})=>{
 await page.route('https://www.google.com/s2/favicons?**',route=>route.abort());await page.goto('/');await page.evaluate(()=>localStorage.setItem('acction-preview-v2',JSON.stringify({companies:[{companyId:'c',name:'Logo Fallback',domain:'company.com',vertical:'Unclassified',isSampleData:false}],contacts:[],signals:[],reviews:[],issueBindings:{},knowledge:{pages:[],rules:[],bytes:0,warnings:[]}})));await page.reload();await page.getByRole('button',{name:/^(Leads|Prospects)$/}).click();await expect(page.locator('.company-table-avatar')).toHaveText('LF');
});
