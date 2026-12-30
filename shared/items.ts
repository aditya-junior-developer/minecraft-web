import { BLOCKS, getBlock } from './blocks';

export const ITEM = {
  COAL: 100,
  COPPER_INGOT: 101,
  IRON_INGOT: 102,
  GOLD_INGOT: 103,
  EMBER_DUST: 104,
  AZURE_CRYSTAL: 105,
  EMERALD: 106,
  DIAMOND: 107,
  VOID_SHARD: 108,
  STICK: 110,
  OAK_PICKAXE: 111,
  OAK_AXE: 112,
  OAK_SHOVEL: 113,
  OAK_SWORD: 114,
  APPLE: 120,
  BREAD: 121,
  WHEAT: 122,
  SEEDS: 123,
  LEATHER: 124,
  LEATHER_BOOTS: 125,
  RAW_COPPER: 130,
  RAW_IRON: 131,
  RAW_GOLD: 132,
} as const;

export type ToolKind = 'pickaxe' | 'axe' | 'shovel' | 'sword';
export type ItemKind = 'block' | 'material' | 'tool' | 'food' | 'armor';

export interface ItemDefinition {
  id: number;
  name: string;
  kind: ItemKind;
  color: string;
  blockId?: number;
  tool?: ToolKind;
  damage?: number;
  durability?: number;
  food?: number;
  armor?: number;
}

const definitions: Record<number, ItemDefinition> = {
  [ITEM.COAL]: { id: ITEM.COAL, name: 'Coal', kind: 'material', color: '#303638' },
  [ITEM.COPPER_INGOT]: { id: ITEM.COPPER_INGOT, name: 'Copper Ingot', kind: 'material', color: '#c47b55' },
  [ITEM.IRON_INGOT]: { id: ITEM.IRON_INGOT, name: 'Iron Ingot', kind: 'material', color: '#d0c2b4' },
  [ITEM.GOLD_INGOT]: { id: ITEM.GOLD_INGOT, name: 'Gold Ingot', kind: 'material', color: '#f0c84f' },
  [ITEM.EMBER_DUST]: { id: ITEM.EMBER_DUST, name: 'Ember Dust', kind: 'material', color: '#e36b51' },
  [ITEM.AZURE_CRYSTAL]: { id: ITEM.AZURE_CRYSTAL, name: 'Azure Crystal', kind: 'material', color: '#65b9ed' },
  [ITEM.EMERALD]: { id: ITEM.EMERALD, name: 'Emerald', kind: 'material', color: '#55d58a' },
  [ITEM.DIAMOND]: { id: ITEM.DIAMOND, name: 'Diamond', kind: 'material', color: '#75f0e5' },
  [ITEM.VOID_SHARD]: { id: ITEM.VOID_SHARD, name: 'Void Shard', kind: 'material', color: '#b58ae8' },
  [ITEM.STICK]: { id: ITEM.STICK, name: 'Stick', kind: 'material', color: '#9a7048' },
  [ITEM.OAK_PICKAXE]: { id: ITEM.OAK_PICKAXE, name: 'Oak Pickaxe', kind: 'tool', color: '#b58a57', tool: 'pickaxe', damage: 3, durability: 60 },
  [ITEM.OAK_AXE]: { id: ITEM.OAK_AXE, name: 'Oak Axe', kind: 'tool', color: '#b58a57', tool: 'axe', damage: 4, durability: 60 },
  [ITEM.OAK_SHOVEL]: { id: ITEM.OAK_SHOVEL, name: 'Oak Shovel', kind: 'tool', color: '#b58a57', tool: 'shovel', damage: 2, durability: 60 },
  [ITEM.OAK_SWORD]: { id: ITEM.OAK_SWORD, name: 'Oak Sword', kind: 'tool', color: '#b58a57', tool: 'sword', damage: 5, durability: 60 },
  [ITEM.APPLE]: { id: ITEM.APPLE, name: 'Apple', kind: 'food', color: '#d95852', food: 5 },
  [ITEM.BREAD]: { id: ITEM.BREAD, name: 'Bread', kind: 'food', color: '#d5a55f', food: 8 },
  [ITEM.WHEAT]: { id: ITEM.WHEAT, name: 'Wheat', kind: 'material', color: '#d8bd68' },
  [ITEM.SEEDS]: { id: ITEM.SEEDS, name: 'Seeds', kind: 'material', color: '#8da85b' },
  [ITEM.LEATHER]: { id: ITEM.LEATHER, name: 'Leather', kind: 'material', color: '#a87550' },
  [ITEM.LEATHER_BOOTS]: { id: ITEM.LEATHER_BOOTS, name: 'Leather Boots', kind: 'armor', color: '#a87550', armor: 1, durability: 80 },
  [ITEM.RAW_COPPER]: { id: ITEM.RAW_COPPER, name: 'Raw Copper', kind: 'material', color: '#c47b55' },
  [ITEM.RAW_IRON]: { id: ITEM.RAW_IRON, name: 'Raw Iron', kind: 'material', color: '#d0c2b4' },
  [ITEM.RAW_GOLD]: { id: ITEM.RAW_GOLD, name: 'Raw Gold', kind: 'material', color: '#f0c84f' },
};

for (const definition of Object.values(BLOCKS)) {
  if (definition.id === 0 || definition.id === 30) continue;
  definitions[definition.id] = {
    id: definition.id,
    name: definition.name,
    kind: 'block',
    color: definition.color,
    blockId: definition.id,
  };
}

export function getItem(id: number): ItemDefinition | null {
  return definitions[id] ?? null;
}

export function getItemName(id: number): string {
  return getItem(id)?.name ?? `Item ${id}`;
}

export function isTool(id: number): boolean {
  return getItem(id)?.kind === 'tool';
}

export function toolMatches(blockId: number, toolId: number): boolean {
  const tool = getItem(toolId)?.tool;
  if (!tool) return false;
  if (tool === 'pickaxe') return blockId === 3 || (blockId >= 11 && blockId <= 19) || blockId === 24 || blockId === 31;
  if (tool === 'axe') return blockId === 20 || blockId === 21 || blockId === 32;
  if (tool === 'shovel') return [1, 2, 4, 5, 6, 8, 9, 29].includes(blockId);
  if (tool === 'sword') return blockId === 22;
  return false;
}

export function miningDuration(blockId: number, toolId: number): number {
  const hardness = getBlock(blockId).hardness ?? 1;
  const matches = toolMatches(blockId, toolId);
  const speed = matches ? 3 : 1;
  return Math.max(0.12, (hardness / speed) * 0.65);
}

export function canMine(blockId: number, toolId: number): boolean {
  const definition = getBlock(blockId);
  if (!definition.breakable) return false;
  // Wooden tools are the first tier. Harder ore simply takes longer rather than
  // introducing an unobtainable progression gate in this early catalogue.
  return definition.id !== 30 && definition.id !== 34;
}

export interface DropDefinition { item: number; count: number; chance?: number }

export function blockDrops(blockId: number, toolId: number): DropDefinition[] {
  if (!canMine(blockId, toolId)) return [];
  const requiresPickaxe = blockId === 3 || (blockId >= 11 && blockId <= 19) || blockId === 24 || blockId === 31;
  if (requiresPickaxe && getItem(toolId)?.tool !== 'pickaxe') return [];
  const drops: Record<number, DropDefinition[]> = {
    1: [{ item: 2, count: 1 }],
    3: [{ item: 3, count: 1 }],
    11: [{ item: ITEM.COAL, count: 1 }],
    12: [{ item: ITEM.RAW_COPPER, count: 1 }],
    13: [{ item: ITEM.RAW_IRON, count: 1 }],
    14: [{ item: ITEM.RAW_GOLD, count: 1 }],
    15: [{ item: ITEM.EMBER_DUST, count: 1 }],
    16: [{ item: ITEM.AZURE_CRYSTAL, count: 1 }],
    17: [{ item: ITEM.EMERALD, count: 1 }],
    18: [{ item: ITEM.DIAMOND, count: 1 }],
    19: [{ item: ITEM.VOID_SHARD, count: 1 }],
    22: [{ item: 22, count: 1 }, { item: ITEM.APPLE, count: 1, chance: 0.08 }],
  };
  return drops[blockId] ?? [{ item: blockId, count: 1 }];
}

export interface RecipeInput { item: number; count: number }
export interface Recipe {
  id: string;
  name: string;
  output: RecipeInput;
  inputs: RecipeInput[];
  station?: 'crafting_table' | 'furnace';
}

export const RECIPES: Recipe[] = [
  { id: 'oak_planks', name: 'Oak Planks', output: { item: 21, count: 4 }, inputs: [{ item: 20, count: 1 }] },
  { id: 'sticks', name: 'Sticks', output: { item: ITEM.STICK, count: 4 }, inputs: [{ item: 21, count: 2 }] },
  { id: 'crafting_table', name: 'Crafting Table', output: { item: 32, count: 1 }, inputs: [{ item: 21, count: 4 }] },
  { id: 'furnace', name: 'Furnace', output: { item: 31, count: 1 }, inputs: [{ item: 3, count: 8 }, { item: ITEM.COAL, count: 1 }] },
  { id: 'chest', name: 'Chest', output: { item: 33, count: 1 }, inputs: [{ item: 21, count: 8 }] },
  { id: 'oak_pickaxe', name: 'Oak Pickaxe', output: { item: ITEM.OAK_PICKAXE, count: 1 }, inputs: [{ item: 21, count: 3 }, { item: ITEM.STICK, count: 2 }], station: 'crafting_table' },
  { id: 'oak_axe', name: 'Oak Axe', output: { item: ITEM.OAK_AXE, count: 1 }, inputs: [{ item: 21, count: 3 }, { item: ITEM.STICK, count: 2 }], station: 'crafting_table' },
  { id: 'oak_shovel', name: 'Oak Shovel', output: { item: ITEM.OAK_SHOVEL, count: 1 }, inputs: [{ item: 21, count: 1 }, { item: ITEM.STICK, count: 2 }], station: 'crafting_table' },
  { id: 'oak_sword', name: 'Oak Sword', output: { item: ITEM.OAK_SWORD, count: 1 }, inputs: [{ item: 21, count: 2 }, { item: ITEM.STICK, count: 1 }], station: 'crafting_table' },
  { id: 'bread', name: 'Bread', output: { item: ITEM.BREAD, count: 1 }, inputs: [{ item: ITEM.WHEAT, count: 3 }] },
  { id: 'leather_boots', name: 'Leather Boots', output: { item: ITEM.LEATHER_BOOTS, count: 1 }, inputs: [{ item: ITEM.LEATHER, count: 4 }] },
  { id: 'copper_ingot', name: 'Copper Ingot', output: { item: ITEM.COPPER_INGOT, count: 1 }, inputs: [{ item: ITEM.RAW_COPPER, count: 1 }], station: 'furnace' },
  { id: 'iron_ingot', name: 'Iron Ingot', output: { item: ITEM.IRON_INGOT, count: 1 }, inputs: [{ item: ITEM.RAW_IRON, count: 1 }], station: 'furnace' },
  { id: 'gold_ingot', name: 'Gold Ingot', output: { item: ITEM.GOLD_INGOT, count: 1 }, inputs: [{ item: ITEM.RAW_GOLD, count: 1 }], station: 'furnace' },
];

export function getRecipe(id: string): Recipe | undefined {
  return RECIPES.find((recipe) => recipe.id === id);
}
