import { BLOCKS } from './blocks';
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT, type Vec3 } from './constants';
import { blockIndex, createChunk, setLocalBlock } from './chunk';
import { fbm2, hash2, hash3, hashString, noise2 } from './noise';

export type Biome = 'ocean' | 'river' | 'plains' | 'forest' | 'desert' | 'snow' | 'mountain';

export interface WorldColumn {
  height: number;
  biome: Biome;
  moisture: number;
  temperature: number;
}

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));

/**
 * Deterministic terrain generator. Every chunk is a pure function of its seed and
 * coordinates, which lets the authority and renderer agree without trusting a client.
 */
export class TerrainGenerator {
  readonly seed: string;
  private readonly seedHash: number;
  private spawnColumn: { x: number; z: number } | null = null;

  constructor(seed: string) {
    this.seed = seed;
    this.seedHash = hashString(seed);
  }

  heightAt(x: number, z: number): WorldColumn {
    const continent = fbm2(x * 0.006, z * 0.006, this.seedHash, 4);
    const detail = fbm2(x * 0.035, z * 0.035, this.seedHash ^ 0x51f15e, 3);
    const mountain = fbm2(x * 0.012 + 40, z * 0.012 - 20, this.seedHash ^ 0x2c1b3d, 3);
    const temperature = fbm2(x * 0.003 + 100, z * 0.003, this.seedHash ^ 0x7a31, 2);
    const moisture = fbm2(x * 0.004 - 100, z * 0.004, this.seedHash ^ 0x19c7, 3);
    const river = Math.abs(fbm2(x * 0.018, z * 0.018, this.seedHash ^ 0x6d2b, 2) - 0.5);

    let height = 18 + continent * 20 + detail * 5;
    if (mountain > 0.56) height += (mountain - 0.56) * 105;
    if (river < 0.026) height -= (0.026 - river) * 310;
    height = clamp(Math.floor(height), 3, WORLD_HEIGHT - 12);

    // A small, deterministic landing clearing makes every seed playable on entry.
    // It blends into the surrounding noise instead of flattening the whole world.
    const distanceFromOrigin = Math.hypot(x, z);
    const clearingFade = Math.max(0, 1 - Math.max(0, distanceFromOrigin - 10) / 22);
    const spawnClearing = distanceFromOrigin <= 10 ? 1 : clearingFade * clearingFade * (3 - 2 * clearingFade);
    if (spawnClearing > 0) {
      const clearingHeight = 28 + detail * 2;
      height = Math.round(height * (1 - spawnClearing) + clearingHeight * spawnClearing);
    }

    let biome: Biome = 'plains';
    if (spawnClearing > 0.25 && height > SEA_LEVEL + 1) biome = moisture > 0.56 ? 'forest' : 'plains';
    else if (height < SEA_LEVEL - 2) biome = 'ocean';
    else if (river < 0.018) biome = 'river';
    else if (height > 41) biome = 'mountain';
    else if (temperature < 0.32) biome = 'snow';
    else if (temperature > 0.67 && moisture < 0.49) biome = 'desert';
    else if (moisture > 0.57) biome = 'forest';

    return { height, biome, moisture, temperature };
  }

  private caveAt(x: number, y: number, z: number): boolean {
    if (y < 3) return false;
    const tunnelA = Math.abs(noise2(x * 0.085 + y * 0.037, z * 0.085, this.seedHash ^ 0x33aa) - 0.5);
    const tunnelB = Math.abs(noise2(x * 0.085, z * 0.085 + y * 0.037, this.seedHash ^ 0x71c3) - 0.5);
    return tunnelA < 0.032 || tunnelB < 0.032;
  }

  private oreAt(x: number, y: number, z: number): number {
    const roll = hash3(x, y, z, this.seedHash ^ 0x4f1bbcdc);
    if (y <= 5 && roll > 0.9975) return 19; // void crystal
    if (y <= 10 && roll > 0.994) return 18; // diamond
    if (y <= 18 && roll > 0.988) return 17; // emerald
    if (y <= 24 && roll > 0.982) return 16; // azure crystal
    if (y <= 30 && roll > 0.976) return 15; // emberstone
    if (y <= 36 && roll > 0.968) return 14; // gold
    if (y <= 44 && roll > 0.955) return 13; // iron
    if (roll > 0.94) return 12; // copper
    if (roll > 0.91) return 11; // coal
    return 3;
  }

  private surfaceBlock(column: WorldColumn, depth: number): number {
    const { biome, height } = column;
    if (biome === 'ocean' || biome === 'river') {
      if (depth === 0) return height >= SEA_LEVEL - 2 ? 4 : 5;
      if (depth < 3) return biome === 'river' && depth === 1 ? 8 : 2;
      return 3;
    }
    if (biome === 'desert') return depth < 4 ? 4 : 3;
    if (biome === 'snow') return depth === 0 ? 6 : depth < 4 ? 2 : 3;
    if (biome === 'mountain' && height > 38) return depth === 0 ? 3 : depth < 3 ? 2 : 3;
    if (depth === 0) return 1;
    if (depth < 4) return biome === 'forest' && depth === 2 ? 9 : 2;
    return 3;
  }

  private shouldTree(x: number, z: number, column: WorldColumn): boolean {
    if (Math.abs(x) < 12 && Math.abs(z) < 12) return false;
    if (this.spawnColumn && Math.abs(x - this.spawnColumn.x) <= 10 && Math.abs(z - this.spawnColumn.z) <= 10) return false;
    if (column.height <= SEA_LEVEL + 1) return false;
    const roll = hash2(x, z, this.seedHash ^ 0x9e3779b9);
    if (column.biome === 'forest') return roll < 0.16;
    if (column.biome === 'plains') return roll < 0.025;
    if (column.biome === 'mountain') return roll < 0.012;
    return false;
  }

  private plantTree(chunk: Uint8Array, cx: number, cz: number, x: number, z: number, column: WorldColumn): void {
    const trunkHeight = 4 + Math.floor(hash2(x, z, this.seedHash ^ 0x1234) * 3);
    const top = column.height + trunkHeight;
    const put = (localX: number, y: number, localZ: number, id: number, leaves = false): void => {
      if (localX < 0 || localX >= CHUNK_SIZE || localZ < 0 || localZ >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return;
      const index = blockIndex(localX, y, localZ);
      if (!leaves || chunk[index] === 0 || chunk[index] === 22) chunk[index] = id;
    };

    for (let y = column.height + 1; y <= top; y += 1) {
      put(x - cx * CHUNK_SIZE, y, z - cz * CHUNK_SIZE, 20);
    }
    for (let dy = -2; dy <= 1; dy += 1) {
      const radius = dy === 1 ? 1 : 2;
      for (let dx = -radius; dx <= radius; dx += 1) {
        for (let dz = -radius; dz <= radius; dz += 1) {
          if (dx === 0 && dz === 0 && dy <= 0) continue;
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && hash3(x + dx, top + dy, z + dz, this.seedHash) < 0.45) continue;
          put(x + dx - cx * CHUNK_SIZE, top + dy, z + dz - cz * CHUNK_SIZE, 22, true);
        }
      }
    }
  }

  generateChunk(cx: number, cz: number): Uint8Array {
    const chunk = createChunk();
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    for (let localZ = 0; localZ < CHUNK_SIZE; localZ += 1) {
      for (let localX = 0; localX < CHUNK_SIZE; localX += 1) {
        const x = baseX + localX;
        const z = baseZ + localZ;
        const column = this.heightAt(x, z);
        for (let y = 0; y <= column.height; y += 1) {
          const depth = column.height - y;
          let id = this.surfaceBlock(column, depth);
          if (depth >= 4) id = this.oreAt(x, y, z);
          if (y === 0) id = 10;
          if (y > 2 && y < column.height - 3 && this.caveAt(x, y, z)) id = 0;
          chunk[blockIndex(localX, y, localZ)] = id;
        }
        for (let y = column.height + 1; y <= SEA_LEVEL; y += 1) {
          chunk[blockIndex(localX, y, localZ)] = 30;
        }
      }
    }

    // Evaluate a margin around the chunk so canopies crossing borders are identical
    // regardless of which chunk is generated first.
    for (let z = baseZ - 3; z <= baseZ + CHUNK_SIZE + 2; z += 1) {
      for (let x = baseX - 3; x <= baseX + CHUNK_SIZE + 2; x += 1) {
        if (hash2(x, z, this.seedHash ^ 0x9e3779b9) > 0.18) continue;
        const column = this.heightAt(x, z);
        if (this.shouldTree(x, z, column)) this.plantTree(chunk, cx, cz, x, z, column);
      }
    }
    return chunk;
  }

  setSpawnColumn(x: number, z: number): void {
    this.spawnColumn = { x, z };
  }

  getSpawn(): Vec3 {
    // Prefer a readable, walkable landing over the first tall column. This avoids
    // spawning the camera against a mountain wall or inside a canopy.
    for (let radius = 0; radius <= 48; radius += 1) {
      for (let z = -radius; z <= radius; z += 1) {
        for (let x = -radius; x <= radius; x += 1) {
          if (Math.max(Math.abs(x), Math.abs(z)) !== radius) continue;
          const column = this.heightAt(x, z);
          if (column.height < SEA_LEVEL + 2 || column.height > 38 || (column.biome !== 'plains' && column.biome !== 'forest')) continue;
          let variance = 0;
          for (const [dx, dz] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
            variance = Math.max(variance, Math.abs(this.heightAt(x + dx, z + dz).height - column.height));
          }
          if (variance > 4) continue;
          this.spawnColumn = { x, z };
          return { x: x + 0.5, y: column.height + 1.01, z: z + 0.5 };
        }
      }
    }
    // A deterministic fallback for unusually hostile seeds.
    for (let radius = 0; radius < 40; radius += 1) {
      for (let z = -radius; z <= radius; z += 1) {
        for (let x = -radius; x <= radius; x += 1) {
          if (Math.max(Math.abs(x), Math.abs(z)) !== radius) continue;
          const column = this.heightAt(x, z);
          if (column.height > SEA_LEVEL + 1 && column.biome !== 'ocean' && column.biome !== 'river') {
            this.spawnColumn = { x, z };
            return { x: x + 0.5, y: column.height + 1.01, z: z + 0.5 };
          }
        }
      }
    }
    return { x: 0.5, y: 40, z: 0.5 };
  }
}

export function generateChunk(seed: string, cx: number, cz: number): Uint8Array {
  return new TerrainGenerator(seed).generateChunk(cx, cz);
}

export const BLOCK_IDS = Object.keys(BLOCKS).map(Number);
