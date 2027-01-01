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
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => {
    localStorage.removeItem('voxel-world-save-v1');
    HTMLCanvasElement.prototype.requestPointerLock = function () {
      return Promise.reject(new Error('Pointer lock blocked for sandbox smoke test'));
    };
  });
  await page.goto(process.env.STRATA_URL ?? 'http://127.0.0.1:5173/', { waitUntil: 'domcontentloaded', timeout: 45_000 });
  await page.locator('.new-world-button').click();
  await page.waitForSelector('.game-canvas', { timeout: 45_000 });
  await page.waitForSelector('.hud', { timeout: 45_000 });
  await page.waitForSelector('[data-testid="dimension-status"]', { timeout: 15_000 });

  const openCommands = async () => {
    if (!await page.locator('.command-console').count()) {
      await page.locator('.hud-actions button').filter({ hasText: 'Commands' }).click();
      await page.waitForSelector('.command-console');
    }
  };
  const closeCommands = async () => {
    if (await page.locator('.command-console').count()) {
      await page.locator('.command-console .close-button').click();
      await page.waitForFunction(() => !document.querySelector('.command-console'));
    }
  };
  const command = async (text, expected) => {
    await openCommands();
    const input = page.locator('.command-form input');
    await input.fill(text);
    await input.press('Enter');
    await page.waitForFunction(({ text, expected }) => {
      const lines = document.querySelectorAll('.command-line');
      const last = lines[lines.length - 1];
      return last?.querySelector('.command-entry')?.textContent?.includes(text)
        && last?.querySelector('.command-response')?.textContent?.includes(expected);
    }, { text, expected }, { timeout: 10_000 });
  };
  const waitDimension = async (name) => {
    await page.waitForFunction((name) => document.querySelector('[data-testid="dimension-status"]')?.textContent?.includes(name), name, { timeout: 20_000 });
  };
  const portalPosition = async (dimension, id) => page.evaluate(({ dimension, id }) => {
    const save = JSON.parse(localStorage.getItem('voxel-world-save-v1') ?? '{}');
    const edits = save.dimensions?.[dimension]?.edits ?? save.edits ?? [];
    const edit = edits.find((candidate) => candidate.id === id);
    return edit ? { x: edit.x + 0.5, y: edit.y, z: edit.z + 0.5 } : null;
  }, { dimension, id });
  const enterPortal = async (dimension, id, destination) => {
    const position = await portalPosition(dimension, id);
    if (!position) throw new Error(`No ${dimension} portal block ${id} was saved`);
    await command(`/tp ${position.x} ${position.y} ${position.z}`, 'Teleported');
    await closeCommands();
    await waitDimension(destination);
  };

  // Real chest and furnace interactions through canvas right-click and panels.
  await command('/give stone 4', 'Gave 4');
  await command('/setblock 0 23 -3 38', 'Set ');
  await command('/look 0 0', 'View set');
  await closeCommands();
  await page.evaluate(() => document.querySelector('.game-canvas')?.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })));
  await page.waitForSelector('.container-panel', { timeout: 10_000 });
  await page.locator('[data-container="backpack"] .container-item').filter({ hasText: 'Stone' }).click();
  await page.waitForSelector('[data-container="chest"] .container-item');
  await page.locator('[data-container="chest"] .container-item').filter({ hasText: 'Stone' }).click();
  await page.locator('.container-panel .close-button').click();
  await command('/give "raw beef"', 'Gave 1');
  await command('/give coal', 'Gave 1');
  await command('/setblock 0 23 -3 16', 'Set ');
  await command('/look 0 0', 'View set');
  await closeCommands();
  await page.evaluate(() => document.querySelector('.game-canvas')?.dispatchEvent(new MouseEvent('mousedown', { button: 2, bubbles: true })));
  await page.waitForSelector('[data-container="furnace-status"]', { timeout: 10_000 });
  const rawRow = page.locator('[data-container="load"] .container-item').filter({ hasText: 'Raw Beef' });
  await rawRow.locator('button').filter({ hasText: 'Input' }).click();
  const coalRow = page.locator('[data-container="load"] .container-item').filter({ hasText: 'Coal' });
  await coalRow.locator('button').filter({ hasText: 'Fuel' }).click();
  await page.waitForFunction(() => !document.querySelector('.collect-button')?.hasAttribute('disabled'), undefined, { timeout: 12_000 });
  await page.locator('.collect-button').click();
  if (!(await page.locator('[data-container="furnace-status"]').textContent())?.includes('Cooked Beef')) {
    // The output slot clears on collection; the backpack load list must show it.
    if (!(await page.locator('[data-container="load"]').textContent())?.includes('Cooked Beef')) throw new Error('Furnace did not produce cooked beef');
  }
  await page.locator('.container-panel .close-button').click();

  await command('/quality ultra', 'Graphics quality set to ultra');
  await waitDimension('ultra');
  await command('/quality low', 'Graphics quality set to low');
  await command('/perspective', 'View: third');
  await waitDimension('third view');
  await command('/summon Cow', 'Summoned Cow');
  await command('/give "iron pickaxe"', 'Gave 1');
  await command('/give iron_helmet', 'Gave 1');
  await command('/portal nether lit', 'Nether portal ignited');
  await enterPortal('overworld', 24, 'The Nether');
  const netherSave = await page.evaluate(() => JSON.parse(localStorage.getItem('voxel-world-save-v1') ?? '{}'));
  if (netherSave.dimension !== 'nether' || !netherSave.dimensions?.overworld || !netherSave.dimensions?.nether) {
    throw new Error('Dimension positions/edits were not saved independently');
  }
  await enterPortal('nether', 24, 'Overworld');
  await command('/portal end lit', 'End portal ignited');
  await enterPortal('overworld', 25, 'The End');
  await enterPortal('end', 25, 'Overworld');

  await command('/gamemode survival', 'Game mode set to survival');
  await command('/difficulty peaceful', 'Difficulty set to peaceful');
  await closeCommands();
  await page.locator('.hud-actions button').first().click();
  await page.waitForSelector('.inventory-panel .inventory-grid');
  const inventoryText = await page.locator('.inventory-panel').textContent();
  if (!inventoryText?.includes('Iron Pickaxe') || !inventoryText?.includes('Iron Helmet')) throw new Error('Expanded items are missing from inventory');
  await page.locator('.equip-button').first().click();
  await page.locator('.inventory-panel .close-button').click();
  await waitDimension('Armor 2');

  await command('/setblock 2 30 2 78', 'Set ');
  await closeCommands();
  await page.waitForTimeout(16_500);
  await command('/save', 'World saved');
  const crop = await page.evaluate(() => {
    const save = JSON.parse(localStorage.getItem('voxel-world-save-v1') ?? '{}');
    return save.dimensions?.overworld?.edits?.find((edit) => edit.x === 2 && edit.y === 30 && edit.z === 2);
  });
  if (!crop || crop.id <= 78) throw new Error(`Crop did not grow: ${JSON.stringify(crop)}`);
  await page.screenshot({ path: 'test-results/voxel-sandbox.png' });
  if (errors.length) throw new Error(`Browser console errors: ${errors.join(' | ')}`);
  console.log('Voxel World sandbox browser smoke passed: graphics, perspectives, summoning, items/armor, two-way Nether/End portals, dimension saves, and crop growth.');
} finally {
  await browser.close();
}
