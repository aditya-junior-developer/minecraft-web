import { CHUNK_SIZE, CHUNK_VOLUME, WORLD_HEIGHT } from './constants';

export function chunkKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function blockIndex(x: number, y: number, z: number): number {
  return x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
}

export function localBlockIndex(x: number, y: number, z: number): number {
  return blockIndex(x, y, z);
}

export function createChunk(): Uint8Array {
  return new Uint8Array(CHUNK_VOLUME);
}

export function getLocalBlock(chunk: Uint8Array, x: number, y: number, z: number): number {
  if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return 0;
  return chunk[blockIndex(x, y, z)];
}

export function setLocalBlock(chunk: Uint8Array, x: number, y: number, z: number, block: number): void {
  if (x < 0 || x >= CHUNK_SIZE || z < 0 || z >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return;
  chunk[blockIndex(x, y, z)] = block;
}

// Base64 keeps the wire format compact and works in both browsers and Node.
export function encodeChunk(data: Uint8Array): string {
  let binary = '';
  for (let offset = 0; offset < data.length; offset += 0x8000) {
    binary += String.fromCharCode(...data.subarray(offset, Math.min(offset + 0x8000, data.length)));
  }
  return btoa(binary);
}

export function decodeChunk(encoded: string): Uint8Array {
  const binary = atob(encoded);
  if (binary.length !== CHUNK_VOLUME) throw new Error(`Invalid chunk length: ${binary.length}`);
  const data = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) data[index] = binary.charCodeAt(index);
  return data;
}
