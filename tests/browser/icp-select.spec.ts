import {test,expect} from '@playwright/test';
test('rounded ICP dropdown supports selection keyboard dismissal and outside clicks',async({page})=>{
 await page.goto('/');const combo=page.getByRole('combobox',{name:'Primary ICP',exact:true});
 await combo.click();await expect(combo).toHaveAttribute('aria-expanded','true');await expect(page.locator('.icp-select-popup')).toHaveCSS('border-radius','20px');
 await expect(page.getByRole('option',{name:'Primary ICP',exact:true})).toHaveAttribute('aria-selected','true');
 await page.getByRole('option',{name:'Manufacturing',exact:true}).click();await expect(combo).toHaveText('Manufacturing');await expect(page.getByRole('listbox')).toHaveCount(0);
 await combo.press('ArrowDown');await combo.press('End');await combo.press('Enter');await expect(combo).toHaveText('Tech Infrastructure');
 await combo.press('Enter');await combo.press('Home');await combo.press('Escape');await expect(combo).toHaveText('Tech Infrastructure');await expect(combo).toBeFocused();
 await combo.click();await page.getByRole('textbox',{name:'Ask your signal analyst'}).click();await expect(page.getByRole('listbox')).toHaveCount(0);
 await combo.click();await combo.press('Tab');await expect(page.getByRole('listbox')).toHaveCount(0);
 await page.setViewportSize({width:390,height:844});await combo.click();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/rounded-icp-menu.png',fullPage:true});
});
