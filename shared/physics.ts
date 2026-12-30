import { isSolid } from './blocks';
import { PLAYER_HEIGHT, PLAYER_RADIUS, type Vec3 } from './constants';

export interface VoxelWorld {
  getBlock(x: number, y: number, z: number): number;
}

export interface CollisionResult {
  position: Vec3;
  onGround: boolean;
  hitWall: boolean;
}

function overlapsSolid(position: Vec3, world: VoxelWorld, radius = PLAYER_RADIUS, height = PLAYER_HEIGHT): boolean {
  const minX = Math.floor(position.x - radius);
  const maxX = Math.floor(position.x + radius);
  const minY = Math.floor(position.y);
  const maxY = Math.floor(position.y + height);
  const minZ = Math.floor(position.z - radius);
  const maxZ = Math.floor(position.z + radius);
  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (isSolid(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

/** Axis-separated AABB collision keeps movement stable at low frame rates. */
export function moveWithCollisions(position: Vec3, delta: Vec3, world: VoxelWorld): CollisionResult {
  const next = { ...position };
  let onGround = false;
  let hitWall = false;

  next.x += delta.x;
  if (overlapsSolid(next, world)) {
    next.x = position.x;
    hitWall = true;
  }
  next.z += delta.z;
  if (overlapsSolid(next, world)) {
    next.z = position.z;
    hitWall = true;
  }
  next.y += delta.y;
  if (overlapsSolid(next, world)) {
    if (delta.y < 0) onGround = true;
    next.y = position.y;
  }
  return { position: next, onGround, hitWall };
}

export interface RaycastHit {
  block: Vec3;
  normal: Vec3;
  distance: number;
}

/** DDA voxel traversal: precise block hits without a costly physics engine. */
export function raycastVoxel(origin: Vec3, direction: Vec3, world: VoxelWorld, maxDistance = 6): RaycastHit | null {
  const length = Math.hypot(direction.x, direction.y, direction.z);
  if (length === 0) return null;
  const dir = { x: direction.x / length, y: direction.y / length, z: direction.z / length };
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);
  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;
  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);
  const boundaryX = stepX > 0 ? x + 1 : x;
  const boundaryY = stepY > 0 ? y + 1 : y;
  const boundaryZ = stepZ > 0 ? z + 1 : z;
  let maxX = stepX === 0 ? Infinity : Math.abs((boundaryX - origin.x) / dir.x);
  let maxY = stepY === 0 ? Infinity : Math.abs((boundaryY - origin.y) / dir.y);
  let maxZ = stepZ === 0 ? Infinity : Math.abs((boundaryZ - origin.z) / dir.z);
  let distance = 0;
  let normal: Vec3 = { x: 0, y: 0, z: 0 };

  for (let iterations = 0; iterations < 256 && distance <= maxDistance; iterations += 1) {
    if ((x !== Math.floor(origin.x) || y !== Math.floor(origin.y) || z !== Math.floor(origin.z)) && isSolid(world.getBlock(x, y, z))) {
      return { block: { x, y, z }, normal, distance };
    }
    if (maxX < maxY && maxX < maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (maxY < maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
  }
  return null;
}
