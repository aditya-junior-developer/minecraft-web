import { describe, expect, it } from 'vitest';
import { blockDrops, canMine, getRecipe, ITEM, miningDuration } from '../shared/items';
import { advanceCreature, createCreature } from '../shared/creatures';
import {
  addExperience,
  addItem,
  craft,
  createSurvivalState,
  damageSurvival,
  eat,
  normalizeSurvivalState,
  removeItem,
  respawnSurvival,
  tickSurvival,
} from '../shared/survival';

describe('survival inventory and crafting', () => {
  it('normalizes unknown items and preserves bounded slot values', () => {
    const state = normalizeSurvivalState({
      health: 999,
      hunger: -4,
      deaths: 2.8,
      inventory: [
        { item: 21, count: 3 },
        { item: 99999, count: 4 },
        { item: 120, count: 999 },
      ],
    });
    expect(state.health).toBe(20);
    expect(state.hunger).toBe(0);
    expect(state.deaths).toBe(2);
    expect(state.inventory[0]).toMatchObject({ item: 21, count: 3 });
    expect(state.inventory[1]).toBeNull();
    expect(state.inventory[2]?.count).toBe(64);
  });

  it('requires the correct station and does not consume ingredients on a failed craft', () => {
    const state = createSurvivalState();
    state.inventory = Array(36).fill(null);
    addItem(state, 21, 10);
    addItem(state, ITEM.STICK, 4);
    const pickaxe = getRecipe('oak_pickaxe')!;
    expect(craft(state, pickaxe)).toBe(false);
    expect(state.inventory.some((stack) => stack?.item === ITEM.OAK_PICKAXE)).toBe(false);
    expect(craft(state, pickaxe, 'crafting_table')).toBe(true);
    expect(state.inventory.some((stack) => stack?.item === ITEM.OAK_PICKAXE)).toBe(true);
  });

  it('keeps ingredients when an oversized output cannot fit', () => {
    const state = createSurvivalState();
    state.inventory = Array.from({ length: 36 }, () => ({ item: 2, count: 64 }));
    state.inventory[0] = { item: 21, count: 2 };
    const before = state.inventory.map((stack) => stack ? { ...stack } : null);
    expect(craft(state, {
      id: 'oversized-test', name: 'Oversized test', output: { item: ITEM.STICK, count: 65 }, inputs: [{ item: 21, count: 1 }],
    })).toBe(false);
    expect(state.inventory).toEqual(before);
  });

  it('adds, removes, eats, damages, respawns, and levels through shared rules', () => {
    const state = createSurvivalState();
    expect(addItem(state, ITEM.APPLE, 2)).toBe(2);
    expect(removeItem(state, ITEM.APPLE, 1)).toBe(true);
    state.hunger = 10;
    const appleSlot = state.inventory.findIndex((stack) => stack?.item === ITEM.APPLE);
    expect(eat(state, appleSlot)).toBe(true);
    expect(state.hunger).toBe(15);
    const damaged = damageSurvival(state, 8);
    expect(damaged.died).toBe(false);
    expect(state.health).toBeLessThan(20);
    state.health = 1;
    expect(damageSurvival(state, 5).died).toBe(true);
    expect(state.deaths).toBe(1);
    respawnSurvival(state);
    expect(state.health).toBe(20);
    addExperience(state, 250);
    expect(state.level).toBe(2);
    expect(state.xp).toBe(150);
    const beforeHunger = state.hunger;
    tickSurvival(state, 45);
    expect(state.hunger).toBeLessThan(beforeHunger);
  });
});

describe('mining and creature rules', () => {
  it('enforces tool drops and liquid safety', () => {
    expect(blockDrops(3, 0)).toEqual([]);
    expect(blockDrops(3, ITEM.OAK_PICKAXE)).toEqual([{ item: 3, count: 1 }]);
    expect(canMine(30, ITEM.OAK_PICKAXE)).toBe(false);
    expect(canMine(34, ITEM.OAK_PICKAXE)).toBe(false);
    expect(miningDuration(3, ITEM.OAK_PICKAXE)).toBeLessThan(miningDuration(3, 0));
  });

  it('moves a creature toward a nearby survival player and attacks in range', () => {
    const mob = createCreature('mob-test', 'boar', { x: 0.5, y: 1, z: 0.5 });
    const player = { id: 'player-test', position: { x: 4.5, y: 1, z: 0.5 }, gameMode: 'survival' as const };
    const open = () => true;
    advanceCreature(mob, 0.25, [player], open);
    expect(mob.behavior).toBe('chase');
    expect(mob.position.x).toBeGreaterThan(0.5);
    mob.position = { x: 3.5, y: 1, z: 0.5 };
    advanceCreature(mob, 0.25, [player], open);
    expect(mob.behavior).toBe('attack');
    expect(mob.targetId).toBe(player.id);
  });
});
