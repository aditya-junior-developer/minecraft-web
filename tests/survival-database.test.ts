import { afterEach, describe, expect, it } from 'vitest';
import { StrataDatabase } from '../server/db';
import { addItem, createSurvivalState } from '../shared/survival';
import { ITEM } from '../shared/items';
import { TerrainGenerator } from '../shared/worldgen';

const databases: StrataDatabase[] = [];
afterEach(async () => { await Promise.all(databases.splice(0).map((database) => database.close())); });

describe('survival SQL persistence', () => {
  it('round-trips stats, durability, and sparse inventory slots', async () => {
    const database = new StrataDatabase();
    databases.push(database);
    await database.init();
    const spawn = new TerrainGenerator('survival-database').getSpawn();
    const player = await database.createPlayer('10000000-0000-4000-8000-000000000010', 'Survivor', spawn, 'survival');
    const state = await database.getSurvival(player.id);
    expect(state.health).toBe(20);
    addItem(state, ITEM.OAK_PICKAXE, 1);
    state.inventory[7] = { item: ITEM.BREAD, count: 3 };
    state.health = 18.5;
    state.hunger = 19.25;
    state.deaths = 2;
    state.kills = 4;
    state.playtimeSeconds = 90;
    await database.saveSurvival(player.id, state);
    const loaded = await database.getSurvival(player.id);
    expect(loaded.health).toBe(18.5);
    expect(loaded.hunger).toBe(19.25);
    expect(loaded.deaths).toBe(2);
    expect(loaded.kills).toBe(4);
    expect(loaded.playtimeSeconds).toBe(90);
    expect(loaded.inventory[7]).toMatchObject({ item: ITEM.BREAD, count: 3 });
    expect(loaded.inventory.some((stack) => stack?.item === ITEM.OAK_PICKAXE && stack.durability === 60)).toBe(true);
    const reloadedPlayer = await database.getPlayer(player.id);
    expect(reloadedPlayer?.gameMode).toBe('survival');
  });

  it('creates a fresh state without sharing inventory arrays between players', async () => {
    const first = createSurvivalState();
    const second = createSurvivalState();
    first.inventory[0]!.count = 1;
    expect(second.inventory[0]?.count).toBe(8);
  });
});
