import { getItem, getRecipe, type Recipe } from './items';

export type GameMode = 'creative' | 'survival' | 'adventure';
export type CraftingStation = 'crafting_table' | 'furnace';

export interface ItemStack {
  item: number;
  count: number;
  durability?: number;
}

export interface SurvivalState {
  health: number;
  hunger: number;
  xp: number;
  level: number;
  armor: number;
  deaths: number;
  kills: number;
  playtimeSeconds: number;
  inventory: Array<ItemStack | null>;
}

export const INVENTORY_SLOTS = 36;
export const HOTBAR_SLOTS = 9;
export const MAX_STACK_SIZE = 64;

export function createSurvivalState(): SurvivalState {
  const inventory = Array<ItemStack | null>(INVENTORY_SLOTS).fill(null);
  inventory[0] = { item: 21, count: 8 };
  inventory[1] = { item: 120, count: 2 };
  return {
    health: 20,
    hunger: 20,
    xp: 0,
    level: 1,
    armor: 0,
    deaths: 0,
    kills: 0,
    playtimeSeconds: 0,
    inventory,
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.floor(value))) : fallback;
}

/** Only accept known items and bounded values at every trust boundary. */
export function normalizeSurvivalState(value: unknown): SurvivalState {
  const base = createSurvivalState();
  if (!value || typeof value !== 'object') return base;
  const input = value as Partial<SurvivalState>;
  const inventory = Array<ItemStack | null>(INVENTORY_SLOTS).fill(null);
  if (Array.isArray(input.inventory)) {
    input.inventory.slice(0, INVENTORY_SLOTS).forEach((stack, index) => {
      if (!stack || typeof stack !== 'object') return;
      const item = stack.item;
      if (!Number.isInteger(item) || !getItem(item)) return;
      const count = clampInteger(stack.count, 0, MAX_STACK_SIZE, 0);
      if (count <= 0) return;
      const definition = getItem(item)!;
      const durability = definition.durability && typeof stack.durability === 'number' && Number.isFinite(stack.durability)
        ? clampInteger(stack.durability, 0, definition.durability, definition.durability)
        : definition.durability;
      inventory[index] = { item, count, ...(durability === undefined ? {} : { durability }) };
    });
  }
  return {
    health: clampNumber(input.health, 0, 20, base.health),
    hunger: clampNumber(input.hunger, 0, 20, base.hunger),
    xp: clampInteger(input.xp, 0, Number.MAX_SAFE_INTEGER, base.xp),
    level: clampInteger(input.level, 1, 999, base.level),
    armor: clampInteger(input.armor, 0, 20, base.armor),
    deaths: clampInteger(input.deaths, 0, Number.MAX_SAFE_INTEGER, base.deaths),
    kills: clampInteger(input.kills, 0, Number.MAX_SAFE_INTEGER, base.kills),
    playtimeSeconds: clampInteger(input.playtimeSeconds, 0, Number.MAX_SAFE_INTEGER, base.playtimeSeconds),
    inventory: input.inventory ? inventory : base.inventory,
  };
}

export function countItem(state: SurvivalState, item: number): number {
  return state.inventory.reduce((total, stack) => total + (stack?.item === item ? stack.count : 0), 0);
}

export function addItem(state: SurvivalState, item: number, count = 1): number {
  const definition = getItem(item);
  if (!definition || !Number.isInteger(count) || count <= 0) return 0;
  const max = definition.kind === 'tool' || definition.kind === 'armor' ? 1 : MAX_STACK_SIZE;
  let remaining = count;
  for (const stack of state.inventory) {
    if (remaining <= 0) break;
    if (stack?.item === item && stack.count < max) {
      const moved = Math.min(max - stack.count, remaining);
      stack.count += moved;
      remaining -= moved;
    }
  }
  for (let index = 0; index < state.inventory.length && remaining > 0; index += 1) {
    if (state.inventory[index]) continue;
    const moved = Math.min(max, remaining);
    state.inventory[index] = {
      item,
      count: moved,
      ...(definition.durability ? { durability: definition.durability } : {}),
    };
    remaining -= moved;
  }
  return count - remaining;
}

export function removeItem(state: SurvivalState, item: number, count = 1): boolean {
  if (!Number.isInteger(count) || count <= 0 || countItem(state, item) < count) return false;
  let remaining = count;
  for (let index = state.inventory.length - 1; index >= 0 && remaining > 0; index -= 1) {
    const stack = state.inventory[index];
    if (stack?.item !== item) continue;
    const removed = Math.min(stack.count, remaining);
    stack.count -= removed;
    remaining -= removed;
    if (stack.count <= 0) state.inventory[index] = null;
  }
  return remaining === 0;
}

export function canCraft(state: SurvivalState, recipe: Recipe, station?: CraftingStation | null): boolean {
  if (recipe.station && station !== recipe.station) return false;
  return recipe.inputs.every((input) => countItem(state, input.item) >= input.count);
}

/** Craft on a draft so insufficient space never consumes ingredients. */
export function craft(state: SurvivalState, recipe: Recipe, station?: CraftingStation | null): boolean {
  if (!canCraft(state, recipe, station)) return false;
  const draft: SurvivalState = {
    ...state,
    inventory: state.inventory.map((stack) => stack ? { ...stack } : null),
  };
  for (const input of recipe.inputs) removeItem(draft, input.item, input.count);
  if (addItem(draft, recipe.output.item, recipe.output.count) !== recipe.output.count) return false;
  state.inventory = draft.inventory;
  return true;
}

export function craftById(state: SurvivalState, recipeId: string, station?: CraftingStation | null): boolean {
  const recipe = getRecipe(recipeId);
  return recipe ? craft(state, recipe, station) : false;
}

export function damageSurvival(state: SurvivalState, amount: number): { state: SurvivalState; died: boolean } {
  if (!Number.isFinite(amount) || amount <= 0 || state.health <= 0) return { state, died: state.health <= 0 };
  const armorReduction = Math.min(0.6, state.armor * 0.04);
  const damage = Math.max(0.5, amount * (1 - armorReduction));
  state.health = Math.max(0, state.health - damage);
  if (state.health <= 0) {
    state.deaths += 1;
    return { state, died: true };
  }
  return { state, died: false };
}

export function respawnSurvival(state: SurvivalState): SurvivalState {
  state.health = 20;
  state.hunger = Math.max(10, state.hunger);
  return state;
}

export function eat(state: SurvivalState, slot: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) return false;
  const stack = state.inventory[slot];
  if (!stack) return false;
  const definition = getItem(stack.item);
  if (definition?.kind !== 'food' || state.hunger >= 20) return false;
  state.hunger = Math.min(20, state.hunger + (definition.food ?? 0));
  if (state.health > 0 && state.hunger >= 18) state.health = Math.min(20, state.health + 1);
  stack.count -= 1;
  if (stack.count <= 0) state.inventory[slot] = null;
  return true;
}

export function equipArmor(state: SurvivalState, slot: number): boolean {
  if (!Number.isInteger(slot) || slot < 0 || slot >= state.inventory.length) return false;
  const stack = state.inventory[slot];
  const definition = stack ? getItem(stack.item) : null;
  if (!definition || definition.kind !== 'armor' || !definition.armor) return false;
  state.armor = Math.max(state.armor, definition.armor);
  return true;
}

export function addExperience(state: SurvivalState, amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) return;
  state.xp += Math.floor(amount);
  while (state.level < 999 && state.xp >= state.level * 100) {
    state.xp -= state.level * 100;
    state.level += 1;
  }
}

/** A small server-ticked hunger cycle; no client supplied health is accepted. */
export function tickSurvival(state: SurvivalState, deltaSeconds: number): { died: boolean } {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0 || state.health <= 0) return { died: state.health <= 0 };
  state.playtimeSeconds += Math.floor(deltaSeconds);
  state.hunger = Math.max(0, state.hunger - deltaSeconds / 45);
  if (state.hunger <= 0) return damageSurvival(state, deltaSeconds * 0.5);
  return { died: false };
}
