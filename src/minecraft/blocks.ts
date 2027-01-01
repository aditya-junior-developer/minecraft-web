export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 64;
export const WATER_LEVEL = 17;

export type ToolType = 'pickaxe' | 'axe' | 'shovel' | 'hoe' | 'sword';
export type BlockStation = 'crafting_table' | 'furnace' | 'anvil' | 'enchanting_table' | 'brewing_stand';

export interface BlockDefinition {
  id: number;
  name: string;
  color: string;
  hardness: number;
  solid: boolean;
  transparent?: boolean;
  liquid?: boolean;
  breakable?: boolean;
  /** Texture tile names. Top/side overrides support grass, logs, and machines. */
  texture?: string;
  topTexture?: string;
  sideTexture?: string;
  tool?: ToolType;
  minToolRank?: number;
  drop?: number;
  portal?: 'nether' | 'end';
  station?: BlockStation;
  light?: number;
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

/**
 * Stable block IDs are part of the local save format. New content is appended
 * instead of renumbering the original blocks.
 */
export const BLOCKS: Record<number, BlockDefinition> = {
  0: block(0, 'Air', '#000000', 0, { solid: false, breakable: false }),
  1: block(1, 'Grass Block', '#6ea34f', 0.65, { tool: 'shovel', topTexture: 'grass_top', sideTexture: 'grass_side', texture: 'dirt' }),
  2: block(2, 'Dirt', '#8b5a2b', 0.55, { tool: 'shovel', texture: 'dirt' }),
  3: block(3, 'Stone', '#858585', 1.5, { tool: 'pickaxe', minToolRank: 1, drop: 21, texture: 'stone' }),
  4: block(4, 'Sand', '#d7c27a', 0.45, { tool: 'shovel', texture: 'sand' }),
  5: block(5, 'Oak Log', '#76502f', 1.1, { tool: 'axe', topTexture: 'log_top', sideTexture: 'log_side', texture: 'log_side' }),
  6: block(6, 'Leaves', '#3f7d3a', 0.25, { tool: 'hoe', texture: 'leaves' }),
  7: block(7, 'Oak Planks', '#b58a57', 0.8, { tool: 'axe', texture: 'planks' }),
  8: block(8, 'Glass', '#b9e1e2', 0.3, { transparent: true, texture: 'glass' }),
  9: block(9, 'Water', '#4b9fc0', 0, { solid: false, transparent: true, liquid: true, breakable: false, texture: 'water' }),
  10: block(10, 'Stone Bricks', '#929a96', 1.6, { tool: 'pickaxe', texture: 'stone_bricks' }),
  11: block(11, 'Coal Ore', '#4c5150', 1.8, { tool: 'pickaxe', minToolRank: 1, drop: 1001, texture: 'coal_ore' }),
  12: block(12, 'Iron Ore', '#b5aaa0', 2, { tool: 'pickaxe', minToolRank: 2, drop: 1002, texture: 'iron_ore' }),
  13: block(13, 'Gold Ore', '#e5bd55', 2.2, { tool: 'pickaxe', minToolRank: 2, drop: 1003, texture: 'gold_ore' }),
  14: block(14, 'Diamond Ore', '#67e1dc', 2.5, { tool: 'pickaxe', minToolRank: 3, drop: 1004, texture: 'diamond_ore' }),
  15: block(15, 'Crafting Table', '#b58a57', 1, { tool: 'axe', topTexture: 'crafting_top', sideTexture: 'crafting_side', texture: 'crafting_side', station: 'crafting_table' }),
  16: block(16, 'Furnace', '#777b78', 1.8, { tool: 'pickaxe', topTexture: 'furnace_top', sideTexture: 'furnace_side', texture: 'furnace_side', station: 'furnace' }),
  17: block(17, 'Bedrock', '#292d2d', 999, { breakable: false, texture: 'bedrock' }),
  18: block(18, 'Snow Block', '#f1f7f5', 0.45, { tool: 'shovel', texture: 'snow' }),
  19: block(19, 'Wool', '#d5d0c2', 0.5, { texture: 'wool' }),
  20: block(20, 'Lava', '#e56b35', 0, { solid: false, transparent: true, liquid: true, breakable: false, light: 15, texture: 'lava' }),
  21: block(21, 'Cobblestone', '#777777', 2, { tool: 'pickaxe', texture: 'cobblestone' }),
  22: block(22, 'Gravel', '#85817a', 0.6, { tool: 'shovel', texture: 'gravel' }),
  23: block(23, 'Obsidian', '#211b35', 50, { tool: 'pickaxe', minToolRank: 3, texture: 'obsidian' }),
  24: block(24, 'Nether Portal', '#a44dff', 0, { solid: false, transparent: true, breakable: false, portal: 'nether', light: 11, texture: 'nether_portal' }),
  25: block(25, 'End Portal', '#b8f5df', 0, { solid: false, transparent: true, breakable: false, portal: 'end', light: 15, texture: 'end_portal' }),
  26: block(26, 'Netherrack', '#6f3134', 0.4, { tool: 'pickaxe', texture: 'netherrack' }),
  27: block(27, 'Soul Sand', '#51463f', 0.5, { tool: 'shovel', texture: 'soul_sand' }),
  28: block(28, 'Soul Soil', '#49372f', 0.5, { tool: 'shovel', texture: 'soul_soil' }),
  29: block(29, 'Basalt', '#4c4b55', 1.2, { tool: 'pickaxe', texture: 'basalt' }),
  30: block(30, 'Blackstone', '#39353e', 2, { tool: 'pickaxe', texture: 'blackstone' }),
  31: block(31, 'Nether Gold Ore', '#c28c3e', 3, { tool: 'pickaxe', minToolRank: 2, drop: 1003, texture: 'nether_gold_ore' }),
  32: block(32, 'Nether Quartz Ore', '#d8c9b4', 3, { tool: 'pickaxe', minToolRank: 2, drop: 1005, texture: 'nether_quartz_ore' }),
  33: block(33, 'Glowstone', '#f5d77a', 0.3, { light: 15, texture: 'glowstone' }),
  34: block(34, 'End Stone', '#d8d5a7', 0.5, { tool: 'pickaxe', texture: 'end_stone' }),
  35: block(35, 'Purpur Block', '#a47aa5', 1.5, { tool: 'pickaxe', texture: 'purpur' }),
  36: block(36, 'Chorus Plant', '#77634f', 0.4, { texture: 'chorus_plant' }),
  37: block(37, 'Fire', '#ff8a32', 0, { solid: false, transparent: true, breakable: false, light: 15, texture: 'fire' }),
  38: block(38, 'Chest', '#a87942', 0.8, { tool: 'axe', texture: 'chest' }),
  39: block(39, 'Enchanting Table', '#5d4b78', 2, { tool: 'pickaxe', topTexture: 'enchanting_top', sideTexture: 'enchanting_side', texture: 'enchanting_side', station: 'enchanting_table' }),
  40: block(40, 'Anvil', '#555b66', 5, { tool: 'pickaxe', minToolRank: 2, texture: 'anvil' }),
  41: block(41, 'Brewing Stand', '#77634f', 0.5, { tool: 'pickaxe', texture: 'brewing_stand', station: 'brewing_stand' }),
  42: block(42, 'Birch Log', '#d8c99a', 1, { tool: 'axe', topTexture: 'birch_log_top', sideTexture: 'birch_log_side', texture: 'birch_log_side' }),
  43: block(43, 'Birch Planks', '#d8c99a', 0.8, { tool: 'axe', texture: 'birch_planks' }),
  44: block(44, 'Spruce Log', '#5b4030', 1, { tool: 'axe', topTexture: 'spruce_log_top', sideTexture: 'spruce_log_side', texture: 'spruce_log_side' }),
  45: block(45, 'Spruce Planks', '#6b4b35', 0.8, { tool: 'axe', texture: 'spruce_planks' }),
  46: block(46, 'Jungle Log', '#806040', 1, { tool: 'axe', topTexture: 'jungle_log_top', sideTexture: 'jungle_log_side', texture: 'jungle_log_side' }),
  47: block(47, 'Jungle Planks', '#a87942', 0.8, { tool: 'axe', texture: 'jungle_planks' }),
  48: block(48, 'Acacia Log', '#9b5e35', 1, { tool: 'axe', topTexture: 'acacia_log_top', sideTexture: 'acacia_log_side', texture: 'acacia_log_side' }),
  49: block(49, 'Acacia Planks', '#b47a45', 0.8, { tool: 'axe', texture: 'acacia_planks' }),
  50: block(50, 'Dark Oak Log', '#4b3528', 1, { tool: 'axe', topTexture: 'dark_oak_log_top', sideTexture: 'dark_oak_log_side', texture: 'dark_oak_log_side' }),
  51: block(51, 'Dark Oak Planks', '#5b4030', 0.8, { tool: 'axe', texture: 'dark_oak_planks' }),
  52: block(52, 'Deepslate', '#4b5057', 3, { tool: 'pickaxe', texture: 'deepslate' }),
  53: block(53, 'Cobbled Deepslate', '#454a50', 3, { tool: 'pickaxe', texture: 'cobbled_deepslate' }),
  54: block(54, 'Redstone Ore', '#a33d3d', 3, { tool: 'pickaxe', minToolRank: 2, drop: 1006, texture: 'redstone_ore' }),
  55: block(55, 'Emerald Ore', '#42b88a', 3, { tool: 'pickaxe', minToolRank: 3, drop: 1007, texture: 'emerald_ore' }),
  56: block(56, 'Lapis Ore', '#3e62b5', 3, { tool: 'pickaxe', minToolRank: 2, drop: 1008, texture: 'lapis_ore' }),
  57: block(57, 'Iron Block', '#d8d8d8', 5, { tool: 'pickaxe', minToolRank: 2, texture: 'iron_block' }),
  58: block(58, 'Gold Block', '#f2c94c', 3, { tool: 'pickaxe', minToolRank: 2, texture: 'gold_block' }),
  59: block(59, 'Diamond Block', '#67e1dc', 5, { tool: 'pickaxe', minToolRank: 3, texture: 'diamond_block' }),
  60: block(60, 'Coal Block', '#303638', 5, { tool: 'pickaxe', texture: 'coal_block' }),
  61: block(61, 'Bookshelf', '#a87942', 1.5, { tool: 'axe', texture: 'bookshelf' }),
  62: block(62, 'White Wool', '#eeeeea', 0.5, { texture: 'white_wool' }),
  63: block(63, 'Red Wool', '#b84b4b', 0.5, { texture: 'red_wool' }),
  64: block(64, 'Blue Wool', '#4b6fb8', 0.5, { texture: 'blue_wool' }),
  65: block(65, 'Yellow Wool', '#e5c84b', 0.5, { texture: 'yellow_wool' }),
  66: block(66, 'Green Wool', '#4b9b5f', 0.5, { texture: 'green_wool' }),
  67: block(67, 'Black Wool', '#292929', 0.5, { texture: 'black_wool' }),
  68: block(68, 'Bricks', '#9b5548', 2, { tool: 'pickaxe', texture: 'bricks' }),
  69: block(69, 'Tiles', '#b5b5b5', 1.5, { tool: 'pickaxe', texture: 'tiles' }),
  70: block(70, 'Nether Bricks', '#623b3b', 2, { tool: 'pickaxe', texture: 'nether_bricks' }),
  71: block(71, 'End Stone Bricks', '#c5c29a', 1.5, { tool: 'pickaxe', texture: 'end_stone_bricks' }),
  72: block(72, 'Sandstone', '#d7c27a', 0.8, { tool: 'pickaxe', topTexture: 'sandstone_top', sideTexture: 'sandstone_side', texture: 'sandstone_side' }),
  73: block(73, 'Red Sand', '#b96b45', 0.6, { tool: 'shovel', texture: 'red_sand' }),
  74: block(74, 'Red Sandstone', '#b96b45', 0.8, { tool: 'pickaxe', topTexture: 'red_sandstone_top', sideTexture: 'red_sandstone_side', texture: 'red_sandstone_side' }),
  75: block(75, 'Mossy Cobblestone', '#66775a', 2, { tool: 'pickaxe', texture: 'mossy_cobblestone' }),
  76: block(76, 'Glass Pane', '#b9e1e2', 0.3, { transparent: true, texture: 'glass' }),
  77: block(77, 'Farmland', '#6b4b35', 0.6, { tool: 'shovel', texture: 'farmland' }),
  78: block(78, 'Wheat (sprout)', '#7f9b45', 0.1, { solid: false, texture: 'wheat_sprout' }),
  79: block(79, 'Wheat', '#c5ad4f', 0.1, { solid: false, texture: 'wheat' }),
  80: block(80, 'Wheat (ripe)', '#e5c84b', 0.1, { solid: false, texture: 'wheat_ripe' }),
  81: block(81, 'Carrots (sprout)', '#5f9b45', 0.1, { solid: false, texture: 'carrot_sprout' }),
  82: block(82, 'Carrots', '#e58b35', 0.1, { solid: false, texture: 'carrot' }),
  83: block(83, 'Carrots (ripe)', '#f2a43b', 0.1, { solid: false, texture: 'carrot_ripe' }),
  84: block(84, 'Potatoes (sprout)', '#5f9b45', 0.1, { solid: false, texture: 'potato_sprout' }),
  85: block(85, 'Potatoes', '#b58a57', 0.1, { solid: false, texture: 'potato' }),
  86: block(86, 'Potatoes (ripe)', '#c28b52', 0.1, { solid: false, texture: 'potato_ripe' }),
  87: block(87, 'Bed', '#b84b4b', 0.4, { tool: 'axe', texture: 'bed' }),
  88: block(88, 'Torch', '#f5d77a', 0, { solid: false, transparent: true, light: 14, texture: 'torch' }),
};

export const PLACEABLE_BLOCKS = Object.values(BLOCKS)
  .filter((definition) => definition.id !== 0 && definition.breakable !== false && (definition.solid || definition.id === 88) && !definition.liquid && !definition.portal)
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

export function isPlaceableBlock(id: number): boolean {
  const definition = getBlock(id);
  return definition.id !== 0 && definition.solid && definition.breakable !== false && !definition.liquid && !definition.portal;
}

export interface Recipe {
  id: string;
  name: string;
  output: number;
  count: number;
  inputs: Array<{ id: number; count: number }>;
  station?: BlockStation;
}

export const RECIPES: Recipe[] = [
  { id: 'planks', name: 'Oak Planks ×4', output: 7, count: 4, inputs: [{ id: 5, count: 1 }] },
  { id: 'stone-bricks', name: 'Stone Bricks ×4', output: 10, count: 4, inputs: [{ id: 3, count: 1 }] },
  { id: 'crafting-table', name: 'Crafting Table', output: 15, count: 1, inputs: [{ id: 7, count: 4 }] },
  { id: 'furnace', name: 'Furnace', output: 16, count: 1, inputs: [{ id: 3, count: 8 }], station: 'crafting_table' },
  { id: 'glass', name: 'Glass', output: 8, count: 1, inputs: [{ id: 4, count: 1 }, { id: 11, count: 1 }], station: 'furnace' },
  { id: 'wool', name: 'Wool', output: 19, count: 1, inputs: [{ id: 6, count: 4 }] },
  { id: 'cobblestone', name: 'Cobblestone', output: 21, count: 1, inputs: [{ id: 3, count: 1 }] },
  { id: 'sandstone', name: 'Sandstone ×4', output: 72, count: 4, inputs: [{ id: 4, count: 4 }] },
  { id: 'chest', name: 'Chest', output: 38, count: 1, inputs: [{ id: 7, count: 8 }], station: 'crafting_table' },
  { id: 'nether-bricks', name: 'Nether Bricks ×4', output: 70, count: 4, inputs: [{ id: 26, count: 4 }], station: 'crafting_table' },
  { id: 'end-stone-bricks', name: 'End Stone Bricks ×4', output: 71, count: 4, inputs: [{ id: 34, count: 4 }], station: 'crafting_table' },
  { id: 'bed', name: 'Bed', output: 87, count: 1, inputs: [{ id: 19, count: 3 }, { id: 7, count: 3 }], station: 'crafting_table' },
  { id: 'torch', name: 'Torches ×4', output: 88, count: 4, inputs: [{ id: 1009, count: 1 }, { id: 1001, count: 1 }] },
];

export function recipeById(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id);
}
