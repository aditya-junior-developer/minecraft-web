import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { BLOCKS, PLACEABLE_BLOCKS, getBlock, isSolid } from '../shared/blocks';
import { EYE_HEIGHT, PLAYER_HEIGHT, PLAYER_RADIUS, REACH_DISTANCE, WORLD_HEIGHT, type Vec3 } from '../shared/constants';
import { raycastVoxel, type VoxelWorld } from '../shared/physics';
import { encodeChunk } from '../shared/chunk';
import type { ClientMessage, ItemDropState, PlayerState, ServerMessage } from '../shared/protocol';
import { blockDrops, canMine, getItem, getRecipe, miningDuration } from '../shared/items';
import {
  addExperience,
  addItem,
  craftById,
  damageSurvival,
  eat,
  equipArmor,
  normalizeSurvivalState,
  removeItem,
  respawnSurvival,
  tickSurvival,
  type CraftingStation,
  type SurvivalState,
} from '../shared/survival';
import { getOrCreatePlayer, playerFromRequest } from './auth';
import { isCrossSiteRequest, isRequestOriginAllowed, normalizeOrigin, parseAllowedOrigins, prepareCors } from './origins';
import type { StrataDatabase } from './db';
import type { WorldAuthority } from './world';
import { CreatureManager } from './creatures';

export interface GameServerOptions {
  database: StrataDatabase;
  world: WorldAuthority;
  production?: boolean;
  distDir?: string;
  allowedOrigins?: readonly string[];
}

interface MiningState {
  x: number;
  y: number;
  z: number;
  block: number;
  startedAt: number;
  duration: number;
  timer: ReturnType<typeof setTimeout>;
}

interface Session {
  socket: WebSocket;
  player: PlayerState;
  survival: SurvivalState;
  selectedSlot: number;
  mining: MiningState | null;
  lastMoveAt: number;
  lastSaveAt: number;
  lastChatAt: number;
  lastBlockAt: number;
  lastChunkAt: number;
  lastTickAt: number;
  lastAttackAt: number;
  saveQueue: Promise<void>;
}

const JSON_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function sendJson(response: ServerResponse, status: number, value: unknown): void {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  response.end(body);
}

async function readBody(request: IncomingMessage): Promise<unknown> {
  let body = '';
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 4096) throw new Error('Request body too large');
  }
  return body ? JSON.parse(body) : {};
}

function validCoordinate(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && Math.abs(value) <= 100_000;
}

function validPosition(value: unknown): value is Vec3 {
  if (!value || typeof value !== 'object') return false;
  const position = value as Vec3;
  return [position.x, position.y, position.z].every((component) => typeof component === 'number' && Number.isFinite(component) && Math.abs(component) <= 100_000);
}

function validNormal(value: unknown): value is Vec3 {
  if (!value || typeof value !== 'object') return false;
  const normal = value as Vec3;
  const components = [normal.x, normal.y, normal.z];
  return components.every((component) => component === -1 || component === 0 || component === 1)
    && components.filter((component) => component !== 0).length === 1;
}

function sameBlock(a: Vec3, b: Vec3): boolean {
  return a.x === b.x && a.y === b.y && a.z === b.z;
}

function distanceToBlock(position: Vec3, block: Vec3): number {
  return Math.hypot(position.x - (block.x + 0.5), position.y + EYE_HEIGHT - (block.y + 0.5), position.z - (block.z + 0.5));
}

function directionToBlock(position: Vec3, block: Vec3): Vec3 {
  return {
    x: block.x + 0.5 - position.x,
    y: block.y + 0.5 - (position.y + EYE_HEIGHT),
    z: block.z + 0.5 - position.z,
  };
}

function collidesAt(position: Vec3, world: VoxelWorld): boolean {
  const minX = Math.floor(position.x - PLAYER_RADIUS);
  const maxX = Math.floor(position.x + PLAYER_RADIUS);
  const minY = Math.floor(position.y);
  const maxY = Math.floor(position.y + PLAYER_HEIGHT);
  const minZ = Math.floor(position.z - PLAYER_RADIUS);
  const maxZ = Math.floor(position.z + PLAYER_RADIUS);
  for (let y = minY; y <= maxY; y += 1) {
    for (let z = minZ; z <= maxZ; z += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        if (isSolid(world.getBlock(x, y, z))) return true;
      }
    }
  }
  return false;
}

function intersectsPlayer(block: Vec3, player: Vec3): boolean {
  return block.x + 1 > player.x - PLAYER_RADIUS && block.x < player.x + PLAYER_RADIUS
    && block.z + 1 > player.z - PLAYER_RADIUS && block.z < player.z + PLAYER_RADIUS
    && block.y + 1 > player.y && block.y < player.y + PLAYER_HEIGHT;
}

function cleanChat(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200);
}

function isGameMode(value: unknown): value is 'creative' | 'survival' | 'adventure' {
  return value === 'creative' || value === 'survival' || value === 'adventure';
}

function sameMiningTarget(mining: MiningState, x: number, y: number, z: number): boolean {
  return mining.x === x && mining.y === y && mining.z === z;
}

async function serveStatic(request: IncomingMessage, response: ServerResponse, distDir: string, pathname: string): Promise<void> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    sendJson(response, 405, { error: 'Method not allowed' });
    return;
  }
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(requested).replace(/^(\.\.(\/|\\|$))+/, '');
  let filePath = path.resolve(distDir, `.${safePath}`);
  if (!filePath.startsWith(path.resolve(distDir))) {
    sendJson(response, 403, { error: 'Forbidden' });
    return;
  }
  try {
    const data = await readFile(filePath);
    const extension = path.extname(filePath);
    response.writeHead(200, { 'Content-Type': JSON_TYPES[extension] ?? 'application/octet-stream', 'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=3600' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch {
    try {
      const data = await readFile(path.resolve(distDir, 'index.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      response.end(request.method === 'HEAD' ? undefined : data);
    } catch {
      sendJson(response, 404, { error: 'Not found' });
    }
  }
}

export async function createGameServer(options: GameServerOptions) {
  const { database, world, production = false, distDir = 'dist' } = options;
  const allowedOrigins = new Set(
    (options.allowedOrigins ?? parseAllowedOrigins())
      .map((origin) => normalizeOrigin(origin))
      .filter((origin): origin is string => Boolean(origin)),
  );
  const sessions = new Set<Session>();
  let closing = false;
  const server = http.createServer((request, response) => {
    void (async () => {
      const url = new URL(request.url ?? '/', 'http://internal');
      if (!prepareCors(request, response, allowedOrigins, production)) {
        sendJson(response, 403, { error: 'Origin not allowed' });
        return;
      }
      if (request.method === 'OPTIONS' && url.pathname.startsWith('/api/')) {
        response.writeHead(204, {
          'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Max-Age': '600',
        });
        response.end();
        return;
      }
      if (url.pathname === '/api/health' && request.method === 'GET') {
        sendJson(response, 200, { ok: true, database: 'postgresql', world: world.info.id, playersOnline: sessions.size });
        return;
      }
      if (url.pathname === '/api/session' && request.method === 'GET') {
        const player = await getOrCreatePlayer(request, response, database, world.info, { crossSite: isCrossSiteRequest(request) });
        sendJson(response, 200, { player, world: world.info });
        return;
      }
      if (url.pathname === '/api/session' && request.method === 'PATCH') {
        const player = await playerFromRequest(request, database);
        if (!player) {
          sendJson(response, 401, { error: 'A valid guest session is required' });
          return;
        }
        const body = await readBody(request) as { name?: unknown };
        const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
        if (!/^[\p{L}\p{N}_ -]{2,24}$/u.test(name)) {
          sendJson(response, 400, { error: 'Name must be 2–24 letters, numbers, spaces, dashes, or underscores' });
          return;
        }
        const updated = await database.updatePlayerName(player.id, name);
        sendJson(response, 200, { player: updated });
        return;
      }
      if (url.pathname === '/api/world' && request.method === 'GET') {
        sendJson(response, 200, { world: world.info });
        return;
      }
      if (url.pathname.startsWith('/api/')) {
        sendJson(response, 404, { error: 'Not found' });
        return;
      }
      if (production) await serveStatic(request, response, distDir, url.pathname);
      else sendJson(response, 404, { error: 'Use the Vite development server' });
    })().catch((error: unknown) => {
      if (!response.headersSent) sendJson(response, 500, { error: error instanceof Error ? error.message : 'Internal error' });
      else response.end();
    });
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 });
  const tickTimer = setInterval(() => {
    const now = Date.now();
    for (const session of sessions) {
      if (session.player.gameMode === 'creative' || session.survival.health <= 0) continue;
      const elapsed = Math.min(5, Math.max(0, (now - session.lastTickAt) / 1000));
      session.lastTickAt = now;
      const result = tickSurvival(session.survival, elapsed);
      if (result.died || now - session.lastSaveAt > 5000) {
        updateSurvival(session, false);
        if (now - session.lastSaveAt > 5000) void saveSession(session).catch((cause) => reportSaveFailure(session, cause));
      }
    }
  }, 1000);

  const send = (session: Session, message: ServerMessage): void => {
    if (session.socket.readyState === WebSocket.OPEN) session.socket.send(JSON.stringify(message));
  };
  const broadcast = (message: ServerMessage, except?: Session): void => {
    for (const session of sessions) if (session !== except) send(session, message);
  };
  const error = (session: Session, code: string, message: string): void => send(session, { type: 'error', code, message });
  const reportSaveFailure = (session: Session, cause: unknown): void => {
    console.error('Strata save failed', cause);
    error(session, 'save_failed', 'The server could not save your latest state; try Save again');
  };
  const drops = new Map<string, ItemDropState>();
  const dropTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const saveSession = (session: Session): Promise<void> => {
    const operation = session.saveQueue.then(async () => {
      await database.savePlayer(session.player);
      await database.saveSurvival(session.player.id, session.survival);
      session.lastSaveAt = Date.now();
    });
    session.saveQueue = operation.catch(() => undefined);
    return operation;
  };

  const updateSurvival = (session: Session, persist = true): void => {
    session.survival = normalizeSurvivalState(session.survival);
    send(session, { type: 'survival:update', playerId: session.player.id, state: session.survival });
    if (persist) void saveSession(session).catch((cause) => reportSaveFailure(session, cause));
  };

  const removeDrop = (dropId: string): void => {
    if (!drops.delete(dropId)) return;
    const timer = dropTimers.get(dropId);
    if (timer) clearTimeout(timer);
    dropTimers.delete(dropId);
    broadcast({ type: 'drop:remove', dropId });
  };

  const spawnDrop = (item: number, count: number, position: Vec3): void => {
    if (count <= 0 || !getItem(item)) return;
    const drop: ItemDropState = { id: randomUUID(), item, count, position: { ...position } };
    drops.set(drop.id, drop);
    broadcast({ type: 'drop:spawn', drop });
    const timer = setTimeout(() => removeDrop(drop.id), 5 * 60_000);
    dropTimers.set(drop.id, timer);
  };

  const pickupDrop = (session: Session, dropId: string): boolean => {
    const drop = drops.get(dropId);
    if (!drop) return false;
    const distance = Math.hypot(
      session.player.position.x - drop.position.x,
      session.player.position.y + 0.8 - drop.position.y,
      session.player.position.z - drop.position.z,
    );
    if (distance > 2.4) {
      error(session, 'drop_out_of_reach', 'Move closer to pick up that drop');
      return false;
    }
    const draft = { ...session.survival, inventory: session.survival.inventory.map((stack) => stack ? { ...stack } : null) };
    if (addItem(draft, drop.item, drop.count) !== drop.count) {
      error(session, 'inventory_full', 'Make room in your inventory first');
      return false;
    }
    session.survival = draft;
    removeDrop(dropId);
    updateSurvival(session);
    return true;
  };

  const nearbyStation = async (session: Session, station: CraftingStation): Promise<boolean> => {
    await world.ensureAround(session.player.position, 1);
    const wanted = station === 'crafting_table' ? 32 : 31;
    const cx = Math.floor(session.player.position.x);
    const cy = Math.floor(session.player.position.y);
    const cz = Math.floor(session.player.position.z);
    for (let x = cx - 5; x <= cx + 5; x += 1) {
      for (let y = Math.max(0, cy - 4); y <= Math.min(WORLD_HEIGHT - 1, cy + 4); y += 1) {
        for (let z = cz - 5; z <= cz + 5; z += 1) {
          if (world.getCachedBlock(x, y, z) === wanted) return true;
        }
      }
    }
    return false;
  };

  const finishBreak = async (session: Session, target: Vec3, current: number): Promise<void> => {
    const toolStack = session.survival.inventory[session.selectedSlot];
    const toolId = toolStack?.item ?? 0;
    if (session.mining && sameMiningTarget(session.mining, target.x, target.y, target.z)) {
      clearTimeout(session.mining.timer);
      session.mining = null;
    }
    await world.setBlock(target.x, target.y, target.z, 0);
    broadcast({ type: 'block:update', x: target.x, y: target.y, z: target.z, block: 0, playerId: session.player.id });
    if (session.player.gameMode === 'survival' || session.player.gameMode === 'adventure') {
      for (const drop of blockDrops(current, toolId)) {
        if (drop.chance !== undefined && Math.random() > drop.chance) continue;
        spawnDrop(drop.item, drop.count, {
          x: target.x + 0.5 + (Math.random() - 0.5) * 0.35,
          y: target.y + 0.35,
          z: target.z + 0.5 + (Math.random() - 0.5) * 0.35,
        });
      }
      if (toolStack?.durability !== undefined) {
        toolStack.durability -= 1;
        if (toolStack.durability <= 0) session.survival.inventory[session.selectedSlot] = null;
      }
      updateSurvival(session);
    }
  };

  const creatures = new CreatureManager(world, {
    broadcast,
    getPlayers: () => [...sessions].map((session) => session.player),
    damagePlayer: async (playerId, amount) => {
      const target = [...sessions].find((session) => session.player.id === playerId);
      if (!target || target.player.gameMode === 'creative') return;
      const result = damageSurvival(target.survival, amount);
      if (target.mining) { clearTimeout(target.mining.timer); target.mining = null; }
      updateSurvival(target);
      if (result.died) error(target, 'player_died', 'You died. Use Respawn when you are ready.');
    },
    spawnDrop,
  });
  creatures.start();

  const completeMining = async (session: Session, mining: MiningState): Promise<void> => {
    if (session.mining !== mining || session.socket.readyState !== WebSocket.OPEN) return;
    const target = { x: mining.x, y: mining.y, z: mining.z };
    if (Date.now() - mining.startedAt < mining.duration) return;
    if (!validCoordinate(target.x) || !validCoordinate(target.y) || !validCoordinate(target.z)) return;
    if (distanceToBlock(session.player.position, target) > REACH_DISTANCE + 1.5) {
      session.mining = null;
      error(session, 'out_of_reach', 'Mining was cancelled because you moved away');
      return;
    }
    await world.ensureAround(session.player.position, 1);
    const current = await world.getBlock(target.x, target.y, target.z);
    if (current !== mining.block || current === 0 || !getBlock(current).breakable) {
      session.mining = null;
      return;
    }
    const view: VoxelWorld = { getBlock: (x, y, z) => world.getCachedBlock(x, y, z) };
    const eye = { x: session.player.position.x, y: session.player.position.y + EYE_HEIGHT, z: session.player.position.z };
    const hit = raycastVoxel(eye, directionToBlock(session.player.position, target), view, REACH_DISTANCE + 2);
    if (!hit || !sameBlock(hit.block, target)) {
      session.mining = null;
      error(session, 'blocked', 'Another block is in the way');
      return;
    }
    await finishBreak(session, target, current);
  };

  const validateBlockAction = async (session: Session, message: Extract<ClientMessage, { type: 'block:break' | 'block:place' }>): Promise<void> => {
    const { x, y, z } = message;
    if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z) || y < 0 || y >= WORLD_HEIGHT) {
      error(session, 'invalid_block', 'Block coordinates are invalid');
      return;
    }
    const target = { x, y, z };
    if (distanceToBlock(session.player.position, target) > REACH_DISTANCE + 1.5) {
      error(session, 'out_of_reach', 'That block is out of reach');
      return;
    }
    await world.ensureAround(session.player.position, 1);
    await world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
    const current = await world.getBlock(x, y, z);
    const view: VoxelWorld = { getBlock: (bx, by, bz) => world.getCachedBlock(bx, by, bz) };
    const eye = { x: session.player.position.x, y: session.player.position.y + EYE_HEIGHT, z: session.player.position.z };
    const hit = raycastVoxel(eye, directionToBlock(session.player.position, target), view, REACH_DISTANCE + 2);

    if (message.type === 'block:break') {
      if (current === 0 || !getBlock(current).breakable) {
        error(session, 'unbreakable', 'This block cannot be broken');
        return;
      }
      if (!hit || !sameBlock(hit.block, target)) {
        error(session, 'blocked', 'Another block is in the way');
        return;
      }
      if (session.player.gameMode === 'survival' || session.player.gameMode === 'adventure') {
        const mining = session.mining;
        if (!mining || !sameMiningTarget(mining, x, y, z) || Date.now() - mining.startedAt < mining.duration) {
          error(session, 'mining_required', 'Hold the mine action until the block is ready');
          return;
        }
        const toolId = session.survival.inventory[session.selectedSlot]?.item ?? 0;
        if (!canMine(current, toolId) || blockDrops(current, toolId).length === 0) {
          error(session, 'tool_required', 'A suitable tool is required for this block');
          return;
        }
        await completeMining(session, mining);
        return;
      }
      await finishBreak(session, target, current);
      return;
    }

    if (!PLACEABLE_BLOCKS.includes(message.block) || !BLOCKS[message.block]) {
      error(session, 'invalid_item', 'That block is not placeable');
      return;
    }
    if (current !== 0 && current !== 30) {
      error(session, 'occupied', 'That space is already occupied');
      return;
    }
    if (intersectsPlayer(target, session.player.position)) {
      error(session, 'player_collision', 'You cannot place a block inside yourself');
      return;
    }
    if (!validNormal(message.normal)) {
      error(session, 'invalid_face', 'A single valid hit face is required');
      return;
    }
    const support = { x: x - message.normal.x, y: y - message.normal.y, z: z - message.normal.z };
    if (!isSolid(await world.getBlock(support.x, support.y, support.z))) {
      error(session, 'unsupported', 'Blocks need an adjacent solid block');
      return;
    }
    // Validate the exact face independently. A client cannot place through an
    // occluding block by claiming a different supporting face.
    const supportHit = raycastVoxel(eye, directionToBlock(session.player.position, support), view, REACH_DISTANCE + 2);
    if (!supportHit || !sameBlock(supportHit.block, support)) {
      error(session, 'blocked', 'Another block is in the way');
      return;
    }
    let placedItem = message.block;
    if (session.player.gameMode === 'survival' || session.player.gameMode === 'adventure') {
      const slot = message.slot ?? session.selectedSlot;
      if (!Number.isInteger(slot) || slot < 0 || slot >= 9) {
        error(session, 'invalid_slot', 'Choose a valid hotbar slot');
        return;
      }
      session.selectedSlot = slot;
      const stack = session.survival.inventory[slot];
      if (!stack || getItem(stack.item)?.blockId !== message.block) {
        error(session, 'item_required', 'That block is not in the selected inventory slot');
        return;
      }
      placedItem = stack.item;
    }
    await world.setBlock(x, y, z, placedItem);
    broadcast({ type: 'block:update', x, y, z, block: placedItem, playerId: session.player.id });
    if (session.player.gameMode === 'survival' || session.player.gameMode === 'adventure') {
      removeItem(session.survival, placedItem, 1);
      updateSurvival(session);
    }
  };

  const handleMessage = async (session: Session, raw: string): Promise<void> => {
    let message: ClientMessage;
    try {
      message = JSON.parse(raw) as ClientMessage;
    } catch {
      error(session, 'invalid_json', 'Message must be valid JSON');
      return;
    }
    if (!message || typeof message.type !== 'string') {
      error(session, 'invalid_message', 'Message type is required');
      return;
    }
    const now = Date.now();
    if (message.type === 'chunk:request') {
      if (now - session.lastChunkAt < 80) return;
      session.lastChunkAt = now;
      if (!Array.isArray(message.chunks) || message.chunks.length > 49) {
        error(session, 'invalid_request', 'Request at most 49 chunks');
        return;
      }
      for (const chunk of message.chunks) {
        if (!chunk || !validCoordinate(chunk.x) || !validCoordinate(chunk.z) || Math.abs(chunk.x) > 1000 || Math.abs(chunk.z) > 1000) {
          error(session, 'invalid_chunk', 'Chunk coordinates are invalid');
          return;
        }
      }
      await Promise.all(message.chunks.map(async (chunk) => {
        const data = await world.getChunk(chunk.x, chunk.z);
        send(session, { type: 'chunk', x: chunk.x, z: chunk.z, data: encodeChunk(data) });
      }));
      return;
    }
    if (message.type === 'block:mine:start' || message.type === 'block:mine:stop') {
      const { x, y, z } = message;
      if (!validCoordinate(x) || !validCoordinate(y) || !validCoordinate(z) || y < 0 || y >= WORLD_HEIGHT) {
        error(session, 'invalid_block', 'Block coordinates are invalid');
        return;
      }
      if (message.type === 'block:mine:stop') {
        const mining = session.mining;
        if (!mining || !sameMiningTarget(mining, x, y, z)) return;
        clearTimeout(mining.timer);
        if (Date.now() - mining.startedAt >= mining.duration) {
          await completeMining(session, mining);
        } else {
          session.mining = null;
        }
        return;
      }
      if (now - session.lastBlockAt < 45) return;
      session.lastBlockAt = now;
      const target = { x, y, z };
      if (distanceToBlock(session.player.position, target) > REACH_DISTANCE + 1.5) {
        error(session, 'out_of_reach', 'That block is out of reach');
        return;
      }
      await world.ensureAround(session.player.position, 1);
      await world.getChunk(Math.floor(x / 16), Math.floor(z / 16));
      const current = await world.getBlock(x, y, z);
      if (current === 0 || !getBlock(current).breakable) {
        error(session, 'unbreakable', 'This block cannot be broken');
        return;
      }
      const view: VoxelWorld = { getBlock: (bx, by, bz) => world.getCachedBlock(bx, by, bz) };
      const eye = { x: session.player.position.x, y: session.player.position.y + EYE_HEIGHT, z: session.player.position.z };
      const hit = raycastVoxel(eye, directionToBlock(session.player.position, target), view, REACH_DISTANCE + 2);
      if (!hit || !sameBlock(hit.block, target)) {
        error(session, 'blocked', 'Another block is in the way');
        return;
      }
      const toolId = session.survival.inventory[session.selectedSlot]?.item ?? 0;
      if (!canMine(current, toolId) || blockDrops(current, toolId).length === 0) {
        error(session, 'tool_required', 'A suitable tool is required for this block');
        return;
      }
      if (session.mining) clearTimeout(session.mining.timer);
      const mining = {} as MiningState;
      mining.x = x; mining.y = y; mining.z = z; mining.block = current;
      mining.startedAt = now; mining.duration = Math.max(120, miningDuration(current, toolId) * 1000);
      mining.timer = setTimeout(() => {
        void completeMining(session, mining).catch(() => {
          if (session.mining === mining) session.mining = null;
        });
      }, mining.duration);
      session.mining = mining;
      return;
    }
    if (message.type === 'block:break' || message.type === 'block:place') {
      if (now - session.lastBlockAt < 45) return;
      session.lastBlockAt = now;
      await validateBlockAction(session, message);
      return;
    }
    if (message.type === 'player:select') {
      if (!Number.isInteger(message.slot) || message.slot < 0 || message.slot >= 9) return;
      session.selectedSlot = message.slot;
      return;
    }
    if (message.type === 'player:mode') {
      if (!isGameMode(message.mode)) {
        error(session, 'invalid_mode', 'Unknown game mode');
        return;
      }
      session.player = { ...session.player, gameMode: message.mode };
      if (session.mining) { clearTimeout(session.mining.timer); session.mining = null; }
      await database.updatePlayerMode(session.player.id, message.mode);
      broadcast({ type: 'player:mode', player: session.player });
      updateSurvival(session);
      return;
    }
    if (message.type === 'player:craft') {
      if (session.player.gameMode === 'creative') {
        error(session, 'creative_mode', 'Switch to survival mode to craft and consume items');
        return;
      }
      const recipe = getRecipe(message.recipeId);
      if (!recipe) {
        error(session, 'unknown_recipe', 'That recipe does not exist');
        return;
      }
      const station = recipe.station ?? null;
      if (station && !await nearbyStation(session, station)) {
        error(session, 'station_required', `Stand near a ${station.replace('_', ' ')}`);
        return;
      }
      if (!craftById(session.survival, recipe.id, station)) {
        error(session, 'crafting_failed', 'Missing ingredients or inventory space');
        return;
      }
      updateSurvival(session);
      return;
    }
    if (message.type === 'item:use') {
      const stack = session.survival.inventory[message.slot];
      if (!stack) {
        error(session, 'empty_slot', 'That inventory slot is empty');
        return;
      }
      const definition = getItem(stack.item);
      const used = definition?.kind === 'food' ? eat(session.survival, message.slot)
        : definition?.kind === 'armor' ? equipArmor(session.survival, message.slot) : false;
      if (!used) {
        error(session, 'item_unusable', 'This item cannot be used right now');
        return;
      }
      updateSurvival(session);
      return;
    }
    if (message.type === 'drop:pickup') {
      pickupDrop(session, message.dropId);
      return;
    }
    if (message.type === 'player:respawn') {
      if (session.survival.health > 0) {
        error(session, 'not_dead', 'You can only respawn after dying');
        return;
      }
      session.player.position = { ...world.info.spawn };
      respawnSurvival(session.survival);
      await world.ensureAround(session.player.position, 1);
      await saveSession(session);
      send(session, { type: 'player:state', player: session.player });
      updateSurvival(session, false);
      return;
    }
    if (message.type === 'mob:attack') {
      if (now - session.lastAttackAt < 300) return;
      session.lastAttackAt = now;
      const mob = creatures.getMob(message.mobId);
      if (!mob) {
        error(session, 'mob_not_found', 'That creature is no longer here');
        return;
      }
      const toolStack = session.survival.inventory[session.selectedSlot];
      const weapon = toolStack ? getItem(toolStack.item) : null;
      const eye = { x: session.player.position.x, y: session.player.position.y + EYE_HEIGHT, z: session.player.position.z };
      const center = { x: mob.position.x, y: mob.position.y + 0.8, z: mob.position.z };
      const direction = { x: center.x - eye.x, y: center.y - eye.y, z: center.z - eye.z };
      const distance = Math.hypot(direction.x, direction.y, direction.z);
      const view: VoxelWorld = { getBlock: (x, y, z) => world.getCachedBlock(x, y, z) };
      const hit = raycastVoxel(eye, direction, view, REACH_DISTANCE + 2);
      if (hit && hit.distance < distance - 0.4) {
        error(session, 'blocked', 'A block is between you and that creature');
        return;
      }
      const result = creatures.hit(message.mobId, session.player, weapon?.damage ?? 1);
      if (result === 'out_of_reach') {
        error(session, 'out_of_reach', 'That creature is out of reach');
        return;
      }
      if (result === 'not_found') {
        error(session, 'mob_not_found', 'That creature is no longer here');
        return;
      }
      if (toolStack?.durability !== undefined && weapon?.kind === 'tool') {
        toolStack.durability -= 1;
        if (toolStack.durability <= 0) session.survival.inventory[session.selectedSlot] = null;
      }
      if (result.killed) {
        session.survival.kills += 1;
        addExperience(session.survival, result.xp);
      }
      updateSurvival(session);
      return;
    }
    if (message.type === 'player:move') {
      if (now - session.lastMoveAt < 25 || !validPosition(message.position) || !Number.isFinite(message.yaw) || !Number.isFinite(message.pitch)) return;
      const previous = session.player.position;
      const nextPosition = message.position;
      const elapsed = Math.min(0.25, Math.max(0.001, (now - session.lastMoveAt) / 1000));
      const travelled = Math.hypot(nextPosition.x - previous.x, nextPosition.y - previous.y, nextPosition.z - previous.z);
      const maxSpeed = session.player.gameMode === 'creative' ? 18 : 8;
      if (travelled > elapsed * maxSpeed + 0.35 || nextPosition.y < -10 || nextPosition.y > WORLD_HEIGHT + 20) {
        send(session, { type: 'player:state', player: session.player });
        return;
      }
      await world.ensureAround(nextPosition, 1);
      const view: VoxelWorld = { getBlock: (x, y, z) => world.getCachedBlock(x, y, z) };
      if (!collidesAt(previous, view) && collidesAt(nextPosition, view)) {
        send(session, { type: 'player:state', player: session.player });
        return;
      }
      session.player = {
        ...session.player,
        position: nextPosition,
        yaw: Math.max(-Math.PI * 4, Math.min(Math.PI * 4, message.yaw)),
        pitch: Math.max(-Math.PI / 2, Math.min(Math.PI / 2, message.pitch)),
        onGround: Boolean(message.onGround),
      };
      session.lastMoveAt = now;
      broadcast({ type: 'player:state', player: session.player }, session);
      for (const drop of [...drops.values()]) {
        const distance = Math.hypot(
          nextPosition.x - drop.position.x,
          nextPosition.y + 0.8 - drop.position.y,
          nextPosition.z - drop.position.z,
        );
        if (distance <= 1.6) pickupDrop(session, drop.id);
      }
      if (now - session.lastSaveAt > 5000) await saveSession(session);
      return;
    }
    if (message.type === 'chat:send') {
      const messageText = cleanChat(message.message);
      if (!messageText) {
        error(session, 'empty_chat', 'Chat message cannot be empty');
        return;
      }
      if (now - session.lastChatAt < 900) {
        error(session, 'chat_rate_limit', 'Slow down before sending another message');
        return;
      }
      session.lastChatAt = now;
      const id = randomUUID();
      await database.saveChatMessage(id, world.info.id, session.player.id, messageText);
      broadcast({ type: 'chat:message', id, playerId: session.player.id, name: session.player.name, message: messageText, sentAt: now });
      return;
    }
    if (message.type === 'world:save') {
      await saveSession(session);
      send(session, { type: 'world:saved' });
      return;
    }
    if (message.type === 'ping') send(session, { type: 'pong', sentAt: message.sentAt });
  };

  wss.on('connection', (socket: WebSocket, request: IncomingMessage) => {
    void (async () => {
      const player = await playerFromRequest(request, database);
      if (!player) {
        socket.close(1008, 'A valid session is required');
        return;
      }
      await world.ensureAround(player.position, 1);
      const view: VoxelWorld = { getBlock: (x, y, z) => world.getCachedBlock(x, y, z) };
      if (collidesAt(player.position, view)) player.position = world.info.spawn;
      const survival = await database.getSurvival(player.id);
      const session: Session = {
        socket,
        player,
        survival,
        selectedSlot: 0,
        mining: null,
        lastMoveAt: Date.now(),
        lastSaveAt: Date.now(),
        lastChatAt: 0,
        lastBlockAt: 0,
        lastChunkAt: 0,
        lastTickAt: Date.now(),
        lastAttackAt: 0,
        saveQueue: Promise.resolve(),
      };
      sessions.add(session);
      send(session, { type: 'welcome', player: session.player, world: world.info, players: [...sessions].filter((item) => item !== session).map((item) => item.player), survival: session.survival });
      broadcast({ type: 'player:join', player: session.player }, session);
      for (const drop of drops.values()) send(session, { type: 'drop:spawn', drop });
      for (const mob of creatures.getMobs()) send(session, { type: 'mob:spawn', mob });
      void creatures.sync([session.player]).catch(() => undefined);
      const recent = await database.getRecentChat(world.info.id);
      for (const message of recent) send(session, { type: 'chat:message', ...message });
      socket.on('message', (data) => {
        void handleMessage(session, data.toString()).catch((cause: unknown) => {
          error(session, 'server_error', cause instanceof Error ? cause.message : 'Unable to process message');
        });
      });
      socket.on('close', () => {
        sessions.delete(session);
        if (session.mining) clearTimeout(session.mining.timer);
        if (!closing) void saveSession(session).catch((cause) => reportSaveFailure(session, cause));
        broadcast({ type: 'player:leave', playerId: session.player.id });
      });
      socket.on('error', () => sessions.delete(session));
    })().catch(() => socket.close(1011, 'Unable to join world'));
  });

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url ?? '/', 'http://internal');
    if (url.pathname !== '/ws' || !isRequestOriginAllowed(request, allowedOrigins, production)) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (websocket) => wss.emit('connection', websocket, request));
  });

  return {
    server,
    wss,
    async listen(port: number): Promise<void> {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(port, '0.0.0.0', () => resolve());
      });
    },
    async close(): Promise<void> {
      closing = true;
      creatures.close();
      clearInterval(tickTimer);
      for (const timer of dropTimers.values()) clearTimeout(timer);
      dropTimers.clear();
      const finalSaves = [...sessions].map((session) => {
        if (session.mining) clearTimeout(session.mining.timer);
        return { session, save: saveSession(session) };
      });
      for (const { session } of finalSaves) session.socket.close(1001, 'Server shutting down');
      await Promise.all(finalSaves.map(({ session, save }) => save.catch((cause) => reportSaveFailure(session, cause))));
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await wss.close();
    },
  };
}
