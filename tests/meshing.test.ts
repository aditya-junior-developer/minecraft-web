import { describe, expect, it } from 'vitest';
import { blockIndex, createChunk } from '../shared/chunk';
import { buildChunkGeometries } from '../src/game/meshing';
import type { TextureAtlas } from '../src/game/textures';

const atlas = {
  tiles: { stone: { x: 0, y: 0, index: 4 } },
} as unknown as TextureAtlas;

describe('chunk mesh UVs', () => {
  it('keeps vertical texture coordinates upright on positive-Z faces', () => {
    const chunk = createChunk();
    chunk[blockIndex(0, 0, 0)] = 3;
    const geometries = buildChunkGeometries(chunk, 0, 0, atlas, () => 0);
    const geometry = geometries.opaque!;
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const uvs = geometry.getAttribute('uv');
    const bottom: number[] = [];
    const top: number[] = [];
    for (let index = 0; index < positions.count; index += 1) {
      if (normals.getZ(index) !== 1) continue;
      if (positions.getY(index) === 0) bottom.push(uvs.getY(index));
      if (positions.getY(index) === 1) top.push(uvs.getY(index));
    }
    expect(bottom.length).toBeGreaterThan(0);
    expect(top.length).toBeGreaterThan(0);
    expect(Math.min(...top)).toBeGreaterThan(Math.max(...bottom));
    geometries.opaque?.dispose();
  });
});
