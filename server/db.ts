import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import type { PlayerState, WorldInfo } from '../shared/protocol';
import type { Vec3 } from '../shared/constants';
import { createSurvivalState, normalizeSurvivalState, type SurvivalState } from '../shared/survival';
import type { GameMode } from '../shared/survival';

interface PlayerRow {
  id: string;
  display_name: string;
  game_mode: GameMode;
  position: Vec3 | string;
  yaw: number;
  pitch: number;
  on_ground: boolean;
}

interface BlockRow {
  block_x: number;
  block_y: number;
  block_z: number;
  block_id: number;
}

interface SurvivalRow {
  health: number;
  hunger: number;
  xp: number;
  level: number;
  armor: number;
  deaths: number;
  kills: number;
  playtime_seconds: number;
  wins: number;
  losses: number;
}

interface InventoryRow {
  slot: number;
  item: number;
  count: number;
  durability: number | null;
}

function parsePosition(value: Vec3 | string): Vec3 {
  if (typeof value === 'string') return JSON.parse(value) as Vec3;
  return value;
}

/** PostgreSQL persistence for the authority. Browser clients never query these tables. */
export class StrataDatabase {
  private db: PGlite | null = null;
  private readonly dataDir?: string;

  constructor(dataDir?: string) {
    this.dataDir = dataDir;
  }

  async init(): Promise<void> {
    this.db = this.dataDir ? new PGlite(path.resolve(this.dataDir)) : new PGlite();
    const migrationDir = path.resolve('supabase/migrations');
    const migrations = (await readdir(migrationDir)).filter((file) => file.endsWith('.sql')).sort();
    for (const migration of migrations) {
      await this.db.exec(await readFile(path.join(migrationDir, migration), 'utf8'));
    }
  }

  async close(): Promise<void> {
    await this.db?.close();
    this.db = null;
  }

  private connection(): PGlite {
    if (!this.db) throw new Error('Database is not initialized');
    return this.db;
  }

  async ensureWorld(info: WorldInfo): Promise<void> {
    await this.connection().query(
      `INSERT INTO public.strata_worlds (id, name, seed, spawn)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, seed = EXCLUDED.seed, spawn = EXCLUDED.spawn`,
      [info.id, info.name, info.seed, JSON.stringify(info.spawn)],
    );
  }

  async getPlayer(id: string): Promise<PlayerState | null> {
    const result = await this.connection().query<PlayerRow>(
      'SELECT * FROM public.strata_players WHERE id = $1',
      [id],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      id: row.id,
      name: row.display_name,
      position: parsePosition(row.position),
      yaw: row.yaw,
      pitch: row.pitch,
      onGround: row.on_ground,
      gameMode: row.game_mode,
    };
  }

  async createPlayer(id: string, name: string, position: Vec3, gameMode: GameMode = 'creative'): Promise<PlayerState> {
    const player: PlayerState = { id, name, position, yaw: 0, pitch: 0, onGround: false, gameMode };
    await this.connection().transaction(async (tx) => {
      await tx.query(
        `INSERT INTO public.strata_players (id, display_name, game_mode, position, yaw, pitch, on_ground)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (id) DO NOTHING`,
        [id, name, gameMode, JSON.stringify(position), 0, 0, false],
      );
      const initial = createSurvivalState();
      await tx.query(
        `INSERT INTO public.strata_player_stats (player_id) VALUES ($1) ON CONFLICT (player_id) DO NOTHING`,
        [id],
      );
      for (let slot = 0; slot < initial.inventory.length; slot += 1) {
        const stack = initial.inventory[slot];
        if (!stack) continue;
        await tx.query(
          `INSERT INTO public.strata_inventory_items (player_id, slot, item, count, durability)
           VALUES ($1, $2, $3, $4, $5) ON CONFLICT (player_id, slot) DO NOTHING`,
          [id, slot, stack.item, stack.count, stack.durability ?? null],
        );
      }
    });
    return (await this.getPlayer(id)) ?? player;
  }

  async updatePlayerName(id: string, name: string): Promise<PlayerState | null> {
    await this.connection().query(
      'UPDATE public.strata_players SET display_name = $2, updated_at = now() WHERE id = $1',
      [id, name],
    );
    return this.getPlayer(id);
  }

  async updatePlayerMode(id: string, gameMode: GameMode): Promise<PlayerState | null> {
    await this.connection().query(
      'UPDATE public.strata_players SET game_mode = $2, updated_at = now() WHERE id = $1',
      [id, gameMode],
    );
    return this.getPlayer(id);
  }

  async savePlayer(player: PlayerState): Promise<void> {
    await this.connection().query(
      `UPDATE public.strata_players
       SET position = $2, yaw = $3, pitch = $4, on_ground = $5, game_mode = $6, updated_at = now()
       WHERE id = $1`,
      [player.id, JSON.stringify(player.position), player.yaw, player.pitch, player.onGround, player.gameMode ?? 'creative'],
    );
  }

  async getSurvival(playerId: string): Promise<SurvivalState> {
    const stats = await this.connection().query<SurvivalRow>(
      'SELECT * FROM public.strata_player_stats WHERE player_id = $1',
      [playerId],
    );
    const inventory = await this.connection().query<InventoryRow>(
      'SELECT slot, item, count, durability FROM public.strata_inventory_items WHERE player_id = $1 ORDER BY slot',
      [playerId],
    );
    if (!stats.rows[0]) return createSurvivalState();
    const row = stats.rows[0];
    const slots: Array<{ item: number; count: number; durability?: number } | null> = Array(36).fill(null);
    for (const item of inventory.rows) {
      slots[item.slot] = {
        item: item.item,
        count: item.count,
        ...(item.durability === null ? {} : { durability: item.durability }),
      };
    }
    return normalizeSurvivalState({
      health: row.health,
      hunger: row.hunger,
      xp: row.xp,
      level: row.level,
      armor: row.armor,
      deaths: row.deaths,
      kills: row.kills,
      playtimeSeconds: row.playtime_seconds,
      inventory: slots,
    });
  }

  async saveSurvival(playerId: string, state: SurvivalState): Promise<void> {
    const safe = normalizeSurvivalState(state);
    await this.connection().transaction(async (tx) => {
      await tx.query(
        `INSERT INTO public.strata_player_stats
         (player_id, health, hunger, xp, level, armor, deaths, kills, playtime_seconds)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (player_id) DO UPDATE SET
           health = EXCLUDED.health, hunger = EXCLUDED.hunger, xp = EXCLUDED.xp,
           level = EXCLUDED.level, armor = EXCLUDED.armor, deaths = EXCLUDED.deaths,
           kills = EXCLUDED.kills, playtime_seconds = EXCLUDED.playtime_seconds, updated_at = now()`,
        [playerId, safe.health, safe.hunger, safe.xp, safe.level, safe.armor, safe.deaths, safe.kills, safe.playtimeSeconds],
      );
      await tx.query('DELETE FROM public.strata_inventory_items WHERE player_id = $1', [playerId]);
      for (let slot = 0; slot < safe.inventory.length; slot += 1) {
        const stack = safe.inventory[slot];
        if (!stack) continue;
        await tx.query(
          `INSERT INTO public.strata_inventory_items (player_id, slot, item, count, durability)
           VALUES ($1, $2, $3, $4, $5)`,
          [playerId, slot, stack.item, stack.count, stack.durability ?? null],
        );
      }
    });
  }

  async getBlockEdits(worldId: string, cx: number, cz: number): Promise<BlockRow[]> {
    const result = await this.connection().query<BlockRow>(
      `SELECT block_x, block_y, block_z, block_id FROM public.strata_world_blocks
       WHERE world_id = $1 AND block_x >= $2 AND block_x < $3 AND block_z >= $4 AND block_z < $5`,
      [worldId, cx * 16, cx * 16 + 16, cz * 16, cz * 16 + 16],
    );
    return result.rows;
  }

  async saveBlockEdit(worldId: string, x: number, y: number, z: number, block: number): Promise<void> {
    await this.connection().query(
      `INSERT INTO public.strata_world_blocks (world_id, block_x, block_y, block_z, block_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, now())
       ON CONFLICT (world_id, block_x, block_y, block_z)
       DO UPDATE SET block_id = EXCLUDED.block_id, updated_at = now()`,
      [worldId, x, y, z, block],
    );
  }

  async saveChatMessage(id: string, worldId: string, playerId: string, message: string): Promise<void> {
    await this.connection().query(
      'INSERT INTO public.strata_chat_messages (id, world_id, player_id, message) VALUES ($1, $2, $3, $4)',
      [id, worldId, playerId, message],
    );
  }

  async getRecentChat(worldId: string, limit = 30): Promise<Array<{ id: string; playerId: string; name: string; message: string; sentAt: number }>> {
    const result = await this.connection().query<{
      id: string;
      player_id: string;
      display_name: string;
      message: string;
      sent_at: Date | string;
    }>(
      `SELECT c.id, c.player_id, p.display_name, c.message, c.sent_at
       FROM public.strata_chat_messages c
       JOIN public.strata_players p ON p.id = c.player_id
       WHERE c.world_id = $1 ORDER BY c.sent_at DESC LIMIT $2`,
      [worldId, limit],
    );
    return result.rows.reverse().map((row) => ({
      id: row.id,
      playerId: row.player_id,
      name: row.display_name,
      message: row.message,
      sentAt: new Date(row.sent_at).getTime(),
    }));
  }
}
