export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 64;
export const WATER_LEVEL = 17;

export interface BlockDefinition {
  id: number;
  name: string;
  color: string;
  hardness: number;
  solid: boolean;
  transparent?: boolean;
  liquid?: boolean;
  breakable?: boolean;
}

const block = (
  id: number,
  name: string,
  color: string,
  hardness = 1,
  options: Partial<BlockDefinition> = {},
): BlockDefinition => ({
  id, name, color, hardness, solid: true, breakable: true, ...options,
});

/** Original block palette for the voxel game. IDs are stable save-format values. */
export const BLOCKS: Record<number, BlockDefinition> = {
  0: block(0, 'Air', '#000000', 0, { solid: false, breakable: false }),
  1: block(1, 'Grass Block', '#6ea34f', 0.65),
  2: block(2, 'Dirt', '#8b5a2b', 0.55),
  3: block(3, 'Stone', '#858585', 1.5),
  4: block(4, 'Sand', '#d7c27a', 0.45),
  5: block(5, 'Oak Log', '#76502f', 1.1),
  6: block(6, 'Leaves', '#3f7d3a', 0.25),
  7: block(7, 'Oak Planks', '#b58a57', 0.8),
  8: block(8, 'Glass', '#b9e1e2', 0.3, { transparent: true }),
  9: block(9, 'Water', '#4b9fc0', 0, { solid: false, transparent: true, liquid: true, breakable: false }),
  10: block(10, 'Stone Bricks', '#929a96', 1.6),
  11: block(11, 'Coal Ore', '#4c5150', 1.8),
  12: block(12, 'Iron Ore', '#b5aaa0', 2),
  13: block(13, 'Gold Ore', '#e5bd55', 2.2),
  14: block(14, 'Diamond Ore', '#67e1dc', 2.5),
  15: block(15, 'Crafting Table', '#b58a57', 1),
  16: block(16, 'Furnace', '#777b78', 1.8),
  17: block(17, 'Bedrock', '#292d2d', 999, { breakable: false }),
  18: block(18, 'Snow Block', '#f1f7f5', 0.45),
  19: block(19, 'Wool', '#d5d0c2', 0.5),
  20: block(20, 'Lava', '#e56b35', 0, { solid: false, transparent: true, liquid: true, breakable: false }),
};

export const PLACEABLE_BLOCKS = Object.values(BLOCKS)
  .filter((definition) => definition.id !== 0 && !definition.liquid && definition.id !== 17)
  .map((definition) => definition.id);

export const DEFAULT_CREATIVE_HOTBAR = [1, 2, 3, 4, 5, 6, 7, 8, 10];

export function getBlock(id: number): BlockDefinition {
  return BLOCKS[id] ?? BLOCKS[0];
}

export function isSolid(id: number): boolean {
  return getBlock(id).solid;
}

export function isOpaque(id: number): boolean {
  const definition = getBlock(id);
  return definition.solid && !definition.transparent;
}

export interface Recipe {
  id: string;
  name: string;
  output: number;
  count: number;
  inputs: Array<{ id: number; count: number }>;
  station?: 'crafting_table' | 'furnace';
}

export const RECIPES: Recipe[] = [
  { id: 'planks', name: 'Oak Planks ×4', output: 7, count: 4, inputs: [{ id: 5, count: 1 }] },
  { id: 'stone-bricks', name: 'Stone Bricks ×4', output: 10, count: 4, inputs: [{ id: 3, count: 1 }] },
  { id: 'crafting-table', name: 'Crafting Table', output: 15, count: 1, inputs: [{ id: 7, count: 4 }] },
  { id: 'furnace', name: 'Furnace', output: 16, count: 1, inputs: [{ id: 3, count: 8 }], station: 'crafting_table' },
  { id: 'glass', name: 'Glass', output: 8, count: 1, inputs: [{ id: 4, count: 1 }, { id: 11, count: 1 }], station: 'furnace' },
  { id: 'wool', name: 'Wool', output: 19, count: 1, inputs: [{ id: 6, count: 4 }] },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id);
}
