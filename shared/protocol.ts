import type { Vec3 } from './constants';
import type { GameMode, SurvivalState } from './survival';

export interface PlayerState {
  id: string;
  name: string;
  position: Vec3;
  yaw: number;
  pitch: number;
  onGround: boolean;
  gameMode?: GameMode;
}

export interface WorldInfo {
  id: string;
  name: string;
  seed: string;
  spawn: Vec3;
}

export interface ItemDropState {
  id: string;
  item: number;
  count: number;
  position: Vec3;
}

export type MobKind = 'boar' | 'wisp' | 'crawler';
export type MobBehavior = 'idle' | 'wander' | 'chase' | 'attack' | 'dead';

export interface MobState {
  id: string;
  kind: MobKind;
  position: Vec3;
  yaw: number;
  health: number;
  maxHealth: number;
  behavior: MobBehavior;
  targetId?: string;
}

export type ClientMessage =
  | { type: 'chunk:request'; chunks: Array<{ x: number; z: number }> }
  | { type: 'block:mine:start'; x: number; y: number; z: number }
  | { type: 'block:mine:stop'; x: number; y: number; z: number }
  | { type: 'block:break'; x: number; y: number; z: number }
  | { type: 'block:place'; x: number; y: number; z: number; block: number; normal: Vec3; slot?: number }
  | { type: 'player:move'; position: Vec3; yaw: number; pitch: number; onGround: boolean }
  | { type: 'player:mode'; mode: GameMode }
  | { type: 'player:select'; slot: number }
  | { type: 'player:craft'; recipeId: string }
  | { type: 'item:use'; slot: number }
  | { type: 'mob:attack'; mobId: string }
  | { type: 'drop:pickup'; dropId: string }
  | { type: 'player:respawn' }
  | { type: 'chat:send'; message: string }
  | { type: 'world:save' }
  | { type: 'ping'; sentAt: number };

export type ServerMessage =
  | { type: 'welcome'; player: PlayerState; world: WorldInfo; players: PlayerState[]; survival: SurvivalState }
  | { type: 'chunk'; x: number; z: number; data: string }
  | { type: 'block:update'; x: number; y: number; z: number; block: number; playerId: string }
  | { type: 'player:state'; player: PlayerState }
  | { type: 'player:join'; player: PlayerState }
  | { type: 'player:leave'; playerId: string }
  | { type: 'player:mode'; player: PlayerState }
  | { type: 'survival:update'; playerId: string; state: SurvivalState }
  | { type: 'drop:spawn'; drop: ItemDropState }
  | { type: 'drop:remove'; dropId: string; playerId?: string }
  | { type: 'mob:spawn'; mob: MobState }
  | { type: 'mob:state'; mob: MobState }
  | { type: 'mob:remove'; mobId: string }
  | { type: 'chat:message'; id: string; playerId: string; name: string; message: string; sentAt: number }
  | { type: 'world:saved' }
  | { type: 'pong'; sentAt: number }
  | { type: 'error'; code: string; message: string };
