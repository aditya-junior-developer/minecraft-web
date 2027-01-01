import type { Biome, Dimension } from './dimensions';

export type MobBehavior = 'passive' | 'hostile' | 'neutral' | 'flying' | 'boss';

export interface MobDefinition {
  kind: string;
  hostile: boolean;
  behavior: MobBehavior;
  dimensions: Dimension[];
  health: number;
  damage: number;
  speed: number;
  color: string;
  scale?: number;
  flying?: boolean;
  drop?: number;
  dropCount?: number;
  biome?: Biome;
}

const OVERWORLD: Dimension[] = ['overworld'];
const NETHER: Dimension[] = ['nether'];
const END: Dimension[] = ['end'];
const OVERWORLD_NETHER: Dimension[] = ['overworld', 'nether'];

const mob = (
  kind: string,
  behavior: MobBehavior,
  dimensions: Dimension[],
  health: number,
  damage: number,
  speed: number,
  color: string,
  options: Partial<MobDefinition> = {},
): MobDefinition => ({
  kind,
  behavior,
  dimensions,
  health,
  damage,
  speed,
  color,
  hostile: behavior === 'hostile' || behavior === 'boss',
  ...options,
});

/**
 * Original, code-drawn mob definitions. Keeping stats and spawning data here
 * makes every roster entry a real entity rather than a decorative label.
 */
export const MOB_DEFINITIONS: MobDefinition[] = [
  // Keep the original introductory creatures first for save/browser compatibility.
  mob('Cow', 'passive', OVERWORLD, 16, 0, 0.45, '#b78c6b', { drop: 1028 }),
  mob('Pig', 'passive', OVERWORLD, 10, 0, 0.5, '#e9a0a8', { drop: 1028 }),
  mob('Sheep', 'passive', OVERWORLD, 16, 0, 0.45, '#e2e2d5', { drop: 19 }),
  mob('Chicken', 'passive', OVERWORLD, 4, 0, 0.55, '#e7c84b', { drop: 1030 }),
  mob('Zombie', 'hostile', OVERWORLD_NETHER, 20, 2, 0.55, '#4f7d4a', { drop: 1032 }),
  mob('Creeper', 'hostile', OVERWORLD, 20, 4, 0.5, '#4f9b45', { drop: 1018 }),
  mob('Skeleton', 'hostile', OVERWORLD_NETHER, 20, 2, 0.5, '#d8d8c8', { drop: 1016 }),
  mob('Spider', 'hostile', OVERWORLD, 16, 2, 0.9, '#3b3540', { drop: 1017 }),

  mob('Cave Spider', 'hostile', OVERWORLD, 12, 2, 1.1, '#292329', { scale: 0.75, drop: 1017 }),
  mob('Enderman', 'neutral', [...OVERWORLD, ...END], 40, 4, 0.7, '#252331', { scale: 1.35, drop: 1020 }),
  mob('Witch', 'hostile', OVERWORLD, 26, 3, 0.45, '#6b7d4a', { drop: 1029 }),
  mob('Slime', 'hostile', OVERWORLD, 16, 2, 0.65, '#65b88a', { scale: 0.8, drop: 1017 }),
  mob('Phantom', 'flying', OVERWORLD, 20, 3, 1.2, '#292638', { flying: true, scale: 1.1, drop: 1022 }),
  mob('Drowned', 'hostile', OVERWORLD, 20, 3, 0.55, '#3f7774', { biome: 'ocean', drop: 1032 }),
  mob('Husk', 'hostile', OVERWORLD, 20, 2, 0.6, '#b59a62', { biome: 'desert', drop: 1032 }),
  mob('Stray', 'hostile', OVERWORLD, 20, 2, 0.5, '#d8e4e4', { biome: 'snowy', drop: 1016 }),
  mob('Pillager', 'hostile', OVERWORLD, 24, 3, 0.5, '#596b55', { drop: 1033 }),
  mob('Vindicator', 'hostile', OVERWORLD, 24, 4, 0.55, '#6b7d4a', { drop: 1033 }),
  mob('Evoker', 'hostile', OVERWORLD, 24, 4, 0.4, '#755b8f', { drop: 1029 }),
  mob('Guardian', 'hostile', OVERWORLD, 30, 3, 0.8, '#4b8b91', { biome: 'ocean', flying: true, drop: 1008 }),
  mob('Elder Guardian', 'hostile', OVERWORLD, 80, 5, 0.65, '#315f70', { biome: 'ocean', flying: true, scale: 1.5, drop: 1008 }),
  mob('Warden', 'hostile', OVERWORLD, 500, 8, 0.5, '#171821', { scale: 1.5, drop: 1004 }),

  mob('Blaze', 'hostile', NETHER, 20, 4, 0.8, '#e5bd55', { flying: true, drop: 1021 }),
  mob('Ghast', 'hostile', NETHER, 10, 4, 0.45, '#e8e8e8', { flying: true, scale: 1.5, drop: 1022 }),
  mob('Magma Cube', 'hostile', NETHER, 16, 4, 0.7, '#b85b35', { scale: 0.9, drop: 1029 }),
  mob('Wither Skeleton', 'hostile', NETHER, 20, 4, 0.5, '#5b5b66', { scale: 1.1, drop: 1016 }),
  mob('Hoglin', 'hostile', NETHER, 40, 4, 0.65, '#9b5548', { drop: 1028 }),
  mob('Piglin', 'neutral', NETHER, 20, 3, 0.55, '#d89a8a', { drop: 1003 }),
  mob('Zoglin', 'hostile', NETHER, 40, 4, 0.7, '#8b5a4a', { drop: 1032 }),

  mob('Shulker', 'hostile', END, 30, 4, 0.6, '#6d5b8f', { flying: true, drop: 1034 }),
  mob('Ender Dragon', 'boss', END, 200, 6, 1.1, '#252331', { flying: true, scale: 2.2, drop: 1023, dropCount: 1 }),

  mob('Horse', 'passive', OVERWORLD, 30, 0, 0.8, '#8b5a2b', { scale: 1.15, drop: 1015 }),
  mob('Donkey', 'passive', OVERWORLD, 30, 0, 0.75, '#8b817a', { scale: 1.1, drop: 1015 }),
  mob('Mule', 'passive', OVERWORLD, 30, 0, 0.75, '#6b5b4a', { scale: 1.1, drop: 1015 }),
  mob('Wolf', 'neutral', OVERWORLD, 20, 3, 0.8, '#8c8c8c', { drop: 1015 }),
  mob('Cat', 'passive', OVERWORLD, 10, 0, 0.7, '#d8a05b', { scale: 0.7, drop: 1015 }),
  mob('Ocelot', 'passive', OVERWORLD, 10, 0, 0.75, '#c28b52', { scale: 0.7, drop: 1015 }),
  mob('Villager', 'passive', OVERWORLD, 20, 0, 0.4, '#8b6f4e', { drop: 1007 }),
  mob('Iron Golem', 'neutral', OVERWORLD, 100, 5, 0.45, '#c5c5c5', { scale: 1.25, drop: 1002, dropCount: 3 }),
  mob('Snow Golem', 'passive', OVERWORLD, 20, 0, 0.4, '#f1f7f5', { drop: 1005 }),
  mob('Rabbit', 'passive', OVERWORLD, 3, 0, 0.9, '#b58a57', { scale: 0.45, drop: 1015 }),
  mob('Fox', 'passive', OVERWORLD, 10, 0, 0.85, '#c96b3e', { scale: 0.65, drop: 1028 }),
  mob('Panda', 'neutral', OVERWORLD, 20, 2, 0.5, '#e2e2d5', { drop: 1013 }),
  mob('Bee', 'neutral', OVERWORLD, 6, 2, 1.1, '#e5c84b', { flying: true, scale: 0.45, drop: 1008 }),
  mob('Turtle', 'passive', OVERWORLD, 30, 0, 0.35, '#4f8b68', { scale: 0.8, drop: 1013 }),
  mob('Dolphin', 'passive', OVERWORLD, 10, 0, 1.1, '#6ba8c9', { biome: 'ocean', flying: true, scale: 0.8, drop: 1028 }),
  mob('Goat', 'neutral', OVERWORLD, 10, 2, 0.7, '#e2e2d5', { drop: 1015 }),
  mob('Frog', 'passive', OVERWORLD, 8, 0, 0.65, '#4f9b45', { scale: 0.55, drop: 1013 }),
  mob('Axolotl', 'passive', OVERWORLD, 14, 0, 0.7, '#e59aa5', { biome: 'ocean', flying: true, scale: 0.6, drop: 1030 }),
  mob('Bat', 'passive', OVERWORLD, 6, 0, 1.2, '#3b3540', { flying: true, scale: 0.45, drop: 1017 }),
  mob('Squid', 'passive', OVERWORLD, 10, 0, 0.5, '#6b5b8f', { biome: 'ocean', flying: true, scale: 0.7, drop: 1017 }),
  mob('Polar Bear', 'neutral', OVERWORLD, 30, 4, 0.6, '#f1f7f5', { biome: 'snowy', drop: 1028 }),
  mob('Mooshroom', 'passive', OVERWORLD, 16, 0, 0.45, '#a84b4b', { drop: 1028 }),
];

export function getMobDefinition(kind: string): MobDefinition | undefined {
  return MOB_DEFINITIONS.find((definition) => definition.kind === kind);
}

export function mobsForDimension(dimension: Dimension): MobDefinition[] {
  return MOB_DEFINITIONS.filter((definition) => definition.dimensions.includes(dimension));
}
