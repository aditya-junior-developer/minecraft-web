import path from 'node:path';
import { StrataDatabase } from './db';
import { createGameServer } from './game';
import { WorldAuthority } from './world';
import { DEFAULT_WORLD_ID, DEFAULT_WORLD_SEED } from '../shared/constants';
import { TerrainGenerator } from '../shared/worldgen';

const port = Number(process.env.PORT ?? 3001);
const production = process.env.NODE_ENV === 'production';
const database = new StrataDatabase(process.env.DATA_DIR ?? './data');

await database.init();
const spawn = new TerrainGenerator(DEFAULT_WORLD_SEED).getSpawn();
const world = new WorldAuthority({
  id: DEFAULT_WORLD_ID,
  name: 'Origin',
  seed: DEFAULT_WORLD_SEED,
  spawn,
}, database);
await world.init();
const game = await createGameServer({
  database,
  world,
  production,
  distDir: path.resolve('dist'),
});

await game.listen(port);
console.log(`Strata ${production ? 'production' : 'development'} authority listening on 0.0.0.0:${port}`);
console.log(`World ${DEFAULT_WORLD_ID} · seed ${DEFAULT_WORLD_SEED} · PostgreSQL ${process.env.DATA_DIR ?? './data'}`);

async function shutdown(): Promise<void> {
  await game.close();
  await database.close();
  process.exit(0);
}
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
