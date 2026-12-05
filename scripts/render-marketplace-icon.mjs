import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';

// Rasterize the repo-native brand SVG; this does not modify a product screenshot.
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 144, height: 144 }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0}</style>${await readFile('artifacts/marketplace-media/acction-icon.svg', 'utf8')}`);
  await page.screenshot({ path: 'artifacts/marketplace-media/acction-icon.png', omitBackground: true });
} finally { await browser.close(); }
