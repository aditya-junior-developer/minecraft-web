import { BLOCKS, RECIPES, getBlock, type Recipe, type ToolType } from './blocks';
import { getBlockIcon } from './textures';

export type ItemKind = 'material' | 'food' | 'tool' | 'armor' | 'special';
export type ItemIcon = 'tool' | 'armor' | 'food' | 'gem' | 'ingot' | 'eye' | 'cube';

export interface ItemDefinition {
  id: number;
  name: string;
  color: string;
  kind: ItemKind;
  icon: ItemIcon;
  tool?: ToolType;
  tier?: number;
  damage?: number;
  defense?: number;
  food?: number;
  durability?: number;
}

const item = (
  id: number,
  name: string,
  color: string,
  kind: ItemKind = 'material',
  icon: ItemIcon = kind === 'food' ? 'food' : kind === 'tool' ? 'tool' : kind === 'armor' ? 'armor' : 'ingot',
  options: Partial<ItemDefinition> = {},
): ItemDefinition => ({ id, name, color, kind, icon, ...options });

/** Non-block inventory items use IDs above the block registry. */
export const ITEMS: Record<number, ItemDefinition> = {
  1001: item(1001, 'Coal', '#303638', 'material', 'gem'),
  1002: item(1002, 'Iron Ingot', '#d8d8d8', 'material', 'ingot'),
  1003: item(1003, 'Gold Ingot', '#f2c94c', 'material', 'ingot'),
  1004: item(1004, 'Diamond', '#67e1dc', 'material', 'gem'),
  1005: item(1005, 'Nether Quartz', '#eee1cd', 'material', 'gem'),
  1006: item(1006, 'Redstone', '#c43d3d', 'material', 'gem'),
  1007: item(1007, 'Emerald', '#42b88a', 'material', 'gem'),
  1008: item(1008, 'Lapis Lazuli', '#3e62b5', 'material', 'gem'),
  1009: item(1009, 'Stick', '#8b5a2b', 'material', 'tool'),
  1010: item(1010, 'Apple', '#c94b45', 'food', 'food', { food: 4 }),
  1011: item(1011, 'Bread', '#c28b52', 'food', 'food', { food: 6 }),
  1012: item(1012, 'Cooked Beef', '#9b5548', 'food', 'food', { food: 8 }),
  1013: item(1013, 'Carrot', '#e58b35', 'food', 'food', { food: 3 }),
  1014: item(1014, 'Potato', '#b58a57', 'food', 'food', { food: 2 }),
  1015: item(1015, 'Leather', '#9b6b3e', 'material', 'cube'),
  1016: item(1016, 'Bone', '#e2e2d5', 'material', 'ingot'),
  1017: item(1017, 'String', '#e2e2d5', 'material', 'cube'),
  1018: item(1018, 'Gunpowder', '#555b66', 'material', 'gem'),
  1019: item(1019, 'Flint', '#555b66', 'material', 'gem'),
  1020: item(1020, 'Ender Pearl', '#6d5b8f', 'material', 'gem'),
  1021: item(1021, 'Blaze Rod', '#e5bd55', 'material', 'tool'),
  1022: item(1022, 'Ghast Tear', '#e8f4f4', 'material', 'gem'),
  1023: item(1023, 'Dragon Egg', '#292239', 'special', 'cube'),
  1024: item(1024, 'Eye of Ender', '#b8f5df', 'special', 'eye'),
  1025: item(1025, 'Flint and Steel', '#8c8c8c', 'special', 'tool'),
  1026: item(1026, 'Wheat', '#d8c36a', 'material', 'food'),
  1027: item(1027, 'Wheat Seeds', '#b8a45a', 'material', 'food'),
  1028: item(1028, 'Raw Beef', '#b86b65', 'food', 'food', { food: 3 }),
  1029: item(1029, 'Blaze Powder', '#f2c94c', 'material', 'gem'),
  1030: item(1030, 'Raw Chicken', '#d89a8a', 'food', 'food', { food: 2 }),
  1031: item(1031, 'Egg', '#eee5d5', 'material', 'food'),
  1032: item(1032, 'Rotten Flesh', '#6f7f4a', 'material', 'cube'),
  1033: item(1033, 'Arrow', '#b58a57', 'material', 'tool'),
  1034: item(1034, 'Shulker Shell', '#6d5b8f', 'material', 'cube'),
  1035: item(1035, 'Cooked Chicken', '#c98b62', 'food', 'food', { food: 6 }),
};

const toolMaterials = [
  { name: 'Wooden', tier: 0, color: '#a87942', durability: 60 },
  { name: 'Stone', tier: 1, color: '#858585', durability: 132 },
  { name: 'Iron', tier: 2, color: '#d8d8d8', durability: 251 },
  { name: 'Golden', tier: 1, color: '#f2c94c', durability: 33 },
  { name: 'Diamond', tier: 3, color: '#67e1dc', durability: 1562 },
] as const;

const toolTypes: Array<{ suffix: string; tool: ToolType; offset: number }> = [
  { suffix: 'Pickaxe', tool: 'pickaxe', offset: 0 },
  { suffix: 'Axe', tool: 'axe', offset: 5 },
  { suffix: 'Shovel', tool: 'shovel', offset: 10 },
  { suffix: 'Hoe', tool: 'hoe', offset: 15 },
  { suffix: 'Sword', tool: 'sword', offset: 20 },
];

toolMaterials.forEach((material, materialIndex) => {
  toolTypes.forEach((type, typeIndex) => {
    const id = 1100 + materialIndex * toolTypes.length + typeIndex;
    ITEMS[id] = item(id, `${material.name} ${type.suffix}`, material.color, 'tool', 'tool', {
      tool: type.tool,
      tier: material.tier,
      damage: type.tool === 'sword' ? 4 + material.tier * 2 : 2 + material.tier,
      durability: material.durability,
    });
  });
});

const armorSets = [
  { name: 'Leather', color: '#9b6b3e', defense: 1, id: 1200 },
  { name: 'Iron', color: '#d8d8d8', defense: 2, id: 1204 },
  { name: 'Diamond', color: '#67e1dc', defense: 3, id: 1208 },
] as const;
const armorParts = ['Cap', 'Tunic', 'Pants', 'Boots'];
armorSets.forEach((set) => {
  armorParts.forEach((part, index) => {
    const id = set.id + index;
    ITEMS[id] = item(id, `${set.name} ${part === 'Cap' ? 'Helmet' : part === 'Tunic' ? 'Chestplate' : part}`, set.color, 'armor', 'armor', {
      defense: set.defense + (index === 1 ? 1 : 0),
      durability: 100 + set.defense * 100,
    });
  });
});

export const ITEM_RECIPES: Recipe[] = [
  { id: 'sticks', name: 'Sticks ×4', output: 1009, count: 4, inputs: [{ id: 7, count: 2 }] },
  { id: 'wooden-pickaxe', name: 'Wooden Pickaxe', output: 1100, count: 1, inputs: [{ id: 7, count: 3 }, { id: 1009, count: 2 }] },
  { id: 'stone-pickaxe', name: 'Stone Pickaxe', output: 1105, count: 1, inputs: [{ id: 21, count: 3 }, { id: 1009, count: 2 }] },
  { id: 'iron-pickaxe', name: 'Iron Pickaxe', output: 1110, count: 1, inputs: [{ id: 1002, count: 3 }, { id: 1009, count: 2 }], station: 'crafting_table' },
  { id: 'wooden-sword', name: 'Wooden Sword', output: 1104, count: 1, inputs: [{ id: 7, count: 2 }, { id: 1009, count: 1 }] },
  { id: 'stone-sword', name: 'Stone Sword', output: 1109, count: 1, inputs: [{ id: 21, count: 2 }, { id: 1009, count: 1 }] },
  { id: 'iron-sword', name: 'Iron Sword', output: 1114, count: 1, inputs: [{ id: 1002, count: 2 }, { id: 1009, count: 1 }], station: 'crafting_table' },
  { id: 'iron-axe', name: 'Iron Axe', output: 1111, count: 1, inputs: [{ id: 1002, count: 3 }, { id: 1009, count: 2 }], station: 'crafting_table' },
  { id: 'iron-shovel', name: 'Iron Shovel', output: 1112, count: 1, inputs: [{ id: 1002, count: 1 }, { id: 1009, count: 2 }], station: 'crafting_table' },
  { id: 'iron-hoe', name: 'Iron Hoe', output: 1113, count: 1, inputs: [{ id: 1002, count: 2 }, { id: 1009, count: 2 }], station: 'crafting_table' },
  { id: 'bread', name: 'Bread', output: 1011, count: 1, inputs: [{ id: 1026, count: 3 }], station: 'crafting_table' },
  { id: 'cooked-beef', name: 'Cooked Beef', output: 1012, count: 1, inputs: [{ id: 1028, count: 1 }], station: 'furnace' },
  { id: 'flint-and-steel', name: 'Flint and Steel', output: 1025, count: 1, inputs: [{ id: 1002, count: 1 }, { id: 1019, count: 1 }], station: 'crafting_table' },
  { id: 'eye-of-ender', name: 'Eye of Ender', output: 1024, count: 1, inputs: [{ id: 1020, count: 1 }, { id: 1029, count: 1 }], station: 'crafting_table' },
  { id: 'iron-helmet', name: 'Iron Helmet', output: 1204, count: 1, inputs: [{ id: 1002, count: 5 }], station: 'crafting_table' },
  { id: 'iron-chestplate', name: 'Iron Chestplate', output: 1205, count: 1, inputs: [{ id: 1002, count: 8 }], station: 'crafting_table' },
  { id: 'diamond-helmet', name: 'Diamond Helmet', output: 1208, count: 1, inputs: [{ id: 1004, count: 5 }], station: 'crafting_table' },
  { id: 'diamond-chestplate', name: 'Diamond Chestplate', output: 1209, count: 1, inputs: [{ id: 1004, count: 8 }], station: 'crafting_table' },
];

// Generate the remaining variants from the registry itself. This keeps the
// crafting list complete as tools and armor are added, without duplicate IDs.
const toolMaterialIds = [7, 21, 1002, 1003, 1004] as const;
toolMaterials.forEach((material, materialIndex) => {
  toolTypes.forEach((type, typeIndex) => {
    const output = 1100 + materialIndex * toolTypes.length + typeIndex;
    if (ITEM_RECIPES.some((recipe) => recipe.output === output)) return;
    const materialId = toolMaterialIds[materialIndex];
    const materialCount = type.tool === 'sword' ? 2 : type.tool === 'shovel' ? 1 : type.tool === 'hoe' ? 2 : 3;
    const stickCount = type.tool === 'sword' ? 1 : 2;
    ITEM_RECIPES.push({
      id: `${material.name.toLowerCase()}-${type.suffix.toLowerCase()}`,
      name: `${material.name} ${type.suffix}`,
      output,
      count: 1,
      inputs: [{ id: materialId, count: materialCount }, { id: 1009, count: stickCount }],
      ...(materialIndex >= 2 ? { station: 'crafting_table' as const } : {}),
    });
  });
});

const armorMaterialIds = [1015, 1002, 1004] as const;
const armorCounts = [5, 8, 7, 4];
armorSets.forEach((set, setIndex) => {
  armorParts.forEach((part, partIndex) => {
    const output = set.id + partIndex;
    if (ITEM_RECIPES.some((recipe) => recipe.output === output)) return;
    const partName = part === 'Cap' ? 'Helmet' : part === 'Tunic' ? 'Chestplate' : part;
    ITEM_RECIPES.push({
      id: `${set.name.toLowerCase()}-${partName.toLowerCase()}`,
      name: `${set.name} ${partName}`,
      output,
      count: 1,
      inputs: [{ id: armorMaterialIds[setIndex], count: armorCounts[partIndex] }],
      station: 'crafting_table',
    });
  });
});

const storageBlocks = [
  { output: 57, input: 1002 },
  { output: 58, input: 1003 },
  { output: 59, input: 1004 },
  { output: 60, input: 1001 },
] as const;
storageBlocks.forEach(({ output, input }) => {
  if (ITEM_RECIPES.some((recipe) => recipe.output === output)) return;
  ITEM_RECIPES.push({
    id: `storage-${output}`,
    name: `${getBlock(output).name}`,
    output,
    count: 1,
    inputs: [{ id: input, count: 9 }],
    station: 'crafting_table',
  });
});

export const ALL_RECIPES: Recipe[] = [...RECIPES, ...ITEM_RECIPES];

export function allRecipeById(id: string): Recipe | undefined {
  return ALL_RECIPES.find((recipe) => recipe.id === id);
}

export function getItem(id: number): ItemDefinition | undefined {
  return ITEMS[id];
}

export function isItem(id: number): boolean {
  return Boolean(ITEMS[id]);
}

export function isKnownItem(id: number): boolean {
  return Boolean(BLOCKS[id] || ITEMS[id]);
}

export function getItemName(id: number): string {
  return ITEMS[id]?.name ?? (BLOCKS[id] ? getBlock(id).name : 'Unknown item');
}

export function getItemColor(id: number): string {
  return ITEMS[id]?.color ?? (BLOCKS[id] ? getBlock(id).color : '#777777');
}

const normalize = (value: string): string => value.toLowerCase().replace(/^minecraft:/, '').replace(/[\s_-]/g, '');
const aliases: Record<string, number> = {
  log: 5,
  oaklog: 5,
  planks: 7,
  oakplanks: 7,
  grass: 1,
  grassblock: 1,
  cobblestone: 21,
  stonebricks: 10,
  coal: 1001,
  iron: 1002,
  ironingot: 1002,
  gold: 1003,
  goldingot: 1003,
  diamond: 1004,
  stick: 1009,
  sticks: 1009,
  apple: 1010,
  bread: 1011,
  flintandsteel: 1025,
  eyeofender: 1024,
};

/** Resolve either a placeable block or an inventory item by ID or name. */
export function resolveItem(value: string): number | null {
  const normalized = normalize(value);
  if (/^\d+$/.test(normalized)) {
    const id = Number(normalized);
    return isKnownItem(id) ? id : null;
  }
  if (aliases[normalized] !== undefined) return aliases[normalized];
  const block = Object.values(BLOCKS).find((definition) => normalize(definition.name) === normalized);
  if (block) return block.id;
  const inventoryItem = Object.values(ITEMS).find((definition) => normalize(definition.name) === normalized);
  return inventoryItem?.id ?? null;
}

function itemSvg(definition: ItemDefinition): string {
  const color = definition.color;
  const dark = '#292929';
  let shape = `<rect x="14" y="14" width="36" height="36" rx="5" fill="${color}" stroke="${dark}" stroke-width="3"/>`;
  if (definition.icon === 'tool') {
    shape = `<path d="M14 51L45 17" stroke="#76502f" stroke-width="7" stroke-linecap="square"/><path d="M31 12L53 22L45 34L25 24Z" fill="${color}" stroke="${dark}" stroke-width="3"/>`;
  } else if (definition.icon === 'armor') {
    shape = `<path d="M17 13L47 13L54 25L46 32L46 53L18 53L18 32L10 25Z" fill="${color}" stroke="${dark}" stroke-width="3"/><path d="M25 13V25H39V13" fill="${dark}"/>`;
  } else if (definition.icon === 'food') {
    shape = `<circle cx="32" cy="35" r="19" fill="${color}" stroke="${dark}" stroke-width="3"/><path d="M32 15Q35 5 45 8" fill="none" stroke="#4f8131" stroke-width="4"/>`;
  } else if (definition.icon === 'gem' || definition.icon === 'eye') {
    shape = `<path d="M32 7L53 24L45 51L19 51L11 24Z" fill="${color}" stroke="${dark}" stroke-width="3"/><path d="M32 7V51M11 24H53" stroke="#ffffff88" stroke-width="2"/>`;
  } else if (definition.icon === 'ingot') {
    shape = `<path d="M13 22H51L57 46H7Z" fill="${color}" stroke="${dark}" stroke-width="3"/><path d="M18 27H46" stroke="#ffffff88" stroke-width="3"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${shape}</svg>`;
}

/** Block icons use the world atlas; item icons are original inline SVG art. */
export function getItemIcon(id: number): string {
  if (BLOCKS[id]) return getBlockIcon(id);
  const definition = ITEMS[id];
  if (!definition) return '';
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(itemSvg(definition))}`;
}
