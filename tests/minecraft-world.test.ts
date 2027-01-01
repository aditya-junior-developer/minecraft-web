import { describe, expect, it } from 'vitest';
import { collides, raycastVoxel, VoxelWorld } from '../src/minecraft/world';

describe('self-contained voxel world', () => {
  it('generates deterministic terrain with a safe spawn', () => {
    const first = new VoxelWorld(1234);
    const second = new VoxelWorld(1234);
    const spawn = first.getSpawn();
    expect(second.getSpawn()).toEqual(spawn);
    expect(collides(first, spawn)).toBe(false);
    expect(first.getBlock(0, spawn.y - 1, 0)).not.toBe(0);
  });

  it('keeps player edits across chunk reloads', () => {
    const world = new VoxelWorld(99);
    const spawn = world.getSpawn();
    const x = Math.floor(spawn.x);
    const y = Math.floor(spawn.y) + 2;
    const z = Math.floor(spawn.z);
    world.setBlock(x, y, z, 10);
    expect(world.getBlock(x, y, z)).toBe(10);
    expect(world.getEdits()).toContainEqual({ x, y, z, id: 10 });
    const restored = new VoxelWorld(99);
    restored.loadEdits(world.getEdits());
    expect(restored.getBlock(x, y, z)).toBe(10);
  });

  it('raycasts to the ground and returns the placement normal', () => {
    const world = new VoxelWorld(1234);
    const spawn = world.getSpawn();
    const hit = raycastVoxel(world, { x: spawn.x, y: spawn.y + 5, z: spawn.z }, { x: 0, y: -1, z: 0 });
    expect(hit).not.toBeNull();
    expect(hit?.y).toBe(Math.floor(spawn.y) - 1);
    expect(hit?.ny).toBe(1);
  });
});
