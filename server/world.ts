import { CHUNK_SIZE, WORLD_HEIGHT, type Vec3 } from '../shared/constants';
import { blockIndex, chunkKey } from '../shared/chunk';
import { TerrainGenerator } from '../shared/worldgen';
import type { WorldInfo } from '../shared/protocol';
import type { StrataDatabase } from './db';

export class WorldAuthority {
  readonly info: WorldInfo;
  private readonly generator: TerrainGenerator;
  private readonly chunks = new Map<string, Uint8Array>();
  private readonly pending = new Map<string, Promise<Uint8Array>>();

  constructor(info: WorldInfo, private readonly database: StrataDatabase) {
    this.info = info;
    this.generator = new TerrainGenerator(info.seed);
    this.generator.setSpawnColumn(Math.floor(info.spawn.x), Math.floor(info.spawn.z));
  }

  async init(): Promise<void> {
    await this.database.ensureWorld(this.info);
  }

  async getChunk(cx: number, cz: number): Promise<Uint8Array> {
    const key = chunkKey(cx, cz);
    const cached = this.chunks.get(key);
    if (cached) return cached;
    const existing = this.pending.get(key);
    if (existing) return existing;

    const loading = (async () => {
      const data = this.generator.generateChunk(cx, cz);
      const edits = await this.database.getBlockEdits(this.info.id, cx, cz);
      for (const edit of edits) {
        const localX = edit.block_x - cx * CHUNK_SIZE;
        const localZ = edit.block_z - cz * CHUNK_SIZE;
        if (localX >= 0 && localX < CHUNK_SIZE && localZ >= 0 && localZ < CHUNK_SIZE && edit.block_y >= 0 && edit.block_y < WORLD_HEIGHT) {
          data[blockIndex(localX, edit.block_y, localZ)] = edit.block_id;
        }
      }
      this.chunks.set(key, data);
      this.pending.delete(key);
      return data;
    })();
    this.pending.set(key, loading);
    return loading;
  }

  async getBlock(x: number, y: number, z: number): Promise<number> {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = await this.getChunk(cx, cz);
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk[blockIndex(localX, y, localZ)];
  }

  async setBlock(x: number, y: number, z: number, block: number): Promise<void> {
    if (y < 0 || y >= WORLD_HEIGHT) throw new Error('Block is outside the world');
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = await this.getChunk(cx, cz);
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    chunk[blockIndex(localX, y, localZ)] = block;
    await this.database.saveBlockEdit(this.info.id, x, y, z, block);
  }

  async ensureAround(position: Vec3, radius = 1): Promise<void> {
    const cx = Math.floor(position.x / CHUNK_SIZE);
    const cz = Math.floor(position.z / CHUNK_SIZE);
    const requests: Array<Promise<Uint8Array>> = [];
    for (let x = cx - radius; x <= cx + radius; x += 1) {
      for (let z = cz - radius; z <= cz + radius; z += 1) requests.push(this.getChunk(x, z));
    }
    await Promise.all(requests);
  }

  getCachedBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.chunks.get(chunkKey(cx, cz));
    if (!chunk) return 0;
    const localX = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const localZ = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk[blockIndex(localX, y, localZ)];
  }
}
