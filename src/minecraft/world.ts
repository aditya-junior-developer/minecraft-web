import { CHUNK_SIZE, WATER_LEVEL, WORLD_HEIGHT, getBlock, isSolid } from './blocks';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RayHit extends Vec3 {
  nx: number;
  ny: number;
  nz: number;
}

export type BlockEdit = { x: number; y: number; z: number; id: number };

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(max, value));
const chunkKey = (cx: number, cz: number): string => `${cx},${cz}`;
const blockKey = (x: number, y: number, z: number): string => `${x},${y},${z}`;

function hash(x: number, y: number, z: number, seed: number): number {
  let value = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 69069) | 0;
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return ((value ^ (value >>> 16)) >>> 0) / 4294967295;
}

function smooth(value: number): number {
  return value * value * (3 - 2 * value);
}

function noise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smooth(x - x0);
  const tz = smooth(z - z0);
  const a = hash(x0, 0, z0, seed);
  const b = hash(x0 + 1, 0, z0, seed);
  const c = hash(x0, 0, z0 + 1, seed);
  const d = hash(x0 + 1, 0, z0 + 1, seed);
  return (a + (b - a) * tx) + ((c + (d - c) * tx) - (a + (b - a) * tx)) * tz;
}

/** Deterministic, editable voxel terrain. No network or database is involved. */
export class VoxelWorld {
  readonly seed: number;
  private readonly spawnHeight: number;
  private readonly edits = new Map<string, number>();
  private readonly chunks = new Map<string, Uint8Array>();

  constructor(seed = 1337) {
    this.seed = seed >>> 0;
    this.spawnHeight = Math.max(WATER_LEVEL + 3, this.naturalTerrainHeight(0, 0));
  }

  private naturalTerrainHeight(x: number, z: number): number {
    const broad = noise(x * 0.035, z * 0.035, this.seed) - 0.5;
    const detail = noise(x * 0.11, z * 0.11, this.seed ^ 0x9e3779b9) - 0.5;
    return clamp(Math.floor(21 + broad * 13 + detail * 5), 13, 39);
  }

  private terrainHeight(x: number, z: number): number {
    const natural = this.naturalTerrainHeight(x, z);
    const distance = Math.hypot(x, z);
    if (distance >= 16) return natural;
    // Keep a broad, safe spawn plateau and blend gradually into the surrounding
    // terrain instead of dropping the player into a pit or facing a cliff.
    const blend = clamp((distance - 4) / 12, 0, 1);
    return Math.round(this.spawnHeight * (1 - blend) + natural * blend);
  }

  private index(x: number, y: number, z: number): number {
    return (y * CHUNK_SIZE + z) * CHUNK_SIZE + x;
  }

  private generateChunk(cx: number, cz: number): Uint8Array {
    const data = new Uint8Array(CHUNK_SIZE * WORLD_HEIGHT * CHUNK_SIZE);
    const set = (x: number, y: number, z: number, id: number): void => {
      if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return;
      data[this.index(x, y, z)] = id;
    };

    for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
      for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
        const x = cx * CHUNK_SIZE + lx;
        const z = cz * CHUNK_SIZE + lz;
        const height = this.terrainHeight(x, z);
        for (let y = 0; y <= Math.max(height, WATER_LEVEL); y += 1) {
          let id = 0;
          if (y === 0) id = 17;
          else if (y <= height) {
            if (y === height) id = height <= WATER_LEVEL ? 4 : height >= 35 ? 18 : 1;
            else if (y >= height - 3) id = 2;
            else {
              id = 3;
              const ore = hash(x, y, z, this.seed ^ 0x51ed270b);
              if (y < 9 && ore > 0.992) id = 14;
              else if (y < 14 && ore > 0.978) id = 13;
              else if (y < 22 && ore > 0.955) id = 12;
              else if (y < 28 && ore > 0.925) id = 11;
            }
          } else if (height < WATER_LEVEL) id = 9;
          set(lx, y, lz, id);
        }
      }
    }

    // Trees are kept inside their chunk so chunk streaming remains deterministic.
    const treeRandom = hash(cx, 91, cz, this.seed);
    if (treeRandom > 0.77) {
      const lx = 3 + Math.floor(hash(cx, 92, cz, this.seed) * 10);
      const lz = 3 + Math.floor(hash(cx, 93, cz, this.seed) * 10);
      const x = cx * CHUNK_SIZE + lx;
      const z = cz * CHUNK_SIZE + lz;
      const height = this.terrainHeight(x, z);
      if (height > WATER_LEVEL && height < 34 && Math.abs(x) > 3 && Math.abs(z) > 3) {
        const trunk = 4 + Math.floor(hash(cx, 94, cz, this.seed) * 3);
        for (let y = 1; y <= trunk; y += 1) set(lx, height + y, lz, 5);
        const top = height + trunk;
        for (let dy = -2; dy <= 1; dy += 1) {
          const radius = dy === 1 ? 1 : 2;
          for (let dx = -radius; dx <= radius; dx += 1) {
            for (let dz = -radius; dz <= radius; dz += 1) {
              if (Math.abs(dx) === radius && Math.abs(dz) === radius && hash(lx + dx, top + dy, lz + dz, this.seed) > 0.45) continue;
              const existing = lx + dx >= 0 && lx + dx < CHUNK_SIZE && lz + dz >= 0 && lz + dz < CHUNK_SIZE && top + dy >= 0 && top + dy < WORLD_HEIGHT
                ? data[this.index(lx + dx, top + dy, lz + dz)] : 0;
              if (existing === 0) set(lx + dx, top + dy, lz + dz, 6);
            }
          }
        }
      }
    }
    return data;
  }

  private chunk(cx: number, cz: number): Uint8Array {
    const key = chunkKey(cx, cz);
    let data = this.chunks.get(key);
    if (!data) {
      data = this.generateChunk(cx, cz);
      this.chunks.set(key, data);
    }
    return data;
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const edited = this.edits.get(blockKey(x, y, z));
    if (edited !== undefined) return edited;
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return this.chunk(cx, cz)[this.index(lx, y, lz)];
  }

  setBlock(x: number, y: number, z: number, id: number): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    if (!getBlock(id).solid && id !== 0 && !getBlock(id).liquid) return;
    this.edits.set(blockKey(x, y, z), id);
  }

  getSurfaceHeight(x: number, z: number): number {
    for (let y = WORLD_HEIGHT - 1; y >= 0; y -= 1) {
      if (isSolid(this.getBlock(x, y, z))) return y + 1;
    }
    return 1;
  }

  getSpawn(): Vec3 {
    return { x: 0.5, y: this.getSurfaceHeight(0, 0), z: 0.5 };
  }

  getEdits(): BlockEdit[] {
    return [...this.edits.entries()].map(([key, id]) => {
      const [x, y, z] = key.split(',').map(Number);
      return { x, y, z, id };
    });
  }

  loadEdits(edits: BlockEdit[]): void {
    this.edits.clear();
    for (const edit of edits) {
      if (!Number.isInteger(edit.x) || !Number.isInteger(edit.y) || !Number.isInteger(edit.z)) continue;
      if (edit.y < 0 || edit.y >= WORLD_HEIGHT) continue;
      this.edits.set(blockKey(edit.x, edit.y, edit.z), edit.id);
    }
  }
}

export function collides(world: VoxelWorld, position: Vec3): boolean {
  const minX = Math.floor(position.x - 0.3);
  const maxX = Math.floor(position.x + 0.3);
  const minY = Math.floor(position.y);
  const maxY = Math.floor(position.y + 1.8);
  const minZ = Math.floor(position.z - 0.3);
  const maxZ = Math.floor(position.z + 0.3);
  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (isSolid(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

/** Voxel DDA raycast used for mining and placing blocks. */
export function raycastVoxel(world: VoxelWorld, origin: Vec3, direction: Vec3, maxDistance = 6): RayHit | null {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (length === 0) return null;
  const dx = direction.x / length;
  const dy = direction.y / length;
  const dz = direction.z / length;
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;
  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dx);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dy);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dz);
  let maxX = stepX === 0 ? Infinity : ((stepX > 0 ? x + 1 : x) - origin.x) / dx;
  let maxY = stepY === 0 ? Infinity : ((stepY > 0 ? y + 1 : y) - origin.y) / dy;
  let maxZ = stepZ === 0 ? Infinity : ((stepZ > 0 ? z + 1 : z) - origin.z) / dz;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let distance = 0;

  for (let iteration = 0; iteration < 128 && distance <= maxDistance; iteration += 1) {
    if (isSolid(world.getBlock(x, y, z))) return { x, y, z, nx, ny, nz };
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      nx = -stepX; ny = 0; nz = 0;
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      nx = 0; ny = -stepY; nz = 0;
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      nx = 0; ny = 0; nz = -stepZ;
    }
  }
  return null;
}
