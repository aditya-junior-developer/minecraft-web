import { afterEach, describe, expect, it } from 'vitest';
import { StrataDatabase } from '../server/db';
import { WorldAuthority } from '../server/world';
import { TerrainGenerator } from '../shared/worldgen';
import type { WorldInfo } from '../shared/protocol';

const databases: StrataDatabase[] = [];
afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe('PostgreSQL persistence', () => {
  it('stores player state, air edits, and chat in real SQL tables', async () => {
    const database = new StrataDatabase();
    databases.push(database);
    await database.init();
    const spawn = new TerrainGenerator('database-test').getSpawn();
    const info: WorldInfo = { id: 'test-world', name: 'Test', seed: 'database-test', spawn };
    await database.ensureWorld(info);
    const player = await database.createPlayer('10000000-0000-4000-8000-000000000001', 'Tester', spawn);
    expect(player.name).toBe('Tester');
    await database.saveBlockEdit(info.id, 4, 20, 4, 0);
    await database.saveBlockEdit(info.id, 4, 20, 4, 21);
    const edits = await database.getBlockEdits(info.id, 0, 0);
    expect(edits).toHaveLength(1);
    expect(edits[0]).toMatchObject({ block_x: 4, block_y: 20, block_z: 4, block_id: 21 });
    await database.saveChatMessage('10000000-0000-4000-8000-000000000002', info.id, player.id, 'Hello world');
    const chat = await database.getRecentChat(info.id);
    expect(chat[0]).toMatchObject({ name: 'Tester', message: 'Hello world' });
  });

  it('reapplies persisted edits when a chunk is loaded', async () => {
    const database = new StrataDatabase();
    databases.push(database);
    await database.init();
    const spawn = new TerrainGenerator('chunk-reload').getSpawn();
    const info: WorldInfo = { id: 'reload-world', name: 'Reload', seed: 'chunk-reload', spawn };
    const world = new WorldAuthority(info, database);
    await world.init();
    await world.setBlock(1, 20, 1, 3);
    await world.setBlock(1, 20, 1, 0);
    const reloaded = new WorldAuthority(info, database);
    expect(await reloaded.getBlock(1, 20, 1)).toBe(0);
  });
});
