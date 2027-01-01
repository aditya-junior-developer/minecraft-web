import { describe, expect, it } from 'vitest';
import { ATLAS_SIZE, ATLAS_TILES, TILE_SIZE, tileForBlock } from '../src/minecraft/textures';

describe('Minecraft-style block textures', () => {
  it('uses crisp 16px tiles in a compact atlas', () => {
    expect(TILE_SIZE).toBe(16);
    expect(ATLAS_SIZE).toBe(ATLAS_TILES * TILE_SIZE);
    expect(ATLAS_SIZE).toBe(256);
  });

  it('uses the correct top and side tiles for shaped blocks', () => {
    expect(tileForBlock(1, { x: 0, y: 1, z: 0 })).toBe('grass_top');
    expect(tileForBlock(1, { x: 1, y: 0, z: 0 })).toBe('grass_side');
    expect(tileForBlock(5, { x: 0, y: 1, z: 0 })).toBe('log_top');
    expect(tileForBlock(5, { x: 1, y: 0, z: 0 })).toBe('log_side');
  });
});
