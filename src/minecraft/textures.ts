import * as THREE from 'three';
import { getBlock } from './blocks';
import type { Vec3 } from './world';

// Minecraft's default block textures are deliberately small and pixelated.
// Keeping the atlas at 16px per tile avoids the soft, noisy look of high-res
// noise while still allowing the browser to scale it with nearest filtering.
export const TILE_SIZE = 16;
export const ATLAS_TILES = 16;
export const ATLAS_SIZE = TILE_SIZE * ATLAS_TILES;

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
  'cobblestone', 'gravel', 'obsidian', 'nether_portal', 'end_portal', 'netherrack', 'soul_sand', 'soul_soil',
  'basalt', 'blackstone', 'nether_gold_ore', 'nether_quartz_ore', 'glowstone', 'end_stone', 'purpur', 'chorus_plant',
  'fire', 'chest', 'enchanting_top', 'enchanting_side', 'anvil', 'brewing_stand', 'birch_log_top', 'birch_log_side',
  'birch_planks', 'spruce_log_top', 'spruce_log_side', 'spruce_planks', 'jungle_log_top', 'jungle_log_side', 'jungle_planks',
  'acacia_log_top', 'acacia_log_side', 'acacia_planks', 'dark_oak_log_top', 'dark_oak_log_side', 'dark_oak_planks',
  'deepslate', 'cobbled_deepslate', 'redstone_ore', 'emerald_ore', 'lapis_ore', 'iron_block', 'gold_block',
  'diamond_block', 'coal_block', 'bookshelf', 'white_wool', 'red_wool', 'blue_wool', 'yellow_wool',
  'green_wool', 'black_wool', 'bricks', 'tiles', 'nether_bricks', 'end_stone_bricks', 'sandstone_top',
  'sandstone_side', 'red_sand', 'red_sandstone_top', 'red_sandstone_side', 'mossy_cobblestone',
  'farmland', 'wheat_sprout', 'wheat', 'wheat_ripe', 'carrot_sprout', 'carrot', 'carrot_ripe',
  'potato_sprout', 'potato', 'potato_ripe', 'bed', 'torch',
] as const;

const blockTiles: Record<number, string> = {
  2: 'dirt', 3: 'stone', 4: 'sand', 6: 'leaves', 7: 'planks', 8: 'glass', 9: 'water',
  10: 'stone_bricks', 11: 'coal_ore', 12: 'iron_ore', 13: 'gold_ore', 14: 'diamond_ore',
  17: 'bedrock', 18: 'snow', 19: 'wool', 20: 'lava',
};

export function tileForBlock(id: number, direction: Vec3): string {
  const definition = getBlock(id);
  if (definition.topTexture || definition.sideTexture) {
    if (direction.y > 0 && definition.topTexture) return definition.topTexture;
    if (direction.y < 0 && definition.texture) return definition.texture;
    if (definition.sideTexture) return definition.sideTexture;
  }
  return definition.texture ?? blockTiles[id] ?? 'stone';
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

function fill(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  fill(ctx, x, y, w, 1, color);
  fill(ctx, x, y + h - 1, w, 1, color);
  fill(ctx, x, y, 1, h, color);
  fill(ctx, x + w - 1, y, 1, h, color);
}

function mottle(ctx: CanvasRenderingContext2D, base: string, shades: string[], seed: number, density = 0.25): void {
  fill(ctx, 0, 0, TILE_SIZE, TILE_SIZE, base);
  const rand = random(seed);
  for (let y = 0; y < TILE_SIZE; y += 1) {
    for (let x = 0; x < TILE_SIZE; x += 1) {
      if (rand() > density) continue;
      ctx.fillStyle = shades[Math.floor(rand() * shades.length)];
      ctx.fillRect(x, y, 1, 1);
    }
  }
}

function clusters(ctx: CanvasRenderingContext2D, colors: string[], count: number, seed: number, size = 1): void {
  const rand = random(seed);
  for (let index = 0; index < count; index += 1) {
    const x = Math.floor(rand() * (TILE_SIZE - size));
    const y = Math.floor(rand() * (TILE_SIZE - size));
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.fillRect(x, y, size, size);
  }
}

function pixelLine(ctx: CanvasRenderingContext2D, points: Array<[number, number]>, color: string, width = 1): void {
  ctx.fillStyle = color;
  for (let point = 0; point < points.length - 1; point += 1) {
    let [x0, y0] = points[point];
    const [x1, y1] = points[point + 1];
    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let error = dx - dy;
    while (true) {
      ctx.fillRect(x0, y0, width, width);
      if (x0 === x1 && y0 === y1) break;
      const twice = error * 2;
      if (twice > -dy) { error -= dy; x0 += sx; }
      if (twice < dx) { error += dx; y0 += sy; }
    }
  }
}

function ore(ctx: CanvasRenderingContext2D, color: string, dark: string, seed: number): void {
  mottle(ctx, '#7f7f7f', ['#707070', '#8d8d8d', '#999999'], seed, 0.2);
  const spots: Array<[number, number]> = [[2, 3], [10, 2], [5, 9], [12, 11]];
  for (const [x, y] of spots) {
    fill(ctx, x, y, 3, 3, dark);
    fill(ctx, x + 1, y, 2, 2, color);
    fill(ctx, x, y + 1, 2, 2, color);
    fill(ctx, x + 1, y + 1, 1, 1, '#ffffff55');
  }
}

function drawPlanks(ctx: CanvasRenderingContext2D, seed: number): void {
  mottle(ctx, '#a87942', ['#966a3b', '#b98a50', '#c09258'], seed, 0.2);
  for (let y = 3; y < TILE_SIZE; y += 4) {
    fill(ctx, 0, y, TILE_SIZE, 1, '#6b4528');
    const joint = ((y - 3) / 4) % 2 === 0 ? 5 : 11;
    fill(ctx, joint, y - 3, 1, 3, '#76502f');
    fill(ctx, 1, y - 2, 3, 1, '#c09258');
  }
}

function drawTile(ctx: CanvasRenderingContext2D, name: string, seed: number): void {
  switch (name) {
    case 'grass_top':
      mottle(ctx, '#78a83e', ['#659637', '#86b64b', '#5d8d34', '#91bc52'], seed, 0.34);
      clusters(ctx, ['#4f8131', '#a0c65a'], 16, seed + 1);
      break;
    case 'grass_side':
      mottle(ctx, '#866043', ['#76523a', '#96704e', '#6b4933'], seed, 0.28);
      clusters(ctx, ['#5f412e', '#a47b55'], 18, seed + 1);
      for (let x = 0; x < TILE_SIZE; x += 1) {
        const rand = random(seed + x * 31);
        const depth = 3 + Math.floor(rand() * 3);
        fill(ctx, x, 0, 1, depth, ['#6b9e3c', '#78a83e', '#5d8d34'][x % 3]);
        if (x % 4 === 0) fill(ctx, x, depth, 1, 1, '#4f8131');
      }
      break;
    case 'dirt':
      mottle(ctx, '#866043', ['#76523a', '#96704e', '#6b4933', '#9a7150'], seed, 0.32);
      clusters(ctx, ['#5f412e', '#a47b55'], 20, seed + 1);
      break;
    case 'stone':
      mottle(ctx, '#7f7f7f', ['#707070', '#8d8d8d', '#999999'], seed, 0.28);
      clusters(ctx, ['#696969', '#a0a0a0'], 18, seed + 1);
      pixelLine(ctx, [[2, 11], [5, 8], [8, 9]], '#626262');
      pixelLine(ctx, [[11, 2], [13, 5], [14, 5]], '#a8a8a8');
      break;
    case 'sand':
      mottle(ctx, '#dbd39a', ['#c9bf82', '#e2dba5', '#eee5b2'], seed, 0.24);
      clusters(ctx, ['#b9ad70', '#f0e7b5'], 16, seed + 1);
      break;
    case 'log_top':
      mottle(ctx, '#8b5a2b', ['#76502f', '#a47745'], seed, 0.18);
      outline(ctx, 1, 1, 14, 14, '#5b3b24');
      outline(ctx, 3, 3, 10, 10, '#b07a45');
      outline(ctx, 5, 5, 6, 6, '#6b4528');
      fill(ctx, 7, 7, 2, 2, '#c28b52');
      break;
    case 'log_side':
      mottle(ctx, '#76502f', ['#654225', '#8b5a35', '#9b6b3e'], seed, 0.25);
      for (const x of [2, 7, 12]) {
        fill(ctx, x, 0, 1, TILE_SIZE, '#4f321e');
        fill(ctx, x + 1, 0, 1, TILE_SIZE, '#a47745');
      }
      clusters(ctx, ['#5b3b24', '#b07a45'], 12, seed + 1);
      break;
    case 'leaves':
      mottle(ctx, '#3e6f32', ['#2f5729', '#4d7d3a', '#598b43', '#285c2d'], seed, 0.46);
      clusters(ctx, ['#2b5127', '#67a34e'], 22, seed + 1, 2);
      break;
    case 'planks':
      drawPlanks(ctx, seed);
      break;
    case 'glass':
      fill(ctx, 0, 0, TILE_SIZE, TILE_SIZE, 'rgba(185, 225, 226, .18)');
      outline(ctx, 1, 1, 14, 14, '#d9f4f2');
      pixelLine(ctx, [[4, 12], [11, 5]], '#ffffffaa', 1);
      pixelLine(ctx, [[3, 10], [8, 5]], '#ffffff66', 1);
      break;
    case 'water':
      mottle(ctx, '#3f78b5', ['#3268a5', '#4b88c4', '#5b98d0'], seed, 0.24);
      for (const y of [3, 8, 13]) {
        pixelLine(ctx, [[0, y], [4, y - 1], [8, y], [12, y - 1], [15, y]], '#74b9dd');
      }
      break;
    case 'stone_bricks':
      mottle(ctx, '#858585', ['#767676', '#929292', '#9b9b9b'], seed, 0.2);
      for (const y of [3, 7, 11, 15]) fill(ctx, 0, y, TILE_SIZE, 1, '#565656');
      for (const [y, x] of [[0, 7], [4, 3], [8, 11], [12, 5]] as Array<[number, number]>) {
        fill(ctx, x, y, 1, 3, '#565656');
      }
      pixelLine(ctx, [[1, 1], [6, 1]], '#a8a8a8');
      pixelLine(ctx, [[9, 8], [14, 8]], '#a8a8a8');
      break;
    case 'coal_ore': ore(ctx, '#303638', '#171b1c', seed); break;
    case 'iron_ore': ore(ctx, '#d2c4b5', '#8f8175', seed); break;
    case 'gold_ore': ore(ctx, '#f2c94c', '#a77b24', seed); break;
    case 'diamond_ore': ore(ctx, '#67e1dc', '#318f91', seed); break;
    case 'crafting_top':
      drawPlanks(ctx, seed);
      outline(ctx, 1, 1, 14, 14, '#5b3b24');
      for (const x of [5, 10]) fill(ctx, x, 2, 1, 12, '#76502f');
      for (const y of [5, 10]) fill(ctx, 2, y, 12, 1, '#76502f');
      break;
    case 'crafting_side':
      drawPlanks(ctx, seed);
      fill(ctx, 0, 0, TILE_SIZE, 2, '#76502f');
      fill(ctx, 0, 14, TILE_SIZE, 2, '#76502f');
      pixelLine(ctx, [[4, 12], [11, 5]], '#d8d8d8', 2);
      pixelLine(ctx, [[8, 3], [13, 8]], '#4a4a4a', 2);
      fill(ctx, 3, 11, 3, 3, '#5b3b24');
      break;
    case 'furnace_top':
      mottle(ctx, '#777b78', ['#686d6a', '#8c908b', '#a0a49e'], seed, 0.22);
      outline(ctx, 3, 3, 10, 10, '#a0a49e');
      fill(ctx, 4, 4, 8, 8, '#3f4542');
      fill(ctx, 5, 5, 6, 2, '#202522');
      break;
    case 'furnace_side':
      mottle(ctx, '#777b78', ['#686d6a', '#8c908b', '#a0a49e'], seed, 0.22);
      outline(ctx, 3, 3, 10, 10, '#a0a49e');
      fill(ctx, 3, 7, 10, 7, '#343a37');
      outline(ctx, 3, 7, 10, 7, '#202522');
      fill(ctx, 5, 11, 6, 2, '#e56b35');
      fill(ctx, 6, 10, 1, 1, '#ffd36a');
      fill(ctx, 9, 12, 1, 1, '#ffd36a');
      break;
    case 'bedrock':
      mottle(ctx, '#292d2d', ['#111514', '#59605c', '#3d4442'], seed, 0.55);
      clusters(ctx, ['#111514', '#68706a'], 24, seed + 1, 2);
      break;
    case 'snow':
      mottle(ctx, '#f1f7f5', ['#e4eff2', '#d5e8ed', '#ffffff'], seed, 0.2);
      clusters(ctx, ['#d5e8ed', '#ffffff'], 12, seed + 1);
      break;
    case 'wool':
      fill(ctx, 0, 0, TILE_SIZE, TILE_SIZE, '#d5d0c2');
      for (let i = -16; i < 16; i += 4) {
        pixelLine(ctx, [[i, 0], [i + 16, 16]], '#eee9dc', 1);
        pixelLine(ctx, [[0, i], [16, i + 16]], '#b9b3a7', 1);
      }
      break;
    case 'lava':
      mottle(ctx, '#e56b35', ['#c84b2a', '#ff9b3d', '#ffd36a'], seed, 0.36);
      clusters(ctx, ['#ffd36a', '#a92f25'], 20, seed + 1, 2);
      break;
    default: {
      const colors: Record<string, string> = {
        cobblestone: '#777777', gravel: '#85817a', obsidian: '#211b35', nether_portal: '#a44dff',
        end_portal: '#b8f5df', netherrack: '#6f3134', soul_sand: '#51463f', soul_soil: '#49372f',
        basalt: '#4c4b55', blackstone: '#39353e', nether_gold_ore: '#c28c3e', nether_quartz_ore: '#d8c9b4',
        glowstone: '#f5d77a', end_stone: '#d8d5a7', purpur: '#a47aa5', chorus_plant: '#77634f',
        fire: '#ff8a32', chest: '#a87942', enchanting_top: '#5d4b78', enchanting_side: '#5d4b78',
        anvil: '#555b66', brewing_stand: '#77634f', birch_log_top: '#d8c99a', birch_log_side: '#d8c99a',
        birch_planks: '#d8c99a', spruce_log_top: '#5b4030', spruce_log_side: '#5b4030', spruce_planks: '#6b4b35',
        jungle_log_top: '#806040', jungle_log_side: '#806040', jungle_planks: '#a87942', acacia_log_top: '#9b5e35',
        acacia_log_side: '#9b5e35', acacia_planks: '#b47a45', dark_oak_log_top: '#4b3528',
        dark_oak_log_side: '#4b3528', dark_oak_planks: '#5b4030', deepslate: '#4b5057',
        cobbled_deepslate: '#454a50', redstone_ore: '#a33d3d', emerald_ore: '#42b88a', lapis_ore: '#3e62b5',
        iron_block: '#d8d8d8', gold_block: '#f2c94c', diamond_block: '#67e1dc', coal_block: '#303638',
        bookshelf: '#a87942', white_wool: '#eeeeea', red_wool: '#b84b4b', blue_wool: '#4b6fb8',
        yellow_wool: '#e5c84b', green_wool: '#4b9b5f', black_wool: '#292929', bricks: '#9b5548',
        tiles: '#b5b5b5', nether_bricks: '#623b3b', end_stone_bricks: '#c5c29a', sandstone_top: '#d7c27a',
        sandstone_side: '#d7c27a', red_sand: '#b96b45', red_sandstone_top: '#b96b45',
        red_sandstone_side: '#b96b45', mossy_cobblestone: '#66775a', farmland: '#6b4b35',
        wheat_sprout: '#7f9b45', wheat: '#c5ad4f', wheat_ripe: '#e5c84b', carrot_sprout: '#5f9b45',
        carrot: '#e58b35', carrot_ripe: '#f2a43b', potato_sprout: '#5f9b45', potato: '#b58a57',
        potato_ripe: '#c28b52', bed: '#b84b4b', torch: '#f5d77a',
      };
      const base = colors[name] ?? '#777777';
      const darker = name.includes('obsidian') || name.includes('black') ? '#111111' : '#555555';
      mottle(ctx, base, [darker, base, '#ffffff22'], seed, name === 'leaves' ? 0.45 : 0.24);
      if (name.endsWith('_ore') || name === 'redstone_ore' || name === 'emerald_ore' || name === 'lapis_ore') {
        clusters(ctx, [base, '#f2c94c', '#67e1dc'], 10, seed + 1, 2);
      }
      if (name.endsWith('log_side') || name.endsWith('_planks') || name === 'planks') {
        ctx.fillStyle = '#00000038';
        for (let y = name.endsWith('log_side') ? 0 : 3; y < TILE_SIZE; y += name.endsWith('log_side') ? 5 : 4) {
          if (name.endsWith('log_side')) fill(ctx, y, 0, 1, TILE_SIZE, '#00000038');
          else fill(ctx, 0, y, TILE_SIZE, 1, '#00000038');
        }
      }
      if (name.includes('bricks') || name === 'bricks' || name === 'tiles') {
        for (let y = 3; y < TILE_SIZE; y += 4) fill(ctx, 0, y, TILE_SIZE, 1, '#3f3f3f');
        for (const [y, x] of [[0, 7], [4, 3], [8, 11], [12, 5]] as Array<[number, number]>) fill(ctx, x, y, 1, 3, '#3f3f3f');
      }
      if (name === 'nether_portal' || name === 'end_portal') {
        clusters(ctx, ['#ffffff', name === 'nether_portal' ? '#592c91' : '#74c9ad'], 24, seed + 1, 2);
      }
      if (name === 'glass') {
        ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
        outline(ctx, 1, 1, 14, 14, '#d9f4f2');
        pixelLine(ctx, [[4, 12], [11, 5]], '#ffffffaa');
      }
      if (name === 'fire') {
        ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
        for (let x = 1; x < TILE_SIZE; x += 3) {
          const height = 5 + ((x * 11) % 9);
          fill(ctx, x, 16 - height, 2, height, '#ff8a32');
          fill(ctx, x, 19 - height, 1, height - 3, '#ffe66d');
        }
      }
      if (name.startsWith('wheat') || name.startsWith('carrot') || name.startsWith('potato')) {
        ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
        const ripe = name.endsWith('ripe');
        const mature = name === 'wheat' || name === 'carrot' || name === 'potato' || ripe;
        const stem = name.startsWith('wheat') ? '#b79b42' : '#4f8131';
        for (const x of [3, 7, 11]) {
          fill(ctx, x, mature ? 3 : 8, 1, mature ? 13 : 8, stem);
          fill(ctx, x - 2, mature ? 6 : 10, 3, 1, stem);
          fill(ctx, x + 1, mature ? 9 : 12, 3, 1, stem);
        }
        if (mature) {
          const cropColor = name.startsWith('wheat') ? '#e5c84b' : name.startsWith('carrot') ? '#e58b35' : '#b58a57';
          for (const x of [3, 7, 11]) fill(ctx, x - 1, 2, 3, 3, cropColor);
        }
      }
      if (name === 'bed') {
        fill(ctx, 0, 3, 16, 10, '#b84b4b'); fill(ctx, 0, 3, 16, 3, '#eeeeea');
        outline(ctx, 0, 3, 16, 10, '#5b4030');
      }
      if (name === 'torch') {
        ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE); fill(ctx, 7, 6, 2, 10, '#8b5a2b');
        fill(ctx, 6, 2, 4, 5, '#f5d77a'); fill(ctx, 7, 1, 2, 3, '#fff2a6');
      }
      if (name === 'chest') {
        outline(ctx, 2, 2, 12, 12, '#5b4030'); fill(ctx, 7, 7, 2, 4, '#e5bd55');
      }
      if (name === 'bookshelf') {
        fill(ctx, 0, 5, 16, 2, '#5b4030'); fill(ctx, 0, 12, 16, 2, '#5b4030');
        const bookColors = ['#b84b4b', '#4b6fb8', '#e5c84b', '#4b9b5f', '#755b8f'];
        for (let x = 1; x < 16; x += 3) { fill(ctx, x, 1, 2, 4, bookColors[x % bookColors.length]); fill(ctx, x, 7, 2, 5, bookColors[x % bookColors.length]); }
      }
      if (name === 'anvil') {
        fill(ctx, 2, 3, 12, 5, '#292d35'); fill(ctx, 6, 8, 4, 5, '#292d35'); fill(ctx, 3, 13, 10, 2, '#292d35');
      }
      if (name === 'brewing_stand') {
        fill(ctx, 2, 11, 12, 2, '#292929'); fill(ctx, 4, 4, 2, 7, '#292929'); fill(ctx, 10, 4, 2, 7, '#292929'); fill(ctx, 6, 2, 4, 4, '#a44dff');
      }
    }
  }
}

export function createTextureAtlas(): TextureAtlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas textures are unavailable');
  context.imageSmoothingEnabled = false;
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
    // Half-texel insets keep adjacent atlas tiles from bleeding together.
    const inset = 0.5;
    tiles[name] = {
      u0: (column * TILE_SIZE + inset) / ATLAS_SIZE,
      u1: ((column + 1) * TILE_SIZE - inset) / ATLAS_SIZE,
      v0: 1 - ((row + 1) * TILE_SIZE - inset) / ATLAS_SIZE,
      v1: 1 - (row * TILE_SIZE + inset) / ATLAS_SIZE,
    };
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  return { texture, tiles };
}

let iconAtlas: HTMLCanvasElement | null = null;
const iconCache = new Map<number, string>();

type Point = { x: number; y: number };

function iconFace(
  context: CanvasRenderingContext2D,
  atlas: HTMLCanvasElement,
  tileName: string,
  points: Point[],
  shade: string,
): void {
  const index = tileNames.findIndex((name) => name === tileName);
  if (index < 0) return;
  const column = index % ATLAS_TILES;
  const row = Math.floor(index / ATLAS_TILES);
  const origin = points[0];
  const u = { x: points[1].x - origin.x, y: points[1].y - origin.y };
  const v = { x: points[3].x - origin.x, y: points[3].y - origin.y };
  context.save();
  context.imageSmoothingEnabled = false;
  context.setTransform(u.x / TILE_SIZE, u.y / TILE_SIZE, v.x / TILE_SIZE, v.y / TILE_SIZE, origin.x, origin.y);
  context.drawImage(
    atlas,
    column * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE,
    0, 0, TILE_SIZE, TILE_SIZE,
  );
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = shade;
  context.beginPath();
  context.moveTo(points[0].x, points[0].y);
  for (const point of points.slice(1)) context.lineTo(point.x, point.y);
  context.closePath();
  context.fill();
  context.restore();
}

/** Cached isometric pixel-art icons match the block textures in the world. */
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
  if (!context || !iconAtlas) return getBlock(id).color;
  context.clearRect(0, 0, 64, 64);
  const topName = tileForBlock(id, { x: 0, y: 1, z: 0 });
  const sideName = tileForBlock(id, { x: 1, y: 0, z: 0 });
  const left = [{ x: 4, y: 18 }, { x: 32, y: 34 }, { x: 32, y: 62 }, { x: 4, y: 46 }];
  const right = [{ x: 32, y: 34 }, { x: 60, y: 18 }, { x: 60, y: 46 }, { x: 32, y: 62 }];
  const top = [{ x: 32, y: 2 }, { x: 60, y: 18 }, { x: 32, y: 34 }, { x: 4, y: 18 }];
  iconFace(context, iconAtlas, sideName, left, 'rgba(0,0,0,.22)');
  iconFace(context, iconAtlas, sideName, right, 'rgba(0,0,0,.10)');
  iconFace(context, iconAtlas, topName, top, 'rgba(255,255,255,.04)');
  const url = canvas.toDataURL('image/png');
  iconCache.set(id, url);
  return url;
}
