import type { Vec3 } from './constants';
import type { MobKind, MobState } from './protocol';

export interface CreatureDrop { item: number; count: number; chance?: number }

export interface CreatureDefinition {
  kind: MobKind;
  name: string;
  health: number;
  damage: number;
  speed: number;
  aggroRange: number;
  attackRange: number;
  attackCooldownMs: number;
  xp: number;
  flying: boolean;
  drops: CreatureDrop[];
}

/** Original creature tuning. These are server rules, never client-supplied stats. */
export const CREATURE_DEFINITIONS: Record<MobKind, CreatureDefinition> = {
  boar: {
    kind: 'boar', name: 'Mossback Boar', health: 14, damage: 2, speed: 1.8,
    aggroRange: 8, attackRange: 1.65, attackCooldownMs: 1200, xp: 12, flying: false,
    drops: [{ item: 124, count: 1 }, { item: 120, count: 1, chance: 0.35 }],
  },
  wisp: {
    kind: 'wisp', name: 'Azure Wisp', health: 9, damage: 1.5, speed: 2.25,
    aggroRange: 10, attackRange: 2.1, attackCooldownMs: 1500, xp: 18, flying: true,
    drops: [{ item: 105, count: 1 }, { item: 104, count: 1, chance: 0.25 }],
  },
  crawler: {
    kind: 'crawler', name: 'Gloom Crawler', health: 20, damage: 3, speed: 1.45,
    aggroRange: 7, attackRange: 1.55, attackCooldownMs: 1600, xp: 24, flying: false,
    drops: [{ item: 108, count: 1 }, { item: 124, count: 2, chance: 0.5 }],
  },
};

export interface CreaturePlayer {
  id: string;
  position: Vec3;
  gameMode?: 'creative' | 'survival' | 'adventure';
}

export function createCreature(id: string, kind: MobKind, position: Vec3): MobState {
  const definition = CREATURE_DEFINITIONS[kind];
  return {
    id,
    kind,
    position: { ...position },
    yaw: 0,
    health: definition.health,
    maxHealth: definition.health,
    behavior: 'idle',
  };
}

export function creatureDefinition(kind: MobKind): CreatureDefinition {
  return CREATURE_DEFINITIONS[kind];
}

function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

/**
 * Deterministic local steering with obstacle sidestepping. The server supplies
 * collision queries and remains the only writer of the returned mob state.
 */
export function advanceCreature(
  mob: MobState,
  deltaSeconds: number,
  players: CreaturePlayer[],
  canOccupy: (position: Vec3) => boolean,
): MobState {
  if (mob.health <= 0) return { ...mob, behavior: 'dead' };
  const definition = creatureDefinition(mob.kind);
  const delta = Math.max(0, Math.min(0.25, deltaSeconds));
  let target: CreaturePlayer | undefined;
  let nearest = definition.aggroRange;
  for (const player of players) {
    if (player.gameMode === 'creative') continue;
    const candidate = distance(mob.position, player.position);
    if (candidate < nearest) { nearest = candidate; target = player; }
  }
  if (!target) {
    mob.targetId = undefined;
    mob.behavior = 'wander';
    // A slow deterministic turn keeps wandering reproducible for a given mob.
    mob.yaw += Math.sin((mob.position.x + mob.position.z) * 0.17 + delta * 2) * delta * 0.7;
    const next = {
      x: mob.position.x - Math.sin(mob.yaw) * definition.speed * delta * 0.35,
      y: mob.position.y,
      z: mob.position.z - Math.cos(mob.yaw) * definition.speed * delta * 0.35,
    };
    if (canOccupy(next)) mob.position = next;
    else mob.yaw += Math.PI * 0.65;
    return mob;
  }

  mob.targetId = target.id;
  const toTarget = { x: target.position.x - mob.position.x, y: target.position.y - mob.position.y, z: target.position.z - mob.position.z };
  const flatDistance = Math.hypot(toTarget.x, toTarget.z);
  mob.yaw = Math.atan2(-toTarget.x, -toTarget.z);
  if (flatDistance <= definition.attackRange && Math.abs(toTarget.y) < 2.2) {
    mob.behavior = 'attack';
    return mob;
  }
  mob.behavior = 'chase';
  const length = Math.max(0.001, Math.hypot(toTarget.x, toTarget.z));
  const step = definition.speed * delta;
  const direct = {
    x: mob.position.x + toTarget.x / length * step,
    y: mob.position.y,
    z: mob.position.z + toTarget.z / length * step,
  };
  if (canOccupy(direct)) {
    mob.position = direct;
    return mob;
  }
  // Sidestep around a block instead of clipping through it. This is a small
  // local pathfinding fallback for chunk-scale terrain, not a client prediction.
  const side = Math.sin(mob.position.x * 1.7 + mob.position.z) >= 0 ? 1 : -1;
  const sidestep = {
    x: mob.position.x + toTarget.z / length * step * side,
    y: mob.position.y,
    z: mob.position.z - toTarget.x / length * step * side,
  };
  if (canOccupy(sidestep)) mob.position = sidestep;
  return mob;
}
