import { fileURLToPath } from 'node:url';
import chromium from '@sparticuz/chromium';
import { chromium as playwright } from 'playwright';

// The npm package includes the runtime libraries needed by its headless shell.
// Extract them explicitly when running outside Amazon Linux 2023.
const chromiumEntry = import.meta.resolve('@sparticuz/chromium');
const { inflate } = await import(new URL('./lambdafs.js', chromiumEntry).href);
await inflate(fileURLToPath(new URL('../bin/al2023.tar.br', chromiumEntry)));
process.env.LD_LIBRARY_PATH = [`/tmp/al2023/lib`, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

const browser = await playwright.launch({
  executablePath: await chromium.executablePath(),
  args: [...chromium.args, '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  headless: true,
});

try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await page.addInitScript(() => {
    localStorage.setItem('strata-preferences', JSON.stringify({ quality: 'low', renderDistance: 2 }));
    // Force the iframe-safe fallback so this test covers pointer-lock rejection too.
    HTMLCanvasElement.prototype.requestPointerLock = function () { return Promise.reject(new Error('Pointer lock blocked for smoke test')); };
  });
  await page.goto(process.env.STRATA_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'networkidle', timeout: 45_000 });
  await page.waitForFunction(() => {
    const button = document.querySelector('.enter-button');
    return button && !button.disabled;
  }, { timeout: 45_000 });
  await page.evaluate(() => document.querySelector('.enter-button').click());
  await page.waitForSelector('.game-header', { timeout: 15_000 });
  await page.waitForSelector('.fallback-hint', { timeout: 15_000 });
  await page.waitForTimeout(1200);
  if (await page.locator('canvas.game-canvas').count() !== 1) throw new Error('WebGL canvas missing');
  await page.screenshot({ path: 'test-results/strata-smoke.png' });

  // Exercise the real mode and crafting UI, not just the shared rule functions.
  await page.locator('.header-actions .icon-button').click();
  await page.locator('.settings-panel .segmented button').filter({ hasText: 'survival' }).click();
  await page.waitForFunction(() => document.querySelector('.settings-panel .segmented button.active')?.textContent === 'survival');
  await page.locator('.settings-panel .close-button').click();
  await page.locator('.header-actions .text-button').nth(1).click();
  await page.waitForSelector('.survival-inventory', { timeout: 15_000 });
  if (await page.locator('.survival-inventory .inventory-slot').count() !== 36) throw new Error('Survival inventory does not have 36 slots');
  await page.locator('.recipe-row[data-recipe="sticks"] button').click();
  await page.waitForFunction(() => document.querySelectorAll('.hotbar-slot')[2]?.querySelector('.slot-count')?.textContent === '4', { timeout: 15_000 });
  await page.screenshot({ path: 'test-results/strata-survival.png' });
  await page.locator('.inventory-panel .close-button').click();
  await page.locator('.header-actions .icon-button').click();
  await page.locator('.settings-panel .segmented button').filter({ hasText: 'creative' }).click();
  await page.waitForFunction(() => document.querySelector('.settings-panel .segmented button.active')?.textContent === 'creative');
  await page.locator('.settings-panel .close-button').click();
  await page.waitForFunction(() => document.querySelector('.selected-block-name')?.textContent?.includes('Meadow Grass'), { timeout: 15_000 });
  if (errors.length) throw new Error(`Browser console errors: ${errors.join(' | ')}`);
  console.log('Strata browser smoke test passed: WebGL, pointer-lock fallback, survival/crafting, 36-slot inventory, creative mode round-trip, and zero console errors.');
} finally {
  await browser.close();
}
