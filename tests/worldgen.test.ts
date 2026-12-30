import { describe, expect, it } from 'vitest';
import { blockIndex, decodeChunk, encodeChunk } from '../shared/chunk';
import { moveWithCollisions, raycastVoxel, type VoxelWorld } from '../shared/physics';
import { TerrainGenerator } from '../shared/worldgen';

describe('deterministic voxel terrain', () => {
  it('generates identical chunks for the same seed and coordinates', () => {
    const generator = new TerrainGenerator('test-world');
    const first = generator.generateChunk(2, -3);
    generator.generateChunk(0, 0);
    const second = generator.generateChunk(2, -3);
    expect(first).toHaveLength(16 * 16 * 64);
    expect(second).toEqual(first);
    expect(first[blockIndex(0, 0, 0)]).toBe(10);
    expect(generator.generateChunk(2, -3)).toEqual(first);
  });

  it('changes terrain when the seed changes', () => {
    const first = new TerrainGenerator('one-seed').generateChunk(0, 0);
    const second = new TerrainGenerator('another-seed').generateChunk(0, 0);
    expect(first).not.toEqual(second);
  });

  it('round-trips the network chunk representation', () => {
    const generator = new TerrainGenerator('codec-test');
    const chunk = generator.generateChunk(0, 0);
    expect(decodeChunk(encodeChunk(chunk))).toEqual(chunk);
  });

  it('provides an open, walkable spawn clearing', () => {
    const generator = new TerrainGenerator('strata-origin-01');
    const spawn = generator.getSpawn();
    const column = generator.heightAt(Math.floor(spawn.x), Math.floor(spawn.z));
    expect(['plains', 'forest']).toContain(column.biome);
    for (let z = -5; z <= 5; z += 1) {
      for (let x = -5; x <= 5; x += 1) {
        expect(Math.abs(generator.heightAt(x, z).height - column.height)).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe('voxel physics', () => {
  const flatWorld: VoxelWorld = {
    getBlock: (x, y, z) => y === 0 && x === 0 && z === 0 ? 3 : 0,
  };

  it('raycasts to the top face of a solid block', () => {
    const hit = raycastVoxel({ x: 0.5, y: 3.5, z: 0.5 }, { x: 0, y: -1, z: 0 }, flatWorld, 6);
    expect(hit?.block).toEqual({ x: 0, y: 0, z: 0 });
    expect(hit?.normal).toEqual({ x: 0, y: 1, z: 0 });
  });

  it('lands on a collision floor instead of falling through it', () => {
    const result = moveWithCollisions({ x: 0.5, y: 1, z: 0.5 }, { x: 0, y: -2, z: 0 }, flatWorld);
    expect(result.position.y).toBe(1);
    expect(result.onGround).toBe(true);
  });
});
