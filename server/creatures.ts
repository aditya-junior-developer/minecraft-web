import { randomUUID } from 'node:crypto';
import { isSolid } from '../shared/blocks';
import { REACH_DISTANCE, WORLD_HEIGHT, type Vec3 } from '../shared/constants';
import {
  advanceCreature,
  createCreature,
  creatureDefinition,
  type CreaturePlayer,
} from '../shared/creatures';
import type { ItemDropState, MobState, ServerMessage } from '../shared/protocol';
import type { WorldAuthority } from './world';

export interface CreatureAuthorityCallbacks {
  broadcast: (message: ServerMessage) => void;
  getPlayers: () => CreaturePlayer[];
  damagePlayer: (playerId: string, amount: number) => Promise<void>;
  spawnDrop: (item: number, count: number, position: Vec3) => void;
}

export interface CreatureHitResult {
  mob: MobState;
  killed: boolean;
  xp: number;
}

/** Owns every creature position, health value, and attack cooldown. */
export class CreatureManager {
  private readonly mobs = new Map<string, MobState>();
  private readonly lastAttack = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly world: WorldAuthority, private readonly callbacks: CreatureAuthorityCallbacks) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => { void this.tick().catch(() => undefined); }, 250);
  }

  close(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.mobs.clear();
    this.lastAttack.clear();
  }

  getMobs(): MobState[] {
    return [...this.mobs.values()].map((mob) => ({ ...mob, position: { ...mob.position } }));
  }

  getMob(id: string): MobState | undefined {
    const mob = this.mobs.get(id);
    return mob ? { ...mob, position: { ...mob.position } } : undefined;
  }

  private canOccupy(position: Vec3, flying: boolean): boolean {
    if (position.y < 0 || position.y >= WORLD_HEIGHT) return false;
    const x = Math.floor(position.x);
    const y = Math.floor(position.y + 0.15);
    const z = Math.floor(position.z);
    if (!flying && isSolid(this.world.getCachedBlock(x, y, z))) return false;
    if (!flying && isSolid(this.world.getCachedBlock(x, Math.floor(position.y + 1.25), z))) return false;
    return true;
  }

  private groundPosition(x: number, z: number, nearY: number, flying: boolean): Vec3 {
    if (flying) return { x: x + 0.5, y: Math.min(WORLD_HEIGHT - 3, Math.max(4, nearY + 2)), z: z + 0.5 };
    const start = Math.min(WORLD_HEIGHT - 3, Math.max(2, Math.floor(nearY) + 4));
    for (let y = start; y >= 1; y -= 1) {
      if (isSolid(this.world.getCachedBlock(Math.floor(x), y, Math.floor(z)))
        && !isSolid(this.world.getCachedBlock(Math.floor(x), y + 1, Math.floor(z)))
        && !isSolid(this.world.getCachedBlock(Math.floor(x), y + 2, Math.floor(z)))) {
        return { x: x + 0.5, y: y + 1, z: z + 0.5 };
      }
    }
    return { x: x + 0.5, y: Math.max(1, nearY), z: z + 0.5 };
  }

  async sync(players: CreaturePlayer[]): Promise<void> {
    if (this.mobs.size >= 10) return;
    for (const player of players) {
      if (player.gameMode === 'creative') continue;
      await this.world.ensureAround(player.position, 1);
      const nearby = [...this.mobs.values()].some((mob) => Math.hypot(mob.position.x - player.position.x, mob.position.z - player.position.z) < 14);
      if (nearby) continue;
      const angle = Math.random() * Math.PI * 2;
      // Do not ambush a player at spawn: every creature's aggro range is at most 10.
      const radius = 16 + Math.random() * 6;
      const x = player.position.x + Math.cos(angle) * radius;
      const z = player.position.z + Math.sin(angle) * radius;
      const kind = player.position.y < 24 && Math.random() < 0.65 ? 'crawler' : Math.random() < 0.55 ? 'boar' : 'wisp';
      const definition = creatureDefinition(kind);
      const position = this.groundPosition(x, z, player.position.y, definition.flying);
      const mob = createCreature(randomUUID(), kind, position);
      this.mobs.set(mob.id, mob);
      this.callbacks.broadcast({ type: 'mob:spawn', mob });
      if (this.mobs.size >= 10) break;
    }
  }

  async tick(): Promise<void> {
    const players = this.callbacks.getPlayers();
    const now = Date.now();
    for (const mob of [...this.mobs.values()]) {
      await this.world.ensureAround(mob.position, 1);
      const definition = creatureDefinition(mob.kind);
      const previous = { ...mob.position };
      advanceCreature(mob, 0.25, players, (position) => this.canOccupy(position, definition.flying));
      if (mob.position.x !== previous.x || mob.position.y !== previous.y || mob.position.z !== previous.z || mob.behavior !== 'idle') {
        this.callbacks.broadcast({ type: 'mob:state', mob: { ...mob, position: { ...mob.position } } });
      }
      const far = players.every((player) => Math.hypot(player.position.x - mob.position.x, player.position.z - mob.position.z) > 48);
      if (far) {
        this.mobs.delete(mob.id);
        this.lastAttack.delete(mob.id);
        this.callbacks.broadcast({ type: 'mob:remove', mobId: mob.id });
        continue;
      }
      if (mob.behavior === 'attack' && mob.targetId) {
        const last = this.lastAttack.get(mob.id) ?? 0;
        if (now - last >= definition.attackCooldownMs) {
          this.lastAttack.set(mob.id, now);
          await this.callbacks.damagePlayer(mob.targetId, definition.damage);
        }
      }
    }
    await this.sync(players);
  }

  hit(mobId: string, attacker: CreaturePlayer, weaponDamage: number): CreatureHitResult | 'out_of_reach' | 'not_found' {
    const mob = this.mobs.get(mobId);
    if (!mob || mob.health <= 0) return 'not_found';
    const distance = Math.hypot(attacker.position.x - mob.position.x, attacker.position.y + 0.8 - (mob.position.y + 0.8), attacker.position.z - mob.position.z);
    if (distance > REACH_DISTANCE + 1) return 'out_of_reach';
    const definition = creatureDefinition(mob.kind);
    mob.health = Math.max(0, mob.health - Math.max(1, Math.floor(weaponDamage)));
    mob.behavior = mob.health > 0 ? 'chase' : 'dead';
    mob.targetId = attacker.id;
    this.callbacks.broadcast({ type: 'mob:state', mob: { ...mob, position: { ...mob.position } } });
    if (mob.health > 0) return { mob: { ...mob }, killed: false, xp: 0 };
    this.mobs.delete(mobId);
    this.lastAttack.delete(mobId);
    this.callbacks.broadcast({ type: 'mob:remove', mobId });
    for (const drop of definition.drops) {
      if (drop.chance !== undefined && Math.random() > drop.chance) continue;
      this.callbacks.spawnDrop(drop.item, drop.count, {
        x: mob.position.x + (Math.random() - 0.5) * 0.4,
        y: mob.position.y + 0.25,
        z: mob.position.z + (Math.random() - 0.5) * 0.4,
      });
    }
    return { mob: { ...mob, health: 0 }, killed: true, xp: definition.xp };
  }
}
