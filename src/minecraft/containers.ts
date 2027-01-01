import type { Dimension } from './dimensions';

export type ContainerKind = 'chest' | 'furnace';

export interface ContainerState {
  kind: ContainerKind;
  dimension: Dimension;
  x: number;
  y: number;
  z: number;
  items: Record<number, number>;
  input?: number;
  fuel?: number;
  output?: number;
  progress: number;
}

export interface FurnaceRecipe {
  input: number;
  output: number;
  seconds: number;
}

/** Original, small smelting set tied to actual inventory items and blocks. */
export const FURNACE_RECIPES: FurnaceRecipe[] = [
  { input: 4, output: 8, seconds: 3 },
  { input: 11, output: 1001, seconds: 3 },
  { input: 12, output: 1002, seconds: 4 },
  { input: 13, output: 1003, seconds: 4 },
  { input: 31, output: 1003, seconds: 4 },
  { input: 32, output: 1005, seconds: 4 },
  { input: 1028, output: 1012, seconds: 3 },
  { input: 1030, output: 1035, seconds: 3 },
];

const FUELS = new Set([1001, 1029, 5, 7, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51]);

export function containerKey(dimension: Dimension, x: number, y: number, z: number): string {
  return `${dimension}:${x},${y},${z}`;
}

export function furnaceRecipe(input: number | undefined): FurnaceRecipe | undefined {
  return input === undefined ? undefined : FURNACE_RECIPES.find((recipe) => recipe.input === input);
}

export function isFurnaceFuel(id: number | undefined): boolean {
  return id !== undefined && FUELS.has(id);
}
