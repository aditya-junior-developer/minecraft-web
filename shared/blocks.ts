export interface BlockDefinition {
  id: number;
  name: string;
  top: string;
  side: string;
  bottom?: string;
  transparent?: boolean;
  liquid?: boolean;
  breakable?: boolean;
  hardness?: number;
  color: string;
}

const block = (definition: BlockDefinition): BlockDefinition => ({
  breakable: true,
  hardness: 1,
  ...definition,
});

export const BLOCKS: Record<number, BlockDefinition> = {
  0: block({ id: 0, name: 'Air', top: 'air', side: 'air', color: '#000000', breakable: false }),
  1: block({ id: 1, name: 'Meadow Grass', top: 'grass_top', side: 'grass_side', bottom: 'dirt', color: '#72a85b', hardness: 0.7 }),
  2: block({ id: 2, name: 'Loam', top: 'dirt', side: 'dirt', color: '#8a6246', hardness: 0.6 }),
  3: block({ id: 3, name: 'Stone', top: 'stone', side: 'stone', color: '#858b89', hardness: 1.5 }),
  4: block({ id: 4, name: 'Dune Sand', top: 'sand', side: 'sand', color: '#d8c28a', hardness: 0.5 }),
  5: block({ id: 5, name: 'Gravel', top: 'gravel', side: 'gravel', color: '#85817a', hardness: 0.8 }),
  6: block({ id: 6, name: 'Powder Snow', top: 'snow', side: 'snow', color: '#e8f3f2', hardness: 0.4 }),
  7: block({ id: 7, name: 'Glacier Ice', top: 'ice', side: 'ice', transparent: true, color: '#8cc9d8', hardness: 0.5 }),
  8: block({ id: 8, name: 'River Clay', top: 'clay', side: 'clay', color: '#8799a0', hardness: 0.6 }),
  9: block({ id: 9, name: 'Dark Mud', top: 'mud', side: 'mud', color: '#5c4b3c', hardness: 0.6 }),
  10: block({ id: 10, name: 'Bedrock', top: 'bedrock', side: 'bedrock', color: '#292d2d', breakable: false }),
  11: block({ id: 11, name: 'CoalOre', top: 'coal_ore', side: 'coal_ore', color: '#4c5150', hardness: 2 }),
  12: block({ id: 12, name: 'CopperOre', top: 'copper_ore', side: 'copper_ore', color: '#a76f52', hardness: 2 }),
  13: block({ id: 13, name: 'IronOre', top: 'iron_ore', side: 'iron_ore', color: '#b5aaa0', hardness: 2.2 }),
  14: block({ id: 14, name: 'GoldOre', top: 'gold_ore', side: 'gold_ore', color: '#e5bd55', hardness: 2.5 }),
  15: block({ id: 15, name: 'Emberstone', top: 'ember_ore', side: 'ember_ore', color: '#d85c4c', hardness: 2.8 }),
  16: block({ id: 16, name: 'Azure Crystal', top: 'azure_ore', side: 'azure_ore', color: '#5599d8', hardness: 2.8 }),
  17: block({ id: 17, name: 'EmeraldOre', top: 'emerald_ore', side: 'emerald_ore', color: '#42b978', hardness: 3 }),
  18: block({ id: 18, name: 'DiamondOre', top: 'diamond_ore', side: 'diamond_ore', color: '#67e1dc', hardness: 3.2 }),
  19: block({ id: 19, name: 'VoidCrystal', top: 'void_ore', side: 'void_ore', color: '#a27bd4', hardness: 4 }),
  20: block({ id: 20, name: 'Oak Log', top: 'log_top', side: 'log_side', color: '#9a7048', hardness: 1.2 }),
  21: block({ id: 21, name: 'Oak Planks', top: 'planks', side: 'planks', color: '#b58a57', hardness: 1 }),
  22: block({ id: 22, name: 'Canopy Leaves', top: 'leaves', side: 'leaves', transparent: true, color: '#4e8b50', hardness: 0.3 }),
  23: block({ id: 23, name: 'Glass', top: 'glass', side: 'glass', transparent: true, color: '#b9e1e2', hardness: 0.3 }),
  24: block({ id: 24, name: 'Stone Bricks', top: 'stone_bricks', side: 'stone_bricks', color: '#929a96', hardness: 1.8 }),
  25: block({ id: 25, name: 'Clay Bricks', top: 'bricks', side: 'bricks', color: '#b86f5b', hardness: 1.5 }),
  26: block({ id: 26, name: 'Concrete', top: 'concrete', side: 'concrete', color: '#c6c5b9', hardness: 1.4 }),
  27: block({ id: 27, name: 'Wool', top: 'wool', side: 'wool', color: '#d5d0c2', hardness: 0.5 }),
  28: block({ id: 28, name: 'Lumen Block', top: 'lumen', side: 'lumen', color: '#f4d77b', hardness: 0.5 }),
  29: block({ id: 29, name: 'Snow Block', top: 'snow_block', side: 'snow_block', color: '#f1f7f5', hardness: 0.5 }),
  30: block({ id: 30, name: 'Water', top: 'water', side: 'water', transparent: true, liquid: true, breakable: false, color: '#4b9fc0', hardness: 0 }),
  31: block({ id: 31, name: 'Furnace', top: 'furnace', side: 'furnace', color: '#777b78', hardness: 2 }),
  32: block({ id: 32, name: 'Crafting Table', top: 'crafting_top', side: 'crafting_side', bottom: 'planks', color: '#b58a57', hardness: 1.2 }),
  33: block({ id: 33, name: 'Chest', top: 'chest_top', side: 'chest_side', color: '#b58a57', hardness: 1 }),
  34: block({ id: 34, name: 'Lava', top: 'lava', side: 'lava', transparent: true, liquid: true, breakable: false, color: '#e56b35', hardness: 0 }),
};

export const PLACEABLE_BLOCKS = Object.values(BLOCKS)
  .filter((definition) => definition.id !== 0 && !definition.liquid)
  .map((definition) => definition.id);

export function getBlock(id: number): BlockDefinition {
  return BLOCKS[id] ?? BLOCKS[0];
}

export function isSolid(id: number): boolean {
  const definition = getBlock(id);
  return definition.id !== 0 && !definition.liquid;
}

export function isOpaque(id: number): boolean {
  const definition = getBlock(id);
  return definition.id !== 0 && !definition.transparent && !definition.liquid;
}

export function isTransparent(id: number): boolean {
  const definition = getBlock(id);
  return definition.id === 0 || Boolean(definition.transparent || definition.liquid);
}
