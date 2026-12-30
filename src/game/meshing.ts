import * as THREE from 'three';
import { getBlock, isOpaque } from '../../shared/blocks';
import { CHUNK_SIZE, WORLD_HEIGHT, type Vec3 } from '../../shared/constants';
import { blockIndex } from '../../shared/chunk';
import { tileUV, type TextureAtlas } from './textures';

export interface ChunkGeometries {
  opaque: THREE.BufferGeometry | null;
  cutout: THREE.BufferGeometry | null;
  transparent: THREE.BufferGeometry | null;
}

type Axis = 0 | 1 | 2;
interface Face {
  normal: Vec3;
  axis: Axis;
  corners: Array<[number, number, number]>;
  shade: number;
}

const faces: Face[] = [
  { normal: { x: 1, y: 0, z: 0 }, axis: 0, shade: 0.82, corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { normal: { x: -1, y: 0, z: 0 }, axis: 0, shade: 0.7, corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]] },
  { normal: { x: 0, y: 1, z: 0 }, axis: 1, shade: 1, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { normal: { x: 0, y: -1, z: 0 }, axis: 1, shade: 0.52, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { normal: { x: 0, y: 0, z: 1 }, axis: 2, shade: 0.9, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { normal: { x: 0, y: 0, z: -1 }, axis: 2, shade: 0.76, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const faceUV: Array<[number, number]> = [[0, 0], [0, 1], [1, 1], [1, 0]];
const perimeterUV: Array<[number, number]> = [[0, 0], [1, 0], [1, 1], [0, 1]];

function offset(vector: Vec3, axis: Axis, amount: number): Vec3 {
  if (axis === 0) return { ...vector, x: vector.x + amount };
  if (axis === 1) return { ...vector, y: vector.y + amount };
  return { ...vector, z: vector.z + amount };
}

function ambientOcclusion(
  block: Vec3,
  face: Face,
  corner: [number, number, number],
  world: (x: number, y: number, z: number) => number,
): number {
  const axes = ([0, 1, 2] as Axis[]).filter((axis) => axis !== face.axis);
  const base = { x: block.x + face.normal.x, y: block.y + face.normal.y, z: block.z + face.normal.z };
  const signs = axes.map((axis) => corner[axis] === 1 ? 1 : -1);
  const sideA = offset(base, axes[0], signs[0]);
  const sideB = offset(base, axes[1], signs[1]);
  const cornerBlock = offset(sideA, axes[1], signs[1]);
  const a = isOpaque(world(sideA.x, sideA.y, sideA.z)) ? 1 : 0;
  const b = isOpaque(world(sideB.x, sideB.y, sideB.z)) ? 1 : 0;
  const c = isOpaque(world(cornerBlock.x, cornerBlock.y, cornerBlock.z)) ? 1 : 0;
  if (a && b) return 0;
  return 3 - (a + b + c);
}

function visible(id: number, neighbor: number): boolean {
  if (neighbor === 0) return true;
  if (neighbor === id) return false;
  if (isOpaque(neighbor)) return false;
  return true;
}

function makeGeometry(positions: number[], normals: number[], uvs: number[], colors: number[], indices: number[]): THREE.BufferGeometry | null {
  if (positions.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

export function buildChunkGeometries(
  chunk: Uint8Array,
  cx: number,
  cz: number,
  atlas: TextureAtlas,
  world: (x: number, y: number, z: number) => number,
): ChunkGeometries {
  const opaque = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], colors: [] as number[], indices: [] as number[] };
  const cutout = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], colors: [] as number[], indices: [] as number[] };
  const transparent = { positions: [] as number[], normals: [] as number[], uvs: [] as number[], colors: [] as number[], indices: [] as number[] };
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  for (let y = 0; y < WORLD_HEIGHT; y += 1) {
    for (let z = 0; z < CHUNK_SIZE; z += 1) {
      for (let x = 0; x < CHUNK_SIZE; x += 1) {
        const id = chunk[blockIndex(x, y, z)];
        if (id === 0) continue;
        const definition = getBlock(id);
        const target = id === 22 ? cutout : definition.transparent || definition.liquid ? transparent : opaque;
        const block = { x: baseX + x, y, z: baseZ + z };
        for (const face of faces) {
          const neighbor = world(block.x + face.normal.x, block.y + face.normal.y, block.z + face.normal.z);
          if (!visible(id, neighbor)) continue;
          const tileName = face.normal.y > 0 ? definition.top : face.normal.y < 0 ? definition.bottom ?? definition.side : definition.side;
          const uvs = face.axis === 0 ? faceUV : perimeterUV;
          const vertexOffset = target.positions.length / 3;
          face.corners.forEach((corner, cornerIndex) => {
            target.positions.push(x + corner[0], y + corner[1], z + corner[2]);
            target.normals.push(face.normal.x, face.normal.y, face.normal.z);
            const [u, v] = tileUV(atlas, tileName, uvs[cornerIndex][0], uvs[cornerIndex][1]);
            target.uvs.push(u, v);
            const ao = ambientOcclusion(block, face, corner, world);
            const brightness = face.shade * (0.6 + ao * 0.1333);
            target.colors.push(brightness, brightness, brightness);
          });
          target.indices.push(vertexOffset, vertexOffset + 1, vertexOffset + 2, vertexOffset, vertexOffset + 2, vertexOffset + 3);
        }
      }
    }
  }

  return {
    opaque: makeGeometry(opaque.positions, opaque.normals, opaque.uvs, opaque.colors, opaque.indices),
    cutout: makeGeometry(cutout.positions, cutout.normals, cutout.uvs, cutout.colors, cutout.indices),
    transparent: makeGeometry(transparent.positions, transparent.normals, transparent.uvs, transparent.colors, transparent.indices),
  };
}

export function disposeChunkGeometries(geometries: ChunkGeometries): void {
  geometries.opaque?.dispose();
  geometries.cutout?.dispose();
  geometries.transparent?.dispose();
}
