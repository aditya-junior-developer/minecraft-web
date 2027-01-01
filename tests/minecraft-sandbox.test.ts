import { describe, expect, it } from 'vitest';
import { BLOCKS, getBlock, isPlaceableBlock } from '../src/minecraft/blocks';
import { DIMENSION_DEFINITIONS } from '../src/minecraft/dimensions';
import { ITEMS, ALL_RECIPES, getItem, resolveItem } from '../src/minecraft/items';
import { MOB_DEFINITIONS, mobsForDimension } from '../src/minecraft/mobs';
import { ensurePortalFrame, findPortal, getPortalDestination, isCompletePortalFrame } from '../src/minecraft/portals';
import { collides, VoxelWorld } from '../src/minecraft/world';
import { containerKey, furnaceRecipe, isFurnaceFuel } from '../src/minecraft/containers';

describe('full local sandbox registries', () => {
  it('preserves original block IDs and appends functional content', () => {
    expect(getBlock(1).name).toBe('Grass Block');
    expect(getBlock(20).name).toBe('Lava');
    expect(getBlock(21).name).toBe('Cobblestone');
    expect(new Set(Object.values(BLOCKS).map((block) => block.id)).size).toBe(Object.keys(BLOCKS).length);
    expect(isPlaceableBlock(77)).toBe(true);
    expect(getBlock(80).solid).toBe(false);
  });

  it('generates deterministic, safe spawns in every dimension', () => {
    for (const dimension of Object.keys(DIMENSION_DEFINITIONS) as Array<keyof typeof DIMENSION_DEFINITIONS>) {
      const first = new VoxelWorld(1234, dimension);
      const second = new VoxelWorld(1234, dimension);
      expect(first.getSpawn()).toEqual(second.getSpawn());
      expect(collides(first, first.getSpawn())).toBe(false);
      expect(first.dimension).toBe(dimension);
    }
    expect(mobsForDimension('nether').some((mob) => mob.kind === 'Blaze')).toBe(true);
    expect(mobsForDimension('end').some((mob) => mob.kind === 'Ender Dragon')).toBe(true);
  });

  it('builds complete portals and scales Nether coordinates', () => {
    const world = new VoxelWorld(42, 'overworld');
    const spawn = world.getSpawn();
    const portal = ensurePortalFrame(world, 'nether', spawn);
    expect(findPortal(world, { x: portal.x, y: portal.y - 0.5, z: portal.z })).not.toBeNull();
    expect(isCompletePortalFrame(world, portal)).toBe(true);
    expect(getPortalDestination('overworld', 'nether', { x: 80, y: 20, z: -16 })).toEqual({ dimension: 'nether', x: 10, z: -2 });
    expect(getPortalDestination('nether', 'nether', { x: 10, y: 20, z: -2 })).toEqual({ dimension: 'overworld', x: 80, z: -16 });
    const endPortal = ensurePortalFrame(world, 'end', spawn);
    expect(isCompletePortalFrame(world, endPortal)).toBe(true);
    expect(collides(world, { x: endPortal.x, y: endPortal.y, z: endPortal.z })).toBe(false);
  });

  it('provides distinct tools, armor, food, recipes, and mob drops', () => {
    const toolIds = Object.values(ITEMS).filter((item) => item.kind === 'tool').map((item) => item.id);
    expect(new Set(toolIds).size).toBe(toolIds.length);
    expect(resolveItem('iron pickaxe')).toBe(1110);
    expect(getItem(1110)?.tool).toBe('pickaxe');
    expect(getItem(1204)?.kind).toBe('armor');
    expect(getItem(1011)?.food).toBeGreaterThan(0);
    for (const definition of Object.values(ITEMS).filter((item) => item.kind === 'tool' || item.kind === 'armor')) {
      expect(ALL_RECIPES.some((recipe) => recipe.output === definition.id), definition.name).toBe(true);
    }
    for (const recipe of ALL_RECIPES) {
      expect(getItem(recipe.output) ?? BLOCKS[recipe.output]).toBeTruthy();
      for (const input of recipe.inputs) expect(getItem(input.id) ?? BLOCKS[input.id]).toBeTruthy();
    }
    for (const mob of MOB_DEFINITIONS) {
      expect(mob.health).toBeGreaterThan(0);
      if (mob.drop) expect(getItem(mob.drop) ?? BLOCKS[mob.drop]).toBeTruthy();
    }
  });

  it('provides persistent containers and real furnace recipes/fuel', () => {
    expect(containerKey('nether', 2, 30, -4)).toBe('nether:2,30,-4');
    expect(furnaceRecipe(1028)?.output).toBe(1012);
    expect(furnaceRecipe(4)?.output).toBe(8);
    expect(furnaceRecipe(1009)).toBeUndefined();
    expect(isFurnaceFuel(1001)).toBe(true);
    expect(isFurnaceFuel(1028)).toBe(false);
  });

  it('allows crop edits without making plants solid', () => {
    const world = new VoxelWorld(7, 'overworld');
    world.setBlock(0, 30, 0, 78);
    expect(world.getBlock(0, 30, 0)).toBe(78);
    expect(getBlock(78).solid).toBe(false);
    world.setBlock(0, 30, 0, 80);
    expect(world.getBlock(0, 30, 0)).toBe(80);
  });
});
