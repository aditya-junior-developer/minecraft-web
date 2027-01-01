import { fileURLToPath } from 'node:url';
import chromium from '@sparticuz/chromium';
import { chromium as playwright } from 'playwright';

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
    localStorage.removeItem('voxel-world-save-v1');
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      return Promise.reject(new Error('Pointer lock blocked for smoke test'));
    };
  });
  await page.goto(process.env.STRATA_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('.new-world-button').click();
  await page.waitForSelector('.game-canvas', { timeout: 45_000 });
  await page.waitForSelector('.hud', { timeout: 45_000 });
  await page.waitForFunction(() => document.querySelectorAll('.hotbar-slot').length === 9, { timeout: 45_000 });
  await page.waitForSelector('.fallback-hint', { timeout: 15_000 });
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/voxel-smoke.png' });

  // The first passive mob waits on the spawn plateau. Aim down at it and
  // verify that a real canvas click damages it and updates the HUD health bar.
  await page.evaluate(() => window.dispatchEvent(new MouseEvent('mousemove', { movementX: 0, movementY: 145 })));
  await page.waitForSelector('.mob-target', { timeout: 10_000 });
  const mobBefore = await page.locator('.mob-target').textContent();
  await page.evaluate(() => {
    const canvas = document.querySelector('.game-canvas');
    canvas?.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0, bubbles: true }));
  });
  await page.waitForFunction((previous) => {
    const target = document.querySelector('.mob-target');
    return target && target.textContent !== previous;
  }, mobBefore, { timeout: 5_000 });
  const combatMessage = await page.locator('.toast').textContent();
  if (!combatMessage?.includes('hit')) throw new Error('Mob hit did not produce combat feedback');
  await page.screenshot({ path: 'test-results/voxel-combat.png' });

  // Creative palette and crafting are available without any backend.
  await page.locator('.hud-actions button').first().click();
  await page.waitForSelector('.inventory-panel .block-palette');
  if (await page.locator('.inventory-panel .block-palette button').count() < 10) throw new Error('Creative block palette is incomplete');
  await page.locator('.recipe-row[data-recipe="planks"] button').click();
  await page.waitForSelector('.toast');
  await page.locator('.inventory-panel .close-button').click();

  // Survival mode exposes the 36-slot inventory and persisted mode state.
  await page.locator('.hud-actions button').nth(1).click();
  await page.locator('.settings-panel .segmented button').filter({ hasText: 'survival' }).click();
  await page.waitForFunction(() => document.querySelector('.settings-panel .segmented button.active')?.textContent?.toLowerCase() === 'survival');
  await page.locator('.settings-panel .close-button').click();
  await page.locator('.hud-actions button').first().click();
  await page.waitForSelector('.inventory-panel .inventory-grid');
  if (await page.locator('.inventory-panel .inventory-slot').count() !== 36) throw new Error('Survival inventory does not have 36 slots');
  await page.screenshot({ path: 'test-results/voxel-inventory.png' });
  await page.locator('.inventory-panel .close-button').click();

  // Rules and the command reference are available from the in-game HUD.
  await page.locator('.rules-action').click();
  await page.waitForSelector('.rules-panel');
  if (await page.locator('.rules-panel .rule-card').count() < 6) throw new Error('Rules panel is incomplete');
  if (await page.locator('.rules-panel .command-reference-row').count() < 20) throw new Error('Command reference is incomplete');
  await page.screenshot({ path: 'test-results/voxel-rules.png' });
  await page.locator('.rules-panel .close-button').click();

  // Execute real commands through the console, not just the parser.
  await page.locator('.hud-actions button').filter({ hasText: 'Commands' }).click();
  await page.waitForSelector('.command-console');
  const commandInput = page.locator('.command-form input');
  const runCommand = async (command, expected) => {
    await commandInput.fill(command);
    await commandInput.press('Enter');
    await page.waitForFunction((text) => document.querySelector('.command-output')?.textContent?.includes(text), expected, { timeout: 5_000 });
  };
  await runCommand('/help', '/give');
  await runCommand('/seed', 'Java seed');
  await runCommand('/give stone 4', 'Gave 4');
  await runCommand('/gamemode creative', 'Game mode set to creative');
  await runCommand('/gamemode survival', 'Game mode set to survival');
  await runCommand('/time set night', 'Time set complete');
  await runCommand('/weather rain', 'Weather set to rain');
  await runCommand('/setblock 0 40 0 stone', 'Set Stone at 0, 40, 0');
  await runCommand('/tp ~ ~ ~', 'Teleported to');
  await runCommand('/notacommand', 'Unknown command');
  await page.screenshot({ path: 'test-results/voxel-commands.png' });
  await page.locator('.command-console .close-button').click();
  await page.keyboard.press('/');
  await page.waitForSelector('.command-console');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.command-console'));

  const saved = await page.evaluate(() => Boolean(localStorage.getItem('voxel-world-save-v1')));
  if (!saved) throw new Error('Local world save was not created');
  if (errors.length) throw new Error(`Browser console errors: ${errors.join(' | ')}`);
  console.log('Voxel World browser smoke passed: terrain, lighting, HUD, mob hit/damage, creative palette, crafting, Survival inventory, rules, command execution, fallback look, and local save.');
} finally {
  await browser.close();
}
