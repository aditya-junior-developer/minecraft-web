import * as THREE from 'three';
import { BLOCKS, getBlock } from '../../shared/blocks';
import { getItem } from '../../shared/items';

export const TILE_SIZE = 32;
export const ATLAS_TILES = 8;
export const ATLAS_SIZE = TILE_SIZE * ATLAS_TILES;

const tileNames = [
  'air', 'grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'gravel', 'snow',
  'ice', 'clay', 'mud', 'bedrock', 'coal_ore', 'copper_ore', 'iron_ore', 'gold_ore',
  'ember_ore', 'azure_ore', 'emerald_ore', 'diamond_ore', 'void_ore', 'log_top', 'log_side', 'planks',
  'leaves', 'glass', 'stone_bricks', 'bricks', 'concrete', 'wool', 'lumen', 'snow_block', 'water',
  'furnace', 'crafting_top', 'crafting_side', 'chest_top', 'chest_side', 'lava',
] as const;

export type TileName = typeof tileNames[number];
export interface TileRect { x: number; y: number; index: number }

export interface TextureAtlas {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  tiles: Record<string, TileRect>;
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

function fillNoise(ctx: CanvasRenderingContext2D, base: string, variance: number, seed: number): void {
  const rand = random(seed);
  for (let y = 0; y < TILE_SIZE; y += 1) {
    for (let x = 0; x < TILE_SIZE; x += 1) {
      const amount = (rand() - 0.5) * variance;
      ctx.fillStyle = shade(base, amount);
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function speckles(ctx: CanvasRenderingContext2D, color: string, count: number, seed: number, size = 1): void {
  const rand = random(seed);
  ctx.fillStyle = color;
  for (let index = 0; index < count; index += 1) {
    const x = Math.floor(rand() * TILE_SIZE);
    const y = Math.floor(rand() * TILE_SIZE);
    ctx.fillRect(x, y, size + Math.floor(rand() * 2), size);
  }
}

function line(ctx: CanvasRenderingContext2D, points: Array<[number, number]>, color: string, width = 1): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  points.forEach(([x, y], index) => index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.stroke();
}

function crystal(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, rand: () => number): void {
  const size = 2 + Math.floor(rand() * 3);
  ctx.fillStyle = shade(color, -35);
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size, y);
  ctx.lineTo(x, y + 1);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = shade(color, 45);
  ctx.fillRect(x - 1, y - size + 1, 1, Math.max(1, size));
}

function ore(ctx: CanvasRenderingContext2D, base: string, color: string, seed: number): void {
  fillNoise(ctx, base, 35, seed);
  const rand = random(seed ^ 0xabc123);
  for (let index = 0; index < 9; index += 1) crystal(ctx, 4 + rand() * 24, 4 + rand() * 24, color, rand);
  speckles(ctx, shade(color, -45), 18, seed ^ 0x777, 1);
}

function drawTile(ctx: CanvasRenderingContext2D, name: TileName, x: number, y: number, index: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.rect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.clip();
  const seed = index * 7919 + 17;
  switch (name) {
    case 'air': ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE); break;
    case 'grass_top':
      fillNoise(ctx, '#6f9f55', 42, seed);
      speckles(ctx, '#9bc66d', 45, seed + 1);
      speckles(ctx, '#4e7e45', 28, seed + 2);
      break;
    case 'grass_side':
      fillNoise(ctx, '#896145', 38, seed);
      ctx.fillStyle = '#6f9f55';
      ctx.fillRect(0, 0, TILE_SIZE, 7);
      for (let px = 0; px < TILE_SIZE; px += 3) ctx.fillRect(px, 7 + (px % 4), 2, 3);
      speckles(ctx, '#a47a50', 25, seed + 1);
      break;
    case 'dirt':
      fillNoise(ctx, '#896145', 42, seed);
      speckles(ctx, '#5f4435', 35, seed + 1, 2);
      speckles(ctx, '#b08358', 20, seed + 2);
      break;
    case 'stone':
      fillNoise(ctx, '#858b89', 38, seed);
      speckles(ctx, '#a0a5a1', 24, seed + 1);
      line(ctx, [[3, 9], [9, 13], [13, 12], [18, 18]], '#666e6c');
      line(ctx, [[22, 3], [20, 10], [25, 15]], '#b0b4ae');
      break;
    case 'sand':
      fillNoise(ctx, '#d8c28a', 25, seed);
      speckles(ctx, '#f0dda6', 45, seed + 1);
      speckles(ctx, '#b49c6c', 18, seed + 2);
      break;
    case 'gravel': {
      fillNoise(ctx, '#77736d', 32, seed);
      const rand = random(seed + 4);
      for (let i = 0; i < 24; i += 1) {
        const px = rand() * 28;
        const py = rand() * 28;
        ctx.fillStyle = shade('#8d8980', (rand() - 0.5) * 65);
        ctx.fillRect(px, py, 3 + rand() * 4, 2 + rand() * 3);
      }
      break;
    }
    case 'snow':
      fillNoise(ctx, '#e8f3f2', 18, seed);
      speckles(ctx, '#c4dfe3', 25, seed + 1);
      break;
    case 'ice':
      fillNoise(ctx, '#8cc9d8', 24, seed);
      line(ctx, [[2, 25], [12, 15], [18, 18], [29, 5]], '#d2f1f2', 1);
      line(ctx, [[7, 2], [13, 11], [11, 20]], '#5b9fb8', 1);
      break;
    case 'clay':
      fillNoise(ctx, '#8799a0', 22, seed);
      speckles(ctx, '#b0bec0', 25, seed + 1);
      break;
    case 'mud':
      fillNoise(ctx, '#5c4b3c', 32, seed);
      speckles(ctx, '#382f29', 30, seed + 1, 2);
      break;
    case 'bedrock': {
      fillNoise(ctx, '#292d2d', 45, seed);
      const rand = random(seed + 3);
      for (let i = 0; i < 18; i += 1) {
        ctx.fillStyle = shade('#454a48', rand() * 45);
        ctx.fillRect(rand() * 29, rand() * 29, 3 + rand() * 5, 2 + rand() * 4);
      }
      break;
    }
    case 'coal_ore': ore(ctx, '#686e6c', '#252b2c', seed); break;
    case 'copper_ore': ore(ctx, '#858b89', '#c47b55', seed); break;
    case 'iron_ore': ore(ctx, '#858b89', '#d0c2b4', seed); break;
    case 'gold_ore': ore(ctx, '#858b89', '#f0c84f', seed); break;
    case 'ember_ore': ore(ctx, '#686e6c', '#e36b51', seed); break;
    case 'azure_ore': ore(ctx, '#858b89', '#65b9ed', seed); break;
    case 'emerald_ore': ore(ctx, '#858b89', '#55d58a', seed); break;
    case 'diamond_ore': ore(ctx, '#858b89', '#75f0e5', seed); break;
    case 'void_ore': ore(ctx, '#4e4b60', '#b58ae8', seed); break;
    case 'log_side':
      fillNoise(ctx, '#9a7048', 28, seed);
      for (let px = 3; px < TILE_SIZE; px += 6) line(ctx, [[px, 0], [px - 1, 32]], '#6f4e35');
      speckles(ctx, '#c09362', 20, seed + 1);
      break;
    case 'log_top':
      fillNoise(ctx, '#b38655', 25, seed);
      ctx.strokeStyle = '#795538';
      for (let radius = 4; radius < 16; radius += 4) {
        ctx.beginPath(); ctx.arc(16, 16, radius, 0, Math.PI * 2); ctx.stroke();
      }
      break;
    case 'planks':
      fillNoise(ctx, '#b58a57', 24, seed);
      for (let py = 0; py < TILE_SIZE; py += 8) {
        ctx.fillStyle = '#795638'; ctx.fillRect(0, py, TILE_SIZE, 1);
        ctx.fillStyle = '#d0a36b'; ctx.fillRect(0, py + 1, TILE_SIZE, 1);
      }
      line(ctx, [[8, 0], [8, 8]], '#795638'); line(ctx, [[24, 16], [24, 24]], '#795638');
      break;
    case 'leaves': {
      ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
      fillNoise(ctx, '#4e8b50', 55, seed);
      const rand = random(seed + 9);
      for (let i = 0; i < 38; i += 1) {
        if (rand() > 0.72) ctx.clearRect(rand() * 30, rand() * 30, 2 + rand() * 3, 2 + rand() * 3);
        else { ctx.fillStyle = shade('#77ad5d', rand() * 45); ctx.fillRect(rand() * 30, rand() * 30, 2, 2); }
      }
      break;
    }
    case 'glass':
      ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = 'rgba(211, 245, 241, .85)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 30, 30);
      line(ctx, [[5, 25], [25, 5]], 'rgba(229, 255, 252, .65)', 2);
      line(ctx, [[4, 12], [12, 4]], 'rgba(229, 255, 252, .45)', 1);
      break;
    case 'stone_bricks':
      fillNoise(ctx, '#929a96', 28, seed);
      ctx.strokeStyle = '#606a67'; ctx.lineWidth = 2;
      for (let py = 0; py <= 32; py += 8) line(ctx, [[0, py], [32, py]], '#606a67', 2);
      for (let row = 0; row < 4; row += 1) {
        const offset = row % 2 ? 8 : 0;
        for (let px = offset; px <= 32; px += 16) line(ctx, [[px, row * 8], [px, row * 8 + 8]], '#606a67', 2);
      }
      break;
    case 'bricks':
      fillNoise(ctx, '#b86f5b', 25, seed);
      for (let py = 0; py <= 32; py += 8) line(ctx, [[0, py], [32, py]], '#d5b29a', 2);
      for (let row = 0; row < 4; row += 1) {
        const offset = row % 2 ? 8 : 0;
        for (let px = offset; px <= 32; px += 16) line(ctx, [[px, row * 8], [px, row * 8 + 8]], '#d5b29a', 2);
      }
      break;
    case 'concrete':
      fillNoise(ctx, '#c6c5b9', 18, seed);
      speckles(ctx, '#a8aaa1', 22, seed + 1);
      break;
    case 'wool':
      fillNoise(ctx, '#d5d0c2', 18, seed);
      for (let p = 0; p < 32; p += 4) {
        line(ctx, [[p, 0], [p, 32]], 'rgba(166, 163, 151, .28)');
        line(ctx, [[0, p], [32, p]], 'rgba(255, 255, 246, .25)');
      }
      break;
    case 'lumen':
      fillNoise(ctx, '#e7c86d', 25, seed);
      ctx.fillStyle = '#fff0a6'; ctx.beginPath(); ctx.arc(16, 16, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff8d0'; ctx.fillRect(13, 10, 6, 12);
      break;
    case 'snow_block':
      fillNoise(ctx, '#f1f7f5', 14, seed);
      speckles(ctx, '#d5e8e9', 18, seed + 1);
      break;
    case 'furnace':
      fillNoise(ctx, '#777b78', 28, seed);
      ctx.fillStyle = '#3b3532'; ctx.fillRect(7, 13, 18, 14);
      ctx.fillStyle = '#e58a45'; ctx.fillRect(10, 18, 12, 7);
      ctx.fillStyle = '#f5c56e'; ctx.fillRect(12, 20, 8, 3);
      ctx.strokeStyle = '#a7aaa2'; ctx.lineWidth = 2; ctx.strokeRect(3, 3, 26, 26);
      break;
    case 'crafting_top':
      fillNoise(ctx, '#b58a57', 24, seed);
      ctx.strokeStyle = '#6f4e35'; ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, 24, 24); ctx.beginPath(); ctx.moveTo(4, 16); ctx.lineTo(28, 16); ctx.moveTo(16, 4); ctx.lineTo(16, 28); ctx.stroke();
      break;
    case 'crafting_side':
      fillNoise(ctx, '#b58a57', 24, seed);
      ctx.fillStyle = '#795638'; ctx.fillRect(0, 7, 32, 2); ctx.fillRect(0, 23, 32, 2);
      ctx.fillStyle = '#d0a36b'; ctx.fillRect(5, 11, 22, 3); ctx.fillRect(5, 17, 22, 3);
      break;
    case 'chest_top':
      fillNoise(ctx, '#b58a57', 22, seed);
      ctx.strokeStyle = '#6f4e35'; ctx.lineWidth = 2; ctx.strokeRect(3, 3, 26, 26);
      ctx.fillStyle = '#e0bd72'; ctx.fillRect(14, 12, 4, 8);
      break;
    case 'chest_side':
      fillNoise(ctx, '#b58a57', 22, seed);
      ctx.strokeStyle = '#6f4e35'; ctx.lineWidth = 2; ctx.strokeRect(3, 3, 26, 26); ctx.beginPath(); ctx.moveTo(3, 12); ctx.lineTo(29, 12); ctx.stroke();
      ctx.fillStyle = '#e0bd72'; ctx.fillRect(14, 10, 4, 9);
      break;
    case 'lava':
      fillNoise(ctx, '#e56b35', 45, seed);
      speckles(ctx, '#ffd05a', 35, seed + 1, 2);
      speckles(ctx, '#9e352d', 20, seed + 2, 2);
      break;
    case 'water':
      ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = 'rgba(65, 145, 184, .72)'; ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
      for (let py = 4; py < 32; py += 7) line(ctx, [[0, py], [8, py - 2], [16, py], [24, py - 2], [32, py]], 'rgba(157, 220, 224, .35)');
      break;
  }
  ctx.restore();
}

export function createTextureAtlas(): TextureAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas 2D is unavailable');
  context.clearRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  const tiles: Record<string, TileRect> = {};
  tileNames.forEach((name, index) => {
    const rect = { x: (index % ATLAS_TILES) * TILE_SIZE, y: Math.floor(index / ATLAS_TILES) * TILE_SIZE, index };
    tiles[name] = rect;
    drawTile(context, name, rect.x, rect.y, index);
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  // Voxel atlas tiles must not bleed into one another through mipmaps.
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { canvas, texture, tiles };
}

export function tileUV(atlas: TextureAtlas, name: string, u: number, v: number): [number, number] {
  const tile = atlas.tiles[name] ?? atlas.tiles.stone;
  // Canvas textures are flipped by Three.js; v=0 is the bottom of the tile.
  // Inset by a fraction of a texel to prevent adjacent-atlas sampling at edges.
  const inset = 0.001;
  return [
    (tile.x + inset + u * (TILE_SIZE - inset * 2)) / ATLAS_SIZE,
    1 - (tile.y + inset + (1 - v) * (TILE_SIZE - inset * 2)) / ATLAS_SIZE,
  ];
}

const iconCache = new Map<number, string>();

export function createBlockIcon(atlas: TextureAtlas, blockId: number): string {
  const cached = iconCache.get(blockId);
  if (cached) return cached;
  const definition = getBlock(blockId);
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.clearRect(0, 0, 64, 64);
  const drawFace = (name: string, transform: number[]): void => {
    const tile = atlas.tiles[name] ?? atlas.tiles.stone;
    ctx.save();
    ctx.transform(...transform as [number, number, number, number, number, number]);
    ctx.drawImage(atlas.canvas, tile.x, tile.y, TILE_SIZE, TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE);
    ctx.restore();
  };
  drawFace(definition.top, [0.875, 0.5, -0.875, 0.5, 32, 4]);
  drawFace(definition.side, [0.875, 0.5, 0, 0.75, 4, 20]);
  drawFace(definition.side, [0.875, -0.5, 0, 0.75, 32, 36]);
  ctx.strokeStyle = 'rgba(230, 255, 235, .22)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(32, 4); ctx.lineTo(60, 20); ctx.lineTo(32, 36); ctx.lineTo(4, 20); ctx.closePath(); ctx.stroke();
  const result = canvas.toDataURL();
  iconCache.set(blockId, result);
  return result;
}

const itemIconCache = new Map<number, string>();

/** Procedural icons for tools, food, armor, and crafted materials. */
export function createItemIcon(atlas: TextureAtlas, itemId: number): string {
  const definition = getItem(itemId);
  if (definition?.blockId !== undefined) return createBlockIcon(atlas, itemId);
  const cached = itemIconCache.get(itemId);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const color = definition?.color ?? '#d8e6d8';
  ctx.clearRect(0, 0, 64, 64);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (definition?.kind === 'tool') {
    ctx.strokeStyle = '#9a7048'; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.moveTo(18, 53); ctx.lineTo(43, 17); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.moveTo(34, 12); ctx.lineTo(53, 24); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(37, 12); ctx.lineTo(51, 21); ctx.stroke();
  } else if (definition?.kind === 'food') {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(32, 36, 19, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#6e9b58'; ctx.beginPath(); ctx.ellipse(38, 13, 10, 5, -0.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.arc(25, 29, 5, 0, Math.PI * 2); ctx.fill();
  } else if (definition?.kind === 'armor') {
    ctx.fillStyle = color; ctx.beginPath();
    ctx.moveTo(17, 12); ctx.lineTo(45, 12); ctx.lineTo(48, 39); ctx.lineTo(57, 49); ctx.lineTo(48, 57); ctx.lineTo(30, 48); ctx.lineTo(17, 51); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.3)'; ctx.lineWidth = 3; ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(32, 7); ctx.lineTo(52, 25); ctx.lineTo(43, 54); ctx.lineTo(20, 54); ctx.lineTo(11, 25); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.32)';
    ctx.beginPath(); ctx.moveTo(32, 7); ctx.lineTo(52, 25); ctx.lineTo(32, 32); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,35,25,.25)'; ctx.lineWidth = 2; ctx.stroke();
  }
  const result = canvas.toDataURL();
  itemIconCache.set(itemId, result);
  return result;
}

export function blockColor(blockId: number): string {
  return BLOCKS[blockId]?.color ?? '#ffffff';
}
