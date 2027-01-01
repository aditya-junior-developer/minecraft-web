import { getBlock } from './blocks';
import type { Dimension } from './dimensions';
import type { Vec3, VoxelWorld } from './world';

export type PortalKind = 'nether' | 'end';

export interface PortalLocation extends Vec3 {
  kind: PortalKind;
}

export interface PortalDestination {
  dimension: Dimension;
  x: number;
  z: number;
}

/**
 * Build a small, real portal frame in the current dimension. The frame is
 * stored as ordinary block edits, so it survives saves and chunk reloads.
 */
export function ensurePortalFrame(world: VoxelWorld, kind: PortalKind, origin?: Vec3): PortalLocation {
  const spawn = origin ?? world.getSpawn();
  const x = Math.floor(spawn.x) + (kind === 'nether' ? 6 : -6);
  const z = Math.floor(spawn.z);
  const baseY = Math.max(1, world.getSurfaceHeight(x, z));
  const existing = world.getBlock(x, baseY + 1, z);
  if (getBlock(existing).portal === kind) return { x: x + 0.5, y: baseY + 1, z: z + 0.5, kind };

  if (kind === 'end') {
    // A two-block-high opening fits the player collision box. The center is
    // portal, with obsidian on the sides, floor, and top of the frame.
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dy = 0; dy <= 3; dy += 1) {
        const border = dx !== 0 || (dy !== 1 && dy !== 2);
        world.setBlock(x + dx, baseY + dy, z, border ? 23 : 25);
      }
    }
    return { x: x + 0.5, y: baseY + 1, z: z + 0.5, kind };
  }

  // Clear the interior and frame footprint, then build a 2×3 portal opening.
  for (let dx = -1; dx <= 2; dx += 1) {
    for (let dy = 0; dy <= 4; dy += 1) world.setBlock(x + dx, baseY + dy, z, 0);
  }
  for (let dx = -1; dx <= 2; dx += 1) {
    world.setBlock(x + dx, baseY, z, 23);
    world.setBlock(x + dx, baseY + 4, z, 23);
  }
  for (let dy = 0; dy <= 4; dy += 1) {
    world.setBlock(x - 1, baseY + dy, z, 23);
    world.setBlock(x + 2, baseY + dy, z, 23);
  }
  for (let dx = 0; dx <= 1; dx += 1) {
    for (let dy = 1; dy <= 3; dy += 1) world.setBlock(x + dx, baseY + dy, z, 24);
  }
  return { x: x + 0.5, y: baseY + 1, z: z + 0.5, kind };
}

/** Find a portal at the player's feet or head, not merely nearby scenery. */
export function findPortal(world: VoxelWorld, position: Vec3): PortalLocation | null {
  const x = Math.floor(position.x);
  const y = Math.floor(position.y);
  const z = Math.floor(position.z);
  for (let offsetY = 0; offsetY <= 1; offsetY += 1) {
    const definition = getBlock(world.getBlock(x, y + offsetY, z));
    if (definition.portal) return { x: x + 0.5, y: y + offsetY + 0.5, z: z + 0.5, kind: definition.portal };
  }
  return null;
}

/** Return the scaled destination associated with a portal, if one exists. */
export function getPortalDestination(
  from: Dimension,
  kind: PortalKind,
  position: Vec3,
): PortalDestination | null {
  if (kind === 'nether' && from === 'overworld') {
    return { dimension: 'nether', x: position.x / 8, z: position.z / 8 };
  }
  if (kind === 'nether' && from === 'nether') {
    return { dimension: 'overworld', x: position.x * 8, z: position.z * 8 };
  }
  if (kind === 'end' && from === 'overworld') return { dimension: 'end', x: 0, z: 0 };
  if (kind === 'end' && from === 'end') return { dimension: 'overworld', x: 0, z: 0 };
  return null;
}

/** Validate the two frame shapes independently of the renderer. */
export function isCompletePortalFrame(world: VoxelWorld, location: PortalLocation): boolean {
  const x = Math.floor(location.x);
  const y = Math.floor(location.y);
  const z = Math.floor(location.z);
  if (getBlock(world.getBlock(x, y, z)).portal !== location.kind) return false;
  if (location.kind === 'end') {
    const sidesAndFloor = getBlock(world.getBlock(x - 1, y, z)).id === 23
      && getBlock(world.getBlock(x + 1, y, z)).id === 23
      && getBlock(world.getBlock(x, y - 1, z)).id === 23;
    const upperOpening = getBlock(world.getBlock(x, y + 1, z)).portal === 'end'
      && getBlock(world.getBlock(x, y + 2, z)).id === 23;
    const legacySingleOpening = getBlock(world.getBlock(x, y + 1, z)).id === 23;
    return sidesAndFloor && (upperOpening || legacySingleOpening);
  }
  let obsidian = 0;
  for (let dx = -2; dx <= 2; dx += 1) {
    for (let dy = -2; dy <= 3; dy += 1) {
      if (getBlock(world.getBlock(x + dx, y + dy, z)).id === 23) obsidian += 1;
    }
  }
  return obsidian >= 10;
}
