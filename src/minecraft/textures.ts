import * as THREE from 'three';
import { getBlock } from './blocks';
import type { Vec3 } from './world';

export const TILE_SIZE = 64;
export const ATLAS_TILES = 8;
export const ATLAS_SIZE = TILE_SIZE * ATLAS_TILES;
const LOGICAL_TILE_SIZE = 32;
const DETAIL_SCALE = TILE_SIZE / LOGICAL_TILE_SIZE;
const px = (value: number): number => value * DETAIL_SCALE;

export interface TileUV {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface TextureAtlas {
  texture: THREE.CanvasTexture;
  tiles: Record<string, TileUV>;
}

const tileNames = [
  'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'log_top', 'log_side', 'leaves',
  'planks', 'glass', 'water', 'stone_bricks', 'coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore',
  'crafting_top', 'crafting_side', 'furnace_top', 'furnace_side', 'bedrock', 'snow', 'wool', 'lava',
] as const;

const blockTiles: Record<number, string> = {
  2: 'dirt', 3: 'stone', 4: 'sand', 6: 'leaves', 7: 'planks', 8: 'glass', 9: 'water',
  10: 'stone_bricks', 11: 'coal_ore', 12: 'iron_ore', 13: 'gold_ore', 14: 'diamond_ore',
  17: 'bedrock', 18: 'snow', 19: 'wool', 20: 'lava',
};

export function tileForBlock(id: number, direction: Vec3): string {
  if (id === 1) return direction.y > 0 ? 'grass_top' : direction.y < 0 ? 'dirt' : 'grass_side';
  if (id === 5) return Math.abs(direction.y) === 1 ? 'log_top' : 'log_side';
  if (id === 15) return direction.y > 0 ? 'crafting_top' : 'crafting_side';
  if (id === 16) return direction.y > 0 ? 'furnace_top' : 'furnace_side';
  return blockTiles[id] ?? 'stone';
}

function random(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let result = value;
    result = Math.imul(result ^ (result >>> 15), result | 1);
    result ^= result + Math.imul(result ^ (result >>> 7), result | 61);
    return ((result ^ (result >>> 14)) >>> 0) / 4294967296;
  };
}

function rgb(hex: string): [number, number, number] {
  const value = hex.replace('#', '');
  return [parseInt(value.slice(0, 2), 16), parseInt(value.slice(2, 4), 16), parseInt(value.slice(4, 6), 16)];
}

function shade(hex: string, amount: number): string {
  const [r, g, b] = rgb(hex);
  const channel = (value: number) => Math.max(0, Math.min(255, Math.round(value + amount)));
  return `rgb(${channel(r)}, ${channel(g)}, ${channel(b)})`;
}

function fill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(px(x), px(y), Math.max(1, px(w)), Math.max(1, px(h)));
}

function strokeRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, width = 1): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, width * DETAIL_SCALE);
  ctx.strokeRect(px(x), px(y), px(w), px(h));
}

function noise(ctx: CanvasRenderingContext2D, base: string, variance: number, seed: number): void {
  const rand = random(seed);
  // Noise is drawn at the full 64px resolution for genuinely finer detail.
  for (let y = 0; y < TILE_SIZE; y += 1) {
    for (let x = 0; x < TILE_SIZE; x += 1) {
      ctx.fillStyle = shade(base, (rand() - 0.5) * variance);
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function speckles(ctx: CanvasRenderingContext2D, color: string, count: number, seed: number, size = 2): void {
  const rand = random(seed);
  ctx.fillStyle = color;
  const scaledSize = Math.max(1, Math.round(size * DETAIL_SCALE));
  for (let index = 0; index < count; index += 1) {
    const x = Math.floor(rand() * LOGICAL_TILE_SIZE);
    const y = Math.floor(rand() * LOGICAL_TILE_SIZE);
    ctx.fillRect(px(x), px(y), scaledSize + Math.floor(rand() * DETAIL_SCALE), scaledSize);
  }
}

function line(ctx: CanvasRenderingContext2D, points: Array<[number, number]>, color: string, width = 1): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1, width * DETAIL_SCALE);
  ctx.beginPath();
  points.forEach(([x, y], index) => index === 0 ? ctx.moveTo(px(x), px(y)) : ctx.lineTo(px(x), px(y)));
  ctx.stroke();
}

function ore(ctx: CanvasRenderingContext2D, color: string, seed: number): void {
  noise(ctx, '#858585', 34, seed);
  const rand = random(seed ^ 0xabc123);
  for (let index = 0; index < 9; index += 1) {
    const x = 4 + Math.floor(rand() * 23);
    const y = 4 + Math.floor(rand() * 23);
    fill(ctx, x - 1, y - 1, 6, 6, shade(color, -35));
    fill(ctx, x, y, 4, 4, color);
    fill(ctx, x + 1, y + 1, 2, 2, shade(color, 45));
  }
}

function drawTile(ctx: CanvasRenderingContext2D, name: string, seed: number): void {
  switch (name) {
    case 'grass_top':
      noise(ctx, '#6ea34f', 42, seed);
      speckles(ctx, '#8fbd63', 45, seed + 1, 1);
      speckles(ctx, '#4f8139', 32, seed + 2, 1);
      break;
    case 'grass_side':
      noise(ctx, '#8b5a2b', 38, seed);
      for (let x = 0; x < LOGICAL_TILE_SIZE; x += 1) {
        const depth = 5 + Math.floor(random(seed + x)() * 5);
        fill(ctx, x, 0, 1, depth, shade('#6ea34f', (x % 5) * 3 - 5));
      }
      speckles(ctx, '#a47745', 22, seed + 4, 1);
      break;
    case 'dirt':
      noise(ctx, '#8b5a2b', 42, seed);
      speckles(ctx, '#5f3d25', 42, seed + 1, 2);
      speckles(ctx, '#a87545', 26, seed + 2, 1);
      break;
    case 'stone':
      noise(ctx, '#858585', 38, seed);
      speckles(ctx, '#696969', 32, seed + 1, 2);
      line(ctx, [[3, 22], [10, 18], [14, 20]], '#696969');
      line(ctx, [[22, 5], [25, 11], [29, 13]], '#a0a0a0');
      break;
    case 'sand':
      noise(ctx, '#d7c27a', 25, seed);
      speckles(ctx, '#b9a365', 34, seed + 1, 1);
      speckles(ctx, '#eee0a5', 24, seed + 2, 1);
      break;
    case 'log_top':
      noise(ctx, '#76502f', 28, seed);
      for (let radius = 4; radius < 15; radius += 4) {
        strokeRect(ctx, 16 - radius, 16 - radius, radius * 2, radius * 2, radius % 8 === 0 ? '#4f321e' : '#a47745', 2);
      }
      break;
    case 'log_side':
      noise(ctx, '#76502f', 32, seed);
      for (let x = 3; x < LOGICAL_TILE_SIZE; x += 6) line(ctx, [[x, 0], [x + 2, 32]], '#4f321e', 2);
      speckles(ctx, '#a47745', 22, seed + 1, 1);
      break;
    case 'leaves':
      noise(ctx, '#3f7d3a', 55, seed);
      speckles(ctx, '#67a34e', 70, seed + 1, 2);
      speckles(ctx, '#285c2d', 55, seed + 2, 2);
      break;
    case 'planks':
      noise(ctx, '#b58a57', 25, seed);
      for (let y = 0; y < LOGICAL_TILE_SIZE; y += 8) {
        fill(ctx, 0, y, 32, 2, '#76502f');
        const offset = (y / 8) % 2 === 0 ? 10 : 22;
        fill(ctx, offset, y + 2, 2, 6, '#76502f');
      }
      speckles(ctx, '#d0a36c', 20, seed + 1, 1);
      break;
    case 'glass':
      fill(ctx, 0, 0, 32, 32, 'rgba(185, 225, 226, .32)');
      strokeRect(ctx, 1, 1, 30, 30, '#d9f4f2', 3);
      line(ctx, [[5, 25], [25, 5]], 'rgba(255,255,255,.65)', 2);
      break;
    case 'water':
      noise(ctx, '#4b9fc0', 25, seed);
      for (let y = 4; y < LOGICAL_TILE_SIZE; y += 8) line(ctx, [[0, y], [8, y - 2], [16, y], [24, y - 2], [32, y]], '#8bd4df', 1);
      break;
    case 'stone_bricks':
      noise(ctx, '#929a96', 25, seed);
      for (let y = 0; y <= LOGICAL_TILE_SIZE; y += 8) {
        line(ctx, [[0, y], [32, y]], '#5f6865', 2);
        const offset = (y / 8) % 2 === 0 ? 0 : 16;
        for (let x = offset; x <= 32; x += 16) line(ctx, [[x, y], [x, y + 8]], '#5f6865', 2);
      }
      break;
    case 'coal_ore': ore(ctx, '#303638', seed); break;
    case 'iron_ore': ore(ctx, '#d2c4b5', seed); break;
    case 'gold_ore': ore(ctx, '#f2c94c', seed); break;
    case 'diamond_ore': ore(ctx, '#67e1dc', seed); break;
    case 'crafting_top':
      noise(ctx, '#b58a57', 22, seed);
      strokeRect(ctx, 4, 4, 24, 24, '#76502f', 2);
      for (let i = 8; i < 28; i += 6) line(ctx, [[i, 7], [i, 25]], '#8b6038', 1);
      break;
    case 'crafting_side':
      noise(ctx, '#b58a57', 22, seed);
      fill(ctx, 0, 0, 32, 5, '#76502f');
      fill(ctx, 0, 27, 32, 5, '#76502f');
      line(ctx, [[6, 10], [25, 22]], '#4f321e', 3);
      line(ctx, [[25, 9], [8, 23]], '#d0a36c', 2);
      break;
    case 'furnace_top':
      noise(ctx, '#777b78', 30, seed);
      fill(ctx, 9, 9, 14, 14, '#3f4542');
      fill(ctx, 11, 11, 10, 3, '#a0a49e');
      break;
    case 'furnace_side':
      noise(ctx, '#777b78', 30, seed);
      fill(ctx, 7, 12, 18, 15, '#343a37');
      fill(ctx, 10, 22, 12, 3, '#d4b36a');
      fill(ctx, 5, 5, 22, 3, '#a0a49e');
      break;
    case 'bedrock':
      noise(ctx, '#292d2d', 55, seed);
      speckles(ctx, '#59605c', 42, seed + 1, 3);
      speckles(ctx, '#111514', 32, seed + 2, 2);
      break;
    case 'snow':
      noise(ctx, '#f1f7f5', 18, seed);
      speckles(ctx, '#d5e8ed', 30, seed + 1, 1);
      break;
    case 'wool':
      noise(ctx, '#d5d0c2', 20, seed);
      for (let i = 0; i < LOGICAL_TILE_SIZE; i += 4) {
        line(ctx, [[i, 0], [i + 8, 32]], 'rgba(255,255,255,.22)', 1);
        line(ctx, [[0, i], [32, i + 8]], 'rgba(120,110,100,.12)', 1);
      }
      break;
    case 'lava':
      noise(ctx, '#e56b35', 50, seed);
      speckles(ctx, '#ffd36a', 34, seed + 1, 2);
      speckles(ctx, '#a92f25', 30, seed + 2, 2);
      break;
    default:
      noise(ctx, getBlock(3).color, 30, seed);
  }
}

export function createTextureAtlas(): TextureAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas textures are unavailable');
  const tiles: Record<string, TileUV> = {};
  tileNames.forEach((name, index) => {
    const column = index % ATLAS_TILES;
    const row = Math.floor(index / ATLAS_TILES);
    context.save();
    context.translate(column * TILE_SIZE, row * TILE_SIZE);
    context.beginPath();
    context.rect(0, 0, TILE_SIZE, TILE_SIZE);
    context.clip();
    drawTile(context, name, 1000 + index * 97);
    context.restore();
    const inset = 0.35 / ATLAS_SIZE;
    tiles[name] = {
      u0: column / ATLAS_TILES + inset,
      u1: (column + 1) / ATLAS_TILES - inset,
      v0: 1 - (row + 1) / ATLAS_TILES + inset,
      v1: 1 - row / ATLAS_TILES - inset,
    };
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestMipmapLinearFilter;
  texture.generateMipmaps = true;
  return { texture, tiles };
}

let iconAtlas: HTMLCanvasElement | null = null;
const iconCache = new Map<number, string>();

/** Cached pixel-art data URLs keep hotbar and inventory icons consistent with blocks. */
export function getBlockIcon(id: number): string {
  const cached = iconCache.get(id);
  if (cached) return cached;
  if (!iconAtlas) {
    const atlas = createTextureAtlas();
    iconAtlas = atlas.texture.image as HTMLCanvasElement;
    atlas.texture.dispose();
  }
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext('2d');
  if (!context) return getBlock(id).color;
  context.imageSmoothingEnabled = false;
  const tileName = tileForBlock(id, { x: 0, y: 1, z: 0 });
  const index = tileNames.findIndex((name) => name === tileName);
  if (index < 0 || !iconAtlas) {
    context.fillStyle = getBlock(id).color;
    context.fillRect(0, 0, 64, 64);
  } else {
    const column = index % ATLAS_TILES;
    const row = Math.floor(index / ATLAS_TILES);
    context.drawImage(iconAtlas, column * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE, 0, 0, 64, 64);
  }
  const url = canvas.toDataURL('image/png');
  iconCache.set(id, url);
  return url;
}
